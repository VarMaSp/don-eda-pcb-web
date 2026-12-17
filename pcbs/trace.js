'use strict';
function reqKey(row){return JSON.stringify(row)}
function linkedFindings(d,b){
 const rows=[];
 for(const r of d.requirements||[]){
  const key=reqKey(r),a=d.approvals?.[key],links=d.allocations?.[key]||[],issues=[];
  if(!a)issues.push('Step 1 approval missing');
  if(!links.length)issues.push('Implementation evidence missing');
  for(const l of links){
   if(l.external){if(a?.kind!=='external')issues.push('Physical pin link required');if(!l.record?.trim())issues.push('External verification record missing');continue}
   const ref=l.pin.split('.')[0],c=d.components.find(c=>c.ref===ref),e=d.pinEvidence?.[l.pin];
   if(!c||c.name!==l.part||!d.nets[l.net]?.includes(l.pin))issues.push(l.pin+' component or net changed');
   if(!l.mpn||!l.package||!l.documentRevision||e?.mpn!==l.mpn||e?.package!==l.package||e?.documentRevision!==l.documentRevision||!e?.confirmed||e.part!==l.part||e.net!==l.net||e.url!==l.url||e.location!==l.location)issues.push(l.pin+' exact part/pin evidence pending or changed');
   if(b){
    const physical=b.parts.find(c=>c.ref===ref);
    const model=typeof footprints==='undefined'?null:footprints[physical?.fp];
    if(!physical||!l.footprint||physical.fp!==l.footprint||physical.mpn!==l.mpn||physical.name!==l.part||!b.nets[l.net]?.includes(l.pin)||!model?.pads.some(p=>String(p.id)===l.pin.split('.')[1]))issues.push(l.pin+' board pad or net missing');
   }
  }
  if(b&&b.revision!==d.revision)issues.push('Schematic revision differs from board');
  rows.push({id:a?.id||'Unapproved',requirement:r[0],limit:a?.limit||r[1],method:r[2],links,issues});
 }
 return rows;
}
function traceSummary(rows){
 return rows.map(r=>r.id+' · '+r.requirement+' · '+(r.links.map(l=>l.external?l.record:l.mpn+' '+l.package+' '+l.pin+' ['+l.net+']').join(', ')||'unallocated')+' · '+(r.issues.join(', ')||'links verified'));
}
function regulatorMargin(v){
 if(![v.vmin,v.vmax,v.out,v.dropout,v.amps,v.theta,v.ambient,v.maxT].every(Number.isFinite)||v.vmin>v.vmax||Math.min(v.vmin,v.out,v.amps,v.theta)<=0||v.dropout<0)throw Error('Invalid operating limits');
 const headroom=v.vmin-v.out-v.dropout,temperature=v.ambient+Math.max(0,v.vmax-v.out)*v.amps*v.theta;
 return {headroom,temperature,pass:headroom>=0&&temperature<=v.maxT};
}
function boardTrace(b){
 if(!b.traceDesign)return [{id:'Pending',requirement:'Step 1 baseline',links:[],issues:['No traced schematic handoff']}];
 const current=JSON.parse(localStorage.getItem('pcbs2-design-v1')||'null');
 const rows=linkedFindings(current||b.traceDesign,b);
 const upstream=JSON.parse(localStorage.getItem('pcbs1-v1')||'null');
 if(upstream&&JSON.stringify(upstream.approvals||{})!==JSON.stringify((current||b.traceDesign).approvals||{}))
  rows.push({id:'Pending',requirement:'Architecture baseline',links:[],issues:['Step 1 approvals changed']});
 return rows;
}
