'use strict';
(async function(){
 if(!await flow.requireStage(7))return;
 const design=flow.read(2),revision=design.revision,key='pcbs7-lab-v1';
 window.addEventListener('storage',event=>{
  if(['pcbs1-v1','pcbs2-design-v1'].includes(event.key)||!event.key){lab.inert=true;const fixture=document.createElement('button');fixture.textContent='Reset to independent RC fixture';
 fixture.onclick=()=>{el('deck').value='V1 in 0 1\nR1 in out 1000\nC1 out 0 0.000001';el('probeNode').value='out';persist({omitted:[],spice:null});el('spiceStatus').textContent='Independent RC fixture selected.'};
 el('importPins').after(fixture);
 const selector=document.createElement('select');selector.setAttribute('aria-label','Reference test circuit');
 selector.add(new Option('Select a reference test circuit',''));
 referenceCases.forEach((ref,i)=>selector.add(new Option(ref.title,i)));
 selector.onchange=()=>{
  if(selector.value==='')return;
  const ref=referenceCases[Number(selector.value)];
  el('deck').value=ref.inputs.deck;el('seconds').value=ref.inputs.seconds;el('probeNode').value=ref.inputs.probe;
  persist({omitted:[],spice:null});el('spiceStatus').textContent=ref.scope+' '+ref.proposedBenchLimit;
 };
 fixture.after(selector);
 el('mapped').textContent='Design changed. Reload before simulating this revision.'}
 });
 const store=()=>JSON.parse(localStorage.getItem(key)||'null')||{};
 const saved=store()[revision]||{};
 const lab=el('virtualLab');
 lab.innerHTML='<section class="review"><h2>Circuit bench</h2><p id="mapped"></p><label>Linear model · one R, L, C or V per line: reference, node+, node−, value in SI units. Ground is 0. Sources step together and have unit AC amplitude.<textarea id="deck" rows="5"></textarea></label><button id="importPins">Import two-pin schematic connections</button><label>Voltage probe node<input id="probeNode" value="out"></label><label>Transient duration (s)<input id="seconds" type="number" value=".005" step="any"></label><button id="spice">Run ngspice</button><p id="spiceStatus"></p><canvas id="acPlot" width="900" height="150"></canvas><canvas id="tranPlot" width="900" height="150"></canvas></section><section class="review"><h2>Firmware bench · ATmega328P</h2><p>AVR assembly · 16 MHz · ADC0 on PC0, Timer0 fast PWM on PD6, USART0 transmit. Independent test fixture with an ideal 250 mA switched load.</p><textarea id="firmware" rows="14" spellcheck="false"></textarea><label>ADC0 source<select id="adcMode"><option value="manual">Manual voltage</option><option value="spice">Replay saved ngspice transient</option></select></label><label>ADC0 stimulus (V)<input id="stimulus" type="number" min="0" max="5" step=".1" value="2"></label><label>Breakpoint (source line, 0 disables)<input id="breakAt" type="number" min="0" value="0"></label><button id="build">Assemble / reset</button> <button id="single">Step instruction</button> <button id="runCode">Run 2 ms</button><p id="debug"></p><canvas id="logic" width="900" height="150"></canvas><pre id="uart"></pre></section>';
 const settings=['deck','probeNode','seconds','firmware','stimulus','adcMode','breakAt'];
 const persist=extra=>{
  const all=store();
  all[revision]={...all[revision],...Object.fromEntries(settings.map(k=>[k,el(k).value])),...extra};
  localStorage.setItem(key,JSON.stringify(all));
 };
 el('deck').value='V1 in 0 1\nR1 in out 1000\nC1 out 0 0.000001';
 el('firmware').value=[
 'LDI R16, 64','OUT 10, R16','LDI R16, 131','OUT 36, R16','LDI R16, 1','OUT 37, R16',
 'LDI R16, 96','STS 124, R16','loop:','LDI R16, 199','STS 122, R16','waitadc:',
 'LDS R16, 122','SBRC R16, 6','RJMP waitadc','LDS R17, 121','CPI R17, 128','BRLO low',
 'LDI R18, 224','RJMP write','low:','LDI R18, 32','write:','OUT 39, R18','RJMP loop'].join('\n');
 for(const k of settings){if(saved[k]!=null)el(k).value=saved[k];el(k).addEventListener('input',()=>persist({}));}
 const fixture=document.createElement('button');fixture.textContent='Reset to independent RC fixture';
 fixture.onclick=()=>{el('deck').value='V1 in 0 1\nR1 in out 1000\nC1 out 0 0.000001';el('probeNode').value='out';persist({omitted:[],spice:null});el('spiceStatus').textContent='Independent RC fixture selected.'};
 el('importPins').after(fixture);
 const selector=document.createElement('select');selector.setAttribute('aria-label','Reference test circuit');
 selector.add(new Option('Select a reference test circuit',''));
 referenceCases.forEach((ref,i)=>selector.add(new Option(ref.title,i)));
 selector.onchange=()=>{
  if(selector.value==='')return;
  const ref=referenceCases[Number(selector.value)];
  el('deck').value=ref.inputs.deck;el('seconds').value=ref.inputs.seconds;el('probeNode').value=ref.inputs.probe;
  persist({omitted:[],spice:null});el('spiceStatus').textContent=ref.scope+' '+ref.proposedBenchLimit;
 };
 fixture.after(selector);
 el('mapped').textContent='Schematic '+revision+' · '+Object.keys(design.nets).join(', ')+'. Initial RC model is an editable reference fixture.';
 if(saved.spice){
  plot('acPlot',saved.spice.ac.map(([f,v])=>[Math.log10(f),v]),'Saved AC amplitude, log frequency');
  plot('tranPlot',saved.spice.transient,'Saved transient voltage versus time');
  el('spiceStatus').textContent='Last saved run · probe '+saved.spice.probe+' · DC '+fmt(saved.spice.dc)+' V';
 }
 el('importPins').onclick=()=>{
  const lines=[],omitted=[];
  for(const c of design.components){
   const pins=['1','2'].map(p=>Object.entries(design.nets).find(([,pins])=>pins.includes(c.ref+'.'+p))?.[0]);
   if(!/^[RCL]\d+$/i.test(c.ref)||pins.some(n=>!n)){omitted.push(c.ref);continue}
   lines.push([c.ref,...pins.map(n=>n==='GND'?'0':n),'VALUE'].join(' '));
  }
  el('deck').value=lines.join('\n');persist({omitted,spice:null});
  el('spiceStatus').textContent='Enter SI values and a voltage source. Omitted parts: '+(omitted.join(', ')||'none');
 };
 el('spice').onclick=async()=>{
  const missing=store()[revision]?.omitted||[];
  if(missing.length){el('spiceStatus').textContent='Unsupported schematic models: '+missing.join(', ')+'. Use a separate reference fixture for a partial analysis.';return}
  const inputs={deck:el('deck').value,probe:el('probeNode').value,seconds:el('seconds').value};
  try{
   const response=await fetch('/api/circuit',{method:'POST',headers:{'X-PCBS':'board','Content-Type':'application/json'},body:JSON.stringify(inputs)});
   if(!response.ok)throw Error('Local ngspice worker failed');
   const r=await response.json();if(r.error)throw Error(r.error);
   plot('acPlot',r.ac.map(([f,v])=>[Math.log10(f),v]),'AC amplitude (V), log frequency 1 Hz to 1 GHz');
   plot('tranPlot',r.transient,'Transient voltage (V) versus time (s)');
   el('spiceStatus').textContent='DC '+fmt(r.dc)+' V · '+r.transient.length+' transient points';
   persist({spice:{inputs,...r}});
  }catch(e){el('spiceStatus').textContent=e.message}
 };
 let cpu,adc,assembled,port;
 el('build').onclick=()=>{
  cpu=null;
  try{
   assembled=AVR.assemble(el('firmware').value);
   if(assembled.errors.length||!assembled.bytes.length||assembled.bytes.length>32768)throw Error(assembled.errors.join('\n')||'Invalid flash size');
   const flash=new Uint16Array(16384);flash.set(new Uint16Array(assembled.bytes.buffer));
   cpu=new AVR.CPU(flash,2048);adc=new AVR.AVRADC(cpu,AVR.adcConfig);
   port=new AVR.AVRIOPort(cpu,AVR.portDConfig);new AVR.AVRTimer(cpu,AVR.timer0Config);
   const serial=new AVR.AVRUSART(cpu,AVR.usart0Config,16000000);
   el('uart').textContent='';serial.onByteTransmit=b=>el('uart').textContent+=String.fromCharCode(b);
   el('debug').textContent='Built '+assembled.bytes.length+' bytes · PC 0';persist({});
  }catch(e){el('debug').textContent=e.message}
 };
 el('firmware').addEventListener('input',()=>{cpu=null;el('debug').textContent='Source changed. Assemble before running.'});
 function run(single){
  if(!cpu){el('debug').textContent='Assemble firmware first.';return}
  const voltage=el('stimulus').valueAsNumber;if(!(voltage>=0&&voltage<=5))return;
  const trace=el('adcMode').value==='spice'?store()[revision]?.spice?.transient:null;
  if(el('adcMode').value==='spice'&&!trace?.length){el('debug').textContent='Run a circuit transient first.';return}
  let index=0;
  adc.channelValues[0]=voltage;
  const start=cpu.cycles,points=[],target=Number(el('breakAt').value);
  const bp=assembled.lines.find(l=>l.line===target)?.byteOffset;
  let high=0;
  do{
   if(cpu.pc*2>=assembled.bytes.length){el('debug').textContent='Execution left assembled program';return}
   if(trace){
    const time=cpu.cycles/16000000;
    while(index+1<trace.length&&trace[index+1][0]<=time)index++;
    const [t,v]=trace[index],next=trace[index+1];
    adc.channelValues[0]=Math.min(5,Math.max(0,next&&next[0]>t?v+(next[1]-v)*Math.max(0,time-t)/(next[0]-t):v));
   }
   const before=cpu.cycles,pin=Number(!!(port.pinState(6)===1));
   AVR.avrInstruction(cpu);cpu.tick();high+=pin*(cpu.cycles-before);
   if(points.length===0||points.at(-1)[1]!==pin){const t=(before-start)/16;points.push([t,points.at(-1)?.[1]??pin],[t,pin])}
   if(single||cpu.pc*2===bp)break;
  }while(cpu.cycles-start<32000);
  const duty=high/(cpu.cycles-start);
  points.push([(cpu.cycles-start)/16,points.at(-1)[1]]);
  plot('logic',points,'PD6 logic level versus simulated microseconds');
  el('debug').textContent='PC '+cpu.pc+' · ADC high byte '+cpu.data[121]+' · PWM compare '+cpu.data[71]+' · mean load '+fmt(250*duty)+' mA · '+cpu.cycles+' cycles';
 }
 el('single').onclick=()=>run(true);el('runCode').onclick=()=>run(false);
 async function savePrediction(data){
  const geometry=await flow.hash(flow.layout(board)),all=store();
  if(stale||raw!==localStorage.getItem(boardKey))throw Error('Board changed. Reload before saving.');
  const prediction={id:crypto.randomUUID(),revision,geometry,date:new Date().toISOString(),...data};
  all.predictions=[...(all.predictions||[]),prediction];localStorage.setItem(key,JSON.stringify(all));
 }
 el('saveThermal').onclick=async()=>{
  const data=runs.CFD,condition=el('thermalCondition').value.trim();
  if(!data||!condition){el('fieldStatus').textContent='Run CFD and enter the physical test condition first.';return}
  await savePrediction({metric:'Temperature',unit:'°C',condition,net:data.options.heater,value:data.history.at(-1)[1],inputs:data.options,mesh:[data.nx,data.ny,data.nz],timeSeconds:data.history.at(-1)[0]});
  el('fieldStatus').textContent='Thermal prediction saved for Step 6.';
 };
 if(el('savePrediction'))el('savePrediction').onclick=async()=>{
  const condition=el('probeCondition').value.trim();if(!condition||!solve()){say('Enter a test condition and calculate a valid result.');return}
  await savePrediction({metric:'Voltage',unit:'V',condition,net:result.net,value:result.peakVolts,inputs:result.inputs,track:result.trackIndex});say('Prediction saved for Step 6.');
 };
})();