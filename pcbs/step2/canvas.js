'use strict';
const editorSessions=new WeakMap();
const snapPoint=n=>Math.round(n/10)*10;
function editorState(d){
 if(!editorSessions.has(d)){
   editorSessions.set(d,{undo:[],redo:[],x:0,y:0,zoom:1,ref:'',net:'',pin:'',message:'',version:d.revision});
 }
 const state=editorSessions.get(d);
 if(state.version!==d.revision){
   state.undo=[];state.redo=[];state.pin='';state.version=d.revision;
 }
 return state;
}
function editPanel(){
 return '<section id="editPanel"><div class="editHead"><h3>Interactive schematic</h3><div class="editTools">'+
 '<button id="editExpand">Expand</button><button id="editUndo">Undo</button><button id="editRedo">Redo</button><button id="zoomLess" aria-label="Zoom out">−</button><button id="zoomFit">Fit</button><button id="zoomMore" aria-label="Zoom in">+</button><button id="exportCanvas">Canvas SVG</button></div></div>'+
 '<div class="editTools"><select id="editParts" aria-label="Find component"></select><button id="rotatePart">Rotate 90°</button><button id="removePart">Delete part</button><select id="insertKind" aria-label="New component type"><option value="R">Resistor</option><option value="C">Capacitor</option><option value="TP">Test point</option></select><input id="insertValue" placeholder="Value or label" maxlength="50" aria-label="Value or label"><button id="insertPart">Add</button></div>'+
 '<div class="editTools"><select id="editNets" aria-label="Highlight net"></select><input id="netName" placeholder="Net name" maxlength="48" aria-label="Net name"><button id="renameNet">Rename</button><button id="detachPin">Disconnect pin</button><button id="cancelWire">Cancel wire</button></div>'+
 '<p id="editHint" role="status"></p><svg id="editScene" tabindex="0" aria-label="Interactive circuit editor"></svg>'+
 '<p>Drag symbols to move or blank space to pan. Select two pins to connect them. Matching labels connect pins. Select a net label to trace its route. Red marks review items. Canvas positions and rotation are saved in JSON and Canvas SVG. KiCad places the edited connections on its own sheets.</p></section>';
}
function editorGeometry(d){
 const ports=new Map(d.components.map(c=>[c.ref,new Set(c.freePins||[])]));
 for(const pins of Object.values(d.nets))for(const pin of pins)ports.get(pin.split('.')[0])?.add(pin);
 const heights=[80,80,80];
 return d.components.map((c,index)=>{
   const spec=symbolCatalog[d.electrical.components[c.ref]?.model];
   const set=ports.get(c.ref);
   if(spec)for(const num of Object.keys(spec.pins))set.add(c.ref+'.'+num);
   const pins=[...set].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   const h=Math.max(100,60+Math.ceil(pins.length/2)*26);
   const col=index%3;
   const pos=c.canvas||{x:200+col*410,y:snapPoint(heights[col]+h/2),angle:0};
   heights[col]+=h+90;
   return {c,pins,h,pos,spec};
 });
}
function editorBounds(parts){
 const boxes=parts.map(({h,pos})=>{
   const [w,t]=pos.angle%180?[h/2,200]:[200,h/2];
   return [pos.x-w,pos.y-t,pos.x+w,pos.y+t];
 });
 const edge=(i,fn)=>fn(...boxes.map(box=>box[i]));
 const x=edge(0,Math.min)-50,y=edge(1,Math.min)-50;
 return {x,y,w:edge(2,Math.max)-x+50,h:edge(3,Math.max)-y+50};
}
function editorDrawing(d,state,parts){
 const positions=new Map(),bodies=[],wires=[],stubs=[];
 const issues=new Set(d.electrical.findings.map(([where])=>where));
 const badPins=new Set(d.pinReview.filter(row=>row.state==='Conflict').map(row=>row.pin));
 const connected=new Map();
 for(const [net,pins] of Object.entries(d.nets)){
   for(const p of pins)connected.set(p,net);
   if(pins.length<2)issues.add(net);
 }
 for(const {c,pins,pos,h,spec} of parts){
   const active=state.ref===c.ref;
   const bad=issues.has(c.ref)||pins.some(p=>issues.has(p)||badPins.has(p));
   const border=active?'#1264b3':bad?'#b13e2d':'#317765';
   const title=c.name.length>27?c.name.slice(0,26)+'…':c.name;
   let body='<g data-ref="'+esc(c.ref)+'" transform="translate('+pos.x+' '+pos.y+') rotate('+pos.angle+')">'+
     '<title>'+esc(c.ref+' · '+c.name)+'</title><rect x="-100" y="'+(-h/2)+'" width="200" height="'+h+'" rx="7" fill="'+(active?'#e8f3ff':'#ffffff')+'" stroke="'+border+'" stroke-width="'+(active?3:1.6)+'"/>'+
     '<text x="0" y="'+(19-h/2)+'" text-anchor="middle" font-size="14" font-weight="bold" fill="'+border+'">'+esc(c.ref)+'</text>'+
     '<text x="0" y="'+(36-h/2)+'" text-anchor="middle" font-size="11">'+esc(title)+'</text>';
   pins.forEach((p,i)=>{
     const side=i%2?1:-1;
     const x=side*100,y=56+26*Math.floor(i/2)-h/2;
     const rad=pos.angle*Math.PI/180;
     positions.set(p,{x:Math.round(pos.x+x*Math.cos(rad)-y*Math.sin(rad)),y:Math.round(pos.y+x*Math.sin(rad)+y*Math.cos(rad))});
     const num=p.split('.')[1],label=spec?.pins[num]?.label;
     const name=label&&label!=='~'&&label!==num?num+' '+label:num;
     const net=connected.get(p);
     const color=state.pin===p?'#cc6800':badPins.has(p)||issues.has(p)||issues.has(net)?'#b13e2d':net&&net===state.net?'#1264b3':net?'#14755e':'#82938e';
     if(net){
       const label=net.length>12?'#'+(Object.keys(d.nets).indexOf(net)+1)+' '+net.slice(-6):net;
       const base=side*119;
       const length=Math.min(76,label.length*6.6+7);
       const start=side<0?base-length:base;
       const opacity=state.net&&state.net!==net?0.5:1;
       stubs.push('<g data-net="'+esc(net)+'" transform="translate('+pos.x+' '+pos.y+') rotate('+pos.angle+')" opacity="'+opacity+'"><title>'+esc(net+' · '+p)+'</title>'+
         '<path d="M'+x+' '+y+'H'+base+'" stroke="'+color+'" stroke-width="1.6"/>'+
         '<rect x="'+start+'" y="'+(y-8)+'" width="'+length+'" height="16" rx="3" fill="'+color+'"/>'+
         '<text x="'+(start+length/2)+'" y="'+(y+3.5)+'" text-anchor="middle" font-size="10" fill="white">'+esc(label)+'</text></g>');
     }
     body+='<g data-pin="'+esc(p)+'"><title>'+esc(p+' · '+(net||'Unconnected')+' · '+name)+'</title>'+
       '<circle cx="'+x+'" cy="'+y+'" r="10" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="5" fill="'+(net||state.pin===p?color:'white')+'" stroke="'+color+'" stroke-width="2"/>'+
       '<text x="'+side*89+'" y="'+(y+4)+'" text-anchor="'+(side<0?'start':'end')+'" fill="'+color+'" font-size="11">'+esc(name.slice(0,13))+'</text></g>';
   });
   bodies.push(body+'</g>');
 }
 for(const [net,pins] of Object.entries(d.nets)){
   if(net!==state.net)continue;
   const points=pins.map(p=>positions.get(p)).filter(Boolean);
   const highlighted=net===state.net;
   const color=issues.has(net)?'#b13e2d':highlighted?'#1264b3':'#539081';
   let paths='';
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i];
     const mid=snapPoint((a.x+b.x)/2);
     paths+='M'+a.x+' '+a.y+'H'+mid+'V'+b.y+'H'+b.x;
   }
   if(paths)wires.push('<g data-net="'+esc(net)+'"><title>'+esc(net)+'</title><path d="'+paths+'" stroke="transparent" stroke-width="12" fill="none"/><path d="'+paths+'" stroke="'+color+'" stroke-width="'+(highlighted?3:1.6)+'" fill="none" opacity="'+(state.net&&!highlighted?0.35:1)+'"/></g>');
 }
 return '<defs><pattern id="editorGrid" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.7" fill="#b9cec6"/></pattern></defs><rect x="-100000" y="-100000" width="200000" height="200000" fill="url(#editorGrid)"/>'+wires.join('')+stubs.join('')+bodies.join('');
}
function bindCanvas(d){
 const s=editorState(d),svg=get('editScene'),partMenu=get('editParts'),netMenu=get('editNets');
 const panel=get('editPanel');
 function expand(){
   panel.classList.toggle('expanded',Boolean(s.expanded));
   get('editExpand').textContent=s.expanded?'Close expanded view':'Expand';
 }
 expand();
 get('editExpand').onclick=()=>{s.expanded=!s.expanded;expand()};
 const parts=editorGeometry(d);
 if(!s.initialized){
   const box=editorBounds(parts);
   s.zoom=Math.max(0.58,Math.min(1,900/box.w,510/box.h));
   s.x=box.x+(box.w-900/s.zoom)/2;
   s.y=box.h*s.zoom>510?box.y:box.y+(box.h-510/s.zoom)/2;
   s.initialized=true;
 }
 const findPart=ref=>parts.find(p=>p.c.ref===ref);
 const netFor=pin=>Object.keys(d.nets).find(net=>d.nets[net].includes(pin));
 const fields=['components','nets','netClasses','pinEvidence','levelChecks','audit','offers','documents'];
 const capture=()=>structuredClone(Object.fromEntries(fields.map(key=>[key,d[key]])));
 function finish(message,electrical){
   if(electrical)newRevision(d);
   s.version=d.revision;s.pin='';s.message=message;
   d.log.push(new Date().toISOString()+' · '+message);
   const before=get('editPanel').getBoundingClientRect().top;
   render();
   if(!s.expanded)window.scrollBy(0,get('editPanel').getBoundingClientRect().top-before);
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d))}
   catch{get('editHint').textContent='Browser storage full. Export design JSON now.'}
 }
 function change(message,update,electrical=true){
   const before=capture();
   update();
   if(electrical&&d.sheets){
     const problems=isolationIssues(d);
     if(problems.length){
       Object.assign(d,before);
       s.message=problems.join(' · ');s.pin='';render();return;
     }
   }
   if(electrical)delete d.levelChecks;
   const after=capture();
   const keys=fields.filter(key=>JSON.stringify(before[key])!==JSON.stringify(after[key]));
   if(!keys.length)return;
   s.undo.push({before,after,keys,message,electrical});
   if(s.undo.length>40)s.undo.shift();
   s.redo=[];
   finish(message,electrical);
 }
 function travel(from,to,backward){
   const item=from.at(-1);
   if(!item)return;
   const source=backward?item.after:item.before;
   const target=backward?item.before:item.after;
   if(item.keys.some(k=>JSON.stringify(d[k])!==JSON.stringify(source[k])))return note('Record changed outside the editor. Use a saved revision to avoid overwriting it.');
   from.pop();
   for(const key of item.keys)d[key]=structuredClone(target[key]);
   to.push(item);
   finish((backward?'Undo · ':'Redo · ')+item.message,item.electrical);
 }
 function view(){svg.setAttribute('viewBox',[s.x,s.y,900/s.zoom,510/s.zoom].join(' '))}
 function note(text){s.message=text;get('editHint').textContent=text}
 function draw(){
   svg.innerHTML=editorDrawing(d,s,parts);
   view();
   partMenu.value=s.ref;netMenu.value=s.net;
   get('netName').value=s.net;
   get('detachPin').disabled=!s.pin||!netFor(s.pin);
   get('renameNet').disabled=!s.net;
   get('editUndo').disabled=!s.undo.length;
   get('editRedo').disabled=!s.redo.length;
   get('removePart').disabled=!s.ref||parts.length===1;
   get('rotatePart').disabled=!s.ref;
   note(s.message||'Select a component or pin · '+d.electrical.findings.length+' electrical review items');
 }
 function zoom(factor,px=450,py=255){
   const previous=s.zoom;
   s.zoom=Math.max(0.025,Math.min(4,s.zoom*factor));
   s.x+=px*(1/previous-1/s.zoom);
   s.y+=py*(1/previous-1/s.zoom);
   view();
 }
 function chooseNet(net){
   s.net=net;s.pin='';
   s.message=net?net+' · '+d.nets[net].join(' · '):'';
   draw();
 }
 function selectPart(ref){
   s.ref=ref;
   const part=findPart(ref);
   s.message=part?ref+' · '+part.c.name:'';
   const problems=d.electrical.findings.filter(([key])=>key===ref||key.startsWith(ref+'.'));
   if(problems.length)s.message+=' · '+problems.map(row=>row.join(' ')).join(' · ');
 }
 function detach(pin){
   for(const [net,pins] of Object.entries(d.nets)){
     if(!pins.includes(pin))continue;
     d.nets[net]=pins.filter(p=>p!==pin);
     if(!d.nets[net].length){
       delete d.nets[net];
       if(d.netClasses)delete d.netClasses[net];
     }
   }
   if(d.pinEvidence)delete d.pinEvidence[pin];
   const component=findPart(pin.split('.')[0]).c;
   component.freePins=[...new Set([...(component.freePins||[]),pin])];
 }
 function wire(pin){
   const first=s.pin;
   if(first&&first!==pin&&first.split('.')[0]===pin.split('.')[0]&&/^(R|C)\d+\./.test(first))return note('These two terminals belong to the same passive component. Choose a different component.');
   if(!first||first===pin){
     s.pin=first?'':pin;
     s.net=netFor(pin)||'';
     s.ref=pin.split('.')[0];
     s.message=s.pin?pin+' · '+(s.net||'Open')+' · choose a second pin or disconnect':'';
     draw();return;
   }
   const a=netFor(first),b=netFor(pin);
   if(a&&b)return note(a===b?'These pins already share a net.':'Both pins have nets. Disconnect one pin first.');
   let name=a||b;
   if(!name){
     let i=1;
     while(Object.hasOwn(d.nets,'WIRE_'+i))i++;
     name='WIRE_'+i;
   }
   change('Connected '+first+' and '+pin+' on '+name,()=>{
     d.nets[name]=[...new Set([...(d.nets[name]||[]),first,pin])];
     s.net=name;
   });
 }
 partMenu.add(new Option('Find component',''));
 for(const {c} of parts)partMenu.add(new Option(c.ref+' · '+c.name,c.ref));
 netMenu.add(new Option('All nets',''));
 for(const net of Object.keys(d.nets))netMenu.add(new Option(net,net));
 if(!findPart(s.ref))s.ref='';
 if(!Object.hasOwn(d.nets,s.net))s.net='';
 partMenu.onchange=()=>{
   selectPart(partMenu.value);
   const part=findPart(s.ref);
   if(part){s.x=part.pos.x-450/s.zoom;s.y=part.pos.y-255/s.zoom}
   draw();
 };
 netMenu.onchange=()=>chooseNet(netMenu.value);
 get('zoomMore').onclick=()=>zoom(1.25);
 get('zoomLess').onclick=()=>zoom(0.8);
 get('zoomFit').onclick=()=>{
   const b=editorBounds(parts);
   s.zoom=Math.min(900/b.w,510/b.h);
   s.x=b.x;s.y=b.y;view();
 };
 get('editUndo').onclick=()=>travel(s.undo,s.redo,true);
 get('editRedo').onclick=()=>travel(s.redo,s.undo,false);
 get('cancelWire').onclick=()=>chooseNet('');
 get('rotatePart').onclick=()=>{
   const part=findPart(s.ref);
   change('Rotated '+s.ref,()=>{part.c.canvas={...part.pos,angle:(part.pos.angle+90)%360}},false);
 };
 get('removePart').onclick=()=>{
   const ref=s.ref;
   if(!ref||parts.length<=1)return;
   change('Removed '+ref,()=>{
     for(const endpoint of Object.values(d.nets).flat().filter(p=>p.startsWith(ref+'.')))detach(endpoint);
     d.components=d.components.filter(c=>c.ref!==ref);
     for(const field of ['audit','offers'])if(d[field])delete d[field][ref];
     if(d.documents)d.documents=d.documents.filter(doc=>doc.ref!==ref);
     s.ref='';s.net='';
   });
 };
 get('insertPart').onclick=()=>{
   const kind=get('insertKind').value;
   let i=1;
   while(findPart(kind+i))i++;
   const ref=kind+i;
   const name=get('insertValue').value.trim()||({R:'Resistor · value open',C:'Capacitor · value open',TP:'Test point'})[kind];
   const sheet=findPart(s.ref)?.c.sheet||1;
   change('Added '+ref+' · '+name,()=>{
     const canvas={x:snapPoint(s.x+450/s.zoom),y:snapPoint(s.y+255/s.zoom),angle:0};
     while(parts.some(p=>Math.abs(p.pos.x-canvas.x)<210&&Math.abs(p.pos.y-canvas.y)<p.h/2+60))canvas.y+=120;
     s.y=canvas.y-255/s.zoom;
     d.components.push({ref,name,role:d.sheets?d.sheets[sheet]:'Editor component',basis:'User-added · check value and package',url:'',canvas,...(d.sheets?{sheet}:{})});
     s.ref=ref;
   });
 };
 get('detachPin').onclick=()=>{
   const pin=s.pin;
   if(pin&&netFor(pin))change('Disconnected '+pin,()=>detach(pin));
 };
 get('renameNet').onclick=()=>{
   const old=s.net,next=get('netName').value.trim();
   if(!old||next===old)return;
   if(!/^[A-Za-z0-9][A-Za-z0-9_+-]{0,47}$/.test(next)||Object.hasOwn(Object.prototype,next))return note('Choose a valid net name starting with a letter or number.');
   if(Object.keys(d.nets).some(n=>n.toLowerCase()===next.toLowerCase()&&n!==old))return note('A net with that name already exists.');
   if(d.sheets&&['GND','GND_ISO','3V3_DIG','3V3_ISO','3V0_AFE'].includes(old))return note('The isolation review requires this rail name.');
   change('Renamed '+old+' to '+next,()=>{
     d.nets[next]=d.nets[old];delete d.nets[old];
     if(d.netClasses?.[old]){d.netClasses[next]=d.netClasses[old];delete d.netClasses[old]}
     for(const pin of d.nets[next])if(d.pinEvidence?.[pin])d.pinEvidence[pin].net=next;
     s.net=next;
   });
 };
 get('exportCanvas').onclick=()=>{
   const b=editorBounds(parts);
   const source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[b.x,b.y,b.w,b.h].join(' ')+'" font-family="Arial">'+editorDrawing(d,{},parts)+'</svg>';
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
   link.download='pcbs2-canvas.svg';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
 };
 const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
 let gesture;
 svg.onpointerdown=e=>{
   if(e.button!==0||gesture)return;
   const pin=e.target.closest('[data-pin]')?.dataset.pin;
   if(pin){wire(pin);return}
   const net=e.target.closest('[data-net]')?.dataset.net;
   if(net){chooseNet(net);return}
   const ref=e.target.closest('[data-ref]')?.dataset.ref;
   const part=findPart(ref);
   if(part){selectPart(ref);s.pin='';s.net=''}
   const origin=point(e);
   gesture={part,origin,start:part?{...part.pos}:{x:s.x,y:s.y},matrix:svg.getScreenCTM().inverse()};
   if(e.isTrusted)svg.setPointerCapture(e.pointerId);
   draw();
 };
 svg.onpointermove=e=>{
   if(!gesture)return;
   const {part,start,origin,matrix}=gesture;
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);
   const dx=p.x-origin.x,dy=p.y-origin.y;
   if(part){
     part.pos={...start,x:snapPoint(start.x+dx),y:snapPoint(start.y+dy)};
     svg.innerHTML=editorDrawing(d,s,parts);
   }else{s.x=start.x-dx;s.y=start.y-dy;view()}
 };
 svg.onpointerup=()=>{
   if(!gesture)return;
   const {part,start}=gesture;
   gesture=null;
   if(part&&(part.pos.x!==start.x||part.pos.y!==start.y))change('Moved '+part.c.ref,()=>{part.c.canvas=part.pos},false);
 };
 svg.onpointercancel=()=>{if(gesture?.part)gesture.part.pos=gesture.start;gesture=null;draw()};
 svg.onwheel=e=>{
   e.preventDefault();
   const p=point(e);
   zoom(e.deltaY<0?1.15:1/1.15,(p.x-s.x)*s.zoom,(p.y-s.y)*s.zoom);
 };
 svg.onkeydown=e=>{
   if(e.key==='Escape'){chooseNet('');s.expanded=false;expand()}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
     e.preventDefault();get(e.shiftKey?'editRedo':'editUndo').click();
   }
 };
 draw();
}
