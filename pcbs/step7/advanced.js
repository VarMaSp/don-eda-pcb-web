'use strict';
const runs={};
let activeField,models=[],generation=0,loop=0;
function record(kind,data){
 runs[kind]=data;el('physicsReport').disabled=stale;
}
function showField(){
 if(!activeField)return;
 const {nx,ny,values,units,pitch}=activeField;
 const z=Number(el('slice').value),layer=values.slice(nx*ny*z,nx*ny*(z+1));
 const max=Math.max(...layer),min=Math.min(...layer),canvas=el('field'),ctx=canvas.getContext('2d');
 const size=Math.min(canvas.width/nx,canvas.height/ny);
 ctx.clearRect(0,0,canvas.width,canvas.height);
 layer.forEach((v,i)=>{
  const level=(v-min)/(max-min||1);
  ctx.fillStyle='hsl('+(225-220*level)+' 80% '+(18+45*level)+'%)';
  ctx.fillRect((canvas.width-nx*size)/2+(i%nx)*size,Math.floor(i/nx)*size,Math.ceil(size),Math.ceil(size));
 });
 el('legend').textContent='Slice '+z+' · '+fmt(pitch)+' mm XY, '+fmt(activeField.dz)+' mm Z · blue '+fmt(min)+' to yellow '+fmt(max)+' '+units;
}
el('slice').oninput=showField;
async function field(kind){
 if(stale||!boardHash)return;
 const id=++generation;
 try{
  const options={steps:el('steps').valueAsNumber,heater:el('heater').value,air:el('air').valueAsNumber,trackIndex:Number(el('trace').value),er:el('er').valueAsNumber,watts:el('watts').valueAsNumber,ambient:el('ambient').valueAsNumber};
  if(!el('steps').value||!el('steps').checkValidity()||!el('air').value||!el('air').checkValidity()||!solve())throw Error('Check input values.');
  const g=gridFor(board,Number(el('resolution').value),kind==='EM');
  const update=async i=>{
   if(stale||generation!==id)throw Error('Inputs changed');
   el('fieldStatus').textContent=kind+' · '+i+' / '+options.steps;await waitFrame();
  };
  if(kind==='CFD'&&result.lengthMM>0){
   const track=board.tracks[result.trackIndex],cells=new Map();
   options.copperLossW=result.inputs.peak**2*result.copperOhms;
   for(let j=1;j<track.points.length;j++){
    const [x,y]=track.points[j-1],[x2,y2]=track.points[j],length=Math.hypot(x2-x,y2-y);
    const count=Math.max(1,Math.ceil(2*length/g.pitch));
    for(let k=0;k<count;k++){
     const t=(k+.5)/count,i=g.index(...g.coords(x+(x2-x)*t,y+(y2-y)*t),g.layer(track.layer));
     if(g.mask[i]!==1)throw Error('Track extends beyond the thermal substrate mesh.');
     cells.set(i,(cells.get(i)||0)+options.copperLossW*length/(count*result.lengthMM));
    }
   }
   options.traceHeat=Array.from(cells);
  }
  const data=await (kind==='EM'?maxwell(g,board,options,update):airflow(g,options,update));
  if(stale||generation!==id)return;
  const {nx,ny,nz,pitch}=g;
  if(!data.values.every(Number.isFinite))throw Error('Unstable result. Refine the mesh.');
  activeField={nx,ny,nz,pitch,dz:g.dz,options,...data};
  record(kind,activeField);
  el('slice').max=nz-1;el('slice').value=data.z;showField();
  el('fieldStatus').textContent=kind+' complete · '+[nx,ny,nz].join(' × ')+' cells · '+fmt(options.steps*data.dt)+' s simulated'+(data.history?' · heat source '+fmt(data.history.at(-1)[1])+' °C':'');
 }catch(error){if(generation===id)el('fieldStatus').textContent=error.message}
}
el('em').onclick=()=>field('EM');
el('cfd').onclick=()=>field('CFD');
function quantity(token){
 const m=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([a-z]*)$/i.exec(token||'');
 if(!m)throw Error('Invalid IBIS quantity: '+token);
 const units={T:1e12,G:1e9,M:1e6,k:1e3,K:1e3,m:.001,u:1e-6,n:1e-9,p:1e-12,f:1e-15};
 return Number(m[1])*(units[m[2][0]]??1);
}
function parseIBIS(text){
 const output=[];let model,section,comment='|';
 for(const rawLine of text.split(/\r?\n/)){
  const line=rawLine.split(comment)[0].trim();if(!line)continue;
  const tag=/^\[([^\]]+)\]\s*(.*)/.exec(line);
  if(tag){
   section=tag[1].toLowerCase().replaceAll('_',' ');
   if(section==='comment char')comment=tag[2][0];
   if(section==='model'){model={name:tag[2],pullup:[],pulldown:[]};output.push(model)}
   if(model&&section==='voltage range')model.v=quantity(tag[2].split(/\s+/)[0]);
   continue;
  }
  if(!model)continue;
  const [key,a]=line.replace(/\s*=\s*/,' ').split(/\s+/);
  if(/^c_comp$/i.test(key))model.cap=quantity(a);
  if(/^model_type$/i.test(key))model.type=a.toLowerCase();
  if(['pullup','pulldown'].includes(section)&&a&&a.toUpperCase()!=='NA')model[section].push([quantity(key),quantity(a)]);
  if(section==='ramp'&&/^dv\/dt_[rf]$/i.test(key)&&a.includes('/')){
   const [dv,dt]=a.split('/').map(quantity);
   model[key.toLowerCase().endsWith('r')?'rise':'fall']=Math.abs(dv/dt);
  }
 }
 return output.filter(m=>['output','i/o','3-state'].includes(m.type)&&m.v>0&&m.cap>=0&&m.rise>0&&m.fall>0&&m.pullup.length>=2&&m.pulldown.length>=2);
}
function interpolate(table,x){
 let a=0,b=table.length-1;
 if(x<=table[a][0])return table[a][1];
 if(x>=table[b][0])return table[b][1];
 while(b-a>1){const k=(a+b)>>1;if(table[k][0]>x)b=k;else a=k}
 return table[a][1]+(table[b][1]-table[a][1])*(x-table[a][0])/(table[b][0]-table[a][0]);
}
function switching(m,load){
 const c=m.cap+load*1e-12;
 for(const table of [m.pullup,m.pulldown])table.sort((a,b)=>a[0]-b[0]);
 const duration=3*Math.max(m.v/m.rise,m.v/m.fall),dt=duration/500;
 let up=0,down=m.v;const curve=[];
 for(let i=0;i<=500;i++){
  const step=(previous,blend)=>{
   let low=0,high=m.v;
   for(let n=0;n<36;n++){
    const v=(high+low)/2;
    const sink=blend*interpolate(m.pullup,m.v-v)+(1-blend)*interpolate(m.pulldown,v);
    if(c*(v-previous)/dt+sink>0)high=v;else low=v;
   }
   return (low+high)/2;
  };
  if(i){up=step(up,Math.min(1,i*dt*m.rise/m.v));down=step(down,1-Math.min(1,i*dt*m.fall/m.v))}
  curve.push([i*dt,up,down]);
 }
 return curve;
}
el('ibs').onchange=async e=>{
 models=[];el('driver').replaceChildren();
 try{
  const file=e.target.files[0];if(!file||file.size>10000000)throw Error('Choose an IBIS file under 10 MB.');
  models=parseIBIS(await file.text());
  models.forEach((m,i)=>el('driver').add(new Option(m.name,i)));
  el('ibisStatus').textContent=models.length+' supported output models';
 }catch(e){el('ibisStatus').textContent=e.message}
};
el('edge').onclick=()=>{
 const m=models[el('driver').value],load=el('loadPF').valueAsNumber;
 if(!m||!el('loadPF').checkValidity()||!(load>0)){el('ibisStatus').textContent='Select a supported model and load.';return}
 const curve=switching(m,load);
 plot('edges',curve.map(([t,u,d])=>[t*1e9,u,d]),'0–'+fmt(curve.at(-1)[0]*1e9)+' ns · rising (green) and falling (gold), V');
 el('ibisStatus').textContent=m.name+' · '+m.v+' V · '+fmt(load+m.cap*1e12)+' pF total';
 record('IBIS',{model:m.name,file:el('ibs').files[0].name,loadPF:load,curve});
};
let cancelRead;
el('haltHil').onclick=()=>{loop++;cancelRead?.();el('hilStatus').textContent='Stopped'};
el('runHil').onclick=async()=>{
 if(!solve())return;
 const target=el('target').valueAsNumber,mode=el('controller').value,v=result.inputs;
 if(!Number.isFinite(target))return;
 const id=++loop,history=[];
 let device,input,output,buffer='';
 const decoder=new TextDecoder();
 async function reply(){
  while(!buffer.includes('\n')){
   const {value,done}=await input.read();
   if(done)throw Error('Controller disconnected');
   buffer+=decoder.decode(value,{stream:true});
   if(buffer.length>4096)throw Error('Response too long');
  }
  const end=buffer.indexOf('\n'),line=buffer.slice(0,end);buffer=buffer.slice(end+1);
  return JSON.parse(line);
 }
 el('runHil').disabled=true;
 try{
  if(mode==='Serial HIL'){
   if(!navigator.serial)throw Error('Web Serial unavailable');
   device=await navigator.serial.requestPort();await device.open({baudRate:115200});
   input=device.readable.getReader();output=device.writable.getWriter();
   cancelRead=()=>input.cancel().catch(()=>{});
  }
  let temperatureC=v.ambient,last=performance.now(),start=last;
  for(let seq=0;seq<30&&id===loop&&!stale;seq++){
   const sent=performance.now(),frame={seq,temperatureC,targetC:target};
   let duty=temperatureC<target?1:0;
   if(device){
    let timeout;
    try{
     const response=await Promise.race([(async()=>{await output.write(new TextEncoder().encode(JSON.stringify(frame)+'\n'));return reply()})(),
      new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Controller timeout')),1000)})]);
     if(response.seq!==seq||!Number.isFinite(response.duty)||response.duty<0||response.duty>1)throw Error('Invalid controller response');
     duty=response.duty;
    }finally{clearTimeout(timeout)}
   }
   const latency=performance.now()-sent;
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,100-latency)));
   if(id!==loop||stale)return;
   const now=performance.now(),steady=v.ambient+v.theta*v.watts*duty;
   temperatureC=steady+(temperatureC-steady)*Math.exp(-(now-last)/1000/v.tau);last=now;
   history.push({seq,ms:now-start,duty,temperatureC,latency});
   plot('plant',history.map(h=>[h.ms,h.temperatureC,target]),'Virtual temperature (green) and target (gold), °C');
   el('hilStatus').textContent=mode+' · '+history.length+' samples · '+fmt(temperatureC)+' °C';
  }
  if(history.length===30)record('controller',{mode,target,inputs:v,history});
 }catch(e){if(id===loop)el('hilStatus').textContent=e.message}
 finally{
  cancelRead=null;if(input){await input.cancel().catch(()=>{});input.releaseLock()}
  output?.releaseLock();if(device)await device.close().catch(()=>{});
  el('runHil').disabled=false;
 }
};
el('runBenchmark').onclick=async event=>{
 const button=event.currentTarget,out=el('benchmarkResult');
 button.disabled=true;
 out.textContent='Running reference grids...';
 delete runs.benchmarks;
 try{
  await waitFrame();
  const rows=await runBenchmarks();
  const lines=rows.map(({cells,cavityHz,velocity,temperature})=>{
   const errors=[cavityHz,velocity,temperature].map(r=>{
    if(!Number.isFinite(r.errorPercent))throw Error('Invalid numerical result');
    return r.errorPercent.toFixed(4)+'%';
   });
   return 'EM '+cells+' / CFD '+(cells+2)+' intervals: '+errors.join(' | ');
  });
  out.textContent=['Relative error: frequency | velocity | temperature',...lines].join('\n');
  record('benchmarks',rows);
 }catch(error){out.textContent='Benchmark failed: '+error.message}
 finally{button.disabled=false}
};
el('physicsReport').onclick=()=>{
 if(stale||!boardHash)return;
 const json=JSON.stringify({version:'7.10',boardHash,revision:board.revision,runs},(_,value)=>ArrayBuffer.isView(value)?Array.from(value):value);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));a.download='PCBS7-physics.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
