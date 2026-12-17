'use strict';
async function libraryModel(key){
 if(!libraryIndex.includes(key))throw Error('Unknown library entry');
 if(footprints[key]){
   const pitch=key.match(/_P([0-9.]+)mm/);
   return {...footprints[key],pitch:footprints[key].pitch??(pitch?Number(pitch[1]):null)};
 }
 const response=await fetch('/api/footprint?name='+encodeURIComponent(key),{headers:{'X-PCBS':'lookup'}});
 if(!response.ok)throw Error('Use the Windows launcher with KiCad 9 for additional footprints.');
 const data=await response.json();
 if(!Array.isArray(data.pads))throw Error('Invalid footprint model');
 return data;
}
function matchPackage(model,required,pitch,ep){
 const ids=new Set(model.pads.map(p=>p.id));
 const missing=required.filter(id=>!ids.has(id));
 const issues=[];
 if(missing.length)issues.push('Missing pads '+missing.join(', '));
 if(ep&&!ids.has(ep))issues.push('Missing exposed pad '+ep);
 if(pitch&&(!model.pitch||Math.abs(model.pitch-pitch)>.001))issues.push(model.pitch?'Pitch mismatch':'Pitch unknown in library name');
 return issues;
}
function sourceParts(d){return fromDesign(d)}
function designDiff(b,d){
 const source=sourceParts(d),base=b.sourceParts||b.parts;
 const previous=new Map(base.map(c=>[c.ref,c]));
 const updated=new Map(source.parts.map(c=>[c.ref,c]));
 const changed=new Set();
 for(const [ref,c] of updated){
   const old=previous.get(ref);
   if(!old||old.name!==c.name||old.fp!==c.fp||old.mpn!==c.mpn)changed.add(ref);
 }
 for(const ref of previous.keys())if(!updated.has(ref))changed.add(ref);
 const affected=new Set();
 for(const net of new Set([...Object.keys(source.nets),...Object.keys(b.nets)])){
   const a=b.nets[net]||[],z=source.nets[net]||[];
   if(JSON.stringify([...a].sort())!==JSON.stringify([...z].sort())||[...a,...z].some(pin=>changed.has(pin.split('.')[0])))affected.add(net);
 }
 return {source,changed:[...changed],affected:[...affected]};
}
function applyDesignDiff(b,d){
 const {source,changed,affected}=designDiff(b,d);
 const refs=new Set(changed),nets=new Set(affected);
 const next=structuredClone(b);
 next.parts=source.parts.map(c=>{
   const old=b.parts.find(p=>p.ref===c.ref);
   if(!old)return c;
   if(!refs.has(c.ref))return {...old,group:c.group};
   return {...c,x:old.x,y:old.y,angle:old.angle,side:old.side,locked:old.locked,height:old.height};
 });
 next.traceDesign=source.traceDesign;next.sourceParts=source.parts;
 next.nets=source.nets;next.revision=source.revision;next.brief=source.brief;
 next.tracks=next.tracks.filter(t=>!nets.has(t.net));next.vias=next.vias.filter(v=>!nets.has(v.net));
 next.zones=(next.zones||[]).filter(z=>z.net in next.nets);
 next.pairs=(next.pairs||[]).filter(p=>!nets.has(p.p)&&!nets.has(p.n));
 for(const k of ['power','ground'])if(!Object.hasOwn(next.nets,next[k]))next[k]='';
 for(const k of Object.keys(next.assignments||{}))if(!Object.hasOwn(next.nets,k))delete next.assignments[k];
 return next;
}
function reviewIncoming(d){
 const delta=designDiff(board,d);
 $('changeReview').open=true;
 $('deltaText').textContent='Source '+d.revision+' · changed references: '+(delta.changed.join(', ')||'none')+' · affected nets: '+(delta.affected.join(', ')||'none')+'. Copper on affected nets will be removed.';
 $('applyChanges').disabled=false;
 $('applyChanges').onclick=()=>{
   const next=applyDesignDiff(board,d);
   localStorage.setItem(storageKey+'-previous',JSON.stringify(board));
   commit(next,'Applied schematic changes. Previous layout available in Restore previous board.');
   $('applyChanges').disabled=true;
 };
}
function effectiveRules(b,net){
 const specific=b.profiles?.[b.assignments?.[net]]||{};
 return Object.fromEntries(Object.entries(b.rules).map(([k,v])=>[k,Math.max(v,specific[k]||0)]));
}
function pathLength(points){return edges(points).reduce((sum,[a,z])=>sum+distance(a,z),0)}
function netLength(b,net){return b.tracks.filter(t=>t.net===net).reduce((sum,t)=>sum+pathLength(t.points),0)}
function impedanceEstimate(width,height,er,thickness,gap){
 if(![width,height,er,thickness,gap].every(v=>Number.isFinite(v)&&v>0)||er<=1)return null;
 const u=(width+thickness)/height;
 const effective=(er+1)/2+(er-1)/2/Math.sqrt(1+12/u);
 const single=u<=1?60/Math.sqrt(effective)*Math.log(8/u+u/4):120*Math.PI/(Math.sqrt(effective)*(u+1.393+.667*Math.log(u+1.444)));
 return {single,pair:2*single*(1-.48*Math.exp(-.96*gap/height))};
}
function containment(poly,p){return inside(p,poly)||perimeter(poly).some(([a,b])=>pointDistance(p,a,b)<1e-6)}
function advancedIssues(b){
 const issues=[];
 for(const c of b.parts){
   if(c.height&&b.lid&&c.height>b.lid)issues.push(c.ref+' exceeds enclosure height by '+round(c.height-b.lid)+' mm');
   if(c.packageCheck?.issues?.length)issues.push(c.ref+' · '+c.packageCheck.issues.join(', '));
 }
 for(const t of b.tracks){
   const ref=t.layer==='F.Cu'?(b.layers===4?'In1.Cu':'B.Cu'):(b.layers===4?'In2.Cu':'F.Cu');
   const zones=(b.zones||[]).filter(z=>z.layer===ref&&z.net===b.ground);
   if(!zones.length)continue;
   for(const [a,c] of edges(t.points)){
     if(!zones.some(z=>segmentInPolygon(a,c,z.poly))){
       issues.push(t.net+' · reference plane gap on '+ref);break;
     }
   }
 }
 for(const pair of b.pairs||[]){
   const skew=Math.abs(netLength(b,pair.p)-netLength(b,pair.n));
   if(skew>pair.skew+1e-6)issues.push(pair.p+'/'+pair.n+' length skew '+skew.toFixed(3)+' mm');
 }
 return issues;
}
function segmentInPolygon(a,b,poly){
 if(!containment(poly,a)||!containment(poly,b))return false;
 const ts=[0,1],dx=b[0]-a[0],dy=b[1]-a[1];
 for(const [c,d] of perimeter(poly)){
   const sx=d[0]-c[0],sy=d[1]-c[1],det=dx*sy-dy*sx;
   if(Math.abs(det)<1e-10)continue;
   const t=((c[0]-a[0])*sy-(c[1]-a[1])*sx)/det,u=((c[0]-a[0])*dy-(c[1]-a[1])*dx)/det;
   if(t>0&&t<1&&u>=0&&u<=1)ts.push(t);
 }
 ts.sort((x,y)=>x-y);
 return ts.slice(1).every((v,i)=>{const t=(ts[i]+v)/2;return containment(poly,[a[0]+dx*t,a[1]+dy*t])});
}
function detour(b,a,z,layer,width){
 const start=a.corners?.at(-1)||a.pt,end=z.pt,pads=boardPads(b);
 const mid=[(start[0]+end[0])/2,(start[1]+end[1])/2];
 const offsets=[1,2,4,8,12,20,35];
 for(const offset of offsets)for(const axis of [0,1])for(const sign of [1,-1]){
   const p=[...start],q=[...end];
   p[axis]=q[axis]=round(mid[axis]+sign*(Math.abs(end[axis]-start[axis])/2+offset));
   const points=[a.pt,...(a.corners||[]),p,q,end].filter((v,i,arr)=>!i||distance(v,arr[i-1])>.000001);
   const t={net:a.net,width,layer,points};
   if(!pathError(b,t,pads))return t;
 }
 return null;
}
function tuneTrack(b,index,extra){
 const t=b.tracks[index];
 if(!t||extra<=0)throw Error('Select a trace and enter a positive length increment.');
 const pairs=edges(t.points);
 const i=pairs.reduce((best,[a,z],j)=>distance(a,z)>distance(...pairs[best])?j:best,0);
 const [a,z]=pairs[i],length=distance(a,z);
 const h=extra/(2*(Math.SQRT2-1));
 if(4*h>length)throw Error('Insufficient straight length for this tuning increment.');
 const dx=(z[0]-a[0])/length,dy=(z[1]-a[1])/length;
 for(const side of [1,-1]){
   const coord=(u,v)=>[round(a[0]+dx*u-dy*v*side),round(a[1]+dy*u+dx*v*side)];
   const points=t.points.toSpliced(i+1,0,coord(length/2-2*h,0),coord(length/2-h,h),coord(length/2+h,h),coord(length/2+2*h,0));
   const candidate={...t,points};
   if(!pathError(b,candidate,boardPads(b),t)){b.tracks[index]=candidate;return}
 }
 throw Error('Tuning shape violates clearance.');
}
function pairedRoute(b,p,n,width,gap,layer){
 const pads=boardPads(b);
 const first=pads.filter(a=>a.net===p),second=pads.filter(a=>a.net===n);
 if(p===n||first.length!==2||second.length!==2)throw Error('Choose two distinct point-to-point nets with two mapped pads each.');
 if(b.tracks.some(t=>[p,n].includes(t.net)))throw Error('Remove existing tracks on the pair first.');
 if(first.concat(second).some(pin=>!pin.drill&&pin.side!==layer))throw Error('Select the pad side for routing.');
 if(distance(first[0].pt,second[0].pt)>distance(first[0].pt,second[1].pt))second.reverse();
 const ends=[first,second].map(pair=>pair.map(p=>p.pt));
 const [[a,z],[c,d]]=ends;
 const dx=z[0]-a[0],dy=z[1]-a[1],len=distance(a,z);
 if(!len||Math.abs(dx-(d[0]-c[0]))>.005||Math.abs(dy-(d[1]-c[1]))>.005)throw Error('Straight coupled routing requires parallel matching endpoint vectors.');
 if(Math.min(Math.abs(dx),Math.abs(dy),Math.abs(Math.abs(dx)-Math.abs(dy)))>.005)throw Error('Orient the launches along 0°, 45° or 90°.');
 const actual=separation(a,z,c,d)-width;
 if(Math.abs(actual-gap)>.015)throw Error('Pad launches give '+actual.toFixed(3)+' mm edge gap. Adjust placement or target.');
 for(const [i,points] of ends.entries()){
   const track={net:i?n:p,width,layer,points};
   const problem=pathError(b,track,pads);
   if(problem)throw Error(problem);
   b.tracks.push(track);
 }
}
function setupAdvanced(){
 const box=$('advancedControls');
 const input=(id,title,type='text',value='')=>'<label>'+title+'<input id="'+id+'" type="'+type+'" value="'+value+'" '+(type==='number'?'step="any"':'')+'></label>';
 const button=(id,title)=>'<button id="'+id+'">'+title+'</button>';
 const options=(id,text)=>'<label>'+text+'<select id="'+id+'"></select></label>';
 const detail=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>';
 box.innerHTML=detail('Footprint library',input('libSearch','Search installed KiCad footprints')+options('libChoice','Candidate')+
 input('padList','Package pads from datasheet (comma-separated)')+input('pitch','Lead pitch · mm','number')+input('epPad','Exposed pad number')+
 button('compareFP','Check and use candidate')+'<p id="libMessage"></p>')+
 '<details id="changeReview"><summary>Schematic change review</summary><p id="deltaText">Load saved Step 2 to compare.</p><button id="applyChanges" disabled>Apply changes and save rollback</button></details>'+
 detail('Enclosure and placement',button('flipPart','Flip selected part')+button('lockPart','Lock / unlock selected part')+input('partHeight','Part height · mm','number','2')+
 input('lidHeight','Available height · mm','number','10')+button('setHeight','Save height limits')+input('cutPoly','Cutout vertices · x,y pairs')+button('addCut','Add cutout')+button('popCut','Remove last cutout'))+
 detail('Fabricator and net-class rules',input('profileName','Profile name','text','Standard')+button('saveProfile','Save current board limits')+options('savedProfiles','Saved profiles')+button('loadProfile','Apply saved limits')+
 input('className','Net class','text','POWER')+input('classWidth','Trace width · mm','number','.5')+input('classSpace','Clearance · mm','number','.2')+
 input('classVia','Via diameter · mm','number','.7')+input('classDrill','Drill · mm','number','.3')+button('applyClass','Assign class to highlighted net'))+
 detail('Copper zones and return paths',options('zoneLayer','Copper layer')+input('zonePoly','Zone vertices · x,y pairs')+
 '<label>Pad connection<select id="relief"><option>Thermal</option><option>Solid</option></select></label>'+
 button('addZone','Add zone on highlighted net')+button('popZone','Remove last zone')+
 input('stitchPitch','Stitching interval · mm','number','4')+button('stitch','Stitch last zone perimeter'))+
 detail('Differential pairs and tuning',options('pairP','Positive net')+options('pairN','Negative net')+
 input('pairGap','Edge gap · mm','number','.2')+input('pairSkew','Max length skew · mm','number','.2')+
 input('dielectric','Effective substrate Er','number','4.2')+input('planeHeight','Distance to reference plane · mm','number','.2')+
 button('pairCheck','Assess lengths and impedance')+button('pairRoute','Route parallel launches')+input('extraLength','Added trace length · mm','number','.5')+
 button('tune','Tune selected trace')+'<p id="pairResult"></p>');
 function values(id){const value=Number($(id).value);if(!Number.isFinite(value)||value<=0)throw Error('Enter a positive value for '+id);return value}
 const poly=id=>{
   const points=$(id).value.trim().split(/\s+/).map(pair=>pair.split(',').map(Number));
   if(!validOutline(points)||points.some(p=>!inside(p,board.outline)))throw Error('Use a simple polygon fully inside the outline.');
   return points;
 };
 function action(id,fn){
   $(id).onclick=async()=>{try{await fn()}catch(error){say(error.message)}};
 }
 function modify(message,fn){
   const next=structuredClone(board);fn(next);commit(next,message);
 }
 function search(){
   const terms=$('libSearch').value.toLowerCase().trim().split(/\s+/);
   const found=libraryIndex.filter(key=>terms.every(term=>key.toLowerCase().includes(term)));
   options('libChoice',found.slice(0,120).map(key=>[key,key]));
   $('libMessage').textContent=found.length+' matches · showing first 120';
 }
 $('libSearch').oninput=search;search();
 action('compareFP',async()=>{
   const key=$('libChoice').value,c=part(),version=serial,model=await libraryModel(key);
   if(version!==serial||part()!==c)return;
   if(c.locked||board.tracks.some(t=>board.nets[t.net].some(pin=>pin.startsWith(c.ref+'.'))))throw Error('Unlock and disconnect routed nets before changing the footprint.');
   const required=$('padList').value.split(',').map(s=>s.trim()).filter(Boolean);
   const endpoints=Object.values(board.nets).flat().filter(p=>p.startsWith(c.ref+'.')).map(p=>p.split('.')[1]);
   const pitch=$('pitch').value?values('pitch'):0,ep=$('epPad').value.trim();
   const issues=matchPackage(model,[...new Set([...endpoints,...required])],pitch,ep);
   if(issues.length){$('libMessage').textContent=issues.join(' · ');return}
   modify('Selected footprint · package dimensions require final review.',b=>{
     const target=b.parts.find(item=>item.ref===c.ref);
     (b.library??={})[key]=model;target.fp=key;target.packageCheck={required,pitch,ep,issues,confirmed:false};
   });
 });
 action('lockPart',()=>modify('Updated placement lock.',b=>{const c=b.parts.find(c=>c.ref===part().ref);c.locked=!c.locked}));
 action('flipPart',()=>modify('Flipped component.',b=>{
   const c=b.parts.find(c=>c.ref===part().ref);
   if(c.locked||b.tracks.some(t=>b.nets[t.net].some(p=>p.startsWith(c.ref+'.'))))throw Error('Unlock and disconnect routed nets before flipping.');
   c.side=c.side==='B.Cu'?'F.Cu':'B.Cu';
 }));
 action('setHeight',()=>modify('Updated enclosure limits.',b=>{b.lid=values('lidHeight');b.parts.find(c=>c.ref===part().ref).height=values('partHeight')}));
 action('addCut',()=>modify('Added internal Edge.Cuts contour.',b=>(b.cuts??=[]).push(poly('cutPoly'))));
 action('popCut',()=>modify('Removed last cutout.',b=>b.cuts?.pop()));
 action('saveProfile',()=>{
   const name=$('profileName').value.trim();if(!name)throw Error('Name the profile.');
   const profiles=JSON.parse(localStorage.getItem('pcbs-fab-profiles')||'{}');
   if(Object.hasOwn(Object.prototype,name))throw Error('Choose a different profile name.');
   profiles[name]=board.rules;localStorage.setItem('pcbs-fab-profiles',JSON.stringify(profiles));sync();say('Saved '+name);
 });
 action('loadProfile',()=>modify('Applied fabrication limits.',b=>{
   const rules=JSON.parse(localStorage.getItem('pcbs-fab-profiles')||'{}')[$('savedProfiles').value];
   if(!rules)throw Error('Choose a saved profile.');b.rules=rules;
 }));
 action('applyClass',()=>modify('Assigned net class.',b=>{
   const name=$('className').value.trim(),net=$('net').value;
   if(!net||!/^\w{1,30}$/.test(name)||Object.hasOwn(Object.prototype,name))throw Error('Select a net and valid class name.');
   const rules={width:values('classWidth'),space:values('classSpace'),via:values('classVia'),drill:values('classDrill')};
   if(rules.via<=rules.drill)throw Error('Via diameter must exceed drill.');
   (b.profiles??={})[name]=rules;(b.assignments??={})[net]=name;
 }));
 action('addZone',()=>modify('Added copper zone. Full-plane fill on this layer is replaced by explicit zones.',b=>{
   const net=$('net').value;if(!net)throw Error('Select a net for the zone.');
   (b.zones??=[]).push({net,layer:$('zoneLayer').value,poly:poly('zonePoly'),relief:$('relief').value});
 }));
 action('popZone',()=>modify('Removed last zone.',b=>b.zones?.pop()));
 action('stitch',()=>modify('Placed stitching vias. Inspect native DRC.',b=>{
   const z=b.zones?.at(-1),pitch=values('stitchPitch');if(!z||pitch<.5)throw Error('Draw a zone and choose at least 0.5 mm spacing.');
   const rules=effectiveRules(b,z.net),pads=boardPads(b);
   for(const [a,c] of perimeter(z.poly)){
     const len=distance(a,c),n=Math.max(1,Math.floor(len/pitch));
     for(let i=0;i<n;i++){
       const pt=[round(a[0]+(c[0]-a[0])*i/n),round(a[1]+(c[1]-a[1])*i/n)];
       if(b.vias.some(v=>distance(pt,[v.x,v.y])<rules.via+rules.space))continue;
       if(['F.Cu','B.Cu'].some(layer=>pathError(b,{points:[pt,pt],layer,width:rules.via,net:z.net},pads)))continue;
       b.vias.push({net:z.net,x:pt[0],y:pt[1],size:rules.via,drill:rules.drill});
     }
   }
 }));
 function pairData(){
   const p=$('pairP').value,n=$('pairN').value;if(!p||!n||p===n)throw Error('Choose distinct P and N nets.');
   return {p,n,width:values('trace'),gap:values('pairGap'),skew:values('pairSkew'),er:values('dielectric'),h:values('planeHeight')};
 }
 function recordPair(b,pair){
   b.pairs=(b.pairs||[]).filter(item=>item.p!==pair.p||item.n!==pair.n);
   b.pairs.push(pair);
 }
 function pairAction(route){
   const pair=pairData();
   modify(route?'Routed differential pair.':'Saved pair constraints.',b=>{
     if(route)pairedRoute(b,pair.p,pair.n,pair.width,pair.gap,$('layer').value);
     recordPair(b,pair);
   });
 }
 action('pairCheck',()=>pairAction(false));action('pairRoute',()=>pairAction(true));
 action('tune',()=>{if(selection?.type!=='tracks')throw Error('Select a trace in Move mode.');modify('Added trace length.',b=>tuneTrack(b,selection.index,values('extraLength')))});
}
