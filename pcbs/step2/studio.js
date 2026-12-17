'use strict';
const get=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let current,sequence=0,pending,frame;
const status=message=>get('status').textContent=message;

function pinReview(d){
 const parts=new Map(d.components.map(c=>[c.ref,c]));
 const counts=new Map();
 for(const pin of Object.values(d.nets).flat()) counts.set(pin,(counts.get(pin)||0)+1);
 return Object.entries(d.nets).flatMap(([net,pins])=>pins.map(pin=>{
   const c=parts.get(pin.split('.')[0]);
   const record=d.pinEvidence?.[pin];
   const linked=record && record.net===net && record.part===c.name && /^https:\/\//i.test(record.url);
   const checked=linked && record.confirmed;
   const original=c.reference||c;
   const reference=!c.packageChanged && !original.basis.startsWith('User-supplied') && !/\.P\d+_/.test(pin) && /^https:\/\//i.test(original.url);
   const state=counts.get(pin)>1?'Conflict':checked?'User checked':reference?'Candidate':'Open';
   return {net,pin,part:c.name,state,url:linked?record.url:reference?original.url:'',location:linked?record.location:reference?original.basis:''};
 }));
}

function pinTable(rows){
 const open=rows.filter(row=>row.state!=='User checked').length;
 const body=rows.map(row=>{
   const source=row.url?'<a href="'+esc(row.url)+'" target="_blank" rel="noopener">Pinout reference</a> '+esc(row.location):'Evidence needed';
   return '<tr><td>'+esc(row.net)+'</td><td>'+esc(row.pin)+'</td><td>'+esc(row.part)+'</td><td><strong>'+row.state+'</strong></td><td>'+source+'</td></tr>';
 }).join('');
 return '<h3>Pin verification · '+open+' of '+rows.length+' unresolved</h3><p>Candidate pins have reference material. User checks record a manual datasheet review. Conflicts indicate a pin assigned more than once.</p><div class="scroll"><table><tr><th>Net</th><th>Endpoint</th><th>Part / package</th><th>Status</th><th>Evidence</th></tr>'+body+'</table></div>';
}

