'use strict';
function engineeringSheets(d){
 if(d.sheets)return;
 const buckets=new Map();
 for(const c of d.components){
   const text=c.name+' '+c.role;
   const group=/power|battery|regulat|charger|supply|converter|PMIC/i.test(text)?'Power':
     /sensor|analog|AFE|ADC|optic|camera|measurement/i.test(text)?'Acquisition':
     /MCU|processor|controller|FPGA|Pico|memory|CPU|logic/i.test(text)?'Processing':
     /interface|USB|radio|wireless|connector|ethernet|display|bus|network/i.test(text)?'Interfaces':'Peripherals';
   if(!buckets.has(group))buckets.set(group,[]);
   buckets.get(group).push(c);
 }
 d.groups=['System overview'];
 for(const [name,parts] of buckets){
   for(let start=0;start<parts.length;start+=8){
     const index=d.groups.length;
     d.groups.push(name+(start?' · '+(start/8+1):''));
     for(const c of parts.slice(start,start+8))c.group=index;
   }
 }
}
function groupedView(d){
 const groups=new Map(d.components.map(c=>[c.ref,c.group]));
 const buses=[];
 for(const [net,pins] of Object.entries(d.nets)){
   const ids=[...new Set(pins.map(p=>groups.get(p.split('.')[0])))];
   if(ids.length>1)buses.push([net,ids.map(id=>d.groups[id]).join(' ↔ ')]);
 }
 return '<h3>System overview</h3>'+d.groups.slice(1).map((g,i)=>'<a href="#group'+(i+1)+'">'+esc(g)+'</a>').join(' · ')+
 table(['Cross-sheet net','Connected sheets'],buses)+d.groups.slice(1).map((name,i)=>{
   const subset=d.components.filter(c=>c.group===i+1);
   return '<section class="drawing" id="group'+(i+1)+'"><h3>'+esc(name)+'</h3>'+schematic({...d,components:subset})+'</section>';
 }).join('');
}

