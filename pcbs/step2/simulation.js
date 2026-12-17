'use strict';
const simulationFields={
 v:['Input voltage (V)',3.3,0.000001,10000],
 r:['Series R1 (Ω)',1000,0.001,1e10],
 load:['Load R2 (Ω)',10000,0.001,1e10],
 c:['Shunt C1 (nF)',100,0.000001,1e9],
 f:['Test frequency (Hz)',1000,0.000001,1e12],
 rt:['R1 and R2 tolerance (%)',1,0,99],
 ct:['C1 tolerance (%)',10,0,99],
 ambient:['Ambient (°C)',25,-100,250],
 theta:['R1 thermal resistance (°C/W)',200,0.01,100000],
 limit:['Maximum R1 temperature (°C)',125,-99,1000],
 rating:['R1 power limit at ambient (mW)',100,0.000001,1e9],
 target:['Target cutoff (Hz)',1600,0.000001,1e12]
};
function rcPoint(v,r,load,c,f){
 const current=v/(r+load);
 const cutoff=(1/r+1/load)/(2*Math.PI*c*1e-9);
 const ratio=f/cutoff;
 return {voltage:current*load,current,cutoff,gain:load/(r+load)/Math.hypot(1,ratio),
   phase:-Math.atan(ratio)*180/Math.PI,power:current**2*r};
}
function analyzeRC(x){
 for(const [key,[label,,min,max]] of Object.entries(simulationFields)){
   if(!Number.isFinite(x[key])||x[key]<min||x[key]>max)throw Error('Check '+label);
 }
 const nominal=rcPoint(x.v,x.r,x.load,x.c,x.f);
 const ends=(value,tolerance)=>[value*(1-tolerance/100),value*(1+tolerance/100)];
 const resistors=ends(x.r,x.rt),loads=ends(x.load,x.rt),caps=ends(x.c,x.ct);
 const corners=[];
 for(const r of resistors)for(const load of loads)for(const c of caps)corners.push(rcPoint(x.v,r,load,c,x.f));
 const bounds={};
 for(const key of ['voltage','current','cutoff','gain']){
   const values=corners.map(p=>p[key]);
   bounds[key]=[Math.min(...values),Math.max(...values)];
 }
 // At the lowest load, R1 dissipation peaks at R1 = R2 if inside its tolerance range.
 const peakR=Math.max(resistors[0],Math.min(loads[0],resistors[1]));
 const peakPower=rcPoint(x.v,peakR,loads[0],x.c,x.f).power;
 const temperature=x.ambient+x.theta*peakPower;
 const targetC=x.c*nominal.cutoff/x.target;
 const alerts=[];
 if(peakPower*1000>=x.rating)alerts.push('R1 reaches its power limit. Review derating and select a higher-rated part.');
 if(temperature>=x.limit)alerts.push('R1 reaches the temperature limit. Reduce dissipation or improve heat transfer.');
 return {nominal,bounds,temperature,peakPower,targetC,alerts};
}
const simNum=n=>Number(n.toPrecision(5)).toString();
function rcPlot(x,nominal){
 const db=gain=>20*Math.log10(gain);
 const baseline=db(x.load/(x.load+x.r));
 const path=[];
 const labels=[];
 for(let i=0;i<=120;i++){
   const f=nominal.cutoff*10**(i/30-2);
   const level=db(rcPoint(x.v,x.r,x.load,x.c,f).gain);
   const px=78+i*5,py=30+(baseline-level)*4;
   path.push((i?'L':'M')+px+' '+py.toFixed(2));
   if(i%30===0)labels.push('<text x="'+px+'" y="218" text-anchor="middle">'+simNum(f)+'</text>');
 }
 for(let i=0;i<=4;i++){
   const y=30+40*i;
   labels.push('<path d="M78 '+y+'H678" stroke="#ccdcd6"/><text x="70" y="'+(y+4)+'" text-anchor="end">'+simNum(baseline-10*i)+'</text>');
 }
 return '<svg viewBox="0 0 760 248" style="width:100%;min-width:420px" role="img" aria-label="Nominal loaded RC voltage gain in dB versus log frequency in Hz"><rect width="760" height="248" fill="#fff"/><g font-family="Arial" font-size="12" fill="#174737">'+labels.join('')+
 '<text x="8" y="15">Gain (dB)</text><text x="378" y="240" text-anchor="middle">Frequency (Hz) · log scale</text><path d="M378 30V190" stroke="#a35523" stroke-dasharray="4 4"/><text x="386" y="20">−3 dB corner</text><path d="'+path.join(' ')+'" stroke="#146851" stroke-width="3" fill="none"/></g></svg>';
}
function simulationResults(record){
 const x=record.inputs;
 const {nominal,bounds,temperature,peakPower,targetC,alerts}=analyzeRC(x);
 const metrics=[['voltage','Output (V)',1],['current','Supply (mA)',1000],['cutoff','Cutoff (Hz)',1],['gain','Gain (V/V)',1],['phase','Phase (°)',1]];
 const rows=metrics.map(([key,label,mult])=>[label,simNum(nominal[key]*mult),
   bounds[key]?bounds[key].map(n=>simNum(n*mult)).join(' – '):'—',
   record.spice?.[key]!=null?simNum(record.spice[key]*mult):'—']);
 return '<h3>Loaded RC · '+esc(record.date)+'</h3><p>'+esc(record.context)+' · '+esc(record.status)+' · revision '+esc(record.revision)+'</p>'+
 '<p>'+Object.entries(simulationFields).map(([k,[label]])=>esc(label)+' '+esc(x[k])).join(' · ')+'</p>'+
 table(['Metric','Nominal','Tolerance range','ngspice'],rows)+
 '<div class="scroll">'+rcPlot(x,nominal)+'</div><p>Peak DC dissipation in R1 · '+simNum(1000*peakPower)+' mW. Estimated steady-state temperature · '+simNum(temperature)+' °C.</p>'+
 '<p>'+esc(alerts.join(' ')||'Below the entered DC power and temperature limits.')+'</p>'+
 '<p>For '+simNum(x.target)+' Hz with these resistors, try '+simNum(targetC)+' nF. Check the available capacitor tolerance and bias curve.</p>';
}
function simulationPanel(d){
 const history=d.simulations||[];
 const latest=history.at(-1);
 const fields=Object.entries(simulationFields).map(([k,[label,value,min,max]])=>'<label>'+label+'<input required type="number" step="any" name="'+k+'" min="'+min+'" max="'+max+'" value="'+esc(latest?.inputs[k]??value)+'"></label>').join('');
 return '<details id="simulation"><summary>Simulate a loaded RC filter · '+history.length+' recorded runs</summary>'+
 '<p>Standalone model for this design. An ideal voltage source drives R1. R2 and C1 connect from the output to ground in parallel. Enter your circuit values below. Defaults are examples.</p>'+
 '<form id="simForm"><label>Study name or schematic references<input name="context" required maxlength="140" value="'+esc(latest?.context||'Example filter')+'"></label><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px">'+fields+'</div>'+
 '<button>Calculate</button><button value="spice">Run ngspice</button></form><p id="simMessage" role="status"></p>'+
 '<p>Run ngspice through Start-PCBS.cmd with KiCad installed. The plot and eight tolerance corners use ideal equations. The solver checks DC and one AC frequency. Thermal estimates use the entered steady-state resistance and exclude transient heating.</p>'+
 (latest?'<button id="downloadDeck">Export latest SPICE study</button>'+simulationResults(latest):'')+(history.length>1?'<details><summary>Earlier studies</summary>'+history.slice(0,-1).reverse().map(simulationResults).join('')+'</details>':'')+'</details>';
}
function bindSimulation(d){
 const form=get('simForm');
 const download=get('downloadDeck');
 if(download)download.onclick=()=>{
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([filterDeck(d.simulations.at(-1).inputs)],{type:'text/plain'}));
   link.download='pcbs2-loaded-rc.cir';
   link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),2000);
 };
 form.onsubmit=async e=>{
   e.preventDefault();
   const {context,...inputs}=Object.fromEntries(new FormData(form));
   const msg=get('simMessage');
   if(!context.trim()){msg.textContent='Enter a study name.';return}
   for(const k in inputs)inputs[k]=Number(inputs[k]);
   let result;
   try{result=analyzeRC(inputs)}catch(error){msg.textContent=error.message;return}
   const record={inputs,context:context.trim(),date:new Date().toISOString(),revision:d.revision,status:'Analytical calculation'};
   if(e.submitter?.value==='spice'){
     for(const element of form.elements)element.disabled=true;
     msg.textContent='Running ngspice…';
     try{
       if(location.protocol==='file:')throw Error();
       const {v,r,load,c,f}=inputs;
       const params=new URLSearchParams({v,r,load,c:c*1e-9,f});
       const response=await fetch('/api/simulate?'+params,{headers:{'X-PCBS':'lookup'},signal:AbortSignal.timeout(14000)});
       if(!response.ok)throw Error();
       const data=await response.json();
       const keys=['voltage','current','gain','phase'];
       if(!keys.every(k=>Number.isFinite(data[k])))throw Error();
       record.spice=data;
       const match=keys.every(k=>Math.abs(data[k]-result.nominal[k])<=1e-12+Math.abs(result.nominal[k])*1e-5);
       record.status=match?'ngspice agrees within numerical tolerance':'Solver disagreement · review model';
     }catch{record.status='ngspice unavailable · analytical results only. Check Windows launcher and KiCad.'}
   }
   if(current!==d||record.revision!==d.revision||!form.isConnected)return;
   (d.simulations??=[]).push(record);
   d.log.push(record.date+' · '+record.context+' · '+record.status);
   render();
   get('simulation').open=true;
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d))}
   catch{status('Export design JSON to keep the simulation record.')}
 };
}
function filterDeck(x){
 const {nominal}=analyzeRC(x);
 return ['PCBS loaded RC voltage divider',
   'V1 in 0 DC '+x.v+' AC 1',
   'R1 in out '+x.r,
   'R2 out 0 '+x.load,
   'C1 out 0 '+x.c+'n',
   '.op','.print op v(out) i(V1)',
   '.ac dec 30 '+nominal.cutoff/100+' '+nominal.cutoff*100,
   '.print ac vdb(out) vp(out)','.end',''].join('\n');
}
