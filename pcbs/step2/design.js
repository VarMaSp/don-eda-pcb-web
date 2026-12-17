'use strict';
const picoSource='https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf';
const sensorSource='https://learn.adafruit.com/adafruit-mcp9808-precision-i2c-temperature-sensor-guide/pinouts';
function makeDesign(packet,origin){
 if(!packet||typeof packet.brief!=='string'||!Array.isArray(packet.nodes)||!packet.nodes.length||!Array.isArray(packet.edges)||packet.nodes.length>300||packet.edges.length>2000)throw Error('Choose a Step 1 design JSON with blocks and connections.');
 if(packet.requirements!=null&&(!Array.isArray(packet.requirements)||!packet.requirements.every(r=>Array.isArray(r)&&r.every(v=>typeof v==='string'))))throw Error('Invalid requirements in handoff.');
 if(packet.sources!=null&&(!Array.isArray(packet.sources)||!packet.sources.every(s=>s&&typeof s.url==='string')))throw Error('Invalid sources in handoff.');
 if(!packet.nodes.every(n=>n&&typeof n.name==='string')||!packet.edges.every(e=>e&&Number.isInteger(e.a)&&Number.isInteger(e.b)&&packet.nodes[e.a]&&packet.nodes[e.b]&&typeof e.label==='string'))throw Error('The block diagram contains an invalid endpoint or label.');
 const d={brief:packet.brief,domain:packet.domain||'Embedded computing',origin,domainReview:typeof packet.review==='string'?packet.review:'',reviewNotes:packet.reviewNotes||{},railReview:packet.railReview||null,components:[],nets:{},review:[],sources:[],log:[],architecture:{nodes:packet.nodes,edges:packet.edges},approvals:packet.approvals||{},requirements:packet.requirements||[],budget:packet.budget||[]};
 d.log.push('Read '+packet.nodes.length+' blocks and '+packet.edges.length+' connections from '+origin+'.');
 const part=(ref,name,role,basis,url='')=>{d.components.push({ref,name,role,basis,url});return ref};
 function wire(net,...pins){d.nets[net]=[...new Set([...(d.nets[net]||[]),...pins])]}
 const text=packet.brief;
 const reference=origin==='Idea prompt'&&/\bpico\b/i.test(text)&&!/pico\s*(?:2|w)\b/i.test(text)&&/tmp117|mcp9808|indicator|\bled\b|pushbutton/i.test(text);
 if(/\b(ECG|EKG)\b/i.test(text)&&/isolat|secure wearable/i.test(text)&&/wearable/i.test(text)){
   wearableDesign(d);
 }else if(reference){
 part('U1','Raspberry Pi Pico (original)','USB-powered host','Attached PCBS2 reference circuit; Pico header pinout',picoSource);
 wire('GND',...['3','8','13','18','23','28','38'].map(n=>'U1.'+n));
 if(/tmp117/i.test(text)){
   const pkg=/YBG/i.test(text)?'YBG':'DRV';
   const sensor= /mcp9808/i.test(text)?'U3':'U2';
   const map=tiPins[pkg];
   part(sensor,pkg==='DRV'?'TMP117 · DRV WSON-6 candidate':'TMP117 · YBG DSBGA-6 candidate','Digital temperature sensor','TI TMP117 table 5-1 · confirm exact package',tiSheet);
   wire('V3V3','U1.36',sensor+'.'+map.VPLUS);
   wire('SDA','U1.6',sensor+'.'+map.SDA);
   wire('SCL','U1.7',sensor+'.'+map.SCL);
   addSensorSupport(d,sensor,pkg,'V3V3','GND',['SDA','SCL']);
   d.review.push('Verify ADD0 address, optional ALERT usage, capacitor rating and pull-ups against the actual bus.');
 }
 if(/mcp9808/i.test(text)){
 part('U2','Adafruit MCP9808 breakout','Temperature sensing','Breakout header labels; Adafruit pinout guide',sensorSource);
 wire('V3V3','U1.36','U2.VIN');wire('GND','U1.8','U2.GND');wire('SDA','U1.6','U2.SDA');wire('SCL','U1.7','U2.SCL');
 d.review.push('Confirm the exact breakout revision, address straps and installed I²C pull-ups.');
 }
 if(/indicator|\bled\b/i.test(text)){part('R1','680 Ω ±1%','LED current limit','Attached PCBS2 example; nominal current (3.3 − 2.0) / 680 = 1.91 mA.');part('D1','Red LED · MPN open','Status indicator','Assumed 2.0 V forward drop; confirm against selected LED.');
 wire('LED_DRIVE','U1.20','R1.1');wire('LED_A','R1.2','D1.2');wire('GND','U1.8','D1.1')}
 if(/pushbutton|button/i.test(text)){part('SW1','Normally open switch','User input','Attached PCBS2 pushbutton reference');part('R2','10 kΩ ±1%','Input pull-up','Attached PCBS2 pushbutton reference');
 wire('V3V3','U1.36','R2.1');wire('BUTTON_N','U1.19','R2.2','SW1.1');wire('GND','U1.8','SW1.2')}
 d.mode='Pico reference subset';d.review.push('Only the listed peripherals are wired. Compare every additional brief requirement with the BOM; verify footprints, module orientation and pin assignments before layout.');
 d.log.push('Expanded the supplied Pico circuit into header pins, passives and named nets. Module header labels are distinct from chip package pins.');
 }else{
 d.mode='Architecture-derived logical schematic';
 packet.nodes.forEach((n,i)=>part('U'+(i+1),n.name,n.kind||'Subsystem',n.detail||'Inherited architecture block'));
 packet.edges.forEach((e,i)=>{
 const label=e.label.toUpperCase();let signals=e.power?['PWR']:/I[²2]C|SMBUS/.test(label)?['SDA','SCL']:/UART/.test(label)?['TX_RX','RX_TX']:/SPI/.test(label)?['SCLK','MOSI','MISO','CS']:[label.replace(/[^A-Z0-9]+/g,'_').slice(0,26)||'SIGNAL'];
 signals.forEach(sig=>{const net='N'+(i+1)+'_'+sig;wire(net,'U'+(e.a+1)+'.P'+(i+1)+'_'+sig,'U'+(e.b+1)+'.P'+(i+1)+'_'+sig)});
 });
 d.review.push('P-prefixed ports are logical endpoints. Resolve exact devices, pin numbers, ground returns, decoupling and rail limits against datasheets. Connections on separate interfaces have separate net IDs until a shared bus is confirmed.');
 d.log.push('Expanded each declared interface into named logical nets. No package pin number was inferred.');
 }
 const tmp=d.components.filter(c=>c.name.toUpperCase()==='TMP117');
 for(const c of tmp){
 const index=d.components.indexOf(c);
 c.name='TMP117 · DRV WSON-6 candidate';c.url='https://www.ti.com/lit/ds/symlink/tmp117.pdf#page=4';c.basis='TI TMP117 Rev D, table 5-1. DRV package proposed; pin numbers apply only to this package.';
 for(const [net,pins] of Object.entries(d.nets))d.nets[net]=pins.map(pin=>{
 if(!pin.startsWith(c.ref+'.'))return pin;
 const n=Number(net.match(/^N(\d+)_/)?.[1]);const edge=packet.edges[n-1];
 if(net.endsWith('_SDA'))return c.ref+'.6';if(net.endsWith('_SCL'))return c.ref+'.1';
 if(edge?.power&&edge.b===index)return c.ref+'.5';
 return pin;
 });
 const supply=Object.keys(d.nets).filter(net=>d.nets[net].includes(c.ref+'.5'));
 const bus=Object.keys(d.nets).filter(net=>d.nets[net].includes(c.ref+'.6')||d.nets[net].includes(c.ref+'.1'));
 if(tmp.length===1&&supply.length===1&&bus.length===2&&bus.some(n=>n.endsWith('_SDA'))&&bus.some(n=>n.endsWith('_SCL'))){
   addSensorSupport(d,c.ref,'DRV',supply[0],'GND',bus);
   d.review.push(c.ref+': confirm the supply return to GND, address strap, ALERT usage, exposed pad and bus pull-up values.');
 }else{
   d.review.push(c.ref+': resolve the GND return, address strap, optional ALERT, exposed pad and local bypass before layout.');
 }
 d.log.push('Resolved '+c.ref+' SDA, SCL and incoming supply endpoints against TI table 5-1 for the DRV package.');
 }
 const assigned=new Set();for(const [name,pins] of Object.entries(d.nets)){if(pins.length<2)d.review.push(name+' has fewer than two endpoints.');for(const p of pins){if(assigned.has(p))d.review.push('Endpoint appears on multiple nets: '+p);assigned.add(p)}}
 for(const c of d.components)if(![...assigned].some(p=>p.startsWith(c.ref+'.')))d.review.push(c.ref+' has no assigned connection.');
 d.log.push('Checked net endpoint counts, duplicate pin assignments and unconnected components.');
 for(const c of d.components)if(c.url&&!d.sources.some(s=>s.url===c.url))d.sources.push({name:c.name+' reference',url:c.url,reason:c.basis});
 for(const s of packet.sources||[])if(typeof s.url==='string'&&s.url.startsWith('https://')&&!d.sources.some(v=>v.url===s.url))d.sources.push({name:s.name,url:s.url,reason:'Step 1 evidence · '+(s.reason||s.description||'research lead')});
 return d;
}
