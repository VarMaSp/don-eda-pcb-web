'use strict';
const sheetTMP='https://www.ti.com/lit/ds/symlink/tmp117.pdf';
const sheetMAX='https://www.analog.com/media/en/technical-documentation/data-sheets/MAX30102.pdf';
function inspectLink(d,e){
 const names=[d.nodes[e.a].name,d.nodes[e.b].name], part=names.find(n=>/^(TMP117|MAX30102)$/i.test(n))?.toUpperCase();
 if(!part)return {result:'Unverified',detail:'Endpoint datasheet evidence needed.'};
 const tmp=part==='TMP117',url=tmp?sheetTMP:sheetMAX;
 const answer=(result,detail,page)=>({result,detail,source:url+'#page='+page,part,page});
 if(e.power){
 if(names[1].toUpperCase()!==part)return answer('Unverified','Confirm which endpoint receives supply power.',tmp?5:2);
 const limits=tmp?[1.8,5.5]:/LED/i.test(e.label)?[3.1,5]:/core|VDD\b/i.test(e.label)?[1.7,2]:null;
 const nominal=e.label.match(/(\d+(?:\.\d+)?)\s*V\b/i)?.[1];
 if(!limits||!nominal)return answer('Unverified','Identify the supply pin and label its nominal voltage, e.g. Core 1.8 V.',tmp?5:2);
 const v=Number(nominal);
 if(tmp&&v>=1.7&&v<1.8)return answer('Conditional','1.7–1.8 V requires checking the reduced operating temperature range (up to 70 °C).',5);
 return answer(v>=limits[0]&&v<=limits[1]?'Nominal in range':'Voltage conflict',part+' supply range '+limits.join('–')+' V. Check tolerance and temperature at the pin.',tmp?5:2);
 }
 if(!/i[²2]c|smbus/i.test(e.label))return answer(/spi|uart|usb|ethernet|can\b/i.test(e.label)?'Protocol conflict':'Unverified',part+' uses a two-wire I²C-compatible host interface.',1);
 const rate=e.label.match(/(\d+(?:\.\d+)?)\s*(MHz|kHz|Hz)\b/i);
 const khz=rate&&Number(rate[1])*({mhz:1000,khz:1,hz:0.001}[rate[2].toLowerCase()]);
 const maximum=400;
 if(tmp&&khz>400)return answer('Check bus mode','Above the published fast-mode timing range. Confirm support for the requested rate at both endpoints.',7);
 return answer(khz>maximum?'Clock conflict':'Protocol supported',part+' supports I²C. '+(rate?'Entered '+khz+' kHz. ':'Enter bus speed in the connection label. ')+'Verify host levels, pull-ups, and bus capacitance.',tmp?7:5);
}
function checksPanel(){
 return state.edges.map(e=>{const c=inspectLink(state,e);return '<div class="row"><b>'+safe(state.nodes[e.a].name+' → '+state.nodes[e.b].name+' · '+e.label)+'</b>'+safe(c.result+' — '+c.detail)+(c.source?' <a target="_blank" rel="noopener" href="'+c.source+'">'+c.part+' datasheet, p. '+c.page+'</a>':'')+pinCheck(e,state)+'</div>'}).join('');
}
function fingerprint(d){
 const lines=[d.brief,...d.nodes.map(n=>'Block · '+n.name+' · '+n.detail),...d.edges.map(e=>'Link · '+d.nodes[e.a].name+' → '+d.nodes[e.b].name+' · '+e.label+(e.power?' (power)':'')+(e.pinLevels&&Object.values(e.pinLevels).some(Boolean)?' · VDD/high/low '+Object.values(e.pinLevels).join('/'):'')),...d.requirements.map(r=>'Requirement · '+r.join(' · ')),...d.budget.map(r=>'Load · '+r.name+' · '+[r.v||'?',r.typ||'?',r.peak||'?'].join(' / ')+' V / mA / mA')];
 for(const key of ['railReview','energy','reviewNotes','pack'])if(d[key])lines.push(key+' · '+JSON.stringify(d[key]));
 return lines;
}
let compareIndex=0;
function checkpoint(label){
 const {history=[],...design}=state;
 state.history=[{label,time:new Date().toISOString(),design:structuredClone(design)},...history].slice(0,12);
 compareIndex=0;
}
function revisionsPanel(){
 const history=state.history||[];
 const baseline=history[compareIndex]||history[0];
 const before=new Set(baseline?fingerprint(baseline.design):[]),after=new Set(fingerprint(state));
 return '<p>Compare the current draft with a saved revision. The latest 12 snapshots are kept in this browser.</p><label>Revision name<input id="revisionName" maxlength="60" placeholder="Before radio change"></label><button id="snapshot">Save snapshot</button>'+(!baseline?'':'<label>Compare current draft with<select id="compare">'+history.map((h,i)=>'<option value="'+i+'" '+(h===baseline?'selected':'')+'>'+safe(h.label+' · '+h.time)+'</option>').join('')+'</select></label>'+[...after].filter(l=>!before.has(l)).map(l=>row('Added / current',l)).join('')+[...before].filter(l=>!after.has(l)).map(l=>row('Removed / previous',l)).join('')+(JSON.stringify([...after])===JSON.stringify([...before])?'<p>No engineering changes in the compared fields.</p>':'')+'<button id="restore">Restore this revision</button>');
}
function editorPanel(){
 const opts=(arr)=>arr.map((v,i)=>'<option value="'+i+'">'+safe(v)+'</option>').join('');
 const names=state.nodes.map(n=>n.name);
 return '<h3>Blocks</h3><label>New block name<input id="blockName" maxlength="48" placeholder="TMP117"></label><button id="addBlock">Add block</button><label>Removable peripheral<select id="removeIndex">'+state.nodes.map((n,i)=>i>=(state.pack?6:4)?'<option value="'+i+'">'+safe(n.name)+'</option>':'').join('')+'</select></label><button id="removeBlock">Remove peripheral</button><h3>Connections</h3><label>Connection<select id="edgeIndex"><option value="-1">New connection</option>'+opts(state.edges.map(e=>names[e.a]+' → '+names[e.b]+' · '+e.label))+'</select></label><div class="energy-grid"><label>From<select id="fromNode">'+opts(names)+'</select></label><label>To<select id="toNode">'+opts(names)+'</select></label></div><label>Protocol or rail<input id="edgeLabel" maxlength="44" placeholder="I²C 400 kHz or 3.3 V"></label><label class="check"><input id="isPower" type="checkbox">Power connection</label><details><summary>Receiver input voltages</summary><div class="energy-grid"><label>Receiver VDD (V)<input id="vdd" type="number" step="any"></label><label>Bus high, minimum (V)<input id="high" type="number" step="any"></label><label>Bus low, maximum (V)<input id="low" type="number" step="any"></label></div></details><button id="applyEdge">Save connection</button> <button id="removeEdge">Remove connection</button><p id="editMsg" role="status"></p><h3>Interface checks</h3>'+checksPanel();
}
function editActions(e){
 const id=e.target.id;
 if(id==='snapshot'){checkpoint(el('revisionName').value.trim()||'Design snapshot');save();render();return true}
 if(id==='restore'){
 const history=state.history,entry=history?.[compareIndex];if(!entry)return true;
 checkpoint('Before restore');state={...structuredClone(entry.design),history:state.history};revision++;selected=0;el('idea').value=state.brief;el('domain').value=state.domainChoice||state.domain;save();render();return true;
 }
 if(!['addBlock','removeBlock','applyEdge','removeEdge'].includes(id))return false;
 const issue=m=>{el('editMsg').textContent=m;return true};
 if(id==='addBlock'){
 const name=el('blockName').value.trim();if(!name||state.nodes.some(n=>n.name.toLowerCase()===name.toLowerCase()))return issue('Enter a unique block name.');
 checkpoint('Before adding '+name);state.nodes.push({name,kind:'PERIPHERAL',detail:'Define electrical requirements and connect this block.'});state.parts.push({role:name,selection:'Confirm part number and operating limits.'});state.budget.push({name,v:'',typ:'',peak:''});
 }else if(id==='removeBlock'){
 if(el('removeIndex').value==='')return issue('Choose a removable peripheral.');
 const i=Number(el('removeIndex').value),name=state.nodes[i].name;checkpoint('Before removing '+name);state.nodes.splice(i,1);state.parts.splice(i,1);state.budget=state.budget.filter(r=>r.name!==name);if(state.railReview)state.railReview.loads=state.railReview.loads.filter(l=>l!==name);
 state.edges=state.edges.filter(e=>e.a!==i&&e.b!==i).map(e=>({...e,a:e.a>i?e.a-1:e.a,b:e.b>i?e.b-1:e.b}));selected=0;
 }else{
 const i=Number(el('edgeIndex').value);
 if(id==='removeEdge'){if(i<0)return issue('Select an existing connection.');checkpoint('Before removing connection');state.edges.splice(i,1)}
 else{const edge={a:Number(el('fromNode').value),b:Number(el('toNode').value),label:el('edgeLabel').value.trim(),power:el('isPower').checked,pinLevels:Object.fromEntries(['vdd','high','low'].map(k=>[k,el(k).value]))};
 if(!edge.label||edge.a===edge.b)return issue('Choose different endpoints and enter a connection label.');checkpoint('Before connection edit');if(i<0)state.edges.push(edge);else state.edges[i]=edge;}
 }
 state.edited=true;revision++;save();render();return true;
}
function graphSvg(){
 const nodes=state.nodes,R=Math.max(180,nodes.length*41),w=2*R+240,h=2*R+130;
 const pts=nodes.map((_,i)=>{const t=2*Math.PI*i/nodes.length;return [w/2+R*Math.cos(t),h/2+R*Math.sin(t)]});
 const paths=state.edges.map((e,i)=>{const conflict=/conflict/i.test(inspectLink(state,e).result)||pinCheck(e,state).includes('Input threshold conflict');const [x,y]=pts[e.a],[u,v]=pts[e.b],dx=u-x,dy=v-y,t=Math.min(85/Math.max(Math.abs(dx),1),22/Math.max(Math.abs(dy),1)),x2=u-dx*t,y2=v-dy*t,frac=.32+.09*(i%4);return '<path d="M'+x+' '+y+' L'+x2+' '+y2+'" stroke="'+(conflict?'#ae302d':e.power?'#a57536':'#4e776a')+'" '+(e.power?'stroke-dasharray="5 3"':'')+' marker-end="url(#arr)"/><text x="'+(x+dx*frac)+'" y="'+(y+dy*frac-5)+'" font-size="11" text-anchor="middle" stroke="white" stroke-width="3" paint-order="stroke">'+safe(e.label+(conflict?' (!)':''))+'</text>'}).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" aria-label="Edited architecture" font-family="Arial"><defs><marker id="arr" refX="7" refY="3" markerWidth="8" markerHeight="6" orient="auto"><path d="M0 0L7 3L0 6" fill="#52766c"/></marker></defs>'+paths+nodes.map((n,i)=>{const [x,y]=pts[i];return '<g role="button" tabindex="0" data-node="'+i+'" aria-label="'+safe(n.name)+'"><rect x="'+(x-85)+'" y="'+(y-22)+'" width="170" height="44" rx="6" fill="#e4f3eb" stroke="#49816e"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" font-size="13">'+safe(n.name)+'</text></g>'}).join('')+'</svg>';
}
function pinCheck(edge,state){
 const part=[state.nodes[edge.a],state.nodes[edge.b]].find(n=>/^(TMP117|MAX30102)$/i.test(n.name));
 if(!part||edge.power||!/i[²2]c|smbus/i.test(edge.label))return '';
 const p=edge.pinLevels||{},max=part.name.toUpperCase()==='MAX30102';
 const ref=(max?sheetMAX+'#page=4':sheetTMP+'#page=6');
 let result='Enter receiver supply, minimum bus high and maximum bus low to check sensor input thresholds.';
 if(['vdd','high','low'].every(k=>p[k]!=null&&p[k]!==''&&Number.isFinite(+p[k]))){
 const v=+p.vdd,hi=+p.high,lo=+p.low;
 if(v<=0||lo<0||hi<lo)result='Invalid voltage envelope.';
 else if(max&&v!==2)result='Unverified at this VDD. The published MAX30102 input-threshold row specifies VDD = 2 V.';
 else if(!max&&(v<1.7||v>5.5))result='Receiver supply outside the documented operating range.';
 else result=(hi+1e-9>=0.7*v&&lo<=0.3*v+1e-9?'Input thresholds met':'Input threshold conflict')+' at '+v+' V: VIH ≥ '+(0.7*v).toFixed(3)+' V; VIL ≤ '+(0.3*v).toFixed(3)+' V. Check host tolerance, absolute pin limits and reverse direction separately.';
 }
 return '<p>'+safe(result)+' <a href="'+ref+'" target="_blank" rel="noopener">Digital input characteristics</a></p>';
}
