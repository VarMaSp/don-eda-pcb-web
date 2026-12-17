'use strict';
const powerName=n=>/^(?:V(?:DD|CC|IN|BAT|BUS|CORE|[0-9])|[0-9]+V|AVDD|DVDD|VBAT|POWER)/i.test(n);
function priority(n){
 if(/CLK|CLOCK|USB|SPI|SCK|MISO|MOSI|XTAL|DDR|RF|ANALOG|AIN|ADC|SENSE|DIFF/i.test(n))return 0;
 return powerName(n)?1:2;
}
function analyze(b,limits){
 const groups={};
 const add=(group,line)=>(groups[group]??=[]).push(line);
 const pads=boardPads(b),parts=new Map(b.parts.map(c=>[c.ref,c]));
 const ref=p=>p.id.split('.')[0];
 const g=b.ground;
 const fmt=n=>n.toFixed(2)+' mm';
 const nearest=(items,metric)=>items.reduce((best,item)=>{
  const d=metric(item);return !best||d<best.d?{item,d}:best;
 },null);
 const fixed=b.parts.filter(c=>/^(J|SW|LED|H)\d/i.test(c.ref)||/connector|switch|\bled\b/i.test(c.name));
 for(const c of fixed)add('Mechanical placement',c.ref+' · '+(c.locked?'locked':'confirm location and lock in Step 3')+' · '+c.x+', '+c.y+' mm');
 for(const h of b.holes)add('Mechanical placement','Mounting hole · '+h.x+', '+h.y+' mm · diameter '+fmt(h.d));
 const blocks=new Map();
 for(const c of b.parts){const k=c.group||'Unassigned';if(!blocks.has(k))blocks.set(k,[]);blocks.get(k).push(c)}
 for(const [name,cs] of blocks){
  const box=bounds(cs.map(c=>[c.x,c.y]));
  add('Functional placement',name+' · '+cs.map(c=>c.ref).join(', ')+' · placement span '+fmt(box.w)+' × '+fmt(box.h));
 }
 const noisy=b.parts.filter(c=>/switching|buck|boost|inductor/i.test(c.name)||/^L\d/.test(c.ref));
 for(const c of b.parts.filter(c=>/sensor|analog|amplifier|\bADC\b/i.test(c.name+' '+c.group))){
  const other=nearest(noisy.filter(n=>n!==c),n=>distance([n.x,n.y],[c.x,c.y]));
  if(other)add('Functional placement',c.ref+' nearest switching candidate '+other.item.ref+' · '+fmt(other.d)+' center to center. Review coupling.');
 }
 const caps=new Set(b.parts.filter(c=>/^C\d/i.test(c.ref)&&/\b(?:100\s*nF|0?\.1\s*[uµμ]F)\b/i.test(c.name)&&g&&Object.entries(b.nets).some(([net,pins])=>net===g&&pins.some(id=>id.startsWith(c.ref+'.')))).map(c=>c.ref));
 for(const [net,pins] of Object.entries(b.nets).filter(([n])=>powerName(n))){
  for(const id of pins.filter(id=>/^U\d+\./i.test(id))){
   const pin=pads.find(p=>p.id===id);
   const match=pin&&nearest(pads.filter(p=>p.net===net&&caps.has(ref(p))),p=>distance(pin.pt,p.pt));
   add('IC bypass placement',id+' on '+net+' · '+(!pin?'power pad geometry unavailable':!match?'no recognized 100 nF rail-to-ground capacitor':match.item.id+' · '+fmt(match.d)+(match.d>limits.cap?' exceeds review distance':' within review distance')+(match.item.side!==pin.side?' · opposite side':'')));
  }
 }
 add('IC bypass placement','Confirm pin roles, capacitance and allowed topology against each IC datasheet. Distances use pad centers. Inspect the supply path through the capacitor connection and the ground return.');
 add('Reference planes',g?'Assigned ground '+g+' · inspect filled copper on '+(b.layers===4?'In1.Cu':'B.Cu'):'Ground net is unassigned.');
 for(const issue of advancedIssues(b).filter(i=>i.includes('reference plane gap')))add('Reference planes',issue);
 const groundVias=b.vias.filter(v=>v.net===g);
 for(const p of pads.filter(p=>g&&p.net===g&&!p.drill)){
  const v=nearest(groundVias,v=>distance(p.pt,[v.x,v.y]));
  add('Ground return vias',p.id+' · '+(v?fmt(v.d)+(v.d>limits.via?' exceeds review distance':' to nearest ground via'):'no explicit ground via'));
 }
 add('Reference planes','Inspect slots, antipads, layer transitions and copper islands in the native filled board.');
 for(const n of Object.keys(b.nets).filter(n=>n!==g).sort((a,z)=>priority(a)-priority(z)||a.localeCompare(z))){
  const traces=b.tracks.filter(t=>t.net===n);
  add('Routing order',['Critical signal','Power rail','General signal'][priority(n)]+' · '+n+' · '+traces.length+' track objects');
  if(powerName(n)){
   const min=effectiveRules(b,n).width;
   add('Power trace sizing',n+' · configured minimum '+fmt(min)+' · '+(traces.length?'narrowest routed '+fmt(Math.min(...traces.map(t=>t.width)))+(traces.some(t=>t.width<min)?' · below rule':''):'no routed trace')+'. Confirm current, copper thickness and allowable temperature rise.');
  }
 }
 return groups;
}
let report;
let generation=0;
function invalidate(){
 generation++;report=null;download.disabled=true;
 document.getElementById('planeResults').textContent='';
 document.getElementById('nativeStatus').textContent='';
}
function refresh(){
 invalidate();
 const results=document.getElementById('results'),source=document.getElementById('source');
 results.replaceChildren();report=null;download.disabled=true;
 try{
  const b=JSON.parse(localStorage.getItem('pcbs3-layout-v1'));
  if(!b){source.textContent='Open and save a board in Step 3 to start the review.';return}
  if(b.schema!=='pcbs3.1')throw Error('Unsupported board format');
  Object.assign(footprints,b.library||{});
  const form=document.getElementById('limits');
  const limits={cap:form.elements.cap.valueAsNumber,via:form.elements.via.valueAsNumber};
  const inputs={rise:form.elements.rise.valueAsNumber,loads:form.elements.loads.value,orders:form.elements.orders.value};
  if(!form.checkValidity())throw Error('Review the input limits.');
  const groups={'Step 1 requirements to physical pads':traceSummary(boardTrace(b)),...analyze(b,limits),...electricalAudit(b,inputs)};
  source.textContent=b.brief+' · revision '+b.revision+' · '+b.layers+' copper layers';
  for(const [name,lines] of Object.entries(groups)){
   const section=document.createElement('section'),heading=document.createElement('h2'),list=document.createElement('ul');
   section.className='review';heading.textContent=name;
   for(const line of lines){const item=document.createElement('li');item.textContent=line;list.append(item)}
   section.append(heading,list);results.append(section);
  }
  report={version:'5.1',inputs,brief:b.brief,revision:b.revision,reviewed:new Date().toISOString(),limits,groups};download.disabled=false;
 }catch(error){source.textContent='Unable to review saved layout · '+error.message}
}
const download=document.getElementById('download');
download.onclick=()=>{
 if(!report)return;
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 link.download='PCBS-placement-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
document.getElementById('limits').onsubmit=e=>{e.preventDefault();refresh()};
document.getElementById('limits').oninput=()=>{invalidate();document.getElementById('source').textContent='Inputs changed · refresh review.';document.getElementById('results').replaceChildren()};
document.getElementById('native').onclick=async()=>{
 refresh();if(!report)return;
 const upstream=localStorage.getItem('pcbs2-design-v1'),schematic=JSON.parse(upstream||'null');
 const ticket=generation,raw=localStorage.getItem('pcbs3-layout-v1');
 const status=document.getElementById('nativeStatus');
 status.textContent='KiCad is filling copper and checking connections…';
 try{
  const response=await fetch('/api/board',{method:'POST',headers:{'Content-Type':'application/json','X-PCBS':'board'},body:JSON.stringify({...JSON.parse(raw),fabrication:false,step4Review:true,parityFiles:schematic?.revision===JSON.parse(raw).revision?schematic.verifiedFiles:null}),signal:AbortSignal.timeout(95000)});
  if(!response.ok)throw Error('Use the PCBS launcher with KiCad 9 and check board inputs.');
  const data=await response.json();
  if(ticket!==generation||upstream!==localStorage.getItem('pcbs2-design-v1')||raw!==localStorage.getItem('pcbs3-layout-v1'))return;
  if(!data.planeReview)throw Error('Update the launcher to v4.1.');
  report.native=data;
  const held=boardTrace(JSON.parse(raw)).some(r=>r.issues.length)||!data.parity||data.parity.length||data.unconnected.length||data.violations.length||data.issues.length;
  report.layoutDisposition=held?'Layout review on hold':'Native and allocation checks clear; engineering review required';
  await flow.saveReview(JSON.parse(raw),report);
  status.textContent='Native check complete · '+data.unconnected.length+' unconnected items · '+data.violations.length+' DRC findings · '+data.issues.length+' board input findings';
  const plane=data.planeReview;
  document.getElementById('planeResults').textContent=[
   report.layoutDisposition,'Schematic parity · '+(data.parity?data.parity.length+' findings':'awaiting matched native schematic'),...(data.parity||[]).map(x=>x.description),
   ...Object.entries(plane.regions).map(([l,n])=>l+' · '+n+' filled ground regions'),
   ...plane.segments.map(s=>s.net+' '+s.start.join(',')+' → '+s.end.join(',')+' · '+s.reference+' · '+s.result),
   ...data.issues,...data.unconnected.map(x=>x.description),...data.violations.map(x=>x.description)
  ].join('\n');
 }catch(error){if(ticket===generation)status.textContent='Native check unavailable · '+error.message}
};
window.addEventListener('storage',e=>{if(['pcbs3-layout-v1','pcbs2-design-v1','pcbs1-v1'].includes(e.key)||!e.key)refresh()});
refresh();
