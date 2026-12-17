'use strict';
const round=n=>Math.round(n*1e6)/1e6;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const edges=points=>points.slice(1).map((p,i)=>[points[i],p]);
const perimeter=pts=>edges([...pts,pts[0]]);
function pointDistance(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return distance(p,[a[0]+dx*t,a[1]+dy*t]);
}
function separation(a,b,c,d){
 const side=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
 if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)return 0;
 return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b));
}
function validOutline(poly){
 if(!Array.isArray(poly)||poly.length<3||poly.length>200||poly.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>500)))return false;
 const sides=perimeter(poly);
 if(Math.abs(sides.reduce((sum,[a,b])=>sum+a[0]*b[1]-a[1]*b[0],0))<1)return false;
 return sides.every(([a,b],i)=>distance(a,b)>.01&&sides.every(([c,d],j)=>j<=i+1||(i===0&&j===sides.length-1)||separation(a,b,c,d)>.00001));
}
function inside([x,y],poly){
 let hit=false;
 for(const [a,b] of perimeter(poly)){
   if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;
 }
 return hit;
}
function bounds(points){
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const x=Math.min(...xs),y=Math.min(...ys);
 return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
function rectangle({x,y,w,h}){return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]}
function transform(c,x,y){
 if(c.side==='B.Cu')y=-y;
 const rad=c.angle*Math.PI/180;
 return [round(c.x+x*Math.cos(rad)-y*Math.sin(rad)),round(c.y+x*Math.sin(rad)+y*Math.cos(rad))];
}
function body(c){
 const f=footprints[c.fp]||{cx:0,cy:0,w:9,h:6};
 const [x,y]=transform(c,f.cx,f.cy);
 const w=c.angle%180?f.h:f.w,h=c.angle%180?f.w:f.h;
 return {x:x-w/2,y:y-h/2,w,h};
}
function boardPads(b){
 const nets=new Map();
 for(const [name,endpoints] of Object.entries(b.nets))for(const endpoint of endpoints)nets.set(endpoint,name);
 return b.parts.flatMap(c=>(footprints[c.fp]?.pads||[]).map(p=>{
   const id=c.ref+'.'+p.id;
   return {id,side:c.side||'F.Cu',net:nets.get(id),pt:transform(c,p.x,p.y),radius:Math.hypot(p.w,p.h)/2,drill:p.drill};
 }));
}
function placeBoard(b){
 const box=bounds(b.outline);
 const ordered=b.parts.slice().sort((a,c)=>a.group.localeCompare(c.group)||body(c).h-body(a).h);
 let x=box.x+6,y=box.y+6,row=0;
 for(const c of ordered){
   c.angle=0;c.x=0;c.y=0;
   const dims=body(c);
   if(x>box.x+6&&x+dims.w>box.x+box.w-5){x=box.x+6;y+=row+4;row=0}
   c.x=round(x-dims.x);c.y=round(y-dims.y);
   x+=dims.w+4;row=Math.max(row,dims.h);
 }
}
function groupAroundFixed(b){
 const placed=b.parts.filter(c=>c.locked).map(body);
 const box=bounds(b.outline);
 const forbidden=[...b.blocks.map(rectangle),...(b.cuts||[])];
 const movable=b.parts.filter(c=>!c.locked).sort((a,z)=>(a.group||'').localeCompare(z.group||''));
 let cursor=0;
 const cols=Math.ceil(box.w/2);
 const cells=cols*Math.ceil(box.h/2);
 for(const c of movable){
  let found=false;
  for(let i=0;i<cells;i++){
   const cell=(cursor+i)%cells;
   c.x=box.x+1+2*(cell%cols);c.y=box.y+1+2*Math.floor(cell/cols);
   const r=body(c),corners=rectangle(r);
   if(placed.some(p=>r.x<p.x+p.w+1&&r.x+r.w+1>p.x&&r.y<p.y+p.h+1&&r.y+r.h+1>p.y))continue;
   if(!corners.every(p=>inside(p,b.outline))||perimeter(corners).some(([a,z])=>perimeter(b.outline).some(([v,w])=>separation(a,z,v,w)<.2)))continue;
   if(forbidden.some(poly=>poly.some(p=>inside(p,corners))||corners.some(p=>inside(p,poly))||perimeter(poly).some(([v,w])=>perimeter(corners).some(([a,z])=>separation(a,z,v,w)<.2))))continue;
   if(b.holes.some(h=>Math.hypot(Math.max(r.x-h.x,0,h.x-r.x-r.w),Math.max(r.y-h.y,0,h.y-r.y-r.h))<=h.d/2+.2))continue;
   placed.push(r);cursor=(cell+1)%cells;found=true;break;
  }
  if(!found)return false;
 }
 return true;
}
function bend(a,b,reverse=false){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.min(Math.abs(dx),Math.abs(dy));
 const delta=[Math.sign(dx)*length,Math.sign(dy)*length];
 const mid=reverse?[b[0]-delta[0],b[1]-delta[1]]:[a[0]+delta[0],a[1]+delta[1]];
 return distance(a,mid)<1e-5||distance(mid,b)<1e-5?[a,b]:[a,mid.map(round),b];
}
function pathError(b,t,pads,ignore){
 const margin=t.width/2,rules=effectiveRules(b,t.net),clear=rules.space;
 if(t.width<rules.width)return 'Below minimum width';
 for(const [a,z] of edges(t.points)){
   if(!inside(a,b.outline)||!inside(z,b.outline)||perimeter(b.outline).some(([c,d])=>separation(a,z,c,d)<margin+b.rules.edge-1e-6))return 'Edge clearance';
   for(const cut of b.cuts||[])if(inside(a,cut)||perimeter(cut).some(([c,d])=>separation(a,z,c,d)<margin+b.rules.edge))return 'Cutout clearance';
   for(const block of b.blocks){
     const poly=rectangle(block);
     if(inside(a,poly)||perimeter(poly).some(([c,d])=>separation(a,z,c,d)<=margin))return 'Mechanical keep-out';
   }
   for(const h of b.holes)if(pointDistance([h.x,h.y],a,z)<h.d/2+margin+clear)return 'Mounting hole clearance';
   for(const v of b.vias)if(v.net!==t.net&&pointDistance([v.x,v.y],a,z)<v.size/2+margin+clear)return 'Via clearance';
   for(const pad of pads)if(pad.net!==t.net&&(t.layer===pad.side||pad.drill)&&pointDistance(pad.pt,a,z)<pad.radius+margin+Math.max(clear,effectiveRules(b,pad.net).space)-1e-6)return 'Pad clearance · '+pad.id;
   for(const other of b.tracks){
     if(other===ignore||other.net===t.net||other.layer!==t.layer)continue;
     if(edges(other.points).some(([c,d])=>separation(a,z,c,d)<other.width/2+margin+Math.max(clear,effectiveRules(b,other.net).space)-1e-6))return 'Trace clearance · '+other.net;
   }
 }
 return '';
}
function localFindings(b){
 const issues=[],pads=boardPads(b),seen=new Set(pads.map(p=>p.id));
 for(const [net,endpoints] of Object.entries(b.nets)){
   for(const id of endpoints)if(!seen.has(id))issues.push(net+' · missing pad '+id);
 }
 for(const [i,c] of b.parts.entries()){
   const box=body(c),poly=rectangle(box);
   if(!c.fp)issues.push(c.ref+' · footprint required');
   if(poly.some(p=>!inside(p,b.outline)))issues.push(c.ref+' · outside outline');
   for(const other of [...b.parts.slice(0,i).filter(p=>(p.side||'F.Cu')===(c.side||'F.Cu')).map(body),...b.blocks]){
     if(box.x<other.x+other.w&&box.x+box.w>other.x&&box.y<other.y+other.h&&box.y+box.h>other.y){
       issues.push(c.ref+' · placement overlap');break;
     }
   }
   if(b.holes.some(h=>Math.hypot(h.x-Math.max(box.x,Math.min(box.x+box.w,h.x)),h.y-Math.max(box.y,Math.min(box.y+box.h,h.y)))<h.d/2))issues.push(c.ref+' · mounting hole overlap');
 }
 for(const t of b.tracks){
   const problem=pathError(b,t,pads,t);
   if(problem)issues.push(t.net+' · '+problem);
 }
 for(const v of b.vias)if(v.drill<b.rules.drill||v.size<b.rules.via||v.size<=v.drill)issues.push(v.net+' · via dimensions');
 return issues;
}
