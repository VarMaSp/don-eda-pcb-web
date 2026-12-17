'use strict';
const el=id=>document.getElementById(id);
const physical=document.body.dataset.physical==='true';
const boardKey='pcbs3-layout-v1',raw=localStorage.getItem(boardKey),board=flow.prerequisite(4)?null:JSON.parse(raw||'null');
const parameters={
 supply:['Supply V',3.3],minimum:['Rail floor V',3],idle:['Idle A',.05],peak:['Peak A',.5],
 resistance:['Source + return mΩ',50],inductance:['Source nH',10],cap:['Effective C µF',10],esr:['ESR mΩ',15],esl:['ESL nH',1],
 er:['Effective permittivity',3.2],ambient:['Ambient °C',25],watts:['Peak device loss W',.8],theta:['Thermal °C/W',35],tau:['Thermal time constant s',8],sag:['Sag V',.4]
};
let boardHash,bench=[],result,rows=[],csv=[],timer,port,reader,epoch=0,stale=false;
const say=text=>el('status').textContent=text;
const fmt=n=>Number(n.toPrecision(5));
for(const [key,[title,value]] of Object.entries(parameters)){
 const label=document.createElement('label'),input=document.createElement('input');
 input.id=key;input.type='number';input.step='any';input.required=true;input.value=value;
 label.textContent=title;label.append(input);el('params').append(label);
}
function plot(id,points,axis){
 const canvas=el(id),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);
 if(!points.length)return;
 const values=points.flatMap(([,a,b])=>[a,b??a]);
 const pad=Math.max(.0001,(Math.max(...values)-Math.min(...values))*.1);
 const lo=Math.min(...values)-pad,hi=Math.max(...values)+pad;
 const start=points[0][0],span=points.at(-1)[0]-start||1;
 ctx.font='14px Segoe UI';ctx.fillStyle='#c0cfde';ctx.strokeStyle='#263245';
 for(let i=0;i<5;i++){
  const y=15+(h-50)*i/4;
  ctx.fillText(fmt(hi-(hi-lo)*i/4),4,y+4);ctx.beginPath();ctx.moveTo(90,y);ctx.lineTo(w-12,y);ctx.stroke();
 }
 for(const [index,color] of [[1,'#75e3c5'],[2,'#edbc77']]){
  ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2;
  for(const p of points)if(p[index]!=null)ctx.lineTo(90+(w-105)*(p[0]-start)/span,15+(h-50)*(hi-p[index])/(hi-lo));
  ctx.stroke();
 }
 ctx.fillText(axis,90,h-9);
}
function calculate(){
 const v=Object.fromEntries(Object.keys(parameters).map(k=>[k,el(k).valueAsNumber]));
 if(Object.entries(v).some(([k,n])=>!Number.isFinite(n)||Math.abs(n)>1e9||(k!=='ambient'&&n<0))||
 Math.min(v.cap,v.tau,v.resistance,v.peak)<1e-9||v.peak<=v.idle||v.minimum>=v.supply||v.er<1||v.sag>v.supply)throw Error('Check input limits, peak above idle and supply above floor.');
 const track=board.tracks[Number(el('trace').value)];
 const length=track?track.points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-track.points[i][0],p[1]-track.points[i][1]),0):0;
 const copper=track?1.724e-8*length*.001/(track.width*.001*board.copper*1e-6):0;
 const r=copper+v.resistance/1000,target=(v.supply-v.minimum)/(v.peak-v.idle);
 const sweep=[];
 for(let i=0;i<=250;i++){
  const f=10**(4+i/50),w=2*Math.PI*f;
  const x=w*v.inductance*1e-9,y=w*v.esl*1e-9-1/(w*v.cap*1e-6),esr=v.esr/1000;
  sweep.push([f,Math.hypot(r,x)*Math.hypot(esr,y)/Math.hypot(r+esr,x+y)]);
 }
 const peak=sweep.reduce((a,b)=>a[1]>b[1]?a:b);
 const volts=v.supply-v.peak*r,delay=length*Math.sqrt(v.er)/.299792458;
 const steady=v.ambient+v.theta*v.watts;
 el('dc').textContent=(track?fmt(length)+' mm · '+fmt(copper*1000)+' mΩ copper · '+fmt(delay)+' ps estimated delay':'Manual series resistance only')+
 ' · '+fmt(volts)+' V under peak load · '+fmt(v.peak**2*copper*1000)+' mW trace loss · '+fmt(steady)+' °C steady device temperature';
 el('pdn').textContent='Peak '+fmt(peak[1])+' Ω at '+fmt(peak[0])+' Hz · target '+fmt(target)+' Ω · '+(peak[1]>target?'above target':'within sampled target');
 plot('sweep',sweep.map(([f,z])=>[Math.log10(f),z,target]),'10 kHz → 1 GHz, log frequency    Green: impedance (Ω)    Gold: target');
 return {inputs:v,trackIndex:Number(el('trace').value),net:el('net').value,lengthMM:length,copperOhms:copper,seriesOhms:r,peakVolts:volts,targetOhms:target,sweep,delayPs:delay,steadyC:steady};
}
function compare(){
 const matches=bench.filter(r=>JSON.stringify([r.serial,r.firmware])===el('unit').value&&r.net===result.net&&r.metric==='Voltage'&&r.unit==='V');
 result.bench=matches;
 el('bench').textContent=matches.length?matches.map(r=>r.condition+' · '+r.reading+' V · measured minus predicted peak '+fmt(r.reading-result.peakVolts)+' V').join(' | '):'No matching voltage readings for this net and build.';
}
function solve(){
 if(stale||!boardHash)return false;
 try{result=calculate();if(physical)compare();el('report').disabled=false;say('Calculated. Ready to run.');return true}
 catch(e){result=null;el('report').disabled=true;say(e.message);return false}
}
function sample(ms,current,measured=null,temp=null,sag=0){
 const v=result.inputs,last=rows.at(-1),dt=(ms-(last?.ms??ms))/1000;
 if(last&&dt<=0)throw Error('Timestamps must increase.');
 if(rows.length>=50000)throw Error('Sample limit reached. Export the run.');
 const equilibrium=v.ambient+v.theta*v.watts*current/v.peak;
 const predictedC=equilibrium+((last?.predictedC??v.ambient)-equilibrium)*Math.exp(-dt/v.tau);
 const voltage=v.supply-sag-current*result.seriesOhms;
 rows.push({ms,current,voltage,predictedC,measured,temp,errorV:measured===null?null:measured-voltage});
}
function display(){
 if(!rows.length)return;
 const {ms,voltage,predictedC,measured,temp}=rows.at(-1);
 const visible=rows.slice(-600);
 plot('wave',visible.map(r=>[r.ms,r.voltage,r.measured]),'Time '+visible[0].ms+'–'+ms+' ms    Green: modeled V'+(physical?'    Gold: measured V':''));
 el('summary').textContent=rows.length+' samples · '+fmt(voltage)+' V · '+fmt(predictedC)+' °C · '+(Math.min(voltage,measured??Infinity)<result.inputs.minimum?'below rail floor':'above or at floor')+(temp===null?'':' · measured '+temp+' °C');
}
function parse(line){
 const parts=line.trim().split(',');
 if(parts.length!==4||parts.some(s=>!s.trim()||!Number.isFinite(Number(s))))throw Error('Expected four numeric fields per reading.');
 const values=parts.map(Number);
 if(values[0]<0||values[1]<0)throw Error('Time and load must be nonnegative.');
 return values;
}
function stop(){
 epoch++;clearInterval(timer);timer=null;
 if(reader)reader.cancel().catch(()=>{});
}
function reset(){
 stop();rows=[];result=null;el('report').disabled=true;el('summary').textContent='';plot('wave',[],'');
}
function refreshNet(){
 el('trace').replaceChildren(new Option('Manual resistance only','-1'));
 board.tracks.forEach((t,i)=>{if(t.net===el('net').value)el('trace').add(new Option('Track '+(i+1)+' · '+t.layer+' · '+t.width+' mm',i))});
 if(el('trace').options.length>1)el('trace').selectedIndex=1;
 reset();solve();
}
el('model').oninput=()=>{reset();el('dc').textContent=el('pdn').textContent=el('bench').textContent='';plot('sweep',[],'');say('Recalculate after changing inputs.')};
el('net').onchange=refreshNet;
el('unit').onchange=()=>{if(result)compare()};
el('model').onsubmit=e=>{e.preventDefault();reset();solve()};
el('scenario').onchange=()=>{reset();solve()};
el('stop').onclick=()=>{stop();say('Stopped.')};
el('csv').onchange=async e=>{
 reset();csv=[];const file=e.target.files[0],ticket=epoch;
 if(!file)return;
 try{
  if(file.size>5000000)throw Error('Choose a CSV under 5 MB.');
  const lines=(await file.text()).trim().split(/\r?\n/);
  if(ticket!==epoch)return;
  if(lines[0].startsWith('time_ms,'))lines.shift();
  const points=lines.map(parse);
  if(!points.length||points.length>50000||points.some((p,i)=>i&&p[0]<=points[i-1][0]))throw Error('Use 1–50000 readings in increasing time order.');
  csv=points;el('scenario').value='CSV replay';say(points.length+' readings ready.');
 }catch(e){say(e.message)}
};
el('start').onclick=()=>{
 reset();if(!solve())return;
 const kind=el('scenario').value,v=result.inputs,start=performance.now();
 if(kind==='CSV replay'&&!csv.length)return say('Select a telemetry CSV first.');
 result.scenario=kind;let i=0;say('Running '+kind);
 timer=setInterval(()=>{
  try{
   const ms=Math.round(performance.now()-start);
   if(kind==='CSV replay'){
    while(i<csv.length&&csv[i][0]-csv[0][0]<=ms)sample(...csv[i++]);
    display();if(i<csv.length)return;
   }else{
    const active=kind==='Periodic bursts'?ms%2000>=1500:ms>=2000;
    sample(ms,active?v.peak:v.idle,null,null,kind==='Source sag and recovery'&&ms>=4000&&ms<6000?v.sag:0);
    display();if(ms<10000)return;
   }
   stop();say('Run complete.');
  }catch(error){stop();say(error.message)}
 },100);
};
el('serial').onclick=async()=>{
 if(!navigator.serial)return say('Web Serial requires a supported browser on localhost.');
 if(port)return say('Stop the existing stream first.');
 reset();if(!solve())return;
 const run=epoch;
 try{
  port=await navigator.serial.requestPort();await port.open({baudRate:115200});
  if(run!==epoch)return;
  reader=port.readable.getReader();const decoder=new TextDecoder();let buffer='';
  result.scenario='Live serial';say('Reading serial telemetry.');
  while(run===epoch){
   const {done,value}=await reader.read();if(done||run!==epoch)break;
   const lines=(buffer+decoder.decode(value,{stream:true})).split(/\r?\n/);buffer=lines.pop();
   if(buffer.length>4096)throw Error('Serial line too long.');
   for(const line of lines)if(line.trim()&&!line.startsWith('time_ms,'))sample(...parse(line));
   display();
  }
 }catch(e){say(e.message)}
 finally{reader?.releaseLock();reader=null;if(port)await port.close().catch(()=>{});port=null}
};
el('report').onclick=()=>{
 if(!result||stale)return;
 const data={version:'7.10',boardHash,revision:board.revision,serialAndBuild:el('unit').value,...result,rows,belowFloor:rows.filter(r=>Math.min(r.voltage,r.measured??Infinity)<result.inputs.minimum).length};
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.download='PCBS7-simulation-'+Date.now()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
window.addEventListener('storage',e=>{if(!e.key||['pcbs1-v1','pcbs2-design-v1',boardKey,'pcbs4-review-v1','pcbs5-export-v1','pcbs6-bench-v1'].includes(e.key)){stale=true;reset();say('Board or bench records changed. Reload this workspace.')}});
async function init(){
 if(!board){el('source').textContent='Save a board in Step 3 to begin.';el('model').hidden=true;if(el('boardTools'))el('boardTools').hidden=true;return}
 if(!await flow.requireStage(physical?6:7))return;
 boardHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,'0')).join('');
 el('source').textContent=board.brief+' · '+board.revision+' · '+board.copper+' µm nominal copper. Starting values are editable examples.';
 if(physical)bench=JSON.parse(localStorage.getItem('pcbs6-bench-v1')||'[]').filter(r=>r.boardHash===boardHash&&r.manufacturing?.archiveHash===flow.read(5)?.archiveHash);
 for(const val of new Set(bench.map(r=>JSON.stringify([r.serial,r.firmware]))))el('unit').add(new Option(JSON.parse(val).join(' · '),val));
 for(const net of Object.keys(board.nets))el('net').add(new Option(net,net));
 refreshNet();
}
init().catch(e=>say(e.message));
