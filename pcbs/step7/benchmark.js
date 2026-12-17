'use strict';
// Source-free TM110 cavity and decaying shear/temperature modes on uniform grids.
async function benchmark(n){
 const nx=n+3,ny=nx,nz=5,stride=nx*ny,size=stride*nz;
 const index=(x,y,z)=>x+y*nx+z*stride;
 const inside=[];
 for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++)inside.push(index(x,y,z));
 const mid=n/2+1,center=index(mid,mid,2);
 const grid={nx,ny,nz,size,index,stride,inside,pitch:100/n,dz:100/n,mask:new Uint8Array(size),metal:new Uint8Array(size),
   bodies:new Map([['test',[center]]]),coords:()=>[mid,mid],layer:()=>1};
 const noop=async()=>{};
 const em=await maxwell(grid,{tracks:[{points:[[0,0]]}]},{trackIndex:0,steps:8*n,
  // Mirror tangential H at the PEC end cap for the z-independent mode.
  magneticBoundary(hx,hy){
   for(const h of [hx,hy])h.copyWithin(0,stride,2*stride);
  },initializeEM({ez,damp,metal}){
  damp.fill(1);
  for(const i of inside){
   const x=i%nx,y=Math.floor(i/nx)%ny;
   if(x===1||y===1||x===n+1||y===n+1){metal[i]=1;continue;}
   ez[i]=Math.sin(Math.PI*(x-1)/n)*Math.sin(Math.PI*(y-1)/n);
  }
 }},noop);
 const crossings=[];
 for(let i=1;i<em.signal.length;i++){
  const [t,a]=em.signal[i-1],b=em.signal[i][1];
  if(a>0&&b<=0)crossings.push(t+em.dt*a/(a-b));
 }
 if(crossings.length<2)throw Error('Cavity oscillation unresolved');
 const frequency=1/(crossings[1]-crossings[0]),exactHz=299792458*Math.SQRT2/.2;
 // y walls are at 0 and ny-1. Zero normal gradient on the x and z faces.
 const copyFaces=field=>{
  for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
   field[index(0,y,z)]=field[index(1,y,z)];
   field[index(nx-1,y,z)]=field[index(nx-2,y,z)];
  }
  for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
   field[index(x,y,0)]=field[index(x,y,1)];
   field[index(x,y,nz-1)]=field[index(x,y,nz-2)];
  }
 };
 grid.pitch=10/(ny-1);
 const steps=Math.round((ny-1)**2*.5);
 const flow=await airflow(grid,{steps,air:0,heater:'test',watts:0,ambient:0,boundary:copyFaces,initializeFlow(u,t){
  for(const i of inside){
   const a=Math.sin(Math.PI*(Math.floor(i/nx)%ny)/(ny-1));
   u[0][i]=.001*a;t[i]=a;
  }
  copyFaces(u[0]);
 }},noop);
 const decay=d=>Math.exp(-d*(Math.PI/.01)**2*steps*flow.dt);
 const compare=(measured,expected)=>({measured,expected,errorPercent:100*Math.abs(measured/expected-1)});
 return {cells:n,cavityHz:compare(frequency,exactHz),velocity:compare(flow.velocity[0][center],.001*decay(1.5e-5)),temperature:compare(flow.values[center],decay(.026/1200))};
}
async function runBenchmarks(){
 const results=[];
 for(const n of [8,16,32])results.push(await benchmark(n));
 return results;
}
