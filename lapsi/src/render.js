export function Render(element,target){

    const container = typeof target === "string"?document.querySelector(target):target;
    if(!container){
        throw new Error("Render target is missing !")
    }
    container.append(element);
}