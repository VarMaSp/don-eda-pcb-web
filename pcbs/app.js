'use strict';
const el=id=>document.getElementById(id);
const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Each profile seeds architecture choices and a domain-specific verification question.
const profiles={
'Medical & healthcare':['Optical sensor','Low-power MCU','Status display','Review patient contact, leakage paths and essential performance with a safety engineer.','pulse oximeter'],
'Motherboards & mainboards':['System clock','Application CPU','DDR memory','Check memory topology, rail sequence, reset timing and available PCIe lanes.','mainboard'],
'Embedded computing':['Digital input','Embedded MCU','Host interface','Budget peripheral pins, boot storage, clocks and debug access.','microcontroller board'],
'Security':['Access reader','Secure MCU','Secure element','Review provisioning, key storage, debug access and recovery.','secure element board'],
'Home IoT':['Room sensor','Wireless MCU','Radio module','Check antenna clearance, connection intervals and offline operation.','home sensor pcb'],
'Consumer electronics':['User controls','Application MCU','User interface','Confirm enclosure fit, ESD exposure, production volume and BOM ceiling.','consumer electronics pcb'],
'Automotive':['Vehicle input','Control MCU','CAN transceiver','Define transient envelope, operating state and safe response to lost bus traffic.','CAN board'],
'Industrial equipment':['Field input','Control MCU','RS-485 interface','Determine cable length, ground potential differences and isolation boundaries.','RS485 board'],
'Telecommunications':['Network port','Network processor','Network PHY','Budget channel loss, clock jitter, throughput and reset sequencing.','ethernet board'],
'Aerospace & defense':['Health sensor','Telemetry MCU','Telemetry link','Define equipment health monitoring, vibration envelope and assurance objectives.','telemetry sensor board'],
'Maritime':['Marine sensor','Monitoring MCU','Marine bus','Review salt exposure, condensation, connector sealing and grounding.','marine sensor board'],
'Renewable energy':['Voltage monitor','Energy controller','Power telemetry','Define the isolation boundary, input extremes and thermal derating.','solar monitor pcb'],
'Lighting':['Dimming input','Lighting MCU','LED driver','Confirm LED string voltage, constant-current range, flicker and heat removal.','LED driver pcb']
};
const examples=[['Wearable health monitor','Medical & healthcare',el('idea').value+' Evaluate a 7-day target with illustrative battery inputs: 400 mAh usable, 20 mA active, 1 mA sleep, and 10% active.'],['Industrial sensor gateway','Industrial equipment','Build a 24 V DIN-rail temperature gateway with RS-485 and Ethernet in a 90 x 60 mm enclosure.'],['Solar energy monitor','Renewable energy','Monitor a solar panel with voltage and current sensors, log to SD and transmit readings over Wi-Fi.']];
el('domain').innerHTML='<option value=auto>Detect from idea</option>'+Object.keys(profiles).map(v=>'<option>'+safe(v)+'</option>').join('');
let state,tab='Diagram',selected=0,revision=0;
const tabs=['Diagram','Requirements','Power','Parts & risks','Sources','Handoff','Edit diagram','Revisions'];
const row=(title,body)=>'<div class="row"><b>'+safe(title)+'</b>'+safe(body)+'</div>';
function analyze(brief,domain){
const [input,core,output,review,query]=profiles[domain], has=re=>re.test(brief);
let nodes=[],edges=[];
function node(name,kind,detail){nodes.push({name,kind,detail});return nodes.length-1}
function edge(a,b,label,power=false){edges.push({a,b,label,power})}
const battery=has(/battery|li-ion|lipo/i),vin=brief.match(/(\d+(?:\.\d+)?)\s*v(?:olt)?s?\b/i);
const source=node(battery?'Battery pack':vin?vin[1]+' V input':'Input supply','POWER INPUT',battery?'Select chemistry, discharge cutoff and capacity against the operating duty cycle.':'Confirm minimum, nominal and maximum supply voltage at the connector.');
const rail=node('Power management','REGULATION','Select protection and conversion after confirming the input range, peak loads and voltage headroom.');
edge(source,rail,'DC input',true);
const sensor=node(has(/\becg\b|electrocardiogra/i)?'ECG electrode AFE':has(/earbuds?|earphones?/i)?'Wireless audio receiver':has(/max30102|spo2|heart rate|oximet/i)?'Optical AFE':has(/\bTMP117\b/i)?'TMP117':has(/temperature|thermostat/i)?'Temperature sensor':has(/current sensor|voltage and current/i)?'Voltage / current AFE':input,'INPUT','Confirm range, bandwidth, precision, sampling interval and calibration.');
if(nodes[sensor].name==='ECG electrode AFE')nodes[sensor].detail='Define electrode configuration, acquisition bandwidth, noise target and patient-contact protection for the intended use.';
const cpu=node(core,'PROCESSING','Budget compute time, RAM, flash, pins, clocks and boot or reset behavior.');
edge(rail,cpu,'Vcore · TBD',true);edge(rail,sensor,'VDD · TBD',true);
edge(sensor,cpu,has(/tmp117|spo2|temperature|i2c/i)?'I²C candidate':domain.startsWith('Mother')?'Clock':'Signal · TBD');
let outs=[];
function out(name,kind,bus,detail){if(outs.some(i=>nodes[i].name===name))return;const i=node(name,kind,detail);outs.push(i);edge(cpu,i,bus);edge(rail,i,'VDD · TBD',true)}
if(has(/earbuds?|earphones?/i))out('Audio codec / amp','AUDIO OUTPUT','Audio data','Confirm supported audio transport, transducer impedance, output level and listening-time target.');
if(has(/thermostat/i))out('HVAC control output','CONTROL','Control signal','Identify the controlled equipment, switching interface and isolation boundary.');
if(has(/oled|display|screen/i))out(has(/oled/i)?'OLED display':'Display','USER INTERFACE','Display bus','Confirm pixel count, refresh rate, bus and peak display current.');
if(has(/bluetooth|\bble\b/i))out('Bluetooth LE','CONNECTIVITY','Host / radio','Compare integrated radio and module options. Check antenna placement and transmit peaks.');
if(has(/wi-?fi/i))out('Wi-Fi module','CONNECTIVITY','Host bus','Check transmit peaks, antenna keep-out and host throughput.');
if(has(/ethernet/i))out('Ethernet PHY','CONNECTIVITY','MAC / PHY','Select link speed and verify clock, isolation and connector requirements.');
if(has(/rs-?485/i))out('RS-485 interface','FIELD BUS','UART','Verify bus termination, common-mode range and ESD exposure.');
if(has(/\bSD\b|log to|flash storage/i))out('Data storage','STORAGE','Storage bus','Size retention and write endurance. Review power loss during writes.');
if(!outs.length)out(output,'OUTPUT',output.includes('DDR')?'DDR':'Interface · TBD','Verify electrical compatibility, timing, load and failure behavior.');
const requirements=[['Functional intent',brief,'Demonstrate each stated input, operating mode and output.'],['Electrical envelope',vin?vin[0]+' stated in brief. Confirm its role and tolerance.':'Input voltage range and transients to be specified.','Sweep the declared supply range at peak load.'],['Mechanical envelope',(brief.match(/\d+\s*[x×]\s*\d+\s*mm/i)||['Board dimensions TBD'])[0]+'. Confirm height, mounts and connector positions.','Compare enclosure CAD and assembled board envelopes.'],['Timing and interfaces',(brief.match(/\d+(?:\.\d+)?\s*(?:[kMG]?Hz|ms|Mbps)\b/gi)||['Timing targets TBD']).join(', '),'Measure bus utilization, end-to-end latency and worst-case margins.'],['Environment and compliance',review,'Record markets, intended use and applicable standards with the reviewer.'],['Production and test','Cost target, build volume, service life and programming method TBD.','Review sourcing and demonstrate bring-up on a prototype.']];
return {brief,domain,nodes,edges,requirements,review,query,parts:nodes.map(n=>({role:n.name,selection:n.detail})),budget:[sensor,cpu,...outs].map(i=>({name:nodes[i].name,v:'',typ:'',peak:''})),sources:[],research:'Live research has not run for this draft.'}}
function svg(){if(state.edited)return graphSvg();if(state.pack)return packDiagram();
const n=state.nodes, outs=n.slice(4),h=Math.max(340,outs.length*94+90),mid=h/2+30,w=800;
const coords=[[28,28],[282,28],[28,mid],[282,mid],...outs.map((_,i)=>[552,70+i*94])];
const palette={'POWER INPUT':['#fff6e4','#a7752d'],'REGULATION':['#fff6e4','#a7752d'],'PROCESSING':['#d9f1e8','#177662'],'INPUT':['#e6eefc','#456ca0']};
let paths='',labels='';
state.edges.forEach(({a,b,label,power})=>{let [x,y]=coords[a],[u,v]=coords[b],path,lx,ly;
if(a===0||a===2){path='M'+(x+179)+' '+(y+32)+' H'+u;lx=(x+179+u)/2;ly=y+23}
else if(power&&b===3){path='M'+(x+88)+' '+(y+64)+' V'+v;lx=x+130;ly=(y+64+v)/2}
else if(power&&b===2&&label.startsWith('LED')){path='M'+x+' '+(y+57)+' H252 V'+(v-51)+' H'+(u+43)+' V'+v;lx=145;ly=v-58} else if(power&&b===2){path='M'+x+' '+(y+49)+' H240 V'+(v-24)+' H'+(u+89)+' V'+v;lx=164;ly=v-32}
else if(power){path='M'+(x+179)+' '+(y+16)+' H761 V'+(v+16)+' H'+(u+179);lx=0}
else{path='M'+(x+179)+' '+(y+32)+' H493 V'+(v+32)+' H'+u;lx=515;ly=v+22}
paths+='<path d="'+path+'" fill="none" stroke="'+(power?'#ae833e':'#507f79')+'" stroke-width="1.7" '+(power?'stroke-dasharray="5 4"':'')+' marker-end="url(#'+(power?'p':'s')+')"/>';if(lx)labels+='<text x="'+lx+'" y="'+ly+'" text-anchor="middle" font-size="10" fill="#415a55">'+safe(label)+'</text>'});
return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Proposed system block diagram" viewBox="0 0 '+w+' '+h+'" font-family="Segoe UI, Arial, sans-serif"><defs>'+[['p','#ae833e'],['s','#507f79']].map(([id,c])=>'<marker id="'+id+'" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L8 4 L0 8" fill="'+c+'"/></marker>').join('')+'</defs>'+paths+labels+n.map((node,i)=>{let [x,y]=coords[i],[bg,fg]=palette[node.kind]||['#f2ebfa','#826298'];return '<g role="button" tabindex="0" aria-label="'+safe(node.name)+'" data-node="'+i+'"><rect x="'+x+'" y="'+y+'" width="179" height="64" rx="7" fill="'+bg+'" stroke="'+fg+'" stroke-width="'+(selected===i?2.5:1)+'"/><text x="'+(x+12)+'" y="'+(y+22)+'" font-family="monospace" font-size="10" letter-spacing="1" fill="'+fg+'">'+node.kind+'</text><text x="'+(x+12)+'" y="'+(y+46)+'" font-size="16" font-weight="600" fill="#203b39">'+safe(node.name)+'</text></g>'}).join('')+'</svg>'}
function save(){try{localStorage.setItem('pcbs1-v1',JSON.stringify(state))}catch{}}
function download(name,body,type){let url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function total(){const valid=x=>x!==''&&Number.isFinite(+x)&&+x>=0;return ['typ','peak'].map(key=>state.budget.every(r=>valid(r.v)&&+r.v>0&&valid(r[key]))?state.budget.reduce((sum,r)=>sum+r.v*r[key],0).toFixed(1)+' mW':'Awaiting estimates').join(' / ')}
function render(){
 const approvals=document.querySelector('#approvalForm select');
 if(approvals&&state)approvals.replaceChildren(...state.requirements.map((r,i)=>new Option((state.approvals?.[reqKey(r)]?.id||'Draft')+' · '+r[0],i)));

const pendingPackInput=typeof document.activeElement!=='undefined' && document.activeElement?.id==='packAnswer'?{value:document.activeElement.value,start:document.activeElement.selectionStart}:null;
const titles=['System block diagram','Requirements register','Rail load budget','Parts and risk review','Research sources','Design handoff','Architecture editor','Revision comparison'];
el('tabs').innerHTML=tabs.map(t=>'<button class="'+(t===tab?'active':'')+'">'+t+'</button>').join('');
el('heading').textContent=titles[tabs.indexOf(tab)];el('eyebrow').textContent=state.domain.toUpperCase();el('svgDownload').hidden=tab!=='Diagram';
let html='';
if(tab==='Diagram'){let n=state.nodes[selected];html='<div class="canvas">'+svg()+'</div><div class="legend"><span><i></i>Signal / data</span><span><i class="p"></i>Power distribution</span></div><div class="details"><h3>'+safe(n.name)+'</h3><p>'+safe(n.detail)+'</p>'+connectionReview(selected)+'</div><div class="foot">'+state.nodes.length+' subsystems &nbsp; · &nbsp; '+state.edges.length+' connections &nbsp; · &nbsp; Proposed architecture</div>'}
if(tab==='Requirements')html=state.requirements.map(([k,v,test],i)=>'<div class="row"><small>REQ-'+String(i+1).padStart(2,'0')+'</small><b>'+safe(k)+'</b>'+safe(v)+'<p>Verification — '+safe(test)+'</p></div>').join('');
if(tab==='Power')html='<p>Enter datasheet rail voltages and load currents. Totals assume simultaneous loads and exclude conversion losses.</p>'+state.budget.map((r,i)=>'<div class="row"><b>'+safe(r.name)+'</b>'+[['v','Rail (V)'],['typ','Typical (mA)'],['peak','Peak (mA)']].map(([k,l])=>'<label style="display:inline-block;margin-right:12px">'+l+' <input type="number" min="0" step="any" '+(r.sensorRail&&k==='v'?'readonly':'')+' data-index="'+i+'" data-key="'+k+'" value="'+safe(r[k])+'"></label>').join('')+'</div>').join('')+'<b>Typical / peak load power</b><p id="total">'+total()+'</p>';
if(tab==='Parts & risks')html='<p>Candidate component roles. Confirm MPN, package, footprint, stock, lifecycle and price before selection.</p>'+state.parts.map(p=>row(p.role,p.selection)).join('')+'<h3>Risk register</h3>'+designRisks().map((r,i)=>row('Risk '+(i+1),r)).join('');
if(tab==='Sources')html='<p>'+safe(state.research)+'</p>'+state.sources.map(s=>'<div class="row"><small>'+safe(s.category||'Legacy research lead')+'</small><a target="_blank" rel="noopener" href="'+safe(s.url)+'">'+safe(s.name)+'</a><p>'+safe(s.description)+'</p><p>'+safe(s.reason||'Earlier lookup; regenerate to verify relevance.')+'</p></div>').join('')+row('Design basis','Architecture candidates use the supplied Step 1 knowledge guides and the project brief. Repository matches are research leads. Validate parts and interfaces against manufacturer datasheets.');
if(tab==='Edit diagram')html=editorPanel();if(tab==='Revisions')html=revisionsPanel();if(tab==='Handoff')html=reviewMarkup(state)+handoffPanel();if(tab==='Power')html+=railPanel();if(state.pack&&tab==='Diagram')html=packPanel()+html;if(state.reviewEstimates&&tab==='Power')html='<p><strong>Review carried-forward estimates.</strong> Matching loads retained their previous values after the brief changed.</p>'+html;if(tab==='Diagram'&&state.domainChoice==='auto'&&state.domain==='Embedded computing'&&!state.pack&&!/embedded|microcontroller|stm32|esp32|rp2040/i.test(state.brief))html='<div class="details"><strong>General embedded draft</strong><p>Which application domain fits this board? Choose it in the project brief and generate again to refine these blocks.</p></div>'+html;const reference=sensorEvidence(state.nodes);if(tab==='Parts & risks'||(tab==='Diagram'&&selected===2))html+=opticalControl();if(reference&&(tab==='Sources'||tab==='Parts & risks'||(tab==='Diagram'&&selected===2)))html+=evidenceCard(reference);if(isBattery()&&tab==='Diagram'&&selected===0)html+=energySummary(state.energy??readEnergy(state.brief));if(isBattery()&&tab==='Power')html+=energyPanel();if(isBattery()&&tab==='Requirements')html+=energySummary(state.energy??readEnergy(state.brief));el('view').innerHTML=tab==='Diagram'?html:'<div class="rows">'+html+'</div>';if(state.pack&&tab==='Diagram'&&el('packForm')){el('packForm').onsubmit=answerPack;if(pendingPackInput){const field=el('packAnswer');field.value=pendingPackInput.value;field.focus();field.setSelectionRange(pendingPackInput.start,pendingPackInput.start)}}}
function generate(lookup){let brief=el('idea').value.trim();if(!brief){el('status').textContent='Enter a board idea to generate an architecture.';el('idea').focus();return}revision++;if(state)checkpoint('Before generating '+state.brief.slice(0,40));const previous=state;const chosen=el('domain').value;state=analyze(brief,chosen==='auto'?inferDomain(brief):chosen);state.domainChoice=chosen;state.energy=readEnergy(brief);const normalized=text=>text.trim().toLowerCase().replace(/[.!?,]+$/,'').replace(/\s+/g,' ');const same=previous?.domain===state.domain && normalized(previous.brief)===normalized(brief);if(bmsIntent(brief))configurePack(state,same&&previous.pack?previous.pack:packFacts(brief));applyOpticalChoice(state,same?Boolean(previous.opticalPart):/\bMAX30102\b/i.test(brief));state.history=previous?.history||[];if(same&&previous.edited){state=previous}if(same){state.reviewNotes=previous.reviewNotes;state.railReview=previous.railReview;state.reviewEstimates=previous.reviewEstimates;state.opticalBudgets=previous.opticalBudgets;state.budget=previous.budget;state.energy={...state.energy,...previous.energy}}if(!same&&previous?.domain===state.domain&&previous.nodes[2].name===state.nodes[2].name&&previous.nodes[3].name===state.nodes[3].name){for(const load of state.budget){const old=previous.budget.find(r=>r.name===load.name);if(old&&[old.v,old.typ,old.peak].some(v=>v!=='')){Object.assign(load,{v:old.v,typ:old.typ,peak:old.peak});state.reviewEstimates=true}}}selected=3;tab='Diagram';el('status').textContent='Draft generated from your project brief.';save();render();if(lookup&&el('live').checked)research(revision).then(enrichParts.bind(null,revision))}
el('run').onclick=()=>generate(true);el('idea').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();generate(true)}};el('tabs').onclick=e=>{if(e.target.tagName==='BUTTON'){tab=e.target.textContent;render()}};
el('examples').innerHTML=examples.map((e,i)=>'<button data-i="'+i+'">'+e[0]+'</button>').join('');
el('examples').onclick=e=>{if(!e.target.matches('button'))return;let [,d,b]=examples[e.target.dataset.i];el('domain').value=d;el('idea').value=b;generate(true)};
function pick(e){if(editActions(e))return;if(e.target.closest('#report')){download('pcbs1-step-1-report.html',buildReport(),'text/html;charset=utf-8');return}if(e.target.closest('[data-optical]')){checkpoint('Before optical sensor change');applyOpticalChoice(state,!state.opticalPart);save();render();return}let g=e.target.closest('[data-node]');if(g){selected=+g.dataset.node;render()}}
el('view').onclick=pick;el('view').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){if(e.target.closest('[data-node]')){e.preventDefault();pick(e)}}};
el('view').oninput=e=>{const t=e.target;if(t.dataset.review!==undefined){state.reviewNotes??={};state.reviewNotes[JSON.stringify(state.requirements[Number(t.dataset.review)])]=t.value;el('reviewCount').textContent=state.requirements.filter(r=>reviewEntry(r).trim()).length+' of '+state.requirements.length+' requirements have review notes.';save();return}if(t.dataset.capacity||t.dataset.railLoad!==undefined){updateRail(t);return}if(t.dataset.energy){state.energy??=readEnergy(state.brief);state.energy[t.dataset.energy]=t.value;el('energyResult').innerHTML=energySummary(state.energy);save()}if(t.dataset.key){state.budget[t.dataset.index][t.dataset.key]=t.value;el('total').textContent=total();el('railResult').innerHTML=railSummary();save()}};
el('svgDownload').onclick=()=>download('system-architecture.svg',svg(),'image/svg+xml');
el('export').onclick=()=>download('step-1-design.json',JSON.stringify({...state,release:el('releaseName').textContent,readiness:engineeringReview(state),interfaceChecks:state.edges.map(edge=>inspectLink(state,edge)),manufacturerReference:sensorEvidence(state.nodes),loadPower:total(),railCapacityResult:assessRail(state.budget,state.railReview),batteryReview:isBattery()?energyReview(state.energy??readEnergy(state.brief)):null,diagram:svg()},null,2),'application/json');
try{const saved=JSON.parse(localStorage.getItem('pcbs1-v1') ?? localStorage.getItem('signalplan-v1'));if(saved&&profiles[saved.domain]&&saved.nodes.length){state=saved;el('idea').value=state.brief;el('domain').value=state.domainChoice||state.domain;selected=3;save();render()}}catch{}
if(!state&&!new URLSearchParams(location.search).has('architecture-service'))generate(false);

