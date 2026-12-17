/* Isolate the embedded tools from standalone PCBS projects and from other linked boards. */
(()=>{
 if(parent===window)return;
 let source;
 try{source=parent.arunaStageStorage;}catch{return;}
 if(typeof source!=="function")return;
 function adapter(data){
   return {get length(){return Object.keys(data).length},key:i=>Object.keys(data)[i]??null,getItem:k=>Object.hasOwn(data,k)?data[k]:null,
     setItem(k,v){Object.defineProperty(data,String(k),{value:String(v),configurable:true,enumerable:true,writable:true})},
     removeItem(k){delete data[k]},clear(){for(const k of Object.keys(data))delete data[k]}};
 }
 Object.defineProperty(window,"localStorage",{value:adapter(source()),configurable:false});
 parent.arunaTransientStore??={};
 Object.defineProperty(window,"sessionStorage",{value:adapter(parent.arunaTransientStore),configurable:false});
})();
