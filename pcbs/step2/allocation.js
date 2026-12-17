'use strict';
function bindAllocations(d){
 const pane=document.createElement('details');pane.id='allocations';
 pane.innerHTML='<summary>Requirement allocation and verification</summary><pre style="white-space:pre-wrap"></pre><form><label>Requirement<select name="req"></select></label><label>Physical endpoint<select name="pin"></select></label><label>Package footprint override<input name="footprint" placeholder="Library:Footprint"></label><label>External evidence for non-electrical requirements<input name="external"></label><button>Link implementation</button></form><form id="corner"><h3>Linear regulator corner check</h3><label>Component<select name="ref"></select></label><label>Datasheet revision, page and operating conditions<input required name="source"></label></form><button type="button" id="nativeVerify">Run native schematic verification</button><output></output>';
 get('result').prepend(pane);
 pane.querySelector('pre').textContent=traceSummary(linkedFindings(d)).join('\n');
 const f=pane.querySelector('form');
 d.requirements.forEach((r,i)=>f.elements.req.add(new Option(r[0],i)));
 for(const [net,pins] of Object.entries(d.nets))for(const pin of pins)f.elements.pin.add(new Option(pin+' · '+net,pin));
 const save=()=>{newRevision(d);localStorage.setItem(projectKey,JSON.stringify(d));render();get('allocations').open=true};
 f.onsubmit=e=>{
  e.preventDefault();
  const key=reqKey(d.requirements[Number(f.elements.req.value)]);
  const pin=f.elements.pin.value,external=f.elements.external.value.trim();
  const evidence=d.pinEvidence?.[pin],ref=pin.split('.')[0],c=d.components.find(c=>c.ref===ref);
  const net=Object.keys(d.nets).find(n=>d.nets[n].includes(pin));
  if(!external&&(!c||!evidence?.mpn||!evidence.package||!evidence.documentRevision||!evidence.confirmed||!evidence.location||!evidence.url||evidence.part!==c.name||evidence.net!==net)){
   pane.querySelector('output').textContent='Confirm the exact part, package pin and datasheet section in Resolve a pin first.';return;
  }
  const links=((d.allocations??={})[key]??=[]);
  const footprint=f.elements.footprint.value.trim()||d.electrical?.components?.[c?.ref]?.footprint||'';
  const link=external?{external:true,record:external}:{pin,net,footprint,mpn:evidence.mpn,package:evidence.package,documentRevision:evidence.documentRevision,part:c.name,url:evidence.url,location:evidence.location};
  const prior=links.findIndex(l=>external?l.external&&l.record===external:!l.external&&l.pin===pin);
  if(prior<0)links.push(link);else links[prior]=link;
  save();
 };
 const corner=pane.querySelector('#corner');
 for(const c of d.components)corner.elements.ref.add(new Option(c.ref+' · '+c.name,c.ref));
 const fields={vmin:'Minimum input V',vmax:'Maximum input V',out:'Output V',dropout:'Worst-case dropout V',amps:'Maximum load A',theta:'Thermal resistance °C/W',ambient:'Maximum ambient °C',maxT:'Junction limit °C'};
 for(const [key,title] of Object.entries(fields)){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=title;input.type='number';input.step='any';input.required=true;input.name=key;label.append(input);corner.append(label);
 }
 const button=document.createElement('button');button.textContent='Save worst-case check';corner.append(button);
 for(const [ref,r] of Object.entries(d.corners||{})){
  const result=regulatorMargin(r.values);
  pane.querySelector('pre').textContent+='\n'+ref+' · '+result.headroom.toFixed(3)+' V headroom · '+result.temperature.toFixed(1)+' °C estimated junction · '+(result.pass?'within limits':'outside limits');
 }
 corner.onsubmit=e=>{e.preventDefault();const ref=corner.elements.ref.value;
  const values=Object.fromEntries(Object.keys(fields).map(k=>[k,corner.elements[k].valueAsNumber]));
  try{regulatorMargin(values)}catch(err){pane.querySelector('output').textContent=err.message;return}
  (d.corners??={})[ref]={part:d.components.find(c=>c.ref===ref).name,source:corner.elements.source.value,values};save();
 };
 pane.querySelector('#nativeVerify').onclick=async()=>{
  const revision=d.revision,output=pane.querySelector('output');output.textContent='Running KiCad…';
  try{
   const zip=fflate.unzipSync(cadArchive(d)),files={};
   for(const [name,bytes] of Object.entries(zip))if(/\.kicad_(sch|sym|pro)$|^sym-lib-table$/.test(name))files[name]=fflate.strFromU8(bytes);
   const response=await fetch('/api/schematic',{method:'POST',headers:{'X-PCBS':'board','Content-Type':'application/json'},body:JSON.stringify({design:d,files})});
   if(!response.ok)throw Error('Native verification unavailable. Check the launcher and source schematic.');
   const report=await response.json();
   if(current!==d||revision!==d.revision)return;
   const file=new File([JSON.stringify(report)],'native.erc.json');
   await get('cadFile').onchange({target:{files:[file]}});
   if(d.cad?.hash===report.sha256){d.verifiedFiles=files;localStorage.setItem(projectKey,JSON.stringify(d));render();get('allocations').open=true;get('allocations').querySelector('output').textContent='Native check complete · '+report.renamed.length+' renamed nets · '+d.cad.findings.length+' ERC findings'}
  }catch(error){output.textContent=error.message}
 };
}
