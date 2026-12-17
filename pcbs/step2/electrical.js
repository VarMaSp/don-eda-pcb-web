'use strict';
function modelFor(c){
 const name=c.name.trim();
 if(name==='Raspberry Pi Pico (original)')return 'RaspberryPi_Pico';
 if(/^TMP117(?:[A-Z]*DRV[A-Z]*| · DRV WSON-6 candidate)$/i.test(name))return 'TMP117xxDRV';
 if(/^TMP117(?:[A-Z]*YBG[A-Z]*| · YBG DSBGA-6 candidate)$/i.test(name))return 'TMP117xxYBG';
 if(c.packageChanged)return '';
 if(/^R\d+$/.test(c.ref))return 'R';
 if(/^C\d+$/.test(c.ref))return 'C';
 if(/^TP\d+$/.test(c.ref))return 'TestPoint';
 if(/^Y\d+$/.test(c.ref))return 'Crystal';
 if(/^FB\d+$/.test(c.ref))return 'FerriteBead';
 if(name==='Red LED · MPN open')return 'LED';
 if(name==='Normally open switch')return 'SW_Push';
 return '';
}
function electricalReview(d){
 const components={},findings=[],nets=new Map();
 const issue=(ref,message)=>findings.push([ref,message]);
 for(const [net,pins] of Object.entries(d.nets)){
   for(const pin of pins)nets.set(pin,net);
 }
 const drivers=new Map(),inputs=[];
 for(const c of d.components){
   const model=modelFor(c);
   const spec=symbolCatalog[model];
   const item=components[c.ref]={model,footprint:'',usable:false};
   if(!spec){issue(c.ref,'Unresolved component or package. Draft block only.');continue}
   const connected=[...nets.keys()].filter(pin=>pin.startsWith(c.ref+'.'));
   const bad=connected.filter(pin=>!Object.hasOwn(spec.pins,pin.split('.')[1]));
   if(bad.length){issue(c.ref,'Unknown package pins · '+bad.join(', '));continue}
   if(model==='RaspberryPi_Pico'){
     const groundPins=Object.keys(spec.pins).filter(n=>spec.pins[n].label==='GND');
     const assigned=groundPins.map(n=>nets.get(c.ref+'.'+n));
     if(new Set(assigned).size!==1||!assigned[0]){issue(c.ref,'Stacked Pico ground pins require a common net.');continue}
   }
   for(const pin of connected){
     const [ref,num]=pin.split('.');
     const net=nets.get(pin);
     if(model==='RaspberryPi_Pico'){
       const expected={V3V3:'36',SDA:'6',SCL:'7',LED_DRIVE:'20',BUTTON_N:'19'}[net];
       if(expected&&num!==expected)issue(pin,'Pico example expects pin '+expected+' for '+net+'. Confirm firmware mapping.');
     }
   }
   item.usable=true;
   item.footprint=spec.footprint;
   if(c.sheet&&['C','R'].includes(model)&&!/0603/.test(c.name))item.footprint='';
   if(!item.footprint)issue(c.ref,'Choose the exact mechanical footprint.');
   for(const pad of spec.pads)if(!Object.hasOwn(spec.pins,pad))issue(c.ref,'Review extra footprint pad '+pad+' against the package drawing.');
   for(const [num,pin] of Object.entries(spec.pins)){
     const endpoint=c.ref+'.'+num,net=nets.get(endpoint);
     if(spec.footprint&&!spec.pads.includes(num))issue(endpoint,'Missing footprint pad.');
     if(!net){
       if(['input','power_in'].includes(pin.kind)||pin.label==='GND')issue(endpoint,'Unconnected '+pin.label+' · confirm required bias or supply.');
       continue;
     }
     if(pin.label==='GND'&&!/GND|GROUND|RETURN/i.test(net))issue(endpoint,'Ground assigned to '+net+'.');
     if(['output','power_out'].includes(pin.kind)){
       if(!drivers.has(net))drivers.set(net,[]);
       drivers.get(net).push(endpoint);
     }
     if(pin.kind==='input'||pin.kind==='power_in')inputs.push({net,endpoint});
     if(model.startsWith('TMP117')){
       const expected=net.replace(/^N\d+_/,'');
       if(['SDA','SCL','ALERT','ADD0','GND'].includes(expected)&&expected!==pin.label&&!(pin.label==='ADD0'&&['GND','SDA','SCL'].includes(expected)))issue(endpoint,'Expected '+expected+' but assigned '+pin.label);
       if(expected==='PWR'&&pin.label!=='V+')issue(endpoint,'Supply is assigned to '+pin.label);
     }
   }
 }
 for(const [net,list] of drivers)if(list.length>1)issue(net,'Multiple outputs · '+list.join(', '));
 for(const {net,endpoint} of inputs){
   if(drivers.has(net))continue;
   const peers=d.nets[net].filter(p=>p!==endpoint);
   const possible=peers.some(p=>{
     const [ref,num]=p.split('.');
     const entry=components[ref];
     return entry?.usable&&(['bidirectional','open_collector'].includes(symbolCatalog[entry.model].pins[num]?.kind)||entry.model==='R');
   });
   if(peers.length===0)issue(endpoint,'Floating input on '+net+'.');
   else if(!possible)issue(endpoint,'No known driver on '+net+'. Check external sources.');
 }
 return {components,findings};
}
function electricalPanel(d){
 const info=d.electrical;
 const rows=d.components.map(c=>{
   const part=info.components[c.ref],spec=symbolCatalog[part.model];
   return [c.ref,part.usable?spec.source:'Draft block',part.footprint||'Open',part.usable?Object.keys(spec.pins).length:'—'];
 });
 const pins=d.pinReview.map(row=>{
   const [ref,num]=row.pin.split('.');
   const entry=info.components[ref];
   const pin=entry.usable?symbolCatalog[entry.model].pins[num]:null;
   return [row.net,row.pin,pin?.label||'Unresolved',pin?.kind||'Unknown'];
 });
 return '<details id="electrical"><summary>Electrical review · '+rows.filter(r=>r[1]!=='Draft block').length+' of '+rows.length+' symbols matched · '+info.findings.length+' findings</summary>'+
 '<p>KiCad 9 library candidates. Check package dimensions, pad mapping, ratings and assembly choices before layout. Defaults include 0603 passives and a through-hole Pico module.</p>'+
 table(['Ref','KiCad symbol','Proposed footprint','Pins'],rows)+table(['Location','Review item'],info.findings)+table(['Net','Endpoint','Function','Electrical type'],pins)+'</details>';
}
function addSensorSupport(d,ref,model,supply,ground,bus){
 const map=tiPins[model];
 const wire=(net,pin)=>{
   const pins=d.nets[net]??=[];
   if(!pins.includes(pin))pins.push(pin);
 };
 const add=(kind,value,a,b,role)=>{
   let i=kind==='R'?3:1;
   while(d.components.some(c=>c.ref===kind+i))i++;
   const id=kind+i;
   d.components.push({ref:id,name:value,role,basis:'TMP117 supporting circuit candidate · verify against bus and supply limits',url:tiSheet});
   wire(a,id+'.1');wire(b,id+'.2');
 };
 wire(ground,ref+'.'+map.GND);
 wire(ground,ref+'.'+map.ADD0);
 add('C','100 nF X7R candidate',supply,ground,'Local bypass');
 for(const net of bus)add('R','4.7 kΩ candidate',supply,net,'I²C pull-up');
 d.log.push(ref+' · added local bypass, ground address strap and pull-ups. Check bus capacitance and other pull-ups.');
}
function placeLibraryPart(c,spec,pins,child,x,y,lib,instances,path){
 const id=()=>crypto.randomUUID();
 const quote=value=>JSON.stringify(String(value).replace(/[\x00-\x1f]/g,' '));
 const font='(effects (font (size 1.27 1.27)))';
 const key='PCBS2:Part_'+c.ref;
 const shape=spec.shape.replaceAll('"'+spec.source.split(':')[1]+'_','"Part_'+c.ref+'_');
 const footprint='(property "Footprint" '+quote(spec.footprint)+' (at 0 0 0) (effects (font (size 1 1)) (hide yes)))';
 lib.push('(symbol "'+key+'" (in_bom yes) (on_board yes) (property "Reference" "'+c.ref+'" (at 0 5.08 0) '+font+') (property "Value" '+quote(c.name)+' (at 0 7.62 0) '+font+') '+footprint+' '+shape+')');
 const x0=(x+28)*2.54,y0=(y+19)*2.54;
 const pinIds=Object.keys(spec.pins).map(n=>'(pin "'+n+'" (uuid '+id()+'))').join(' ');
 instances.push('(symbol (lib_id "'+key+'") (at '+x0+' '+y0+' 0) (unit 1) (in_bom yes) (on_board yes) (dnp '+(/^DNP/.test(c.name)?'yes':'no')+') (uuid '+id()+') '+
   '(property "Reference" "'+c.ref+'" (at '+(x0+27)+' '+(y0-9)+' 0) '+font+') (property "Value" '+quote(c.name)+' (at '+(x0+27)+' '+(y0-6)+' 0) '+font+') '+footprint+' '+pinIds+
   ' (instances (project "pcbs2" (path "'+path+'" (reference "'+c.ref+'") (unit 1)))))');
 const locations=new Set();
 for(const {num,net} of pins){
   const p=spec.pins[num];
   const px=(x0+p.x).toFixed(3),py=(y0-p.y).toFixed(3);
   const location=px+' '+py;
   if(locations.has(location))continue;
   locations.add(location);
   const angle=(p.angle+180)%360;
   const align=angle===180||angle===270?'right':'left';
   instances.push((child?'(global_label '+quote(net)+' (shape bidirectional)':'(label '+quote(net))+
     ' (at '+location+' '+angle+') (effects (font (size 1.27 1.27)) (justify '+align+' bottom)) (uuid '+id()+'))');
 }
}
