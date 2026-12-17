'use strict';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const storageKey='pcbs3-layout-v1';
const say=text=>$('message').textContent=text;
const scene=$('scene');
let board,view,drag,start,selection,report,mode='Move',undo=[],redo=[],serial=0;
const labels={width:'Min trace',space:'Spacing',drill:'Via drill',via:'Via diameter',edge:'Copper to edge'};
$('limits').innerHTML=Object.entries(labels).map(([id,label])=>'<label>'+label+'<input required id="rule_'+id+'" type="number" min=".01" max="20" step=".01"></label>').join('');
const tools=['Move','Route','Via','Hole','Keep-out','Pan'];
$('tools').innerHTML=tools.map(name=>'<button data-mode="'+name+'">'+name+'</button>').join('')+'<button id="auto">Try auto-route</button>';
const qualificationFields = {
 environment:'Operating temperature, ingress and vibration',
 electrical:'Supply transients, isolation and protection',
 thermal:'Thermal measurements at full load',
 emc:'Emissions and immunity test evidence',
 assembly:'Fabricator and assembly review',
 application:'Intended use, operating limits, failure response and application-specific evidence',
 validation:'Functional tests, reviewer and report revision'
};
function applicationReview(domain){
 const profiles=[
  [/medical|health/i,'Document patient contact, applied power, isolation boundaries and essential performance.'],
  [/automotive/i,'Document vehicle supply range, transients, operating temperature and fault response.'],
  [/telecom/i,'Document port exposure, surge environment, earthing and service availability.'],
  [/aerospace|defen/i,'Document installation environment, vibration, altitude, temperature and loss-of-function effects.'],
  [/industrial/i,'Document cabinet conditions, supply faults, protective bonding, duty cycle and safe shutdown.'],
  [/security/i,'Document tamper response, backup power and behavior on loss of communications.'],
  [/iot|consumer/i,'Document supply source, enclosure, accessible surfaces and unattended operation.'],
  [/embedded|mainboard|comput/i,'Document rail sequencing, peak loads, clock margins and cooling.']
 ];
 return profiles.find(([pattern])=>pattern.test(domain))?.[1]||'Document installation conditions and measurable acceptance limits.';
}
const qualificationForm = $('industrialReview');
for (const [key,title] of Object.entries(qualificationFields)) {
 const label=document.createElement('label'),input=document.createElement('textarea');
 label.textContent=title;input.name=key;input.maxLength=4000;
 label.append(input);qualificationForm.append(label);
}
const saveEvidence=document.createElement('button');
saveEvidence.textContent='Save qualification evidence';qualificationForm.append(saveEvidence);
qualificationForm.onsubmit=event=>{
 event.preventDefault();
 const next=structuredClone(board);
 next.qualification=Object.fromEntries(new FormData(qualificationForm));
 commit(next,'Qualification record saved.');
};
function sample(){
 const R='Resistor_SMD:R_0603_1608Metric',C='Capacitor_SMD:C_0603_1608Metric';
 const J='Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical';
 const parts=[['J1','Input',J,9,17],['R1','1 kΩ',R,21,17],['C1','100 nF',C,33,19.54],['J2','Output',J,46,17]];
 return {schema:'pcbs3.1',brief:'Example · RC low-pass filter',revision:'example',layers:2,material:'FR4',copper:35,thickness:1.6,impedance:50,
  outline:[[0,0],[55,0],[55,36],[0,36]],ground:'GND',power:'',rules:{width:.15,space:.15,via:.65,drill:.3,edge:.3},
  holes:[[3,3],[52,3],[52,33],[3,33]].map(([x,y])=>({x,y,d:3.2})),blocks:[],tracks:[],vias:[],
  parts:parts.map(([ref,name,fp,x,y])=>({ref,name,fp,x,y,angle:0,group:'Filter'})),
  nets:{IN:['J1.1','R1.1'],OUT:['R1.2','C1.1','J2.1'],GND:['J1.2','C1.2','J2.2']}};
}
function fromDesign(d){
 if(!Array.isArray(d.components)||!d.components.length||!d.nets)throw Error('Choose a Step 2 design JSON.');
 const b=sample();
 b.brief=d.brief;b.revision=d.revision||'Imported';b.nets=structuredClone(d.nets);
 b.layers=/usb|mcu|processor|pico|ethernet|ddr|ble/i.test(d.brief)||d.components.length>15?4:2;
 b.outline=[[0,0],[100,0],[100,80],[0,80]];
 b.holes=[];b.ground=d.nets.GND&&!d.nets.GND_ISO?'GND':'';
 b.power=b.layers===4&&!d.nets.GND_ISO?['V3V3','3V3_DIG','VCC'].find(n=>d.nets[n])||'':'';
 b.parts=d.components.map(c=>{
   const fp=d.electrical?.components?.[c.ref]?.footprint;
   const allocated=Object.values(d.allocations||{}).flat().find(l=>l.pin?.startsWith(c.ref+'.'));
   return {ref:c.ref,name:c.name,fp:Object.hasOwn(footprints,fp)?fp:'',group:String(c.sheet||c.group||c.role||''),mpn:d.offers?.[c.ref]?.[0]?.mpn||allocated?.mpn||'',angle:0,x:0,y:0};
 });
 b.traceDesign={revision:d.revision,requirements:d.requirements||[],approvals:d.approvals||{},allocations:d.allocations||{},pinEvidence:d.pinEvidence||{},components:d.components.map(({ref,name})=>({ref,name})),nets:d.nets};
 b.domain=d.domain;b.netClasses=d.netClasses||{};
 placeBoard(b);
 b.sourceParts=structuredClone(b.parts);
 return b;
}
function validate(b){
 if(b?.library)Object.assign(footprints,b.library);
 if(!b||!validOutline(b.outline)||![2,4].includes(b.layers)||!b.rules||!b.nets||!Array.isArray(b.parts)||!b.parts.length||b.parts.length>500)throw Error('Invalid layout geometry.');
 if(!['FR4','High-frequency laminate'].includes(b.material)||![b.thickness,b.copper,b.impedance].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid stackup values.');
 if([b.ground,b.power].some(k=>k&&!Object.hasOwn(b.nets,k)))throw Error('Plane net missing.');
 if(b.nets.GND_ISO&&(b.ground||b.power))throw Error('An isolated design needs split zones in KiCad. Disable full-board pours.');
 const refs=new Set();
 for(const c of b.parts){
   if(!/^[A-Za-z]+[0-9]+$/.test(c.ref)||refs.has(c.ref)||typeof c.name!=='string'||!Number.isFinite(c.x)||!Number.isFinite(c.y)||![0,90,180,270].includes(c.angle)||(c.fp&&!Object.hasOwn(footprints,c.fp)))throw Error('Invalid component or footprint.');
   refs.add(c.ref);
 }
 for(const [name,pins] of Object.entries(b.nets)){
   if(!/^[A-Za-z0-9_+./-]{1,100}$/.test(name)||!Array.isArray(pins)||pins.some(p=>typeof p!=='string'||!refs.has(p.split('.')[0])))throw Error('Invalid net '+name);
 }
 for(const list of ['holes','blocks','tracks','vias'])if(!Array.isArray(b[list]))throw Error('Incomplete layout');
 if(!Object.keys(labels).every(k=>Number.isFinite(b.rules[k])&&b.rules[k]>0)||b.rules.via<=b.rules.drill)throw Error('Check rule values and annular ring.');
 if(b.layers*b.copper/1000+.15>b.thickness)throw Error('Insufficient dielectric thickness.');
 for(const t of b.tracks)if(!Object.hasOwn(b.nets,t.net)||!['F.Cu','B.Cu'].includes(t.layer)||!Number.isFinite(t.width)||!Array.isArray(t.points)||t.points.length<2||t.points.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Invalid track.');
 for(const item of [...b.blocks,...b.holes,...b.vias])if(!Number.isFinite(item.x)||!Number.isFinite(item.y))throw Error('Invalid coordinates.');
 for(const hole of b.holes)if(!Number.isFinite(hole.d)||hole.d<=0)throw Error('Invalid hole.');
 for(const box of b.blocks)if(![box.w,box.h].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid keep-out.');
 for(const via of b.vias)if(!Object.hasOwn(b.nets,via.net)||![via.size,via.drill].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid via.');
}
function persist(){
 try{localStorage.setItem(storageKey,JSON.stringify(board))}
 catch{say('Storage full. Save layout JSON before leaving.')}
}
function install(next,backup=true){
 validate(next);
 if(board&&backup)localStorage.setItem(storageKey+'-previous',JSON.stringify(board));
 board=next;undo=[];redo=[];start=selection=report=drag=null;serial++;
 sync();fit();persist();
 say(board.brief+' · '+board.revision);
}
function commit(next,message){
 try{validate(next)}catch(error){say(error.message);return}
 undo.push(board);if(undo.length>40)undo.shift();
 board=next;redo=[];report=null;serial++;start=selection=null;
 sync();draw();say(message);persist();
}
function fit(){
 const box=bounds([...board.outline,...board.parts.flatMap(c=>rectangle(body(c)))]);
 const pad=Math.max(box.w,box.h)*.08;
 view={x:box.x-pad,y:box.y-pad,w:box.w+2*pad,h:box.h+2*pad};draw();
}
function options(id,values,selected){
 $(id).replaceChildren(...values.map(([key,label])=>new Option(label,key)));
 if(values.some(([k])=>k===selected))$(id).value=selected;
}
function part(){return board.parts.find(c=>c.ref===$('part').value)}
function inspect(){
 const c=part();if(!c)return;
 $('footprint').value=c.fp;
 $('partNote').textContent=c.name+' · '+c.x.toFixed(2)+', '+c.y.toFixed(2)+' mm · '+c.angle+'° · '+(c.side||'F.Cu')+(c.locked?' · locked':'');
}
function sync(){
 const b=board,box=bounds(b.outline);
 for(const key of Object.keys(qualificationFields))qualificationForm.elements[key].value=b.qualification?.[key]||'';
 $('applicationPrompt').textContent=applicationReview(b.domain||b.brief);
 $('brief').textContent=b.brief;
 $('width').value=box.w;$('height').value=box.h;
 $('vertices').value=b.outline.map(p=>p.join(',')).join(' ');
 for(const k of ['layers','material','copper','thickness','impedance'])$(k).value=b[k];
 for(const key in labels)$('rule_'+key).value=b.rules[key];
 const nets=Object.keys(b.nets).map(n=>[n,n]);
 options('net',[['','All nets'],...nets],$('net').value);
 for(const key of ['ground','power'])options(key,[['','No pour'],...nets],b[key]);
 $('power').disabled=b.layers===2;
 const stack=b.layers===2?['F.Cu · Signal / power','B.Cu · '+(b.ground||'No plane')]:['F.Cu · Signal','In1.Cu · '+(b.ground||'No plane'),'In2.Cu · '+(b.power||'No plane'),'B.Cu · Signal'];
 $('stack').innerHTML=stack.map(s=>'<div>'+esc(s)+'</div>').join('');
 options('part',b.parts.map(c=>[c.ref,c.ref+' · '+c.name]),$('part').value);
 options('footprint',[['','Unassigned'],...Object.keys(footprints).map(n=>[n,n])]);
 inspect();
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
 $('recover').disabled=!localStorage.getItem(storageKey+'-previous');
 const warnings=[...localFindings(b),...advancedIssues(b)];
 const trace=boardTrace(b);
 $('traceRows').textContent=traceSummary(trace).join('\n');
 warnings.push(...trace.filter(r=>r.issues.length).map(r=>r.id+' '+r.requirement+' · '+r.issues.join(', ')));
 for(const id of ['pairP','pairN'])options(id,nets,$(id).value);
 options('zoneLayer',stack.map(s=>s.split(' · ')[0]).map(k=>[k,k]),$('zoneLayer').value);
 options('savedProfiles',Object.keys(JSON.parse(localStorage.getItem('pcbs-fab-profiles')||'{}')).map(k=>[k,k]),$('savedProfiles').value);
 $('pairResult').textContent=(b.pairs||[]).map(p=>{
   const z=impedanceEstimate(p.width,p.h,p.er,b.copper/1000,p.gap);
   const a=netLength(b,p.p),n=netLength(b,p.n);
   return p.p+' '+a.toFixed(3)+' mm / '+p.n+' '+n.toFixed(3)+' mm · skew '+Math.abs(a-n).toFixed(3)+' mm · target gap '+p.gap+' mm · outer microstrip estimate '+(z?z.pair.toFixed(1)+' Ω differential':'unavailable')+'. Confirm with fabricator.';
 }).join(' ');
 
 const savedSource=JSON.parse(localStorage.getItem('pcbs2-design-v1')||'null');
 if(savedSource&&b.revision!=='example'&&savedSource.revision!==b.revision)warnings.push('Step 2 revision differs. Review the source before exporting.');
 if(!b.ground)warnings.push('Ground reference is unassigned.');
 if(b.nets.GND_ISO)warnings.push('Separate ground domains require a dedicated isolation and spacing review. Automatic full-board pours may cross the isolation boundary.');
 if(b.layers===2&&b.tracks.some(t=>t.layer==='B.Cu'&&t.net!==b.ground))warnings.push('Bottom traces can interrupt the ground return. Inspect the filled copper in KiCad.');
 if(b.layers===4&&!b.power)warnings.push('Inner power plane is unassigned.');
 if(b.layers===4&&b.tracks.some(t=>t.layer==='B.Cu'))warnings.push('Check bottom signal return paths against the inner power plane.');
 
 const native=report?[...report.issues,...report.violations,...report.unconnected].map(i=>typeof i==='string'?i:i.description+' · '+i.items.map(row=>row.description).join(', ')):[];
 $('issues').innerHTML=[...warnings,...native].map(issue=>'<div>'+esc(issue)+'</div>').join('');
 const len=b.tracks.reduce((total,t)=>total+edges(t.points).reduce((v,[a,z])=>v+distance(a,z),0),0);
 $('stats').innerHTML=[b.parts.length+' parts',nets.length+' nets',len.toFixed(1)+' mm copper',b.vias.length+' vias',warnings.length+' preview findings',report?native.length+' KiCad findings':'DRC pending'].map(t=>'<span>'+t+'</span>').join('');
}
function draw(){
 const b=board,net=$('net').value,pads=boardPads(b);
 scene.setAttribute('viewBox',[view.x,view.y,view.w,view.h].join(' '));
 document.querySelectorAll('[data-mode]').forEach(el=>el.classList.toggle('active',el.dataset.mode===mode));
 const selected=(type,i)=>selection?.type===type&&selection.index===i;
 let out='<defs><pattern id="dots" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".055" fill="#99c3b4" opacity=".5"/></pattern></defs>';
 const polygon=b.outline.join(' ');
 out+='<polygon points="'+polygon+'" fill="#125347" stroke="#f5cd83" stroke-width=".16"/><polygon points="'+polygon+'" fill="url(#dots)"/>';
 for(const z of b.zones||[])out+='<polygon points="'+z.poly.join(' ')+'" fill="#78a4ff22" stroke="#9cc7ff" stroke-width=".12" stroke-dasharray=".4 .3"><title>'+esc(z.net+' · '+z.layer)+'</title></polygon>';
 for(const cut of b.cuts||[])out+='<polygon points="'+cut.join(' ')+'" fill="#10242c" stroke="#f5cd83" stroke-width=".16"/>';
 b.blocks.forEach((r,i)=>{out+='<rect data-blocks="'+i+'" x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" fill="#f6957544" stroke="'+(selected('blocks',i)?'white':'#ff9888')+'" stroke-width=".2" stroke-dasharray=".5 .3"/>'});
 b.holes.forEach((p,i)=>{out+='<circle data-holes="'+i+'" cx="'+p.x+'" cy="'+p.y+'" r="'+p.d/2+'" fill="#10242c" stroke="'+(selected('holes',i)?'white':'#e6cb96')+'" stroke-width=".18"/>'});
 for(const key of Object.keys(b.nets)){
   if(net&&net!==key)continue;
   const pts=pads.filter(p=>p.net===key);
   for(let i=1;i<pts.length;i++){
     const a=pts[i-1],z=pts[i];
     if(b.tracks.some(t=>t.net===key&&[a,z].every(p=>t.points.some(q=>distance(q,p.pt)<.0001))))continue;
     out+='<polyline points="'+a.pt+' '+z.pt+'" stroke="'+(net?'#fff':'#91dddf')+'" stroke-width=".075" opacity=".8" stroke-dasharray=".35 .24" fill="none" pointer-events="none"/>';
   }
 }
 b.tracks.forEach((t,i)=>{
   const color=selected('tracks',i)?'white':t.layer==='F.Cu'?'#ff956d':'#80b7ff';
   out+='<polyline data-tracks="'+i+'" points="'+t.points.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="'+t.width+'" stroke-linecap="round" stroke-linejoin="round" opacity="'+(net&&net!==t.net?0.3:1)+'"><title>'+esc(t.net)+' · '+t.layer+'</title></polyline>';
 });
 for(const c of b.parts){
   const r=body(c);
   const color=c.side==='B.Cu'?'#92b9ff':c.fp?(c.ref===$('part').value?'#fff2a8':'#addacb'):'#ff9e87';
   out+='<g data-ref="'+esc(c.ref)+'"><title>'+esc(c.ref+' · '+c.name)+'</title><rect x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" rx=".16" fill="'+(c.fp?'#16393255':'#8e392e88')+'" stroke="'+color+'" stroke-width=".11"/><text x="'+(r.x+r.w/2)+'" y="'+(r.y-.33)+'" text-anchor="middle" font-size="1.1" fill="'+color+'">'+esc(c.ref)+'</text></g>';
 }
 pads.forEach((p,i)=>{
   const c=b.parts.find(c=>c.ref===p.id.split('.')[0]);
   const pad=footprints[c.fp].pads.find(k=>k.id===p.id.split('.')[1]);
   const [x,y]=p.pt;
   out+='<g data-pad="'+i+'" transform="translate('+x+' '+y+') rotate('+c.angle+')"><title>'+esc(p.id+' · '+(p.net||'No net'))+'</title><rect x="'+(-pad.w/2)+'" y="'+(-pad.h/2)+'" width="'+pad.w+'" height="'+pad.h+'" rx=".08" fill="'+(net&&net===p.net?'#fffba3':'#e6b664')+'" stroke="#fff2d0" stroke-width=".04"/>';
   if(p.drill)out+='<circle r="'+p.drill/2+'" fill="#10242c"/>';
   out+='</g>';
 });
 b.vias.forEach((v,i)=>{out+='<g data-vias="'+i+'"><circle cx="'+v.x+'" cy="'+v.y+'" r="'+v.size/2+'" fill="'+(selected('vias',i)?'white':'#efc17b')+'"/><circle cx="'+v.x+'" cy="'+v.y+'" r="'+v.drill/2+'" fill="#10242c"/></g>'});
 if(start?.corners)out+='<polyline points="'+[start.pt,...start.corners].join(' ')+'" stroke="white" stroke-width=".12" fill="none" pointer-events="none"/>';
 if(start)out+='<circle cx="'+start.pt[0]+'" cy="'+start.pt[1]+'" r=".8" fill="none" stroke="white" stroke-width=".14"/>';
 scene.innerHTML=out+'<g id="ghost" pointer-events="none"></g>';
}
function cursor(e){
 const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
 const snap=n=>round(Math.round(n/Number($('grid').value))*Number($('grid').value));
 return [snap(point.x),snap(point.y)];
}
function route(next,a,z,layer,reverse=false){
 const width=Number($('trace').value);
 if(!a.net||a.net!==z.net)return 'Choose a pad or via on '+(a.net||'a named net');
 if(!(width>=next.rules.width&&width<=25))return 'Choose a valid trace width';
 if([a,z].some(p=>!p.drill&&(p.side||'F.Cu')!==layer))return 'Change layer through a via to reach the selected pad';
 if(distance(a.corners?.at(-1)||a.pt,z.pt)<.00001||distance(a.pt,z.pt)<.00001)return 'Choose a different endpoint';
 const pads=boardPads(next);
 let error;
 for(const direction of [reverse,!reverse]){
   const trace={net:a.net,width,layer,points:[a.pt,...(a.corners||[]),...bend(a.corners?.at(-1)||a.pt,z.pt,direction).slice(1)]};
   error=pathError(next,trace,pads);
   if(!error){next.tracks.push(trace);return ''}
 }
 const bypass=detour(next,a,z,layer,width);
 if(bypass){next.tracks.push(bypass);return ''}
 return error;
}
function pointAt(target){
 const via=target.closest('[data-vias]');
 if(via){
   const v=board.vias[Number(via.dataset.vias)];
   return {pt:[v.x,v.y],net:v.net,drill:v.drill};
 }
 const pad=target.closest('[data-pad]');
 return pad?boardPads(board)[Number(pad.dataset.pad)]:null;
}
function rectBetween(a,z){
 return {x:Math.min(a[0],z[0]),y:Math.min(a[1],z[1]),w:Math.abs(a[0]-z[0]),h:Math.abs(a[1]-z[1])};
}
scene.onpointerdown=e=>{
 if(e.button!==0||drag)return;
 const p=cursor(e),hit=pointAt(e.target);
 const next=structuredClone(board);
 if(mode==='Route'){
   if(start&&e.altKey){
     const rules=effectiveRules(next,start.net);
     const v={x:p[0],y:p[1],size:rules.via,drill:rules.drill,net:start.net};
     for(const layer of ['F.Cu','B.Cu']){
       const err=pathError(next,{net:start.net,width:rules.via,layer,points:[p,p]},boardPads(next));
       if(err)return say(err);
     }
     const via={pt:p,drill:v.drill,net:v.net};
     const side=$('layer').value;
     const err=route(next,start,via,side,e.shiftKey);
     if(err)return say(err);
     next.vias.push(v);commit(next,'Changed layer with a through via.');
     $('layer').value=side==='F.Cu'?'B.Cu':'F.Cu';start=via;draw();return;
   }
   if(!hit&&start){
     const from=start.corners?.at(-1)||start.pt;
     const nextPoints=bend(from,p,e.shiftKey);
     if(distance(from,p)<.001)return;
     const error=pathError(board,{points:nextPoints,width:Number($('trace').value),layer:$('layer').value,net:start.net},boardPads(board));
     if(error)return say(error);
     start.corners=[...(start.corners||[]),...nextPoints.slice(1)];
     draw();return say('Bend added. Select another point or finish on a matching pad or via.');
   }
   if(!hit?.net)return say('Select a connected pad or via.');
   if(!start){start=hit;$('net').value=hit.net;draw();return say('Route '+hit.net+' · choose another pad or via. Esc cancels.')}
   const error=route(next,start,hit,$('layer').value,e.shiftKey);
   if(error)return say(error);
   return commit(next,'Routed '+hit.net);
 }
 if(mode==='Via'||mode==='Hole'){
   if(!inside(p,board.outline))return say('Choose a point inside the board.');
   const [x,y]=p;
   if(mode==='Hole'){
     if(!$('hole').value||!$('hole').checkValidity())return say('Enter a valid hole diameter.');
     next.holes.push({x,y,d:Number($('hole').value)});
   }else{
     const net=$('net').value;
     if(!net)return say('Select the net for this through via.');
     const rules=effectiveRules(board,net);
     const size=rules.via;
     for(const layer of ['F.Cu','B.Cu']){
       const error=pathError(board,{layer,width:size,net,points:[p,p]},boardPads(board));
       if(error)return say(error);
     }
     next.vias.push({x,y,net,size,drill:rules.drill});
   }
   return commit(next,mode+' added');
 }
 selection=null;
 if(mode==='Move'){
   for(const type of ['tracks','vias','blocks','holes']){
     const el=e.target.closest('[data-'+type+']');
     if(el){selection={type,index:Number(el.dataset[type])};
       if(type==='tracks'){
         const t=board.tracks[selection.index],segments=edges(t.points);
         const idx=segments.reduce((best,[a,z],i)=>pointDistance(p,a,z)<pointDistance(p,...segments[best])?i:best,0);
         drag={p,track:selection.index,segment:idx,original:board,next};
         if(e.isTrusted)scene.setPointerCapture(e.pointerId);
       }
       draw();return say('Selected '+type+' · Delete to remove.')}
   }
 }
 const ref=mode==='Move'?(e.target.closest('[data-ref]')?.dataset.ref||hit?.id?.split('.')[0]):null;
 if(ref){$('part').value=ref;inspect();if(part().locked)return say(ref+' is locked.')}
 drag={p,ref,original:board,next,view:{...view},matrix:scene.getScreenCTM().inverse(),client:[e.clientX,e.clientY]};
 if(e.isTrusted)scene.setPointerCapture(e.pointerId);
 draw();
};
scene.onpointermove=e=>{
 const p=cursor(e);
 $('coords').textContent=p.join(', ')+' mm';
 if(start){
   $('ghost').innerHTML='<polyline points="'+[start.pt,...(start.corners||[]),...bend(start.corners?.at(-1)||start.pt,p,e.shiftKey).slice(1)].join(' ')+'" fill="none" stroke="white" stroke-width=".12"/>';
 }
 if(!drag)return;
 if(mode==='Keep-out'){
   const r=rectBetween(drag.p,p);
   $('ghost').innerHTML='<rect x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" fill="#ff988866" stroke="#ff9888" stroke-width=".12"/>';
 }else if(drag.track!==undefined){
   const orig=drag.original.tracks[drag.track],i=drag.segment,[a,z]=edges(orig.points)[i];
   const delta=[p[0]-drag.p[0],p[1]-drag.p[1]];
   if(Math.hypot(...delta)<.001)return;
   const len=distance(a,z),normal=[-(z[1]-a[1])/len,(z[0]-a[0])/len];
   const shift=delta[0]*normal[0]+delta[1]*normal[1],m=Math.min(Math.abs(shift),len/3);
   const at=(u)=>[round(a[0]+(z[0]-a[0])*u+normal[0]*shift),round(a[1]+(z[1]-a[1])*u+normal[1]*shift)];
   drag.next.tracks[drag.track]={...orig,points:orig.points.toSpliced(i+1,0,at(m/len),at(1-m/len))};
   board=drag.next;draw();
 }else if(drag.ref){
   const item=drag.next.parts.find(c=>c.ref===drag.ref),origin=drag.original.parts.find(c=>c.ref===drag.ref);
   item.x=round(origin.x+p[0]-drag.p[0]);item.y=round(origin.y+p[1]-drag.p[1]);
   board=drag.next;draw();
 }else{
   view.x=drag.view.x-(e.clientX-drag.client[0])*drag.matrix.a;
   view.y=drag.view.y-(e.clientY-drag.client[1])*drag.matrix.d;
   draw();
 }
};
scene.onpointerup=e=>{
 if(!drag)return;
 const {original,next,p,ref,track}=drag;
 drag=null;board=original;
 if(mode==='Keep-out'){
   const r=rectBetween(p,cursor(e));
   if(r.w&&r.h){next.blocks.push(r);commit(next,'Keep-out added')}
   else draw();
 }else if(track!==undefined&&JSON.stringify(original.tracks)!==JSON.stringify(next.tracks)){
   const t=next.tracks[track],err=pathError(next,t,boardPads(next),t);
   if(err){draw();return say(err)}
   commit(next,'Adjusted trace segment while retaining both endpoints.');
 }else if(ref&&JSON.stringify(original.parts)!==JSON.stringify(next.parts)){
   if(board.tracks.some(t=>board.nets[t.net].some(k=>k.startsWith(ref+'.'))))return rejectMove();
   commit(next,'Moved '+ref);
 }else draw();
};
function rejectMove(){draw();say('Remove tracks on this component’s nets before repositioning.')}
scene.onpointercancel=()=>{if(drag)board=drag.original;drag=null;draw()};
scene.onwheel=e=>{
 e.preventDefault();
 const [x,y]=cursor(e),factor=e.deltaY>0?1.18:1/1.18;
 if(view.w*factor<2||view.w*factor>1500)return;
 view={x:x+(view.x-x)*factor,y:y+(view.y-y)*factor,w:view.w*factor,h:view.h*factor};
 draw();
};
$('tools').onclick=e=>{
 const name=e.target.dataset.mode;
 if(!name)return;
 mode=name;start=selection=null;
 draw();say(name==='Route'?'Select a pad, click optional bend points, then a matching pad. Shift reverses the bend. Alt-click adds a via and changes layer.':name+' mode');
};
$('auto').onclick=()=>{
 const next=structuredClone(board),pads=boardPads(next);
 let placed=0,skipped=0;
 for(const net of Object.keys(board.nets)){
   if($('net').value&&$('net').value!==net)continue;
   const items=pads.filter(p=>p.net===net);
   if(items.length<2)continue;
   const joined=[items.shift()];
   while(items.length){
     let best=Infinity,source,index;
     for(const a of joined)items.forEach((p,i)=>{
       const length=distance(a.pt,p.pt);
       if(length<best){best=length;source=a;index=i}
     });
     const target=items.splice(index,1)[0];
     joined.push(target);
     if(next.tracks.some(t=>t.net===net&&[source,target].every(p=>t.points.some(q=>distance(q,p.pt)<1e-5))))continue;
     if(route(next,source,target,$('layer').value))skipped++;else placed++;
   }
 }
 const text=placed+' paths added · '+skipped+' require manual routing. Run KiCad DRC.';
 if(placed)commit(next,text);else say(text);
};
$('settings').onsubmit=e=>{
 e.preventDefault();
 const next=structuredClone(board);
 for(const k of ['layers','copper','thickness','impedance'])next[k]=Number($(k).value);
 for(const k of ['ground','power','material'])next[k]=$(k).value;
 if(next.layers===2)next.power='';
 if(next.ground&&next.ground===next.power)return say('Choose separate plane nets.');
 for(const key in labels)next.rules[key]=Number($('rule_'+key).value);
 commit(next,'Stackup and design rules updated.');
};
$('layers').onchange=()=>{$('power').disabled=$('layers').value==='2'};
function setOutline(outline){
 if(!validOutline(outline))return say('Use at least three non-intersecting vertices within 0–500 mm.');
 commit({...board,outline},'Updated Edge.Cuts.');fit();
}
$('outlineForm').onsubmit=e=>{
 e.preventDefault();const w=Number($('width').value),h=Number($('height').value);
 setOutline([[0,0],[w,0],[w,h],[0,h]]);
};
$('polygon').onclick=()=>setOutline($('vertices').value.trim().split(/\s+/).map(pair=>pair.split(',').map(Number)));
$('part').onchange=()=>{inspect();draw()};
$('net').onchange=()=>{start=null;draw()};
$('fit').onclick=fit;
$('place').onclick=()=>{
 if(board.tracks.length)return say('Remove routed copper before regrouping.');
 const next=structuredClone(board);
 if(next.parts.some(c=>c.locked)){
  if(!groupAroundFixed(next))return say('No free placement found. Adjust the board or place components manually.');
 }else placeBoard(next);
 commit(next,'Grouped by source sheet. Review thermal and noise-sensitive spacing.');fit();
};
function editPart(rotate){
 if(part().locked)return say('Unlock the component before editing.');
 const next=structuredClone(board),c=next.parts.find(item=>item.ref===part().ref);
 if(board.tracks.some(t=>board.nets[t.net].some(p=>p.startsWith(c.ref+'.'))))return rejectMove();
 const before=body(c);
 if(rotate)c.angle=(c.angle+90)%360;
 else c.fp=$('footprint').value;
 const after=body(c);
 c.x=round(c.x+before.x-after.x+(before.w-after.w)/2);
 c.y=round(c.y+before.y-after.y+(before.h-after.h)/2);
 commit(next,'Updated '+c.ref+' · verify pad numbers and package.');
}
$('rotate').onclick=()=>editPart(true);
$('assign').onclick=()=>editPart(false);
$('remove').onclick=()=>{
 if(!selection)return say('Select a track, via, keep-out or hole in Move mode.');
 const next=structuredClone(board);next[selection.type].splice(selection.index,1);commit(next,'Removed selected item.');
};
function travel(a,b){
 if(!a.length)return;
 b.push(board);board=a.pop();serial++;report=start=selection=null;sync();draw();persist();say('Layout history updated.');
}
$('undo').onclick=()=>travel(undo,redo);
$('redo').onclick=()=>travel(redo,undo);
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'){scene.onpointercancel();start=selection=null;draw();say('Selection cleared.')}
});
function download(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
$('save').onclick=()=>download(new Blob([JSON.stringify(board,null,2)],{type:'application/json'}),'pcbs3-layout.json');
function replaceDesign(data){
 try{if(data.schema==='pcbs3.1')install(data);else reviewIncoming(data)}
 catch(error){say(error.message)}
}
$('file').onchange=async e=>{
 try{const file=e.target.files[0];if(file)replaceDesign(JSON.parse(await file.text()))}
 catch{say('Unable to read this JSON.')}
 e.target.value='';
};
$('pull').onclick=()=>{
 const saved=localStorage.getItem('pcbs2-design-v1');
 if(!saved)return say('Open Step 2 first or import its design JSON.');
 reviewIncoming(JSON.parse(saved));
};
$('recover').onclick=()=>replaceDesign(JSON.parse(localStorage.getItem(storageKey+'-previous')));
$('example').onclick=()=>replaceDesign(sample());
async function checkBoard(fabrication){
 if(location.protocol==='file:')return say('Use Start-PCBS.cmd for KiCad DRC and fabrication exports.');
 const version=serial;
 $('drc').disabled=$('fab').disabled=true;
 say('KiCad is building the board, filling planes and checking clearances…');
 try{
   const response=await fetch('/api/board',{method:'POST',headers:{'Content-Type':'application/json','X-PCBS':'board'},body:JSON.stringify({...board,fabrication}),signal:AbortSignal.timeout(95000)});
   if(!response.ok)throw Error('Board generation failed. Check the launcher, KiCad 9 and layout inputs.');
   const bytes=fabrication?new Uint8Array(await response.arrayBuffer()):null;
   const result=bytes?JSON.parse(fflate.strFromU8(fflate.unzipSync(bytes,{filter:file=>file.name==='checks.json'})['checks.json'])):await response.json();
   if(version!==serial)return say('Board changed during checking. Run again.');
   report=result;sync();
   const issues=$('issues').children.length;
   if(bytes)download(new Blob([bytes],{type:'application/zip'}),'PCBS3-review-'+board.revision+'.zip');
   say((bytes?'Review ZIP exported. ':'')+(issues?'Release on hold · inspect the findings below.':'No detected layout issues. Verify schematic and fabricator requirements.'));
 }catch(error){say(error.message)}
 finally{$('drc').disabled=$('fab').disabled=false}
}
$('drc').onclick=()=>checkBoard(false);
$('fab').onclick=()=>checkBoard(true);
try{
 setupAdvanced();
 const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
 const handoff=location.hash==='#handoff'&&JSON.parse(sessionStorage.getItem('pcbs-layout-transfer')||'null');
 if(saved)install(saved,false);
 if(handoff){
   if(!saved)install(fromDesign(handoff));else if(saved.revision!==handoff.revision)reviewIncoming(handoff);
   history.replaceState(null,'',location.href.split('#')[0]);
 }else if(!saved){
   const design=JSON.parse(localStorage.getItem('pcbs2-design-v1')||'null');
   if(design)install(fromDesign(design),false);
 }
}catch(error){if(!board){board=sample();sync();fit()}say('Unable to restore board · '+error.message)}
