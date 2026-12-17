'use strict';
const bmsIntent=text=>/\bb\.?m\.?s\b|battery[- ]management(?: system)?/i.test(text);
const packQuestions=[
 ['chemistry','What cell chemistry will the pack use?','LiFePO4, Li-ion, or another chemistry'],
 ['series','How many cells are connected in series?','For example, 4S'],
 ['amps','What continuous discharge current must it support?','For example, 10 A continuous'],
 ['bus','How should the BMS communicate?','CAN, SMBus, UART, BLE, or none']
];
function packFacts(text){
 const facts={};
 const chemistry=text.match(/\b(lifepo4|lfp|li[- ]?ion|lithium[- ]ion|lipo|nimh|lead[- ]acid|nmc|lto)\b/i);
 const series=text.match(/\b([1-9]\d*)\s*(?:s(?=\b|\d+p)|cells? in series)/i);
 const amps=text.match(/\b(\d+(?:\.\d+)?)\s*(?:amps?|a)\s*(?:continuous|cont\b)/i)||text.match(/continuous(?: discharge)?(?: current)?\s*(?:of|:|=)?\s*(\d+(?:\.\d+)?)\s*(?:amps?|a)\b/i);
 const bus=text.match(/\b(SMBus|UART|RS-?485|BLE|Bluetooth|I2C|CAN FD)\b/i)||text.match(/\b(CAN)\b/)||text.match(/(?:with|over|via|using) (can)\b|\b(can) bus\b/i);
 if(chemistry)facts.chemistry=chemistry[1];if(series)facts.series=series[1];if(amps&&+amps[1]>0)facts.amps=amps[1];if(bus)facts.bus=bus[0].replace(/^(?:with|over|via|using) | bus$/ig,'').toUpperCase();if(/no (?:communications?|telemetry)|standalone/i.test(text))facts.bus='None';
 return facts;
}
function configurePack(draft,facts){
 draft.pack=facts;draft.query='battery management system hardware';
 const nodes=[
 ['Cell stack','ENERGY SOURCE',[facts.series?facts.series+'S':'Series count TBD',facts.chemistry||'Chemistry TBD'].join(' · ')],
 ['Pack disconnect','PROTECTION',facts.amps?'Assess switching and thermal limits at '+facts.amps+' A continuous.':'Set continuous and peak current requirements before choosing switching hardware.'],
 ['Charger / load','POWER PORT','Define separate charge and discharge limits and charger compatibility.'],
 ['Cell monitor','SENSING','Measure individual cell voltages, pack current and temperatures. Review open-wire detection.'],
 ['BMS controller','SUPERVISION','Supervise measurements, fault response and recovery. Evaluate balancing for multi-cell packs.'],
 [facts.bus==='None'?'Local status':facts.bus?facts.bus+' interface':'Status interface','REPORTING',facts.bus==='None'?'Local fault indication.':'Report pack state and faults. Confirm host protocol and isolation needs.']
 ];
 draft.nodes=nodes.map(([name,kind,detail])=>({name,kind,detail}));
 draft.edges=[[0,1,'Pack power',true],[1,2,'Protected port',true],[0,3,'Cell taps',false],[3,4,'Measurements',false],[4,1,'Trip control',false],[4,5,facts.bus==='None'?'Fault status':facts.bus||'Status',false]].map(([a,b,label,power])=>({a,b,label,power}));
 draft.parts=draft.nodes.map(n=>({role:n.name,selection:n.detail}));
 draft.review='Review overvoltage, undervoltage, short circuit and temperature faults against cell manufacturer limits. Define safe disconnect and recovery.';
 draft.requirements=draft.requirements.filter(r=>!r[0].startsWith('Pack design'));
 draft.requirements.push(['Pack design inputs',draft.nodes[0].detail+' · Continuous discharge '+(facts.amps?facts.amps+' A':'TBD')+' · Communications '+(facts.bus||'TBD'),'Verify against the selected cell and pack specifications.'],['Pack design protection',draft.review,'Review fault response and verify thresholds under controlled test conditions.']);
 draft.budget=draft.nodes.slice(3).map(n=>draft.budget.find(r=>r.name===n.name)||{name:n.name,v:'',typ:'',peak:''});
}
function packPanel(){
 const next=packQuestions.find(([k])=>!state.pack[k]);
 return '<div class="details"><h3>Battery management system</h3><p>'+safe(packQuestions.map(([k])=>state.pack[k]&&(k==='series'?state.pack[k]+'S':k==='amps'?state.pack[k]+' A':state.pack[k])).filter(Boolean).join(' · '))+'</p>'+(next?'<form id="packForm"><label for="packAnswer">'+next[1]+'</label><input id="packAnswer" maxlength="80" placeholder="'+next[2]+'" required> <button>Update design</button><p id="packMessage" role="status"></p></form>':'<p>Pack inputs recorded. Review the protection requirements and operating limits.</p>')+'</div>';
}
function answerPack(event){
 event.preventDefault();const input=el('packAnswer'),text=input.value.trim(),key=packQuestions.find(([k])=>!state.pack[k])[0],facts=packFacts(text);
 if(!facts[key]){
 if(key==='series'&&/^[1-9]\d*$/.test(text))facts.series=text;
 if(key==='amps'&&/^\d+(?:\.\d+)?\s*(?:a|amps?)?$/i.test(text)&&parseFloat(text)>0)facts.amps=String(parseFloat(text));
 if(key==='bus'&&/^(?:none|can)$/i.test(text))facts.bus=text.toLowerCase()==='none'?'None':'CAN';
 if((key==='chemistry'||key==='bus')&&text&&!Object.keys(facts).length)facts[key]=text;
 }
 if(!facts[key]){el('packMessage').textContent='Please enter '+packQuestions.find(q=>q[0]===key)[2]+'.';return}
 input.blur();checkpoint('Before updating pack inputs');const old=state.edited?structuredClone(state):null;configurePack(state,{...state.pack,...facts});if(old){const oldStatus=old.nodes[5].name,newStatus=state.nodes[5].name;state.nodes.push(...old.nodes.slice(6));state.parts.push(...old.parts.slice(6));state.edges=old.edges.map(edge=>edge.a===4&&edge.b===5&&edge.label===(old.pack.bus==='None'?'Fault status':old.pack.bus||'Status')?{...edge,label:state.pack.bus==='None'?'Fault status':state.pack.bus||'Status'}:edge);state.budget=old.budget.map(r=>r.name===oldStatus?{...r,name:newStatus}:r);if(state.railReview)state.railReview.loads=state.railReview.loads.map(n=>n===oldStatus?newStatus:n)};save();render();el('packAnswer')?.focus();
}
function packDiagram(){
 const points=[[22,43],[303,43],[584,43],[22,209],[303,209],[584,209]];
 const links=state.edges.map(e=>{const [x,y]=points[e.a],[u,v]=points[e.b],vertical=x===u;let x1=vertical?x+89:x+178,y1=vertical?(y<v?y+62:y):y+31,x2=vertical?u+89:u,y2=vertical?(y<v?v:v+62):v+31;
 return '<path d="M'+x1+' '+y1+' L'+x2+' '+y2+'" fill="none" stroke="'+(e.power?'#ae833e':'#507f79')+'" '+(e.power?'stroke-dasharray="5 4"':'')+' marker-end="url(#tip)"/><text x="'+((x1+x2)/2+(vertical?8:0))+'" y="'+((y1+y2)/2-6)+'" text-anchor="'+(vertical?'start':'middle')+'" font-size="11">'+safe(e.label)+'</text>'}).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 790 312" font-family="Segoe UI,Arial" aria-label="Battery management system concept"><defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8" fill="#507f79"/></marker></defs>'+links+state.nodes.map((n,i)=>{const [x,y]=points[i];return '<g tabindex="0" role="button" aria-label="'+safe(n.name)+'" data-node="'+i+'"><rect x="'+x+'" y="'+y+'" width="178" height="62" rx="7" fill="'+(i<3?'#fff6e4':'#d9f1e8')+'" stroke="#548077" stroke-width="'+(i===selected?3:1)+'"/><text x="'+(x+10)+'" y="'+(y+20)+'" font-size="11">'+n.kind+'</text><text x="'+(x+10)+'" y="'+(y+44)+'" font-size="16">'+safe(n.name)+'</text></g>'}).join('')+'</svg>';
}
