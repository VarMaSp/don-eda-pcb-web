'use strict';
const get=id=>document.getElementById(id);
const boardKey='pcbs3-layout-v1',designKey='pcbs2-design-v1';
const fields={maxAspect:'Maximum plated drill aspect ratio',tolerance:'Finished dimensions and tolerances',laminate:'Laminate grade and Tg',finish:'Surface finish and mask',impedance:'Controlled impedance and tolerance',acceptance:'Fabricator capability / acceptance criteria',panel:'Panel and tooling instructions',stencil:'Stencil and aperture instructions',inspection:'Inspection, test and traceability plan'};
let snapshot,bytes,token,revision=0;
function clear(){
 revision++;bytes=null;token=null;get('inspection').disabled=true;get('record').disabled=true;get('opened').textContent='';get('download').disabled=true;get('findings').replaceChildren();get('inventory').replaceChildren();
}
function load(){
 clear();snapshot=localStorage.getItem(boardKey);
 const b=JSON.parse(snapshot||'null');
 get('exportForm').hidden=!b;
 get('source').textContent=b?b.brief+' · revision '+b.revision+' · '+b.layers+' copper layers':'Open a board in Step 3 to prepare its manufacturing files.';
 if(!b)return;
 for(const field of get('tooling').querySelectorAll('input'))field.value=b.tooling?.[field.name]??field.defaultValue;
 get('specs').querySelectorAll('label').forEach(e=>e.remove());
 for(const [key,title] of Object.entries(fields)){
  const label=document.createElement('label'),input=document.createElement('input');
  input.name=key;if(key==='maxAspect'){input.type='number';input.min='.01';input.step='any'}input.maxLength=160;input.value=b.manufacturing?.[key]||'';input.style.width='18em';label.textContent=title;label.append(input);get('specs').append(label);
 }
 get('parts').replaceChildren();
 for(const c of b.parts){
  const row=get('parts').insertRow(),values=b.manufacturingParts?.[c.ref]||{};
  row.dataset.ref=c.ref;row.insertCell().textContent=c.ref;
  for(const [key,val] of Object.entries({manufacturer:values.manufacturer,alternates:values.alternates,x:values.xy?.[0],y:values.xy?.[1]})){
   const input=document.createElement('input');input.name=key;input.setAttribute('aria-label',c.ref+' '+key);
   if(['x','y'].includes(key)){input.type='number';input.step='.01';input.min='-1500';input.max='1500'}
   input.value=val??'';input.maxLength=160;row.insertCell().append(input);
  }
 }
}
get('exportForm').oninput=()=>{clear();get('status').textContent='Inputs changed. Rebuild the export.'};
get('exportForm').onsubmit=async event=>{
 event.preventDefault();clear();const ticket=revision;
 try{
  if(!await flow.requireStage(5))return;
  const review=flow.read(4);
  if(snapshot!==localStorage.getItem(boardKey)){load();throw Error('Layout changed. Review the updated inputs.')}
  const b=JSON.parse(snapshot),d=JSON.parse(localStorage.getItem(designKey)||'null');
  b.tooling=Object.fromEntries([...get('tooling').querySelectorAll('input')].map(f=>[f.name,f.valueAsNumber]));
  if(b.tooling.rows*b.tooling.cols>16)throw Error('Select at most 16 units.');
  if(b.tooling.rows*b.tooling.cols>1){
   const xs=new Set(b.outline.map(p=>p[0])),ys=new Set(b.outline.map(p=>p[1]));
   const width=(Math.max(...xs)-Math.min(...xs))*b.tooling.cols+2*b.tooling.rail;
   const height=(Math.max(...ys)-Math.min(...ys))*b.tooling.rows+2*b.tooling.rail;
   if(Math.max(width,height)>500||b.parts.length*b.tooling.cols*b.tooling.rows>2000)throw Error('Panel exceeds 500 mm or 2,000 components.');
   if(b.outline.length!==4||xs.size!==2||ys.size!==2)throw Error('V-score panels require a rectangular board. Select 1 × 1 for this outline.');
  }
  b.manufacturing=Object.fromEntries(Object.keys(fields).map(k=>[k,event.target.elements[k].value.trim()]));
  b.manufacturingParts={};
  for(const row of get('parts').rows){
   const read=k=>row.querySelector('[name="'+k+'"]').value.trim(),x=read('x'),y=read('y');
   if(Boolean(x)!==Boolean(y))throw Error('Enter both silk coordinates for '+row.dataset.ref);
   b.manufacturingParts[row.dataset.ref]={manufacturer:read('manufacturer'),alternates:read('alternates'),xy:x?[Number(x),Number(y)]:null};
  }
  localStorage.setItem(boardKey,JSON.stringify(b));snapshot=localStorage.getItem(boardKey);
  get('status').textContent='Running KiCad DRC, plotting fabrication layers and checking the exported files…';
  const response=await fetch('/api/board',{method:'POST',headers:{'Content-Type':'application/json','X-PCBS':'board'},body:JSON.stringify({...b,upstreamReview:review,fabrication:true,step4Review:true,parityFiles:d?.revision===b.revision?d.verifiedFiles:null}),signal:AbortSignal.timeout(95000)});
  if(!response.ok)throw Error('Export failed. Check the Windows launcher, KiCad 9 and layout inputs.');
  const data=new Uint8Array(await response.arrayBuffer());
  if(ticket!==revision||snapshot!==localStorage.getItem(boardKey))return;
  const files=fflate.unzipSync(data),manifest=JSON.parse(fflate.strFromU8(files['manufacturing-review.json']));
  for(const entry of manifest.files){
   const file=files[entry.file];
   if(!file||file.length!==entry.bytes)throw Error('File size mismatch: '+entry.file);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',file)),v=>v.toString(16).padStart(2,'0')).join('');
   if(digest!==entry.sha256)throw Error('File digest mismatch: '+entry.file);
  }
  if(ticket!==revision)return;
  for(const [id,lines] of [['findings',manifest.findings],['inventory',manifest.files.map(f=>f.file+' · '+f.bytes+' bytes')]]){
   for(const line of lines){const li=document.createElement('li');li.textContent=line;get(id).append(li)}
  }
  token=response.headers.get('X-PCBS-Archive');
  get('inspection').disabled=!token;
  get('scope').value='unit';get('scope').querySelector('[value=panel]').disabled=b.tooling.rows*b.tooling.cols===1;
  const boardHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot))),v=>v.toString(16).padStart(2,'0')).join('');
  if(ticket!==revision)return;
  localStorage.setItem('pcbs5-export-v1',JSON.stringify({boardHash,reviewID:review.id,archiveHash:token,disposition:manifest.disposition}));
  bytes=data;get('download').disabled=false;get('status').textContent=manifest.disposition+' · '+manifest.findings.length+' findings · '+manifest.files.length+' file hashes verified.';
 }catch(error){if(ticket===revision)get('status').textContent=error.message}
};
get('download').onclick=()=>{if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),a=document.createElement('a');a.href=url;a.download='PCBS-manufacturing-'+String(JSON.parse(snapshot).revision||'review').replace(/[^a-z0-9_-]/gi,'_')+'-'+Date.now()+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
window.addEventListener('storage',e=>{if(!e.key||[boardKey,designKey,'pcbs1-v1'].includes(e.key)){load();get('status').textContent='Project changed. Rebuild the export.'}});
load();
get('scope').onchange=()=>{
 get('record').disabled=true;get('opened').textContent='';get('notes').value='';get('verdict').value='Hold';
};
get('inspect').onclick=async()=>{
 const job=token,scope=get('scope').value;
 get('record').disabled=true;
 try{
  const response=await fetch('/api/inspect',{method:'POST',headers:{'Content-Type':'application/json','X-PCBS':'board'},body:JSON.stringify({token:job,scope})});
  if(!response.ok)throw Error('Rebuild this package and check GerbView installation.');
  const data=await response.json();
  if(job!==token||scope!==get('scope').value||data.sha256!==job)return;
  get('opened').textContent='Sent '+data.count+' files to GerbView. Check registration, clearances, cutouts and polarity.';
  get('record').disabled=false;
 }catch(error){get('opened').textContent=error.message}
};
get('record').onclick=()=>{
 const inspector=get('reviewer').value.trim(),notes=get('notes').value.trim();
 if(!inspector||!notes){get('opened').textContent='Supply inspector and inspection notes.';return}
 const record={inspector,notes,scope:get('scope').value,result:get('verdict').value,archiveSha256:token,utc:new Date().toISOString()};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
 a.download='PCBS-inspection-'+record.scope+'-'+token.slice(0,12)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