const libraryCandidates=[
 [/OLED display/,'adafruit/Adafruit_SSD1306','SSD1306'],
 [/Optical AFE|MAX30102/,'sparkfun/SparkFun_MAX3010x_Sensor_Library','MAX3010x family'],
 [/Temperature sensor/,'adafruit/Adafruit_TMP117','TMP117'],
 [/Data storage/,'greiman/SdFat','SD card interface']
];
async function enrichParts(id){
const draft=state;
await Promise.all(libraryCandidates.map(async ([match,repo,part])=>{
const index=draft.nodes.findIndex(n=>match.test(n.name));if(index<0)return;
try{const res=await fetch('https://api.github.com/repos/'+repo+'/contents/library.properties',{signal:AbortSignal.timeout(9000)});if(!res.ok)return;
const data=await res.json(),meta=atob(data.content),summary=meta.match(/^sentence=(.+)$/m)?.[1];if(!summary||id!==revision)return;
const evidence='Live driver metadata for '+part+' — '+summary.trim()+'. Confirm the exact device, supply, pinout and package in its datasheet.';
draft.parts[index].selection+=' '+evidence;draft.nodes[index].detail+=' '+evidence;
draft.sources.push({category:'Driver library',reason:'Driver metadata matched the '+draft.nodes[index].name+' block through the '+part+' candidate.',name:part+' · driver metadata',url:'https://github.com/'+repo+'/blob/'+data.sha+'/library.properties',description:evidence});
draft.sources.at(-1).url=data.html_url.startsWith('https://github.com/')?data.html_url:'https://github.com/'+repo;
}catch{} }));
if(id===revision){el('status').textContent='Architecture ready. '+state.sources.length+' live research records. Open Sources for lookup details.';save();render()}}