function schematic(d){
 const lookup=new Map(d.pinReview.map(row=>[row.pin,row]));
 const groups=d.components.map(c=>({c,pins:Object.entries(d.nets).flatMap(([net,pins])=>pins.filter(p=>p.startsWith(c.ref+'.')).map(p=>[p.slice(c.ref.length+1),net]))}));
 let y=24,content='';
 for(let i=0;i<groups.length;i+=2){
 const pair=groups.slice(i,i+2);let height=0;
 pair.forEach(({c,pins},column)=>{const x=18+column*430,h=Math.max(80,52+pins.length*23);height=Math.max(height,h);
 content+='<g><title>'+esc(c.name+' · '+c.basis)+'</title><rect x="'+x+'" y="'+y+'" width="196" height="'+h+'" rx="3" fill="#f0f8f4" stroke="#336e62"/><text x="'+(x+9)+'" y="'+(y+18)+'" font-weight="bold">'+esc(c.ref)+'</text><text x="'+(x+9)+'" y="'+(y+37)+'" font-size="12">'+esc(c.name.slice(0,27))+'</text>';
 pins.forEach(([pin,net],j)=>{const py=y+55+23*j;const row=lookup.get(c.ref+'.'+pin);
 const color=row.state==='User checked'?'#126044':'#973d0c';
 const label='<text x="'+(x+8)+'" y="'+(py+4)+'" font-size="10" fill="'+color+'">'+row.state+'</text>';
 content+=row.url?'<a href="'+esc(row.url)+'" target="_blank">'+label+'</a>':label;
 content+='<text x="'+(x+188)+'" y="'+(py+4)+'" text-anchor="end" font-size="11"'+(pin.length>18?' textLength="112" lengthAdjust="spacingAndGlyphs"':'')+'>'+esc(pin)+'</text><path d="M'+(x+196)+' '+py+'h24" stroke="#296f5b"/><circle cx="'+(x+220)+'" cy="'+py+'" r="2" fill="#296f5b"/><text x="'+(x+226)+'" y="'+(py+4)+'" font-size="11">'+esc(net+(d.netClasses?.[net]?' · '+d.netClasses[net]:''))+'</text>'});content+='</g>'});y+=height+20;
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 875 '+y+'" font-family="Arial" role="img" aria-label="Pin and net schematic"><rect width="100%" height="100%" fill="white"/>'+content+'</svg>';
}
function table(head,rows){return '<div class="scroll"><table><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</table></div>'}
function render(){
 const d=current;engineeringSheets(d);if(!d.revision)newRevision(d);d.pinReview=pinReview(d);d.electrical=electricalReview(d);d.readiness=engineeringReview(d);get('result').innerHTML='<small>'+esc(d.mode.toUpperCase())+'</small><h2>'+esc(d.domain)+'</h2><p>'+esc(d.brief)+'</p><div class="tools"><button class="primary" id="toLayout">Open in Step 3</button><button id="reviewBundle">Download review package</button><button id="native">Single KiCad sheet</button><button id="cadProject">KiCad project ZIP</button><button id="printSheets">Print / save PDF</button><button id="report">Download review report</button><button id="svg">Download SVG</button><button id="json">Export design JSON</button><button id="bom">Download BOM</button></div>'+releaseWorkspace(d)+editPanel()+simulationPanel(d)+sourcePanel(d)+electricalPanel(d)+engineeringPanel(d)+releasePanel(d)+(d.sheets?reviewSteps(d):'')+reviewMarkup(d)+auditPanel(d)+pinTable(d.pinReview)+'<h3>Schematic sheet</h3><p>Matching net labels are electrically connected. Select a symbol’s tooltip for its origin.</p><div class="scroll">'+sheetView(d)+'</div><h3>Analysis record</h3><ol>'+d.log.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol><h3>Component selection</h3>'+table(['Ref','Part or block','Function','Selection basis'],d.components.map(c=>[c.ref,c.name,c.role,c.basis]))+'<details><summary>Netlist · '+Object.keys(d.nets).length+' nets</summary>'+table(['Net','Endpoints'],Object.entries(d.nets).map(([k,v])=>[k,v.join(' · ')]))+'</details><details><summary>Input block diagram and requirements</summary>'+table(['From','To','Connection'],d.architecture.edges.map(e=>[d.architecture.nodes[e.a].name,d.architecture.nodes[e.b].name,e.label]))+table(['Requirement','Input','Verification','Step 1 review note'],d.requirements.map(r=>[...r,d.reviewNotes?.[JSON.stringify(r)]||'Open']))+'</details><details><summary>Resolve a pin against a datasheet</summary><form id="resolvePin"><label>Endpoint<select id="oldPin">'+Object.values(d.nets).flat().map(p=>'<option>'+esc(p)+'</option>').join('')+'</select></label><label>Package pin<input id="newPin" required maxlength="16" pattern="[A-Za-z0-9_]+"></label><label>Exact part and package<input id="newPart" required maxlength="90"></label><label>Ordering code<input id="exactMpn" maxlength="100"></label><label>Package variant<input id="exactPackage" maxlength="100"></label><label>Datasheet revision<input id="exactRevision" maxlength="100"></label><label>Manufacturer datasheet URL<input id="pinURL" type="url" required></label><label>Datasheet page, table or section<input id="pinLocation" maxlength="120"></label><label><input type="checkbox" id="confirmPin"> I checked this pin and package against the cited section</label><button>Save pin mapping</button></form></details><h3>Review before layout</h3><ul>'+d.review.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul><h3>Evidence</h3>'+d.sources.map(s=>'<div class="row"><a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.name)+'</a><p>'+esc(s.reason)+'</p></div>').join('');
 bindEngineering(d);bindAllocations(d);
 get('toLayout').onclick=()=>{
   try{
     if(flow.prerequisite(3))return status('Synchronize with the current Step 1 architecture first.');
     sessionStorage.setItem('pcbs-layout-transfer',JSON.stringify(d));
     location.href='../step3/index.html#handoff';
   }catch{status('Export the design JSON and import it in Step 3.')}
 };
 bindReleaseWorkspace(d);
 bindCanvas(d);
 bindSimulation(d);
 bindSources(d);
 connectReview(d);
 connectWalkthrough(d);
 const selectPin=()=>{
   const endpoint=get('oldPin').value;
   const row=d.pinReview.find(item=>item.pin===endpoint);
   if(!row)return;
   get('newPart').value=row.part;
   get('newPin').value=/\.P\d+_/.test(endpoint)?'':endpoint.split('.')[1];
   get('pinURL').value=row.url;
   for(const [id,key] of [['exactMpn','mpn'],['exactPackage','package'],['exactRevision','documentRevision']])get(id).value=d.pinEvidence?.[endpoint]?.[key]||'';
   get('pinLocation').value=d.pinEvidence?.[endpoint]?.location||'';
   get('confirmPin').checked=false;
 };
 get('oldPin').onchange=selectPin;
 selectPin();
 get('resolvePin').onsubmit=e=>{
 e.preventDefault();const old=get('oldPin').value,ref=old.split('.')[0],pin=ref+'.'+get('newPin').value.trim(),url=get('pinURL').value.trim(),part=get('newPart').value.trim();
 if(!old||!part||!/^https:\/\//i.test(url)){status('Enter an endpoint, part and HTTPS evidence link.');return}
 if(pin!==old&&Object.values(d.nets).flat().includes(pin)){status('That physical pin already has a net. Review the existing connection.');return}
 const c=d.components.find(c=>c.ref===ref);
 const matches=d.pinReview.filter(row=>row.pin===old);
 if(matches.length!==1){status('Resolve the duplicate net assignment before mapping this pin.');return}
 const location=get('pinLocation').value.trim();
 const confirmed=get('confirmPin').checked;
 if(confirmed&&(!location||/\.P\d+_/.test(pin)||/candidate|MPN open/i.test(part))){
   status('Enter the exact part, package, physical pin and datasheet section to confirm.');return
 }
 if(confirmed&&comparePin(part,matches[0].net,pin).startsWith('Mismatch')){
   status('Pin conflicts with TI table 5-1. Check the package and pin.');return
 }
 delete d.levelChecks;
 newRevision(d);
 d.pinEvidence??={};
 c.reference??={url:c.url,basis:c.basis};
 if(c.name!==part){
   if(d.offers?.[ref]){
     (d.previousOffers??=[]).push({ref,part:c.name,offers:d.offers[ref]});
     delete d.offers[ref];
   }
   if(d.audit)delete d.audit[ref];
   c.packageChanged=true;
   for(const key of Object.keys(d.pinEvidence))if(key.startsWith(ref+'.'))delete d.pinEvidence[key];
   d.log.push(ref+' changed from '+c.name+' to '+part+'. Previous pin checks cleared.');
 }
 delete d.pinEvidence[old];
 d.pinEvidence[pin]={mpn:get('exactMpn').value.trim(),package:get('exactPackage').value.trim(),documentRevision:get('exactRevision').value.trim(),confirmed,net:matches[0].net,part,url,location,checkedAt:new Date().toISOString()};
 c.name=part;c.url=url;c.basis='User-supplied part and pin evidence. Review remaining pins individually.';
 for(const [key,pins] of Object.entries(d.nets))d.nets[key]=pins.map(p=>p===old?pin:p);
 d.sources.push({name:ref+' pin mapping',url,reason:old+' mapped to '+pin+' for '+part});
 d.log.push((confirmed?'User checked ':'User mapped ')+old+' to '+pin+' for '+part+' using '+url+' '+location);render();try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d))}catch{status('Storage unavailable. Export the design JSON to keep your changes.');return}status('Pin mapping recorded.');
 };
 get('report').onclick=()=>{
 const body=reviewDocument(d);
 const url=URL.createObjectURL(new Blob([body],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='pcbs2-engineering-review.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 };
 for(const [id,name,data,type] of [['svg','schematic.svg',()=>schematic(d),'image/svg+xml'],['json','pcbs2-design.json',()=>JSON.stringify(d,null,2),'application/json'],['bom','pcbs2-bom.csv',()=>bomCSV(d),'text/csv']])get(id).onclick=()=>{const u=URL.createObjectURL(new Blob([data()],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)};
}
async function build(packet,origin){
 const d=makeDesign(packet,origin);d.inputSnapshot=structuredClone(baseline(packet));if(origin==='Step 1 handoff'&&packet.blockDrawing)d.blockDrawing=packet.blockDrawing;const id=++sequence;current=d;get('brief').value=d.brief;render();status('Schematic and netlist generated.');const persist=()=>{try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d))}catch{}};persist();
 if(!get('live').checked)return;
 // A late lookup must not replace an active pin selection or an edited revision.
 let editing=false;
 const events=new AbortController();
 for(const event of ['input','pointerdown','keydown','toggle']){
  get('result').addEventListener(event,()=>{editing=true},{capture:true,signal:events.signal});
 }
 const plan=/\bMCP9808\b/i.test(packet.brief)?{query:'MCP9808 pcb',terms:['MCP9808'],context:'temperature sensor in the brief'}:researchPlan({...packet,pack:packet.pack||(/\bBMS\b|battery management/i.test(packet.brief)?{}:undefined),query:packet.domain+' board'});status('Checking live hardware evidence for '+plan.query+'…');
 try{const result=await githubJSON('search/repositories?q='+encodeURIComponent(plan.query)+'&per_page=6');const found=await Promise.allSettled(result.items.map(r=>hardwareRecord(r,plan)));if(id!==sequence)return;
 const sources=found.filter(r=>r.value).map(r=>r.value);for(const s of sources)if(!d.sources.some(v=>v.url===s.url))d.sources.push(s);
 d.log.push('GitHub search “'+plan.query+'” · '+new Date().toISOString()+' · '+sources.length+' metadata matches with a schematic or board file.'+(found.some(r=>r.status==='rejected')?' Some repository file lists were unavailable.':''));
 }catch{if(id!==sequence)return;d.log.push('Live repository lookup unavailable. Existing evidence retained.')}finally{events.abort()}
 if(current!==d)return;
 if(!editing)render();
 persist();
 status(editing?'Lookup complete. Finish editing and reload to view updated sources.':'Design review ready.');
}
function generate(){
 const brief=get('brief').value.trim();if(!brief){status('Enter a board idea.');return}
 sequence++;pending=brief;frame?.remove();frame=document.createElement('iframe');frame.hidden=true;frame.title='Step 1 architecture handoff';frame.src='../step1.html?architecture-service';frame.onload=()=>frame.contentWindow.postMessage({type:'pcbs2.analyze',brief},location.protocol==='file:'?'*':location.origin);document.body.append(frame);status('Requesting the input block diagram from Step 1…');
}
window.addEventListener('message',e=>{if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin||e.data?.type!=='pcbs1.architecture'||e.data.draft?.brief!==pending)return;frame.remove();frame=null;build(e.data.draft,'Idea prompt').catch(err=>status(err.message))});
get('sensorExample').onclick=()=>{get('brief').value='USB-powered Raspberry Pi Pico with TMP117 DRV, LED and pushbutton';generate()};
get('wearable').onclick=()=>{get('brief').value=wearablePrompt;generate()};
get('generate').onclick=generate;get('import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{frame?.remove();frame=null;await build(JSON.parse(await f.text()),'Step 1 JSON export')}catch(err){status(err.message)}};
async function start(){try{if(location.hash.startsWith('#draft=')||location.hash==='#handoff'){const raw=location.hash==='#handoff'?sessionStorage.getItem('pcbs1-step2-transfer'):decodeURIComponent(location.hash.slice(7));await acceptHandoff(JSON.parse(raw));return}
 const saved=localStorage.getItem('pcbs2-design-v1');if(saved){current=JSON.parse(saved);get('brief').value=current.brief;render();localStorage.setItem('pcbs2-design-v1',JSON.stringify(current));status('Restored the last Step 2 design.');return}}catch(err){status(err.message);if(location.hash)return}const one=readProject('pcbs1-v1');if(one)await acceptHandoff(one)}
start();

function reviewDocument(d){
 const copy=get('result').cloneNode(true);
 copy.querySelector('#editPanel').remove();
 copy.querySelector('#releaseWorkspace').outerHTML=releaseWorkspace(d);
 copy.querySelector('#sourcing').outerHTML=sourcePanel(d);
 copy.querySelector('.readiness').outerHTML=releasePanel(d);copy.querySelectorAll('button,form').forEach(n=>n.remove());copy.querySelectorAll('details').forEach(n=>{if(n.children.length===1)n.remove();else n.open=true});
 const body='<!doctype html><meta charset="utf-8"><title>pcbs2 engineering review</title><style>body{max-width:1050px;margin:2em auto;font:15px/1.5 system-ui}table{border-collapse:collapse;width:100%}td,th{padding:6px;border:1px solid #acbdb3;text-align:left}svg{max-width:100%}.row{margin:6px 0}.row b{display:block}tr{break-inside:avoid}.drawing{break-before:page}.drawing svg{width:100%;max-height:88vh}</style><p>pcbs2 v5.1 · '+new Date().toISOString()+'</p>'+copy.innerHTML;
 return body;
}
function bomCSV(d){
 return [['Ref','Part','Function','Selection basis','Source','Review','Retained %','Evidence','Library symbol','Candidate footprint','MPN','Supplier','Lifecycle','Stock','Quantity required','Unit price','Currency','Sourcing status','Quote UTC','Listing'],...d.components.map(c=>[c.ref,c.name,c.role,c.basis,c.url,d.audit?.[c.ref]?.state,d.audit?.[c.ref]?.retained,d.audit?.[c.ref]?.evidence,d.electrical.components[c.ref].usable?d.electrical.components[c.ref].model:'',d.electrical.components[c.ref].footprint,...bomSource(d,c)])].map(r=>r.map(x=>'"'+String(x??'').replace(/^[=+@-]/,m=>"'"+m).replace(/"/g,'""')+'"').join(',')).join('\r\n');
}
