'use strict';
(()=>{
 const keys=['pcbs1-v1','pcbs2-design-v1','pcbs3-layout-v1'];
 const benchKey='pcbs6-bench-v1';
 const historyKey='pcbs-workspace-revisions';
 const read=key=>JSON.parse(localStorage.getItem(key)||'null');
 const history=()=>read(historyKey)||[];
 const snapshot=label=>({label,date:new Date().toISOString(),steps:keys.map(read),simulation:read("pcbs7-lab-v1"),bench:read(benchKey)||[],handoffs:[read('pcbs4-review-v1'),read('pcbs5-export-v1')]});
 const box=document.createElement('details');
 box.innerHTML='<summary>Backup and revisions</summary><p>Includes all saved workspaces on this browser origin. PDF extracts are saved. Keep original documents separately.</p><input placeholder="Revision name" maxlength="70"><button data-action="save">Save revision</button><button data-action="backup">Download backup</button><label>Import trusted workspace backup<input type="file" accept=".json"></label><select aria-label="Saved revision"></select><button data-action="restore">Restore revision</button><button data-action="apply" hidden>Apply restore and reload</button><p role="status"></p>';
 (document.querySelector('aside')||document.querySelector('main')).append(box);
 const find=selector=>box.querySelector(selector);
 const message=text=>find('p[role]').textContent=text;
 const select=find('select');
 const apply=find('[data-action=apply]');
 let pending;
 function list(){
   select.replaceChildren();
   history().forEach((entry,i)=>select.add(new Option(entry.label+' · '+entry.date,i)));
 }
 function validate(entry){
   if(!entry||!Array.isArray(entry.steps)||![2,3].includes(entry.steps.length)||!entry.steps.some(Boolean))throw Error('No saved project data.');
   if(entry.bench!==undefined&&(!Array.isArray(entry.bench)||entry.bench.some(r=>!r||typeof r.serial!=='string'||typeof r.boardHash!=='string')))throw Error('Invalid bench log.');
   const [one,two,three]=entry.steps;
   if(three&&(three.schema!=='pcbs3.1'||!Array.isArray(three.parts)||!Array.isArray(three.outline)||!three.nets||!three.rules))throw Error('Invalid layout snapshot.');
   for(const step of [one,two].filter(Boolean)){
     if(typeof step.brief!=='string'||!Array.isArray(step.requirements)||!Array.isArray(step.sources))throw Error('Incomplete workspace data.');
     if(step.sources.some(s=>!/^https?:\/\//i.test(s.url)))throw Error('Invalid source link.');
   }
   const graph=g=>g&&Array.isArray(g.nodes)&&g.nodes.length&&Array.isArray(g.edges)&&g.edges.every(e=>g.nodes[e.a]&&g.nodes[e.b]);
   if(one&&(!graph(one)||!Array.isArray(one.budget)))throw Error('Invalid Step 1 architecture.');
   if(two){
     if(!graph(two.architecture)||!Array.isArray(two.components)||!two.nets||!Array.isArray(two.log)||!Array.isArray(two.review))throw Error('Invalid Step 2 design.');
     const refs=new Set(two.components.map(c=>c.ref));
     for(const pins of Object.values(two.nets)){
       if(!Array.isArray(pins)||pins.some(p=>!refs.has(p.split('.')[0])))throw Error('Unknown pin reference.');
     }
   }
 }
 function stage(entry,revisions){
   validate(entry);
   revisions.forEach(validate);
   pending={entry,revisions};
   apply.hidden=false;
   message('Restore '+entry.steps.map((step,i)=>'Step '+(i+1)+' · '+(step?.brief||'empty')).join(' / ')+'? A rollback snapshot will be saved.');
 }
 function record(entry){
   validate(entry);
   localStorage.setItem(historyKey,JSON.stringify([entry,...history()].slice(0,10)));
   list();
   if(typeof refreshDashboard==='function')refreshDashboard();
 }
 find('input[type=file]').onchange=async e=>{
   pending=null;
   apply.hidden=true;
   try{
     const file=e.target.files[0];
     if(!file||file.size>15000000)throw Error('Choose a backup under 15 MB.');
     const data=JSON.parse(await file.text());
     if(data.schema!=='pcbs.workspace.1'||!Array.isArray(data.revisions))throw Error('Choose a PCBS workspace backup.');
     stage(data.current,data.revisions);
   }catch(error){message(error.message)}
 };
 box.onclick=e=>{
   const action=e.target.dataset.action;
   if(!action)return;
   try{
     const latest=snapshot(find('input').value.trim()||'Workspace');
     if(action==='save'){record(latest);message('Revision saved. The latest ten local revisions are retained.')}
     if(action==='backup'){
       validate(latest);
       const data={schema:'pcbs.workspace.1',current:latest,revisions:history()};
       const a=document.createElement('a');
       a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
       a.download='PCBS-workspace-'+Date.now()+'.json';
       a.click();
       setTimeout(()=>URL.revokeObjectURL(a.href),2000);
     }
     if(action==='restore')stage(history()[select.value],[]);
     if(action==='apply'&&pending){
       const rollback=snapshot('Before restore');
       const previous=history();
       const revisions=[...(rollback.steps.some(Boolean)?[rollback]:[]),...pending.revisions,...previous];
       const restoreKeys=[...keys,benchKey,historyKey,"pcbs4-review-v1","pcbs5-export-v1","pcbs7-lab-v1"];
       const original=restoreKeys.map(k=>localStorage.getItem(k));
       try{
         const legacyMatch=pending.entry.steps.length===2 &&
           JSON.stringify(rollback.steps[0])===JSON.stringify(pending.entry.steps[0]);
         keys.forEach((key,i)=>{if(i===2&&legacyMatch)return;const step=pending.entry.steps[i];if(step)localStorage.setItem(keys[i],JSON.stringify(step));else localStorage.removeItem(keys[i])});
         localStorage.setItem("pcbs7-lab-v1",JSON.stringify(pending.entry.simulation||{}));
         ['pcbs4-review-v1','pcbs5-export-v1'].forEach((key,i)=>localStorage.setItem(key,JSON.stringify(pending.entry.handoffs?.[i]||null)));
         localStorage.setItem(benchKey,JSON.stringify(pending.entry.bench||[]));
         localStorage.setItem(historyKey,JSON.stringify(revisions.slice(0,10)));
       }catch(error){
         restoreKeys.forEach(k=>localStorage.removeItem(k));
         original.forEach((value,i)=>{if(value!==null)localStorage.setItem(restoreKeys[i],value)});
         throw error;
       }
       location.replace(location.pathname+'?restored='+Date.now());
     }
   }catch(error){message(error.message)}
 };
 box.ontoggle=()=>{if(box.open)list()};
})();
