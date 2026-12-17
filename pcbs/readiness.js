'use strict';

function engineeringReview(design){

 const schematic=Array.isArray(design.components),graph=schematic?design.architecture:design;

 const items=[];

 const add=(area,subject,action)=>items.push({area,subject,action});

 const valid=(v,zero)=>v!=null&&v!==''&&Number.isFinite(+v)&&(zero?+v>=0:+v>0);

 for(const load of design.budget||[]){

 const missing=[['v','rail voltage'],['typ','typical current'],['peak','peak current']].filter(([k])=>!valid(load[k],k!=='v')).map(([,s])=>s);

 if(missing.length)add('Power budget',load.name,'Supply '+missing.join(', ')+'.');

 else if(+load.typ>+load.peak)add('Power budget',load.name,'Resolve typical current above peak current.');

 }

 if(design.railReview?.loads?.length){

 const rail=assessRail(design.budget||[],design.railReview);

 if(rail.message!=='Within capacity')add('Regulator capacity',design.railReview.loads.join(', '),rail.message+' - '+rail.detail);

 }

 for(const e of graph.edges){

 const targets=graph.nodes[e.a].name+' → '+graph.nodes[e.b].name;

 if(/TBD|candidate/i.test(e.label))add('Interface definition',targets,'Resolve '+e.label+' against the selected endpoints.');

 }

 for(const r of design.requirements||[])if(/\bTBD\b|to be specified/i.test(r[1]))add('Requirement',r[0],r[1]);

 if(schematic){

 const connected=new Set();

 for(const [net,pins] of Object.entries(design.nets)){

 if(new Set(pins).size<2)add('Connectivity',net,'Identify the second endpoint or document its intended use.');

 for(const pin of pins){if(connected.has(pin))add('Connectivity',pin,'Check duplicate assignment on '+net+'.');connected.add(pin);}

 }

 for(const c of design.components){

 const pins=[...connected].filter(p=>p.startsWith(c.ref+'.'));

 if(!pins.length)add('Connectivity',c.ref+' · '+c.name,'Assign connections.');

 const logical=pins.filter(p=>/\.P\d+_/.test(p));

 if(logical.length)add('Package pinout',c.ref+' · '+c.name,'Map '+logical.join(', ')+' to physical pins using the package datasheet.');

 const pending=(design.pinReview||[]).filter(row=>row.pin.startsWith(c.ref+'.')&&row.state!=='User checked'&&!logical.includes(row.pin));
 if(pending.length)add('Package pinout',c.ref+' · '+c.name,'Check package and source for '+pending.map(row=>row.pin+' ('+row.state+')').join(', ')+'.');
 if(!c.url)add('Component evidence',c.ref+' · '+c.name,'Record the selected part, package and manufacturer reference.');

 }

 }

 const domainReview=design.domainReview||(!schematic?design.review:'')||'Confirm environmental limits, failure modes and intended use with the responsible reviewer.';

 return {stage:schematic?'Schematic review':'Architecture review',status:items.length?'Open engineering items':'Automated checks clear; engineering review required',domain:design.domain,domainReview,items};

}

function reviewMarkup(design){

 const r=engineeringReview(design),escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 return '<section class="readiness"><small>DESIGN REVIEW</small><h3>'+escape(r.status)+'</h3><p>'+r.items.length+' open findings · '+escape(r.domain)+'</p><p>'+escape(r.domainReview)+'</p><details><summary>Inspect engineering findings</summary>'+r.items.map(i=>'<div class="row"><b>'+escape(i.area)+' · '+escape(i.subject)+'</b>'+escape(i.action)+'</div>').join('')+'</details><p>Release evidence still needed: independent review, CAD electrical-rule checks and prototype verification.</p></section>';

}

