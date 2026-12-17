'use strict';
// Preserve access to past reports, but require matching inputs for new work.
const flow=(()=>{
 const keys=['','pcbs1-v1','pcbs2-design-v1','pcbs3-layout-v1','pcbs4-review-v1','pcbs5-export-v1','pcbs6-bench-v1'];
 const read=n=>JSON.parse(localStorage.getItem(keys[n])||'null');
 function layout(b){
  const {manufacturing,manufacturingParts,tooling,...geometry}=b;
  return geometry;
 }
 async function hash(value){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 }
 function prerequisite(n){
  const one=read(1),d=read(2),b=read(3);
  if(!one?.nodes?.length)return 1;
  if(n<=2)return 0;
  if(!d?.revision||!d.inputSnapshot||d.origin==='Idea prompt')return 2;
  for(const [k,v] of Object.entries(d.inputSnapshot)){
   const value=one[k]??({parts:[],approvals:{},budget:[],reviewNotes:{},railReview:null,sources:[],review:''})[k];
   if(JSON.stringify(value)!==JSON.stringify(v))return 2;
  }
  if(n<=3)return 0;
  if(!b||b.revision!==d.revision||!b.traceDesign)return 3;
  if(JSON.stringify(b.nets)!==JSON.stringify(d.nets)||b.parts.length!==d.components.length||
     d.components.some(c=>!b.parts.some(p=>p.ref===c.ref&&p.name===c.name)))return 3;
  return 0;
 }
 function block(step){
  const main=document.querySelector('main');
  main.inert=true;
  let note=document.getElementById('flowBlock');
  if(!note){note=document.createElement('p');note.id='flowBlock';note.style.cssText='padding:18px;background:#263245;color:white';main.before(note)}
  const link=document.createElement('a');
  link.href=step===1?'../step1.html':'../step'+step+'/index.html';
  link.textContent='Open Step '+step;link.style.color='#85baff';
  note.replaceChildren('This stage needs a current Step '+step+' output. ',link);
 }
 async function requireStage(n){
  const missing=prerequisite(n===7?3:n);
  if(missing){block(missing);return false}
  if(n<5||n===7)return true;
  const b=read(3),review=read(4),job=read(5);
  if(!review||review.geometry!==await hash(layout(b))||review.revision!==b.revision){block(4);return false}
  if(n<6)return true;
  if(!job?.archiveHash||job.reviewID!==review.id||job.boardHash!==await hash(b)){block(5);return false}
  return true;
 }
 async function saveReview(b,report){
  if(prerequisite(4))return;
  const geometry=await hash(layout(b));
  if(geometry!==await hash(layout(read(3))))return;
  const review={id:crypto.randomUUID(),geometry,revision:b.revision,date:new Date().toISOString(),
   disposition:report.layoutDisposition,inputs:report.inputs,limits:report.limits,
   issues:report.native.violations.length+report.native.unconnected.length+report.native.issues.length};
  localStorage.setItem(keys[4],JSON.stringify(review));
 }
 return {layout,hash,requireStage,saveReview,read,block,prerequisite};
})();