el('view').onchange=e=>{
 if(e.target.id==='compare'){compareIndex=Number(e.target.value);render()}
 if(e.target.id==='edgeIndex'){const edge=state.edges[Number(e.target.value)];el('fromNode').value=edge?.a??0;el('toNode').value=edge?.b??0;el('edgeLabel').value=edge?.label||'';el('isPower').checked=Boolean(edge?.power);for(const k of ['vdd','high','low'])el(k).value=edge?.pinLevels?.[k]||''}
};
document.getElementById('approvalForm').onsubmit=e=>{
 e.preventDefault();if(!state)return;
 const f=e.target,v=Object.fromEntries(new FormData(f));
 const index=v.title.trim()?state.requirements.length:Number(v.index);
 const original=state.requirements[index],row=[v.title.trim()||original?.[0],v.limit.trim(),v.method.trim()];
 if(!row.every(Boolean)||!v.source.trim()||!v.owner.trim())return;
 const old=state.approvals?.[reqKey(original)];
 state.approvals??={};
 if(old)(state.approvalHistory??=[]).push({row:original,approval:old});
 if(original)delete state.approvals[reqKey(original)];
 state.requirements[index]=row;
 state.approvals[reqKey(row)]={id:old?.id||'REQ-'+crypto.randomUUID(),kind:v.kind,source:v.source.trim(),owner:v.owner.trim(),limit:row[1],date:new Date().toISOString()};
 save();render();f.querySelector('output').textContent='Approved '+row[0];
};
