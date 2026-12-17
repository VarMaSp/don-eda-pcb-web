'use strict';
const waitFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
function gridFor(b,count,em){
 const xs=b.outline.map(p=>p[0]),ys=b.outline.map(p=>p[1]);
 const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
 const pitch=Math.max(width,height)/count;
 const nx=Math.ceil(width/pitch)+10,ny=Math.ceil(height/pitch)+10;
 const base=5,front=base+Math.max(em?b.layers-1:1,Math.round(b.thickness/pitch)),nz=front+11;
 if(!Number.isFinite(nx*ny*nz)||nx*ny*nz>300000)throw Error('Grid exceeds the browser model limit.');
 const stride=nx*ny,size=stride*nz;
 const dz=em?b.thickness/(front-base):pitch;
 const index=(x,y,z)=>x+y*nx+z*stride;
 const coords=(x,y)=>[Math.round((x-left)/pitch)+5,Math.round((y-top)/pitch)+5];
 const mask=new Uint8Array(size),metal=new Uint8Array(size);
 const layer=l=>l==='B.Cu'?base:l==='In1.Cu'?Math.max(base,front-1):l==='In2.Cu'?Math.min(front,base+1):front;
 function contains(poly,x,y){
  let hit=false;
  for(let j=0,k=poly.length-1;j<poly.length;k=j++){
   const [a,c]=poly[j],[d,e]=poly[k];
   if((c>y)!==(e>y)&&x<(d-a)*(y-c)/(e-c)+a)hit=!hit;
  }
  return hit;
 }
 for(let y=4;y<ny-4;y++)for(let x=4;x<nx-4;x++){
  const a=left+(x-5)*pitch,c=top+(y-5)*pitch;
  if(!contains(b.outline,a,c)||(b.cuts||[]).some(poly=>contains(poly,a,c)))continue;
  for(let z=base;z<=front;z++)mask[index(x,y,z)]=1;
  if((b.holes||[]).some(h=>Math.hypot(h.x-a,h.y-c)<h.d/2)){
   for(let z=base;z<=front;z++)mask[index(x,y,z)]=0;
   continue;
  }
  if((b.blocks||[]).some(r=>a>=r.x&&a<=r.x+r.w&&c>=r.y&&c<=r.y+r.h))continue;
  const ref=b.layers===4?'In1.Cu':'B.Cu';
  if(b.ground&&!(b.zones||[]).some(p=>p.layer===ref))metal[index(x,y,layer(ref))]=1;
  if(b.layers===4&&b.power&&!(b.zones||[]).some(p=>p.layer==='In2.Cu'))metal[index(x,y,layer('In2.Cu'))]=1;
  for(const zone of b.zones||[])if(contains(zone.poly,a,c))metal[index(x,y,layer(zone.layer))]=1;
 }
 function stamp(x,y,z,w,h){
  const [cx,cy]=coords(x,y),rx=Math.floor(w/(2*pitch)),ry=Math.floor(h/(2*pitch));
  for(let j=Math.max(1,cy-ry);j<=Math.min(ny-2,cy+ry);j++)
   for(let i=Math.max(1,cx-rx);i<=Math.min(nx-2,cx+rx);i++)metal[index(i,j,z)]=1;
 }
 for(const t of b.tracks)for(let j=1;j<t.points.length;j++){
  const [x,y]=t.points[j-1],dx=t.points[j][0]-x,dy=t.points[j][1]-y;
  const n=Math.max(1,Math.ceil(2*Math.hypot(dx,dy)/pitch));
  for(let i=0;i<=n;i++)stamp(x+i*dx/n,y+i*dy/n,layer(t.layer),t.width,t.width);
 }
 for(const v of b.vias)for(let z=base;z<=front;z++)stamp(v.x,v.y,z,v.size,v.size);
 const bodies=new Map();
 for(const part of b.parts){
  const fp=b.library?.[part.fp]||footprints[part.fp]||{w:9,h:6,pads:[]};
  const bottom=part.side==='B.Cu',angle=part.angle*Math.PI/180;
  function world(dx,dy){
   if(bottom)dy=-dy;
   return [part.x+dx*Math.cos(angle)-dy*Math.sin(angle),part.y+dx*Math.sin(angle)+dy*Math.cos(angle)];
  }
  for(const p of fp.pads){
   const [x,y]=world(p.x,p.y);
   const [width,height]=part.angle%180?[p.h,p.w]:[p.w,p.h];
   stamp(x,y,layer(part.side),width,height);
   if(p.drill)for(let z=base;z<=front;z++)stamp(x,y,z,width,height);
  }
  const [cx,cy]=coords(...world(fp.cx||0,fp.cy||0)),turn=part.angle%180;
  const rx=Math.floor((turn?fp.h:fp.w)/pitch/2),ry=Math.floor((turn?fp.w:fp.h)/pitch/2);
  const cells=[];
  for(let k=1;k<=Math.min(bottom?3:8,Math.max(1,Math.round((part.height||2)/pitch)));k++)
   for(let y=Math.max(1,cy-ry);y<=Math.min(ny-2,cy+ry);y++)
    for(let x=Math.max(1,cx-rx);x<=Math.min(nx-2,cx+rx);x++){
     const i=index(x,y,bottom?base-k:front+k);mask[i]=2;cells.push(i);
    }
  bodies.set(part.ref,cells);
 }
 const inside=[];
 for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++)inside.push(index(x,y,z));
 return {nx,ny,nz,pitch,dz,size,stride,index,coords,mask,metal,front,base,layer,inside,bodies};
}
async function maxwell(g,b,settings,progress){
 const {nx,ny,nz,stride:s,inside,size,metal,mask}=g;
 const [ex,ey,ez,hx,hy,hz,damp,peak]=Array.from({length:8},()=>new Float64Array(size));
 const scale=g.pitch/g.dz;
 const c=.9/Math.sqrt(2+scale**2),dt=c*g.pitch*.001/299792458;
 const track=b.tracks[settings.trackIndex];
 if(!track)throw Error('Select a routed conductor above to locate the excitation.');
 const [x,y]=g.coords(...track.points[0]);
 if(x<1||x>=nx-1||y<1||y>=ny-1)throw Error('Excitation outside mesh.');
 const z=g.layer(track.layer)+(track.layer==='B.Cu'?-1:1);
 const source=g.index(x,y,z);
 if(metal[source])throw Error('Excitation lies inside copper. Refine the mesh.');
 for(const i of inside){
  const a=i%nx,d=Math.floor(i/nx)%ny,k=Math.floor(i/s);
  const border=Math.min(a,d,k,nx-1-a,ny-1-d,nz-1-k);
  damp[i]=Math.exp(-.11*Math.max(0,4-border)**2);
 }
 // A field initializer allows source-free cavity validation on the production time stepper.
 if(settings.initializeEM)settings.initializeEM({ez,damp,metal});
 const signal=[];
 for(let t=0;t<settings.steps;t++){
  for(const i of inside){
   hx[i]=damp[i]*(hx[i]-c*(ez[i+nx]-ez[i]-scale*(ey[i+s]-ey[i])));
   hy[i]=damp[i]*(hy[i]-c*(scale*(ex[i+s]-ex[i])-ez[i+1]+ez[i]));
   hz[i]=damp[i]*(hz[i]-c*(ey[i+1]-ey[i]-ex[i+nx]+ex[i]));
  }
  settings.magneticBoundary?.(hx,hy);
  for(const i of inside){
   if(metal[i])continue;
   const k=mask[i]===1?c/settings.er:c;
   ex[i]=damp[i]*(ex[i]+k*(hz[i]-hz[i-nx]-scale*(hy[i]-hy[i-s])));
   ey[i]=damp[i]*(ey[i]+k*(scale*(hx[i]-hx[i-s])-hz[i]+hz[i-1]));
   ez[i]=damp[i]*(ez[i]+k*(hy[i]-hy[i-1]-hx[i]+hx[i-nx]));
   peak[i]=Math.max(peak[i],Math.sqrt(ex[i]**2+ey[i]**2+ez[i]**2));
  }
  if(!settings.initializeEM)ez[source]=Math.exp(-(((t-15)/5)**2));
  signal.push([t*dt,ez[source],ez[g.index(Math.min(nx-2,x+2),y,z)]]);
  if(t%8===0)await progress(t);
 }
 return {values:peak,z,signal,dt,units:'normalized peak |E|',source:[x,y,z]};
}
async function airflow(g,settings,progress){
 const {size,nx,ny,nz,stride:s,mask,inside,index}=g;
 const heat=g.bodies.get(settings.heater);
 if(!heat?.length)throw Error('Place the selected heat source within the board.');
 const dx=g.pitch*.001,dt=Math.min(.12*dx/Math.max(settings.air,.05),.055*dx**2/2.2e-5);
 const axes=[1,nx,s],neighbors=[1,-1,nx,-nx,s,-s];
 const fluid=inside.filter(i=>!mask[i]);
 let velocity=axes.map(()=>new Float64Array(size)),next=axes.map(()=>new Float64Array(size));
 let pressure=new Float64Array(size),buffer=pressure.slice(),temp=pressure.slice(),updated=pressure.slice();
 const divergence=pressure.slice(),power=pressure.slice(),history=[];
 for(const i of heat)power[i]=settings.watts/heat.length;
 for(const [cell,watts] of settings.traceHeat||[])power[cell]+=watts;
 for(let i=0;i<size;i++)if(!mask[i])velocity[0][i]=settings.air;
 if(settings.initializeFlow)settings.initializeFlow(velocity,temp);
 const conductivity=[.026,.35,1.5],capacity=[1200,1.8e6,1.5e6];
 const advect=(f,i)=>axes.reduce((sum,a,j)=>{
  const v=velocity[j][i];return sum+v*(v>0?f[i]-f[i-a]:f[i+a]-f[i]);
 },0)/dx;
 for(let t=0;t<settings.steps;t++){
  for(let j=0;j<3;j++){
   const u=velocity[j];
   for(const i of fluid){
    let lap=0;for(const a of neighbors)lap+=u[i+a]-u[i];
    next[j][i]=u[i]+dt*(1.5e-5*lap/dx**2-advect(u,i));
   }
   for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
    next[j][index(0,y,z)]=j===0?settings.air:0;
    next[j][index(nx-1,y,z)]=next[j][index(nx-2,y,z)];
   }
  }
  if(settings.boundary)settings.boundary(next[0]);
  for(const i of fluid)divergence[i]=axes.reduce((a,h,j)=>a+next[j][i+h]-next[j][i-h],0)*dx/(2*dt);
  for(let iter=0;iter<12;iter++){
   for(const i of fluid){
    let sum=0;for(const h of neighbors)sum+=mask[i+h]?pressure[i]:pressure[i+h];
    buffer[i]=(sum-divergence[i])/6;
   }
   [pressure,buffer]=[buffer,pressure];
  }
  for(const i of fluid)for(let j=0;j<3;j++){
   const h=axes[j],right=mask[i+h]?pressure[i]:pressure[i+h],left=mask[i-h]?pressure[i]:pressure[i-h];
   velocity[j][i]=next[j][i]-dt*(right-left)/(2*dx);
  }
  if(settings.boundary){settings.boundary(velocity[0]);settings.boundary(temp)}
  for(const i of inside){
   const a=conductivity[mask[i]],cv=capacity[mask[i]];
   let flux=0;
   for(const h of neighbors){
    const k=conductivity[mask[i+h]];
    flux+=2*a*k/(a+k)*(temp[i+h]-temp[i]);
   }
   updated[i]=temp[i]+dt*((flux/dx**2+power[i]/dx**3)/cv-(mask[i]?0:advect(temp,i)));
   if(!Number.isFinite(updated[i])||Math.abs(updated[i])>1e5)throw Error('Unstable mesh. Adjust airflow or resolution.');
  }
  [temp,updated]=[updated,temp];
  history.push([(t+1)*dt,settings.ambient+heat.reduce((a,i)=>a+temp[i],0)/heat.length]);
  if(t%4===0)await progress(t);
 }
 return {values:temp.map(t=>settings.ambient+t),z:Math.floor(heat[0]/s),history,dt,units:'°C',velocity};
}
