let batchDepth =0;
const pendingEffects = new Set();
let activeEffect = null;
let flushing = false;

function CleanupDependencies(effect){
    effect.dependencies.forEach(subscribers =>{
        subscribers.delete(effect);
    });
    effect.dependencies.clear();
}
function RunCleanups(effect){
    const cleanups = [...effect.cleanups];
    effect.cleanups.clear();
    let error;
    for(const cleanup of cleanups ){
        try{
            cleanup();
        }
        catch(err){
            error ??= err;
        }
    }
    if(error)throw error
}

function FlushEffects(){
    if(flushing || batchDepth>0)return;
    flushing = true;
    try{
        while(pendingEffects.size>0){
            const effects = [...pendingEffects];
            pendingEffects.clear();
            effects.forEach(effect =>{
                if(effect.active){
                    effect();
                }
            });
        }
    }
    finally{
        flushing=false;
    }
}

function ScheduleEffect(effect){
    if(!effect.active || effect === activeEffect)return;
    if(batchDepth>0 || flushing){
        pendingEffects.add(effect);
    }
    else{
        effect();
    }
}




export function State(initialValue){
    
    const subscribers = new Set();
    let value = initialValue;
    function getValue(){
        if(activeEffect && activeEffect.active){
            subscribers.add(activeEffect);
            activeEffect.dependencies.add(subscribers);
        }
        return value;
    }
    function setValue(newValue){
        if(Object.is(value,newValue)){return;}
        value = newValue;

        [...subscribers].forEach(effect => {
            ScheduleEffect(effect);
            
        });
    }
    return [getValue,setValue];
}


export function Effect(callback){

    function run(){

        if(!run.active || run.running)return;
        run.running = true;
        const previousEffect = activeEffect;
             try{
                activeEffect = null;
                RunCleanups(run);
                CleanupDependencies(run);
                activeEffect = run;
                callback();
             }
             finally{
                activeEffect = previousEffect;
                run.running = false;
             }
    }
    run.active = true;
    run.running = false;
    run.dependencies = new Set();
    run.cleanups = new Set();
            
    run();
    return ()=>{
        if(!run.active) return;
        run.active = false;
        pendingEffects.delete(run);
        CleanupDependencies(run);
        const previousEffect = activeEffect;
        activeEffect = null;
        try{
            RunCleanups(run);
        }
        finally{
            activeEffect = previousEffect;
        }
      };
}
  

export function OnCleanup(callback){
    if(!activeEffect){
        throw new Error("on cleanup must be called inside effect()");
    }
    activeEffect.cleanups.add(callback);
}

export function Dispose(dispose){
    if(typeof dispose === "function"){
        dispose();
    }

}

export function Memo(callback){
    const[getValue,setValue] = State();
        Effect(()=>{
            setValue(callback());
        });
    return getValue;
}

export function Watch(source, callback){
    let oldValue = source();
    return Effect(()=>{
        const newValue = source();
        if(Object.is(newValue,oldValue)){return;}
        const previousValue = oldValue;
        oldValue = newValue;
        Untrack(()=>{
            callback(newValue,previousValue);
        })

    });
}

export function Batch(callback){
    batchDepth++;
    try{
        return callback();
    }
    finally{
        batchDepth--;
      if(batchDepth===0){
        FlushEffects();
      }
    }

}
export function Untrack(callback){
    const previousEffect = activeEffect;
    activeEffect = null;
    try{
        return callback();
    }
    finally{
        activeEffect = previousEffect;
    }

}
    