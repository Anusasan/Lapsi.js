
import { Effect } from "./lapsi.js";

// =====================================
// LAPSI TEMPLATE ENGINE
// =====================================

function Marker(index) {
    return `__LAPSI_${index}__`;
}

// =====================================
// VALUE HELPERS
// =====================================

function IsNode(value) {
    return value instanceof Node;
}

function IsGetter(value) {
    return typeof value === "function";
}

function AddValue(parent, value) {
    if (value == null || typeof value === "boolean") return;

    if (Array.isArray(value)) {
        for (const item of value) {
            AddValue(parent, item);
        }
        return;
    }

    if (IsNode(value)) {
        parent.append(value);
        return;
    }

    parent.append(document.createTextNode(String(value)));
}

// =====================================
// ATTRIBUTE HANDLING
// =====================================

function SetAttribute(element, name, value) {
    // Events: @click, @input, @change
    if (name.startsWith("@")) {
        const event = name.slice(1);

        if (typeof value !== "function") {
            throw new TypeError(`Lapsi: @${event} requires a function.`);
        }

        element.addEventListener(event, value);
        return;
    }

    // DOM properties: .value, .checked
    if (name.startsWith(".")) {
        element[name.slice(1)] = value ?? "";
        return;
    }

    // Object-based inline styles
    if (name === "style" && value && typeof value === "object") {
        Object.assign(element.style, value);
        return;
    }

    // Normal HTML attributes
    if (value == null || value === false) {
        element.removeAttribute(name);
    } else if (value === true) {
        element.setAttribute(name, "");
    } else {
        element.setAttribute(name, String(value));
    }
}

// =====================================
// DYNAMIC ATTRIBUTE PROCESSING
// =====================================

function ProcessAttributes(element, values, disposers) {
    for (const attribute of [...element.attributes]) {
        const { name, value } = attribute;

        const exact = value.match(/^__LAPSI_(\d+)__$/);

        // Remove the temporary attribute before applying it.
        element.removeAttribute(name);

        if (exact) {
            const dynamicValue = values[Number(exact[1])];

            if (name.startsWith("@")) {
                SetAttribute(element, name, dynamicValue);
            } else if (IsGetter(dynamicValue)) {
                disposers.push(
                    Effect(() => {
                        SetAttribute(element, name, dynamicValue());
                    })
                );
            } else {
                SetAttribute(element, name, dynamicValue);
            }

            continue;
        }

        // Handle attributes containing mixed static and dynamic text.
        const pattern = /__LAPSI_(\d+)__/g;

        if (!pattern.test(value)) continue;

        pattern.lastIndex = 0;

        const update = () => {
            const result = value.replace(pattern, (_, index) => {
                const dynamicValue = values[Number(index)];

                return String(
                    IsGetter(dynamicValue) ? dynamicValue() : dynamicValue ?? ""
                );
            });

            SetAttribute(element, name, result);
        };

        const hasGetter = [...value.matchAll(pattern)].some(
            match => IsGetter(values[Number(match[1])])
        );

        if (hasGetter) {
            disposers.push(Effect(update));
        } else {
            update();
        }
    }
}

// =====================================
// DYNAMIC TEXT PROCESSING
// =====================================

function ProcessText(node, values, disposers) {
    const pattern = /__LAPSI_(\d+)__/g;
    const content = node.textContent;

    if (!pattern.test(content)) return;

    pattern.lastIndex = 0;

    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(content)) !== null) {
        // Preserve text before the interpolation.
        if (match.index > lastIndex) {
            fragment.append(
                document.createTextNode(
                    content.slice(lastIndex, match.index)
                )
            );
        }

        const value = values[Number(match[1])];

        // Reactive text.
        if (IsGetter(value)) {
            const textNode = document.createTextNode("");

            disposers.push(
                Effect(() => {
                    textNode.textContent = String(value() ?? "");
                })
            );

            fragment.append(textNode);
        } else {
            // Normal text, arrays, or DOM nodes.
            AddValue(fragment, value);
        }

        lastIndex = pattern.lastIndex;
    }

    // Preserve text after the final interpolation.
    if (lastIndex < content.length) {
        fragment.append(
            document.createTextNode(content.slice(lastIndex))
        );
    }

    node.replaceWith(fragment);
}

// =====================================
// MAIN TEMPLATE FUNCTION
// =====================================

export function UI(strings, ...values) {
    let html = strings[0];

    // Insert temporary markers instead of values.
    for (let i = 0; i < values.length; i++) {
        html += Marker(i) + strings[i + 1];
    }

    // Parse HTML using the browser.
    const template = document.createElement("template");
    template.innerHTML = html;

    const disposers = [];

    // Process element attributes.
    const elements = template.content.querySelectorAll("*");

    for (const element of elements) {
        ProcessAttributes(element, values, disposers);
    }

    // Collect text nodes before modifying them.
    const walker = document.createTreeWalker(
        template.content,
        NodeFilter.SHOW_TEXT
    );

    const textNodes = [];

    while (walker.nextNode()) {
        textNodes.push(walker.currentNode);
    }

    // Process dynamic text.
    for (const node of textNodes) {
        ProcessText(node, values, disposers);
    }

    // Attach cleanup to the returned fragment.
    const fragment = template.content;

    fragment.dispose = () => {
        for (const dispose of disposers) {
            dispose();
        }

        disposers.length = 0;
    };

    return fragment;
}
