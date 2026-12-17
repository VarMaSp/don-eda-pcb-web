'use strict';
const byId=id=>document.getElementById(id);
const form=byId('bench'),fields=form.elements;
const key='pcbs6-bench-v1',layout='pcbs3-layout-v1';
const raw=localStorage.getItem(layout),board=JSON.parse(raw||'null');
const checks={
 'Pre-power':['Visual inspection','Cold continuity','Supply current limit review','Load isolation'],
 'Power rails':['Voltage','Idle current','Load current','Sequence delay','Ripple','Temperature'],
 'Debug and DVT':['Clock jitter','Reset timing','Bus timing','Eye opening','Overshoot','Load transient','Analog SNR','CMRR','Environmental stress'],
 'Pre-compliance':['Conducted emissions','Radiated emissions','Near-field scan','S11','VSWR','Immunity observation'],
 'ECO':['Rework','Rev-B change','Retest'],
 'Lab evidence':['Lab report','Declaration','Qualification review']
};
const units={'Voltage':'V','Idle current':'mA','Load current':'mA','Sequence delay':'ms',Ripple:'mVpp',Temperature:'°C','Clock jitter':'ps','Reset timing':'ms','Bus timing':'ns','Analog SNR':'dB',CMRR:'dB',S11:'dB',VSWR:'ratio'};
let boardHash='',stale=false;
const records=()=>JSON.parse(localStorage.getItem(key)||'[]');
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
function mode(){
 const numeric=['Power rails','Debug and DVT','Pre-compliance'].includes(fields.stage.value)&&fields.metric.value!=='Immunity observation';
 for(const label of form.querySelectorAll('.numeric')){label.hidden=!numeric;label.firstElementChild.disabled=!numeric}
 byId('manual').hidden=numeric;fields.result.disabled=numeric;
 fields.reading.required=fields.unit.required=numeric;fields.unit.value=units[fields.metric.value]||'';
}
fields.stage.onchange=()=>{fields.metric.replaceChildren(...checks[fields.stage.value].map(v=>new Option(v,v)));mode()};
fields.metric.onchange=mode;
fields.stage.onchange();
function update(){
 queueMicrotask(()=>window.showPredictions?.());
 const all=records(),serial=fields.serial.value.trim(),firmware=fields.firmware.value.trim();
 const rows=all.filter(r=>r.boardHash===boardHash&&(!serial||r.serial===serial)&&(!firmware||r.firmware===firmware));
 const latest=new Map();
 for(const r of rows)latest.set(JSON.stringify([r.serial,r.firmware,r.req,r.stage,r.net,r.metric,r.condition,r.unit]),r);
 const pending=[...latest.values()].filter(r=>r.result!=='Pass');
 const missing=[];
 byId('rails').replaceChildren();
 const nets=new Set([...Object.keys(board.nets).filter(n=>/^(VDD|VCC|VIN|VBAT|VUSB|VCORE|V[0-9]|[0-9]+V|AVDD|DVDD|POWER)/i.test(n)),...rows.filter(r=>r.stage==='Power rails').map(r=>r.net)]);
 for(const net of nets){
  const open=checks['Power rails'].filter(m=>![...latest.values()].some(r=>r.net===net&&r.stage==='Power rails'&&r.metric===m&&r.result==='Pass'));
  missing.push(...open.map(m=>net+' '+m));
  const item=document.createElement('li');item.textContent=net+' · '+(open.join(', ')||'six rail checks recorded');byId('rails').append(item);
 }
 byId('coverage').textContent=rows.length+' entries · '+pending.length+' unresolved checks · '+missing.length+' rail checks without a passing entry. '+(serial&&firmware?'Selected serial and build.':'Combined history. Select a serial and build for unit review.')+' Lab approval requires independent evidence.';
 byId('log').replaceChildren();
 for(const r of [...rows].reverse()){
  const li=document.createElement('li');li.dataset.result=r.result;
  li.textContent=[r.date,r.serial,r.firmware,r.operator,r.req,r.stage,r.net,r.metric,r.condition,r.result].filter(Boolean).join(' · ')+
  (r.reading!==undefined?'\n'+r.reading+' '+r.unit+' · limits '+(r.low??'—')+' to '+(r.high??'—')+' · margin '+r.margin+' '+r.unit:'')+
  '\n'+[r.instrument,r.procedure,r.notes,r.capture?.name,r.capture?.sha256].filter(Boolean).join(' · ');
  byId('log').append(li);
 }
 byId('export').disabled=!rows.length||stale;
 return {version:'6.0',revision:board.revision,boardHash,brief:board.brief,serial,firmware,missing,pending,rows};
}
fields.serial.oninput=fields.firmware.oninput=update;
function invalidate(){
 stale=true;byId('save').disabled=byId('export').disabled=true;
 byId('status').textContent='Layout changed. Reload to bind new results to the current board.';
}
form.onsubmit=async e=>{
 e.preventDefault();
 try{
  if(!await flow.requireStage(6))return;
  const r=Object.fromEntries(new FormData(form));
  for(const name in r)r[name]=r[name].trim();
  if(Object.entries(r).some(([k,v])=>!['low','high','req'].includes(k)&&!v))throw Error('Complete the test details.');
  if(r.reading!==undefined){
   for(const name of ['reading','low','high'])r[name]=r[name]===''?null:Number(r[name]);
   if(r.low===null&&r.high===null)throw Error('Enter at least one acceptance limit.');
   if(r.low!==null&&r.high!==null&&r.low>r.high)throw Error('Minimum exceeds maximum.');
   const margin=Math.min(r.low===null?Infinity:r.reading-r.low,r.high===null?Infinity:r.high-r.reading);
   r.result=margin>=0?'Pass':'Fail';r.margin=Number(margin.toPrecision(10));
  }
  const file=byId('capture').files[0];
  if(file)r.capture={name:file.name,bytes:file.size,sha256:await digest(await file.arrayBuffer())};
  if(stale||raw!==localStorage.getItem(layout))return invalidate();
  const job=JSON.parse(localStorage.getItem('pcbs5-export-v1')||'null');
  if(job?.boardHash===boardHash)r.manufacturing=job;
  const list=records();
  list.push({...r,boardHash,revision:board.revision,date:new Date().toISOString()});
  localStorage.setItem(key,JSON.stringify(list));update();
  byId('status').textContent='Saved · '+r.result;
  byId('capture').value='';fields.reading.value='';fields.notes.value='';
 }catch(error){byId('status').textContent=error.message}
};
byId('export').onclick=async()=>{
 if(stale||raw!==localStorage.getItem(layout))return invalidate();
 await window.showPredictions?.();
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([JSON.stringify({...update(),predictionComparisons:window.currentComparisons||[]},null,2)],{type:'application/json'}));
 link.download='PCBS6-validation-'+Date.now()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
byId('print').onclick=()=>window.print();
window.addEventListener('storage',e=>{if(!e.key||e.key===layout)invalidate();else if(e.key===key&&board)update()});
async function start(){
 if(!board){byId('source').textContent='Save a Step 3 layout before recording hardware tests.';form.hidden=true;return}
 boardHash=await digest(new TextEncoder().encode(raw));
 byId('source').textContent=board.brief+' · revision '+board.revision+' · board '+boardHash.slice(0,16);
 fields.req.add(new Option('General bench record',''));
 for(const a of Object.values(board.traceDesign?.approvals||{}))fields.req.add(new Option(a.id+' · '+a.limit,a.id));
 for(const net of Object.keys(board.nets))byId('nets').append(new Option(net,net));
 byId('save').disabled=stale;update();
}
start().catch(error=>{byId('status').textContent=error.message});
