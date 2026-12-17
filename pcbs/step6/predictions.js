'use strict';
window.showPredictions=async()=>{
 const out=byId('predictions');
 if(!board||stale)return;
 const geometry=await flow.hash(flow.layout(board));
 const saved=JSON.parse(localStorage.getItem('pcbs7-lab-v1')||'null')||{};
 const runs=(saved.predictions||[]).filter(p=>p.geometry===geometry&&p.revision===board.revision);
 window.currentComparisons=[];
 out.replaceChildren();
 if(!runs.length)out.textContent='No saved Step 7 predictions match this board geometry.';
 for(const p of runs){
  const matches=records().filter(r=>r.boardHash===boardHash&&r.net===p.net&&r.condition===p.condition&&r.metric===p.metric&&r.unit===p.unit&&(!fields.serial.value||r.serial===fields.serial.value)&&(!fields.firmware.value||r.firmware===fields.firmware.value));
  for(const r of matches)window.currentComparisons.push({prediction:p,measurement:r,difference:r.reading-p.value,unit:p.unit});
  const line=document.createElement('p');
  line.textContent=p.date+' · '+p.net+' · '+p.condition+' · predicted '+p.value.toPrecision(5)+' '+p.unit+' · '+(matches.map(r=>r.serial+' '+r.firmware+' measured '+r.reading+' '+p.unit+', difference '+(r.reading-p.value).toPrecision(4)+' '+p.unit).join(' | ')||'Awaiting matching measurement.');
  out.append(line);
 }
};
window.addEventListener('storage',e=>{if(e.key==='pcbs7-lab-v1')window.showPredictions()});
window.showPredictions();
