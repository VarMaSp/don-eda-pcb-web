'use strict';
function researchPlan(draft){
 const text=[draft.brief,...draft.nodes.map(n=>n.name)].join(' ');
 const parts=[...new Set((text.match(/\b(?:MAX30102|TMP117|SSD1306|STM32[A-Z0-9]*|ESP32(?:-[A-Z0-9]+)?|RP20[0-9]+)\b/gi)||[]).map(s=>s.toUpperCase()))];
 if(draft.pack)return {query:'battery management system kicad',terms:['battery management system','BMS'],context:'battery-management architecture'};
 if(/\brouter\b/i.test(text))return {query:'ethernet router hardware',terms:['router'],context:'network router architecture',network:true};
 if(!parts.length&&/\bOptical AFE\b/i.test(text))parts.push('MAX30102');
 if(parts.length)return {query:parts[0]+' pcb',terms:parts,context:'component or component candidate in the design'};
 for(const [re,term] of [[/\bOLED\b/i,'OLED'],[/\bbluetooth(?: low energy| le)?\b|\bble\b/i,'Bluetooth'],[/\bRS-?485\b/i,'RS485'],[/\bEthernet\b/i,'Ethernet'],[/\bMPPT\b/i,'MPPT']]){
 if(re.test(text))return {query:term+' pcb',terms:term==='Bluetooth'?['Bluetooth','BLE']:[term],context:'interface or function in the design'};
 }
 const stop=new Set('design build make create please with using based board circuit pcb sensor monitor system controller from that this need want powered battery smart module hardware'.split(' '));
 const terms=[...new Set((draft.brief.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g)||[]).filter(t=>!stop.has(t)))].slice(0,4);
 return {query:(terms.join(' ')||draft.domain)+' pcb',terms,context:'stated design brief'};
}
function words(text){return ' '+String(text).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '}
async function githubJSON(path){
 const response=await fetch('https://api.github.com/'+path,{signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('GitHub HTTP '+response.status);
 return response.json();
}
async function hardwareRecord(repo,plan){
 const metadata=words([repo.full_name,repo.description,...(repo.topics||[])].join(' '));
 const term=plan.terms.find(t=>metadata.includes(words(t)));
 if(!term||!repo.html_url?.startsWith('https://github.com/'))return null;
 if(plan.network&&!/ ethernet | openwrt | network | networking | wi fi /.test(metadata))return null;
 const tree=await githubJSON('repos/'+repo.full_name+'/git/trees/'+encodeURIComponent(repo.default_branch)+'?recursive=1');
 const file=tree.tree?.find(f=>f.type==='blob'&&/\.(kicad_pcb|kicad_sch|schdoc|pcbdoc|brd)$/i.test(f.path));
 if(!file)return null;
 return {name:repo.full_name,url:repo.html_url,description:repo.description||'',category:'Hardware design repository',reason:'Matched '+term+' to the '+plan.context+'. Repository contains '+file.path+'.'};
}
async function research(id){
 const draft=state,plan=researchPlan(draft);
 draft.sources=[];el('status').textContent='Checking repositories and board files…';
 draft.research='Searching for '+plan.query+'…';
 try{
 const data=await githubJSON('search/repositories?q='+encodeURIComponent(plan.query)+'&per_page=10');
 if(id!==revision)return;
 const records=await Promise.allSettled(data.items.map(repo=>hardwareRecord(repo,plan)));
 if(id!==revision)return;
 draft.sources=records.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value).slice(0,4);
 const incomplete=records.some(r=>r.status==='rejected');
 draft.research='Checked “'+plan.query+'” on '+new Date().toLocaleString()+'. '+draft.sources.length+' matching hardware repositories with board or schematic files.'+(incomplete?' Some repository file lists were unavailable.':'');
 }catch{if(id!==revision)return;draft.research='Repository search unavailable for “'+plan.query+'”.';}
 save();render();
}