if(board)for(const c of board.parts)el('heater').add(new Option(c.ref+' · '+c.name,c.ref));
window.addEventListener('storage',()=>{if(stale){el('physicsReport').disabled=true;loop++;cancelRead?.()}});
for(const id of ['model','fieldControls'])el(id).addEventListener('input',()=>{generation++;delete runs.CFD;delete runs.EM;el('fieldStatus').textContent='Inputs changed. Recalculate fields.'});

if(el('reflect'))el('reflect').onclick=()=>{
 if(!solve()||!result.delayPs){el('reflectStatus').textContent='Select a routed track first.';return}
 const [z,rs,rl]=['lineZ','sourceZ','loadZ'].map(k=>el(k).valueAsNumber);
 if(!(z>0&&rs>=0&&rl>=0&&[z,rs,rl].every(Number.isFinite)))return;
 const source=(rs-z)/(rs+z),load=(rl-z)/(rl+z),curve=[[0,0]];
 let wave=z/(rs+z),volts=0;
 for(let j=0;j<12;j++){
  const t=(2*j+1)*result.delayPs;curve.push([t,volts]);volts+=wave*(1+load);curve.push([t,volts]);wave*=source*load;
 }
 plot('linePlot',curve,'Receiver voltage versus picoseconds');
 el('reflectStatus').textContent='First arrival '+fmt(curve[2][1])+' V at '+fmt(result.delayPs)+' ps';
 record('line',{z,rs,rl,net:result.net,track:result.trackIndex,curve});
};
