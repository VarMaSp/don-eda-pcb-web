'use strict';
function releaseWorkspace(d){
 const one=readProject('pcbs1-v1');
 const checks=releaseChecks(d,one);
 const open=checks.filter(c=>!c.pass);
 const changes=projectChanges(one,d);
 const refresh=one&&d.origin!=='Idea prompt'&&changes.length;
 const rebuild=changes.some(k=>['nodes','edges','parts','domain','brief'].includes(k));
 return '<details id="releaseWorkspace"><summary>Project and release · '+(checks.length-open.length)+' of '+checks.length+' checks clear</summary>'+
 '<p>'+esc(projectLink(one,d))+'</p>'+
 (refresh?'<button id="refreshProject">'+(rebuild?'Save revision and rebuild from Step 1':'Update requirements and preserve wiring')+'</button>':'')+
 '<p>'+esc(d.domain)+' · '+esc(d.revision)+'</p>'+
 table(['Check','Status','Evidence'],checks.map(c=>[c.name,c.pass?'Clear':'Open',c.detail]))+
 '<form id="releaseForm"><label>Review milestone<input name="label" required maxlength="80" placeholder="Design review A"></label><label>Reviewer<input name="reviewer" required maxlength="80"></label><button>Save review milestone</button></form>'+
 table(['Milestone','Reviewer','UTC','Revision','Status'],(d.milestones||[]).map(m=>[m.label,m.reviewer,m.date,m.revision,m.state]))+
 '<p>Review packages include a frozen copy of the current evidence. Open items are listed in the manifest. Production authorization requires independent sign-off.</p></details>';
}
function syncDesign(packet,previous){
 const changes=projectChanges(packet,previous);
 if(!changes.length)return previous;
 if(changes.some(k=>['nodes','edges','parts','domain','brief'].includes(k)))return null;
 const next=structuredClone(previous);
 if(packet.blockDrawing)next.blockDrawing=packet.blockDrawing;
 next.inputSnapshot=baseline(packet);
 for(const key of ['approvals','budget','requirements','railReview','reviewNotes'])next[key]=next.inputSnapshot[key];
 next.domainReview=packet.review||'';
 next.sources=next.sources.filter(s=>!s.reason?.startsWith('Step 1 evidence'));
 for(const s of packet.sources||[]){
   if(s.url?.startsWith('https://')&&!next.sources.some(v=>v.url===s.url))next.sources.push({...s,reason:'Step 1 evidence · '+(s.reason||s.name)});
 }
 const docsOnly=changes.every(key=>['sources','reviewNotes'].includes(key));
 const native=docsOnly&&next.cad&&next.verifiedFiles?{cad:next.cad,files:next.verifiedFiles}:null;
 newRevision(next);
 if(native){next.cad=native.cad;next.verifiedFiles=native.files;next.log.push('Retained native schematic report; circuit inputs unchanged.')}

 next.log.push('Updated Step 1 inputs while preserving wiring · '+changes.join(', '));
 return next;
}
async function acceptHandoff(packet){
 const previous=readProject(projectKey);
 const one=readProject('pcbs1-v1');
 const same=previous&&previous.origin!=='Idea prompt';
 const updated=same?syncDesign(packet,previous):null;
 if(updated!==previous&&previous)workspaceCheckpoint(one,previous,'Before Step 1 synchronization');
 if(updated){
   sequence++;
   current=updated;
   get('brief').value=updated.brief;
   render();
   localStorage.setItem(projectKey,JSON.stringify(updated));
   status(updated===previous?'Step 1 inputs match. Existing schematic restored.':'Updated Step 1 review inputs. Existing wiring retained.');
 }else await build(packet,'Step 1 handoff');
 if(location.hash)history.replaceState(null,'',location.href.split('#')[0]);
}
function bindReleaseWorkspace(d){
 const refresh=get('refreshProject');
 if(refresh)refresh.onclick=async()=>{
   try{await acceptHandoff(readProject('pcbs1-v1'))}
   catch(error){status('Synchronization stopped. '+error.message)}
 };
 get('releaseForm').onsubmit=e=>{
   e.preventDefault();
   const values=Object.fromEntries(new FormData(e.target));
   const one=readProject('pcbs1-v1');
   if(!values.label.trim()||!values.reviewer.trim())return status('Enter a milestone and reviewer.');
   const checks=releaseChecks(d,one);
   const state=checks.every(c=>c.pass)?'Awaiting final sign-off':'Release on hold';
   const next=structuredClone(d);
   (next.milestones??=[]).push({...values,state,checks,date:new Date().toISOString(),revision:d.revision});
   next.log.push(values.label+' · '+values.reviewer+' · '+state);
   const key='pcbs-workspace-revisions';
   const prior=localStorage.getItem(key);
   try{
     workspaceCheckpoint(one,next,values.label);
     localStorage.setItem(projectKey,JSON.stringify(next));
   }catch{
     if(prior===null)localStorage.removeItem(key);else localStorage.setItem(key,prior);
     status('Insufficient storage. Export a workspace backup before saving a milestone.');return;
   }
   Object.assign(d,next);render();get('releaseWorkspace').open=true;
   status('Saved review milestone · '+state);
 };
 get('reviewBundle').onclick=async()=>{
   try{
     const one=readProject('pcbs1-v1');
     const checks=releaseChecks(d,one);
     const linked=d.origin!=='Idea prompt'&&!projectChanges(one,d).length;
     const manifest={version:'5.1',date:new Date().toISOString(),revision:d.revision,domain:d.domain,
       disposition:checks.every(c=>c.pass)?'Awaiting final sign-off':'Release on hold',
       architecture:projectLink(one,d),checks,files:{}};
     const files={};
     const add=(path,content)=>{files[path]=fflate.strToU8(content)};
     add('review.html',reviewDocument(d));
     add('schematic.svg',schematic(d));
     add('bom.csv',bomCSV(d));
     add('design.json',JSON.stringify(d,null,2));
     add('workspace.json',JSON.stringify({schema:'pcbs.workspace.1',current:{label:'Review package',date:manifest.date,steps:[linked?one:null,d]},revisions:[]}));
     const input=d.inputSnapshot||baseline({...d,...d.architecture,review:d.domainReview});
     add('architecture.json',JSON.stringify(input,null,2));
     if(d.blockDrawing){
       const parsed=new DOMParser().parseFromString(d.blockDrawing,'image/svg+xml');
       const root=parsed.documentElement;
       const allowed=['svg','g','defs','marker','path','line','rect','text','tspan','polyline','polygon','circle','ellipse','title','desc'];
       const safe=[root,...root.querySelectorAll('*')].every(node=>allowed.includes(node.localName)&&
         [...node.attributes].every(a=>!/^on|href/i.test(a.localName)&&!(/url\(/i.test(a.value)&&!/^url\(#[\w-]+\)$/.test(a.value))));
       if(root.localName==='svg'&&safe)add('block-diagram.svg',new XMLSerializer().serializeToString(root));
     }
     if(d.simulations?.length)add('latest-filter.cir',filterDeck(d.simulations.at(-1).inputs));
     add('evidence.json',JSON.stringify({sources:d.sources,documents:d.documents,tests:d.tests,cad:d.cad,log:d.log},null,2));
     try{files['kicad.zip']=cadArchive(d)}
     catch(error){manifest.cadExportError=error.message;manifest.disposition='Release on hold'}
     for(const [path,data] of Object.entries(files)){
       const hash=await crypto.subtle.digest('SHA-256',data);
       manifest.files[path]=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
     }
     add('manifest.json',JSON.stringify(manifest,null,2));
     const link=document.createElement('a');
     link.href=URL.createObjectURL(new Blob([fflate.zipSync(files)],{type:'application/zip'}));
     link.download='PCBS-review-'+manifest.revision+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2500);
     status(manifest.cadExportError?'Package exported without KiCad · '+manifest.cadExportError:'Review package exported · '+manifest.disposition);
   }catch(error){status('Package export failed · '+error.message)}
 };
}
