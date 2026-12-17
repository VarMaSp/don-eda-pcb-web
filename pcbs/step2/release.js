'use strict';
const tiSheet='https://www.ti.com/lit/ds/symlink/tmp117.pdf#page=4';
const tiPins={
 DRV:{SDA:'6',SCL:'1',GND:'2',ADD0:'4',ALERT:'3',VPLUS:'5'},
 YBG:{SDA:'A1',SCL:'A2',GND:'B2',ADD0:'C1',ALERT:'C2',VPLUS:'B1'}
};
function comparePin(part,net,pin){
 const name=part.toUpperCase();
 if(!/\bTMP117(?:[AMN]?(?:DRV|YBG)[A-Z0-9]*|\b)/.test(name))return 'Manual review';
 const packages=Object.keys(tiPins).filter(code=>name.includes(code));
 if(packages.length!==1)return 'Package unresolved';
 const signal=net.replace(/^N\d+_/,'');
 if(['GND','SDA','SCL'].includes(signal)&&pin.split('.')[1]===tiPins[packages[0]].ADD0)return 'Address strap · check intended address';
 const expected=tiPins[packages[0]][signal];
 if(!expected)return 'Function unresolved';
 return expected===pin.split('.')[1]?'Table match':'Mismatch · expected '+expected;
}
function newRevision(d){

 if(d.cad||d.tests?.length)(d.reviewHistory??=[]).push({revision:d.revision,cad:d.cad,tests:d.tests});
 d.revision=crypto.getRandomValues(new Uint32Array(4)).join('-');
 delete d.cad;delete d.verifiedFiles;
 d.tests=[];
}
function releasePanel(d){
 const entries=d.pinReview.map(r=>[r.pin,r.net,comparePin(r.part,r.net,r.pin)]);
 const issues=entries.filter(r=>r[2].startsWith('Mismatch'));
 const cad=d.cad;
 const tests=d.tests||[];
 const kinds=['Power rails','Functional operation','Thermal performance','Independent review'];
 const pending=kinds.filter(kind=>tests.filter(t=>t.kind===kind).at(-1)?.result!=='Pass');
 const blocked=releaseChecks(d,readProject('pcbs1-v1')).some(check=>!check.pass);
 const summary=cad?'<p>'+esc(cad.name)+' · '+cad.findings.length+' ERC findings · '+cad.missing.length+' unmatched design nets · '+cad.extra.length+' additional CAD nets</p><p>Unconnected pins · '+esc(cad.unconnected?.join(', ')||'None reported')+'</p>'+
 table(['Sheet','Severity','Finding'],cad.findings)+table(['Difference','Endpoints'],[...cad.missing.map(p=>['Design only',p.join(', ')]),...cad.extra.map(p=>['CAD only',p.join(', ')])])+
 '<p style="overflow-wrap:anywhere">'+(cad.scope==='project-directory'?'Project directory':'Root schematic')+' SHA-256 · '+esc(cad.hash)+'</p>':'<p>KiCad report pending</p>';
 return '<section class="readiness"><small>PRODUCTION REVIEW</small><p>Unmatched blocks use passive pins. Confirm electrical types and package assignments in CAD. Voltage entries cover logic levels only. Other net types require independent review.</p><h3>'+(blocked?'Release on hold':'Recorded checks clear · final sign-off required')+'</h3>'+
 '<p>'+issues.length+' pin mismatches · '+pending.length+' evidence categories pending</p>'+
 '<details><summary>Manufacturer pin comparison</summary><p>Static TMP117 DRV and YBG mappings from <a href="'+tiSheet+'">TI Rev D, table 5-1</a>. Generic power nets need a confirmed function. Other devices require manual review.</p>'+
 table(['Endpoint','Net','Comparison'],entries)+'</details><details><summary>KiCad electrical review</summary>'+summary+
 '<form id="cadForm"><p>Export design JSON. Save the <a download href="check_kicad.py">Python checker</a> beside the JSON and corresponding native schematic. With KiCad 9 installed, run <code>python check_kicad.py pcbs2-design.json board.kicad_sch</code> using your filenames. Load the resulting .erc.json below. Comparison checks endpoint groups only.</p><label>Import checker result<input type="file" id="cadFile" accept=".json"></label></form></details>'+
 '<details><summary>Prototype and reviewer evidence</summary><p>Pending · '+esc(pending.join(', ')||'None')+'</p>'+
 table(['Category','Result','Board / reviewer','Acceptance criteria and observations','Record','UTC'],tests.map(t=>[t.kind,t.result,t.by,t.notes,t.record,t.time]))+
 '<form id="bench"><label>Category<select name="kind">'+kinds.map(k=>'<option>'+k+'</option>').join('')+'</select></label><label>Result<select name="result"><option>Fail</option><option>Pass</option></select></label><label>Board revision and reviewer<input name="by" required maxlength="150"></label><label>Acceptance criteria and measured results or review findings<textarea name="notes" required maxlength="2000"></textarea></label><label>Evidence file or record ID<input name="record" required maxlength="250"></label><button>Record evidence</button></form></details><p>Pin edits archive previous review evidence in the design JSON and start a new review.</p></section>';
}
function connectReview(d){
 function save(message){
   d.log.push(new Date().toISOString()+' '+message);
   render();
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d));status(message)}
   catch{status('Storage unavailable. Export JSON to keep this record.')}
 }
 get('bench').onsubmit=e=>{
   e.preventDefault();
   const test=Object.fromEntries(new FormData(e.target));
   if(Object.values(test).some(value=>!value.trim()))return status('Complete all evidence fields.');
   (d.tests??=[]).push({...test,time:new Date().toISOString()});
   save(test.kind+' recorded · '+test.result);
 };
 get('cadFile').onchange=async e=>{
   const revision=d.revision;
   try{
     const file=e.target.files[0];
     if(!file||file.size>25000000)throw Error();
     const data=JSON.parse(await file.text());
     if(current!==d||revision!==d.revision)return;
     if(data.format!=='pcbs2-kicad-1'||data.revision!==revision)throw Error();
     if(!/^[a-f0-9]{64}$/.test(data.sha256)||!Array.isArray(data.erc.sheets)||!data.erc.sheets.length)throw Error();
     for(const list of [data.missing,data.extra]){
       if(!Array.isArray(list)||!list.every(group=>Array.isArray(group)&&group.every(p=>typeof p==='string')))throw Error();
     }
     const findings=data.erc.sheets.flatMap(sheet=>sheet.violations.map(v=>[sheet.path,v.severity,v.description]));
     if(d.cad&&d.cad.hash!==data.sha256){
       (d.reviewHistory??=[]).push({revision,tests:d.tests,cad:d.cad});
       d.tests=[];
     }
     if(data.unconnected!==undefined&&(!Array.isArray(data.unconnected)||!data.unconnected.every(p=>typeof p==='string')))throw Error();
     if(d.cad?.hash!==data.sha256)delete d.verifiedFiles;
     d.cad={unconnected:data.unconnected,name:data.schematic,hash:data.sha256,scope:data.scope,findings,renamed:data.renamed,missing:data.missing,extra:data.extra};
     save('Imported KiCad report for '+data.schematic+' · '+findings.length+' findings.');
   }catch{status('Invalid or outdated checker report. Run the checker with this revision’s JSON.')}
 };
}
