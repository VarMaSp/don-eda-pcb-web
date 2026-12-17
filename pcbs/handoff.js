'use strict';
function reviewEntry(requirement){
 return state.reviewNotes?.[JSON.stringify(requirement)]||'';
}
function handoffPanel(){
 const recorded=state.requirements.filter(r=>reviewEntry(r).trim()).length;
 return '<p>Record evidence, decisions, or open questions for each requirement. These notes travel with your report.</p>'+state.requirements.map((r,i)=>'<div class="row"><small>REQ-'+String(i+1).padStart(2,'0')+'</small><b>'+safe(r[0])+'</b><p>'+safe(r[1])+'</p><p>Verification — '+safe(r[2])+'</p><label for="review-'+i+'">Review note</label><textarea id="review-'+i+'" data-review="'+i+'" maxlength="4000" style="height:76px">'+safe(reviewEntry(r))+'</textarea></div>').join('')+'<p id="reviewCount">'+recorded+' of '+state.requirements.length+' requirements have review notes.</p><button id="report" class="primary">Download printable report</button>';
}
function reportTable(headers,rows){
 return '<table><thead><tr>'+headers.map(h=>'<th>'+safe(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(cells=>'<tr>'+cells.map(value=>'<td>'+safe(value===''||value==null?'TBD':value)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function buildReport(){
 const rail=assessRail(state.budget,state.railReview);
 const battery=isBattery()?energyReview(state.energy??readEnergy(state.brief)):null;
 const reference=sensorEvidence(state.nodes);
 const sources=[...(reference?[{category:'Manufacturer datasheet reference',reason:'Candidate for the sensor block.',name:reference.name,url:reference.url,description:reference.detail}]:[]),...state.sources];
 const stamp=new Date().toISOString();
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>pcbs1 · Step 1 design report</title><style>body{font:16px/1.5 system-ui;color:#19352e;max-width:960px;padding:24px;margin:auto}h2{margin-top:2em}svg{width:100%;max-height:560px}table{border-collapse:collapse;width:100%}td,th{padding:7px;border:1px solid #c5d3ce;text-align:left;vertical-align:top;overflow-wrap:anywhere}p,td{white-space:pre-wrap}th{background:#e9f2ec}a{color:#145e46}@media print{body{font-size:10pt;padding:0}tr,svg{break-inside:avoid}h2{break-after:avoid}thead{display:table-header-group}}</style><main><p>'+safe(el('releaseName').textContent)+' · '+stamp+'</p><h1>Step 1 design report</h1><h2>Project brief</h2><p>'+safe(state.domain)+' · '+safe(state.brief)+'</p><h2>System architecture</h2>'+svg()+
 reviewMarkup(state)+'<h2>Connections</h2>'+reportTable(['From','To','Interface'],state.edges.map(e=>[state.nodes[e.a].name,state.nodes[e.b].name,e.label]))+
 '<h2>Requirements and review</h2>'+reportTable(['Requirement','Design input','Verification','Review note'],state.requirements.map(r=>[...r,reviewEntry(r)||'Open — no review note']))+
 '<h2>Power budget</h2>'+reportTable(['Load','V','Typical mA','Peak mA'],state.budget.map(r=>[r.name,r.v,r.typ,r.peak]))+'<p>Typical / peak power: '+safe(total())+'</p><p>Regulator review: '+safe(rail.message)+' — '+safe(rail.detail)+'</p>'+ (state.railReview?'<p>Selected loads: '+safe(state.railReview.loads.join(', '))+' · Available current: '+safe(state.railReview.capacity)+' mA</p>':'')+(battery?'<p>Battery review: '+safe(battery.status)+' — '+safe(battery.detail)+'</p>':'')+
 '<h2>Preliminary component roles</h2>'+reportTable(['Role','Selection criteria'],state.parts.map(p=>[p.role,p.selection]))+
 '<h2>Datasheet interface checks</h2>'+checksPanel()+'<h2>Risks</h2><ul>'+designRisks().map(r=>'<li>'+safe(r)+'</li>').join('')+'</ul><h2>Sources</h2><p>'+safe(state.research)+'</p>'+sources.map(s=>'<p>'+(/^https:\/\//i.test(s.url)?'<a href="'+safe(s.url)+'">'+safe(s.name)+'</a>':safe(s.name))+' — '+safe(s.description)+' · '+safe(s.category||'Legacy research lead')+' · '+safe(s.reason||'Regenerate to verify relevance.')+'</p>').join('')+'</main></html>';
}
function designRisks(){return [state.review,'Power margin — measure simultaneous peaks and regulator temperature.','EMC — identify exposed ports, fast edges and return paths.','Supply chain — verify availability and qualify alternatives.','Bring-up — specify test points, programming access and recovery.']}
