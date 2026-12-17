'use strict';
const projectKey='pcbs2-design-v1';
function readProject(key){
 try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
function baseline(one){
 return {brief:one.brief,domain:one.domain,nodes:one.nodes,edges:one.edges,parts:one.parts||[],
   approvals:one.approvals||{},requirements:one.requirements||[],budget:one.budget||[],reviewNotes:one.reviewNotes||{},
   railReview:one.railReview||null,review:one.review||'',sources:one.sources||[]};
}
function projectChanges(one,two){
 if(!one||!two)return ['Missing stage'];
 const before=two.inputSnapshot||baseline({...two,...two.architecture,review:two.domainReview,sources:[]});
 const next=baseline(one);
 return Object.keys(next).filter(key=>JSON.stringify(key==='approvals'?(before[key]||{}):before[key])!==JSON.stringify(next[key]));
}
function projectLink(one,two){
 if(!one||!two)return 'Awaiting both stages';
 if(two.origin==='Idea prompt')return 'Independent Step 2 draft';
 const changes=projectChanges(one,two);
 return changes.length?'Step 1 differs · '+changes.join(', '):'Step 1 inputs match';
}
function workspaceCheckpoint(one,two,label){
 const key='pcbs-workspace-revisions';
 const revisions=readProject(key)||[];
 const entry={label,date:new Date().toISOString(),steps:[one,two,readProject('pcbs3-layout-v1')]};
 localStorage.setItem(key,JSON.stringify([entry,...revisions].slice(0,10)));
}
function releaseChecks(d,one){
 const cad=d.cad;
 const purchase=purchasePlan(d);
 const checks=[];
 const add=(name,pass,detail)=>checks.push({name,pass:Boolean(pass),detail});
 const linked=d.origin!=='Idea prompt';
 const changes=projectChanges(one,d);
 add('Architecture',linked&&!changes.length,projectLink(one,d));
 const open=d.requirements.filter(r=>!String(d.reviewNotes?.[JSON.stringify(r)]||'').trim()).length;
 add('Requirements',d.requirements.length&&open===0,open+' missing review notes across '+d.requirements.length+' requirements');
 const rows=linkedFindings(d),gaps=rows.filter(r=>r.issues.length);
 add('Requirement implementation',rows.length&&!gaps.length,gaps.map(r=>r.id+' '+r.requirement+' · '+r.issues.join(', ')).join(' | ')||'All requirement links accounted for');
 for(const [ref,record] of Object.entries(d.corners||{})){
  const c=d.components.find(c=>c.ref===ref);
  add('Linear regulator limits '+ref,c?.name===record.part&&regulatorMargin(record.values).pass,record.source);
 }
 const findings=d.readiness.items.length;
 add('Engineering review',!findings,findings+' open findings');
 const pins=d.pinReview.filter(row=>row.state!=='User checked'||comparePin(row.part,row.net,row.pin).startsWith('Mismatch'));
 add('Pin evidence',d.pinReview.length&&!pins.length,pins.length+' open or conflicting endpoints');
 const types=d.electrical.findings.length;
 add('Electrical and package checks',!types,types+' review items');
 const margins=Object.values(d.levelChecks||{});
 const violations=margins.filter(v=>levelResult(v).startsWith('Review')).length;
 add('Logic margins',margins.length&&!violations,violations+' issues in '+margins.length+' recorded checks');
 const missing=d.components.filter(c=>!auditPassed(d,c)).length;
 add('Parts and probe access',!missing,missing+' incomplete records');
 add('Sourcing',purchase.covered===purchase.lines.length,purchase.covered+' of '+purchase.lines.length+' lines covered');
 const errors=cad?(cad.renamed?.length||0)+cad.findings.length+cad.missing.length+cad.extra.length+(cad.unconnected?.length||0):0;
 add('KiCad verification',cad&&Array.isArray(cad.renamed)&&cad.scope==='project-directory'&&!errors,cad?errors+' issues · '+(cad.scope||'legacy report'):'Awaiting project ERC report');
 for(const kind of ['Power rails','Functional operation','Thermal performance','Independent review']){
   const test=(d.tests||[]).filter(t=>t.kind===kind).at(-1);
   add(kind,test?.result==='Pass',test?test.result+' · '+test.by:'Evidence pending');
 }
 if(d.sheets)add('Patient safety qualification',false,'Simulation example only. Independent safety qualification required.');
 return checks;
}
function refreshDashboard(){
 const host=document.getElementById('projectOverview');
 if(!host)return;
 const one=readProject('pcbs1-v1'),two=readProject(projectKey);
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const three=readProject('pcbs3-layout-v1');
 const summary=(name,step,text)=>'<section><small>'+name+'</small><h3>'+escape(step?.domain||'No saved draft')+'</h3><p>'+escape(step?.brief||'')+'</p><strong>'+escape(text)+'</strong></section>';
 let checks=[];
 if(two){
   two.readiness=engineeringReview(two);
   two.electrical=electricalReview(two);
   two.pinReview??=[];
   checks=releaseChecks(two,one);
 }
 const completed=checks.filter(c=>c.pass).length;
 const history=readProject('pcbs-workspace-revisions')||[];
 host.innerHTML='<div class="projectTitle"><h2>Project dashboard</h2><strong>'+escape(projectLink(one,two))+'</strong></div>'+
 '<div class="projectCards">'+summary('STEP 1',one,one?one.nodes.length+' blocks · '+one.requirements.length+' requirements':'Start with a board idea')+
 summary('STEP 2',two,two?two.components.length+' components · '+Object.keys(two.nets).length+' nets':'Transfer a block diagram')+
 summary('STEP 3',three,three?three.layers+' layers · '+three.parts.length+' parts · '+(three.revision===two?.revision?'Schematic revision matches':'Separate or earlier revision'):'Start PCB layout')+'</div>'+
 (two?'<h3>'+(completed===checks.length?'Ready for final review':'Release on hold')+' · '+completed+' of '+checks.length+' checks clear</h3><progress max="'+checks.length+'" value="'+completed+'"></progress>'+
 '<details><summary>Inspect release checks</summary>'+checks.map(c=>'<p><b>'+(c.pass?'Clear':'Open')+' · '+escape(c.name)+'</b> — '+escape(c.detail)+'</p>').join('')+'</details>':'')+
 '<p>'+history.length+' saved revisions'+(history.length?' · Latest '+escape(history[0].label):'')+'</p>';
}
if(document.getElementById('projectOverview')){
 refreshDashboard();
 window.addEventListener('pageshow',refreshDashboard);
 window.addEventListener('storage',refreshDashboard);
}
