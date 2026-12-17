'use strict';
function step2Packet(d){
 return {schema:'pcbs1.handoff.1',brief:d.brief,domain:d.domain,nodes:d.nodes,edges:d.edges,approvals:d.approvals||{},requirements:d.requirements,budget:d.budget,sources:d.sources,parts:d.parts,review:d.review,reviewNotes:d.reviewNotes||{},railReview:d.railReview||null};
}
el('nextStep').onclick=()=>{
 const packet=JSON.stringify({...step2Packet(state),blockDrawing:svg()});
 let stored=false;try{sessionStorage.setItem('pcbs1-step2-transfer',packet);stored=true}catch{}
 const hash=(location.protocol==='file:'||!stored)?'#draft='+encodeURIComponent(packet):'#handoff';
 location.href='step2/index.html'+hash;
};
if(window.parent!==window&&new URLSearchParams(location.search).has('architecture-service')){
 window.addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==location.origin||event.data?.type!=='pcbs2.analyze')return;
 const brief=event.data.brief;if(typeof brief!=='string'||!brief.trim()||brief.length>12000)return;
 const draft=analyze(brief,inferDomain(brief));if(bmsIntent(brief))configurePack(draft,packFacts(brief));
 applyOpticalChoice(draft,/\bMAX30102\b/i.test(brief));
 parent.postMessage({type:'pcbs1.architecture',draft:step2Packet(draft)},location.protocol==='file:'?'*':location.origin);
 });
}

function refreshSchematicSummary(){
 const draft=readProject(projectKey);
 const details=el('linkedSummary');
 if(!draft){details.textContent='No Step 2 draft saved.';return}
 const last=draft.milestones?.at(-1);
 details.textContent=projectLink(state,draft)+' · '+draft.components.length+' components · '+Object.keys(draft.nets).length+
   ' nets · '+(draft.electrical?.findings?.length??'Unknown')+' electrical findings.'+
   (last?' Latest milestone · '+last.label+' · '+last.state:'');
}
el('schematicSummary').ontoggle=refreshSchematicSummary;
window.addEventListener('storage',refreshSchematicSummary);
window.addEventListener('pageshow',refreshSchematicSummary);