function nativeSchematic(d,child){
 const id=()=>crypto.randomUUID();
 const root=id(),lib=[],instances=[];
 const path=child?child.path:'/'+root;
 const quote=value=>JSON.stringify(String(value).replace(/[\x00-\x1f]/g,' '));
 const mm=n=>(n*2.54).toFixed(2);
 const font='(effects (font (size 1.27 1.27)))';
 const at=(x,y)=>'(at '+mm(x)+' '+mm(y)+' 0)';
 const prop=(name,value,x,y)=>'(property '+quote(name)+' '+quote(value)+' '+at(x,y)+' '+font+')';
 const rows=new Map(d.components.map(c=>[c.ref,[]]));
 for(const [net,pins] of Object.entries(d.nets)){
   for(const pin of pins){
     const [ref,num]=pin.split('.');
     if(!rows.has(ref))continue;
     if(rows.get(ref).some(p=>p.num===num))throw Error('Resolve duplicate pin '+pin+' before CAD export.');
     rows.get(ref).push({net,num});
   }
 }
 let x=10,y=15,bottom=0;
 for(const c of d.components){
   const pins=rows.get(c.ref);
   const resolved=d.electrical?.components[c.ref];
   if(resolved?.usable){
     if(y+41>120&&y>15){x+=85;y=15}
     placeLibraryPart(c,{...symbolCatalog[resolved.model],footprint:resolved.footprint},pins,child,x,y,lib,instances,path);
     y+=41;
     bottom=Math.max(bottom,y);
     continue;
   }
   const height=Math.max(6,pins.length*2+2);
   if(y+height>120&&y>15){x+=85;y=15}
   const name='Block_'+c.ref;
   const key=quote('PCBS2:'+name);
   const geometry='(rectangle (start 0 0) (end '+mm(30)+' -'+mm(height)+') (stroke (width 0.254) (type default)) (fill (type background)))';
   const contacts=pins.map(({num},i)=>'(pin passive line (at '+mm(33)+' -'+mm(2+i*2)+' 180) (length 7.62) (name '+quote(num)+' '+font+') (number '+quote(num)+' '+font+'))');
   lib.push('(symbol '+key+' (in_bom yes) (on_board yes) '+prop('Reference',c.ref,15,3)+prop('Value',c.name,15,1)+' (symbol "'+name+'_0_1" '+geometry+') (symbol "'+name+'_1_1" '+contacts.join(' ')+'))');
   const pinsText=pins.map(p=>'(pin '+quote(p.num)+' (uuid '+id()+'))').join(' ');
   instances.push('(symbol (lib_id '+key+') '+at(x,y)+' (unit 1) (in_bom yes) (on_board yes) (uuid '+id()+') '+prop('Reference',c.ref,x+15,y-3)+prop('Value',c.name,x+15,y-1)+' '+pinsText+' (instances (project "pcbs2" (path "'+path+'" (reference '+quote(c.ref)+') (unit 1)))))');
   pins.forEach(({net},i)=>{
     const line=y+2+i*2;
     instances.push('(wire (pts (xy '+mm(x+33)+' '+mm(line)+') (xy '+mm(x+37)+' '+mm(line)+')) (stroke (width 0) (type default)) (uuid '+id()+'))');
     instances.push((child?'(global_label '+quote(net)+' (shape bidirectional)':'(label '+quote(net))+' '+at(x+37,line)+' (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid '+id()+'))');
   });
   y+=height+9;
   bottom=Math.max(bottom,y);
 }
 if(x>4600||bottom>4600)throw Error('Design exceeds single-sheet export size.');
 if(child)child.symbols.push(...lib);
 return '(kicad_sch (version 20231120) (generator "pcbs2") (uuid '+root+') (paper "User" '+mm(Math.max(166,x+85))+' '+mm(Math.max(130,bottom+10))+') (title_block (title "Engineering draft - verify electrical types / verify packages")) (lib_symbols '+lib.join('\n')+') '+instances.join('\n')+' (sheet_instances (path "/" (page "1"))))';
}
function engineeringPanel(d){
 const checks=d.levelChecks||{};
 const rows=Object.entries(checks).map(([net,v])=>[net,v.voh,v.vih,v.vol,v.vil,v.maximum,v.limit,levelResult(v)]);
 return calculationPanel(d)+'<details id="engineering"><summary>Interface checks and manufacturer PDFs</summary>'+
 '<p>Use the project ZIP for hierarchy and local symbols. The single sheet has embedded symbols only. Unmatched blocks use passive pins. Replace placeholders and assign footprints before electrical sign-off.</p>'+
 '<form id="levels"><label>Net<select name="net">'+Object.keys(d.nets).map(n=>'<option>'+esc(n)+'</option>').join('')+'</select></label>'+
 Object.entries({voh:'Driver VOH min',vih:'Receiver VIH min',vol:'Driver VOL max',vil:'Receiver VIL max',maximum:'Driver peak',limit:'Receiver absolute max'}).map(([key,label])=>'<label>'+label+' (V)<input type="number" step="any" required name="'+key+'"></label>').join('')+
 '<button>Check voltage margins</button></form>'+table(['Net','VOH','VIH','VOL','VIL','Peak','Limit','Result'],rows)+
 '<form id="extract"><label>Manufacturer PDF<input required type="file" accept=".pdf" name="pdf"></label><label>Component<select name="ref">'+d.components.map(c=>'<option>'+esc(c.ref)+'</option>').join('')+'</select></label><label>Part number as printed<input name="part" required maxlength="50"></label><button>Extract pin evidence</button></form>'+
 '<p>Text matches are candidates. Confirm the package column and page before mapping a pin. Scans require a text layer.</p>'+
 (d.documents||[]).map(doc=>'<h4>'+esc(doc.ref+' · '+doc.part+' · '+doc.file)+'</h4>'+compareExtract(d,doc)+table(['Page','Signal','Pin candidates','Source text'],doc.rows)).join('')+'</details>';
}
function levelResult(v){
 const high=v.voh-v.vih,low=v.vil-v.vol,headroom=v.limit-v.maximum;
 const valid=v.vol<v.voh&&v.vil<v.vih&&v.maximum>=v.voh&&v.limit>=v.vih;
 return (valid&&Math.min(high,low,headroom)>0?'Positive':'Review')+' · high '+high.toFixed(3)+' V · low '+low.toFixed(3)+' V · peak headroom '+headroom.toFixed(3)+' V';
}
async function pdfEvidence(file,part){
 if(!part||file.size>30000000)throw Error('Enter a part number and select a PDF under 30 MB.');
 const task=pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWorkerFetch:false});
 try{
   const pdf=await task.promise;
   let found=false;
   const rows=[];
   for(let page=1;page<=Math.min(300,pdf.numPages);page++){
     const content=await (await pdf.getPage(page)).getTextContent();
     const lines=new Map();
     for(const item of content.items){
       if(!item.str)continue;
       const y=Math.round(item.transform[5]/2);
       if(!lines.has(y))lines.set(y,[]);
       lines.get(y).push(item);
     }
     for(const line of lines.values()){
       const text=line.sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str).join(' ').replace(/\s+/g,' ').trim();
       if(text.toUpperCase().includes(part.toUpperCase()))found=true;
       const match=text.match(/^([A-Z][A-Z0-9_+/-]{0,19})\s+([A-Z]?\d{1,3}(?:\s+[A-Z]\d{1,3})?)(?=\s|$)/)||
          text.match(/^(?<number>[A-Z]?\d{1,3})\s+(?<signal>[A-Z][A-Z0-9_+/-]{0,19})(?=\s|$)/);
       if(match&&rows.length<200)rows.push([page,match.groups?.signal||match[1],match.groups?.number||match[2],text.slice(0,160)]);
     }
   }
   if(!found||!rows.length)throw Error('No matching part or readable pin rows in the first 300 pages.');
   return rows;
 }finally{await task.destroy()}
}
function bindEngineering(d){
 get('cadProject').onclick=()=>{
   try{
     const link=document.createElement('a');
     link.href=URL.createObjectURL(new Blob([cadArchive(d)],{type:'application/zip'}));
     link.download='pcbs2-kicad.zip';
     link.click();
     setTimeout(()=>URL.revokeObjectURL(link.href),2000);
   }catch(error){status(error.message)}
 };
 function saveTool(message){
   d.log.push(message);
   render();
   get('engineering').open=true;
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d));status(message)}catch{status('Export JSON to retain these changes.')}
 }
 const calculator=get('calculate');
 const inputs=calculator.elements;
 inputs.kind.onchange=()=>{
   calculator.querySelectorAll('span').forEach((label,i)=>label.textContent=formulas[inputs.kind.value][i]);
   inputs.a.value=inputs.b.value='';
 };
 inputs.kind.onchange();
 calculator.onsubmit=e=>{
   e.preventDefault();
   const kind=inputs.kind.value;
   const a=inputs.a.valueAsNumber,b=inputs.b.valueAsNumber;
   try{
     const result=circuitCalculation(kind,a,b);
     (d.calculations??=[]).push([kind,formulas[kind][0]+' = '+a,formulas[kind][1]+' = '+b,result]);
     saveTool(kind+' · '+result);
     get('calculations').open=true;
   }catch(error){status(error.message)}
 };
 get('levels').onsubmit=e=>{
   e.preventDefault();
   const {net,...values}=Object.fromEntries(new FormData(e.target));
   for(const key of Object.keys(values))values[key]=Number(values[key]);
   (d.levelChecks??={})[net]=values;
   saveTool(net+' · '+levelResult(values));
 };
 get('extract').onsubmit=async e=>{
   e.preventDefault();
   const {ref,part,pdf}=Object.fromEntries(new FormData(e.target));
   const revision=d.revision;
   status('Reading PDF locally…');
   try{
     const rows=await pdfEvidence(pdf,part.trim());
     if(current!==d||d.revision!==revision)return;
     (d.documents??=[]).push({ref,part,file:pdf.name,rows});
     saveTool(ref+' · '+pdf.name+' · '+rows.length+' candidate rows');
   }catch(error){status(error.message)}
 };
 get('native').onclick=()=>{
   try{
     const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([nativeSchematic(d)],{type:'text/plain'}));
     a.download='pcbs2.kicad_sch';
     a.click();
     setTimeout(()=>URL.revokeObjectURL(a.href),2000);
   }catch(error){status(error.message)}
 };
}
function cadArchive(d){
 const root=crypto.randomUUID();
 const files={},symbols=[],sheets=[];
 const names=d.sheets||d.groups;
 const used=new Set();
 for(const pins of Object.values(d.nets)){
   for(const pin of pins){
     if(used.has(pin))throw Error('Resolve duplicate pin '+pin+' before CAD export.');
     used.add(pin);
   }
 }
 for(let i=1;i<names.length;i++){
   const uuid=crypto.randomUUID();
   const file='sheet-'+i+'.kicad_sch';
   const components=d.components.filter(c=>(d.sheets?c.sheet:c.group)===i);
   files[file]=nativeSchematic({...d,components},{path:'/'+root+'/'+uuid,symbols});
   const x=20+90*((i-1)%4),y=35+45*Math.floor((i-1)/4);
   const font='(effects (font (size 1.5 1.5)) (justify left))';
   sheets.push('(sheet (at '+x+' '+y+') (size 74 24) (stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0)) (uuid '+uuid+') '+
    '(property "Sheetname" '+JSON.stringify(names[i])+' (at '+x+' '+(y-2)+' 0) '+font+') '+
    '(property "Sheetfile" "'+file+'" (at '+x+' '+(y+26)+' 0) '+font+') '+
    '(instances (project "pcbs2" (path "/'+root+'" (page "'+(i+1)+'")))))');
 }
 files['pcbs2.kicad_sch']='(kicad_sch (version 20231120) (generator "pcbs2") (uuid '+root+') (paper "User" 420 '+Math.max(297,90+45*Math.ceil(sheets.length/4))+') (title_block (title "Draft - global labels / verify types / packages pending")) (lib_symbols) '+sheets.join('\n')+' (sheet_instances (path "/" (page "1"))))';
 files['PCBS2.kicad_sym']='(kicad_symbol_lib (version 20231120) (generator "pcbs2") '+symbols.map(s=>s.replace('(symbol "PCBS2:', '(symbol "')).join('\n')+')';
 files['sym-lib-table']='(sym_lib_table (version 7) (lib (name "PCBS2")(type "KiCad")(uri "${KIPRJMOD}/PCBS2.kicad_sym")(options "")(descr "")))';
 files['pcbs2.kicad_pro']='{}';
 files['SYMBOLS.txt']='Library geometry and pin data adapted from KiCad 9 libraries by KiCad contributors. CC BY-SA 4.0 with KiCad library exception. https://www.kicad.org/libraries/license/ https://creativecommons.org/licenses/by-sa/4.0/';
 files['pcbs2-design.json']=JSON.stringify(d,null,2);
 return fflate.zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,fflate.strToU8(v)])));
}
function circuitCalculation(kind,a,b){
 if(!(a>0&&b>0&&Number.isFinite(a)&&Number.isFinite(b)))throw Error('Enter two positive values.');
 switch(kind){
   case 'RC cutoff':return (1e9/(2*Math.PI*a*b)).toPrecision(5)+' Hz';
   case 'Series resistance':return (1000*a/b).toPrecision(5)+' Ω · '+(a*b).toPrecision(5)+' mW';
   case 'Linear regulator loss':return (a*b).toPrecision(5)+' mW';
   case 'I²C pull-up ceiling':return (1000*a/(0.8473*b)).toPrecision(5)+' Ω · verify sink current separately';
   case 'Battery runtime':return (a/b).toPrecision(5)+' h · constant load estimate';
 }
}
const formulas={
 'RC cutoff':['Resistance (Ω)','Capacitance (nF)'],
 'Series resistance':['Voltage drop (V)','Current (mA)'],
 'Linear regulator loss':['Input minus output (V)','Load current (mA)'],
 'I²C pull-up ceiling':['30–70% rise time (ns)','Bus capacitance (pF)'],
 'Battery runtime':['Usable capacity (mAh)','Average battery current (mA)']
};
function calculationPanel(d){
 return '<details id="calculations"><summary>Circuit calculations</summary><form id="calculate"><select name="kind">'+Object.keys(formulas).map(k=>'<option>'+k+'</option>').join('')+'</select><label><span></span><input type="number" required step="any" name="a"></label><label><span></span><input type="number" required step="any" name="b"></label><button>Calculate and record</button></form>'+
 table(['Calculation','Input A','Input B','Result'],d.calculations||[])+'</details>';
}
function compareExtract(d,doc){
 const matches=[];
 for(const row of d.pinReview){
   if(!row.pin.startsWith(doc.ref+'.'))continue;
   const signal=row.net.replace(/^N\d+_/,'');
   const numbers=doc.rows.filter(record=>record[1]===signal).flatMap(record=>record[2].split(' '));
   if(!numbers.length)continue;
   const pin=row.pin.split('.')[1];
   const result=/^P\d+_/.test(pin)?'Logical pin':numbers.includes(pin)?'Candidate number found':'Number absent · review';
   matches.push([row.pin,signal,[...new Set(numbers)].join(', '),result]);
 }
 return table(['Endpoint','Signal','Extracted numbers','Cross-check'],matches);
}
