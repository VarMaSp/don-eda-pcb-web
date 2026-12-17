'use strict';
const sheetNames=['01 Top level','02 Power and battery','03 MCU and security','04 Isolation barrier','05 Medical AFE'];
const wearablePrompt='Secure wearable ECG with BLE, isolated ADS1292R, secure element and USB-C rechargeable Li-Po';
function wearableDesign(d){
 d.mode='Isolated ECG wearable · engineering draft';
 d.sheets=sheetNames;
 d.netClasses={RF_FEED:'50_OHM_RF',ECG_INP:'DIFF_PAIR',ECG_INN:'DIFF_PAIR'};
 d.components=[];
 d.nets={};
 let sheet=1;
 function add(ref,name,ports,url=''){
   d.components.push({ref,name,role:sheetNames[sheet],sheet,basis:'Walkthrough candidate · confirm package and all omitted pins',url});
   for(const item of ports.split(' ')){
     const [pin,net=pin]=item.split('=');
     (d.nets[net]??=[]).push(ref+'.'+pin);
   }
 }
 function pair(ref,name,a,b){add(ref,name,'1='+a+' 2='+b)}
 add('J1','USB-C power input','VBUS CC1 CC2 DP DM GND');
 pair('R1','5.1 kΩ 1%','CC1','GND');
 pair('R2','5.1 kΩ 1%','CC2','GND');
 add('D1','USB ESD array · select ratings','VBUS DP DM GND');
 pair('Q1','Reverse blocking stage','VBUS','VIN');
 add('U1','BQ25180','IN=VIN BAT=VBAT SYS=VSYS TS=NTC SDA=PWR_SDA SCL=PWR_SCL GND','https://www.ti.com/product/BQ25180');
 add('BT1','Li-Po · 200 mAh candidate','POS=VBAT NEG=GND NTC');
 pair('RT1','10 kΩ NTC · cell sensor','NTC','GND');
 add('U2','MAX17048','CELL=VBAT VDD=VBAT SDA=PWR_SDA SCL=PWR_SCL GND','https://www.analog.com/en/products/max17048.html');
 add('U3','3.3 V buck-boost · select','IN=VSYS OUT=DIG_RAW GND');
 pair('R3','0 Ω current link','DIG_RAW','3V3_DIG');
 for(const [i,bus] of ['PWR_SDA','PWR_SCL'].entries())pair('R'+(4+i),'Pull-up · size for bus',bus,'3V3_DIG');
 sheet=2;
 add('U4','BLE MCU · package open','VDD=3V3_DIG GND VDDA HF1 HF2 LF1 LF2 RESET SEC_SDA SEC_SCL PWR_SDA PWR_SCL TAMP_IN SWDIO SWDCLK RF=RF_FEED SCLK MOSI MISO CS DRDY');
 pair('C1','100 nF X7R per VDD · expand','3V3_DIG','GND');
 pair('C2','4.7 µF bulk','3V3_DIG','GND');
 pair('FB1','600 Ω at 100 MHz candidate','3V3_DIG','VDDA');
 pair('C3','1 µF','VDDA','GND');
 pair('C4','100 nF','VDDA','GND');
 for(const [i,clock] of ['HF','LF'].entries()){
   pair('Y'+(i+1),i?'32.768 kHz':'32 MHz',clock+'1',clock+'2');
   for(let j=1;j<=2;j++)pair('C'+(4+i*2+j),'18 pF C0G example',clock+j,'GND');
 }
 pair('R6','10 kΩ','RESET','3V3_DIG');
 pair('C9','100 nF','RESET','GND');
 add('U5','ATECC608B candidate','VCC=3V3_DIG GND SDA=SEC_SDA SCL=SEC_SCL','https://www.microchip.com/en-us/product/atecc608b');
 pair('R7','4.7 kΩ candidate','SEC_SDA','3V3_DIG');
 pair('R8','4.7 kΩ candidate','SEC_SCL','3V3_DIG');
 pair('SW1','NC enclosure switch','TAMP_IN','GND');
 pair('R9','Tamper bias · confirm polarity','3V3_DIG','TAMP_IN');
 add('J2','Cortex SWD 10-pin','VTREF=3V3_DIG GND SWDIO=DBG_IO SWDCLK=DBG_CLK RESET=DBG_RST');
 for(const [i,net] of ['SWDIO','SWDCLK','RESET'].entries())pair('R'+(10+i),'DNP · production debug link',net,['DBG_IO','DBG_CLK','DBG_RST'][i]);
 add('AE1','BLE matching and antenna','IN=RF_FEED GND');
 sheet=3;
 add('U6','Isolated DC-DC · qualification open','IN=3V3_DIG GND OUT=ISO_RAW GND_ISO');
 pair('R13','0 Ω isolated rail link','ISO_RAW','3V3_ISO');
 add('U7','Low-noise 3 V LDO','IN=3V3_ISO OUT=AFE_RAW GND_ISO');
 pair('R14','0 Ω AFE rail link','AFE_RAW','3V0_AFE');
 const signals=['SCLK','MOSI','CS','MISO','DRDY'];
 add('U8','Isolation bank · 3 forward / 2 return','VCCA=3V3_DIG GND VCCB=3V3_ISO GND_ISO '+signals.map(s=>s+' '+s+'_ISO').join(' '));
 sheet=4;
 add('J3','Electrode interface · simulation only','RA LA RLD');
 add('P1','Protection network · unresolved','RA LA RLD OUTP OUTN RLD_SAFE GND_ISO VDD=3V0_AFE');
 pair('R15','10 kΩ filter candidate','OUTP','ECG_INP');
 pair('R16','10 kΩ filter candidate','OUTN','ECG_INN');
 pair('C10','47 nF differential candidate','ECG_INP','ECG_INN');
 add('U9','ADS1292R candidate','AVDD=3V0_AFE DVDD=3V3_ISO AVSS=GND_ISO DGND=GND_ISO IN1P=ECG_INP IN1N=ECG_INN RLDOUT=RLD_SAFE RLDINV VREFP SCLK=SCLK_ISO DIN=MOSI_ISO DOUT=MISO_ISO CS=CS_ISO DRDY=DRDY_ISO','https://www.ti.com/product/ADS1292R');
 pair('R17','1 MΩ feedback candidate','RLD_SAFE','RLDINV');
 pair('C11','1.5 nF candidate','RLD_SAFE','RLDINV');
 pair('C12','10 µF candidate','VREFP','GND_ISO');
 pair('C13','100 nF candidate','VREFP','GND_ISO');
 const probes=['3V3_DIG','GND','3V3_ISO','GND_ISO','3V0_AFE',...signals,...signals.map(s=>s+'_ISO'),'VBUS','VBAT','VSYS','VIN','VDDA','PWR_SDA','PWR_SCL','RESET','NTC','VREFP'];
 probes.forEach((net,i)=>{
   sheet=[1,1,3,3,4,2,2,2,2,2,4,4,4,4,4,1,1,1,1,2,1,1,2,1,4][i];
   add('TP'+(i+1),'Test pad · access pending','1='+net);
 });
 d.review.push('Simulation only. Patient protection, isolation, leakage, defibrillation immunity and spacing require independent safety qualification. No patient connection.',
 'Check the cell charge limit, startup defaults, pull-ups, bypass networks, RF matching, tamper response and debug provisioning. Expand every supply and unused package pin.',
 'Check the 3 forward and 2 reverse channels, common-mode limits and isolated power budget. Verify RLD stability, electrode protection, signal bandwidth and ADC reference design.');
 d.log.push('Expanded the walkthrough into four functional sheets. BQ25180 uses programmed charging. MAX17048 uses no shunt. Five isolated signals require at least five channels. All physical pin choices remain open.');
}
function sheetView(d){
 if(!d.sheets)return groupedView(d);
 const root='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 245" font-family="Arial" font-size="14" fill="#173e38"><rect width="880" height="245" fill="white"/>'+
 '<path stroke="#337862" fill="none" d="M110 110H770 M110 80V36H550V80"/><text x="220" y="27">3V3_DIG · GND</text>'+
 d.sheets.slice(1).map((name,i)=>'<rect x="'+(i*220+8)+'" y="80" width="190" height="60" rx="5" stroke="#337862" fill="#eaf6f2"/><text x="'+(i*220+18)+'" y="115">'+esc(name)+'</text>').join('')+
 '<text x="85" y="166">I²C · 3V3_DIG</text><text x="312" y="166">SPI + DRDY</text><text x="588" y="166">Isolated SPI + DRDY</text><text x="585" y="191">3V3_ISO · 3V0_AFE · GND_ISO</text><text x="12" y="225">Simulation only · isolation and patient protection unresolved</text></svg>';
 return d.sheets.map((name,i)=>{
   const diagram=i?schematic({...d,components:d.components.filter(c=>c.sheet===i)}):root;
   const note=i===3?'<p style="border:2px dashed #a54b23;padding:12px">ISOLATION BARRIER · Separate GND and GND_ISO. Proposed 8 mm creepage and 5 mm clearance require independent verification. Protection rating unconfirmed.</p>':'';
   return '<section class="drawing"><h3>'+esc(name)+'</h3>'+note+diagram+'</section>';
 }).join('');
}

function auditPanel(d){
 const rows=d.components.map(c=>{
   const a=d.audit?.[c.ref];
   const ok=auditPassed(d,c);
   return [c.ref,c.name,ok?'Recorded':'Open',a?.state,a?.retained? a.retained+'%':'',a?.evidence,a?.date];
 });
 const open=rows.filter(row=>row[2]==='Open').length;
 return '<details id="auditPanel"><summary>BOM, DC bias and test access · '+open+' open</summary><p>Record supplier lifecycle and stock evidence for each part. For capacitors enter effective capacitance as a percentage of nominal at operating bias. The walkthrough target is 70%. Confirm each test pad against the physical layout.</p>'+
 '<form id="auditForm"><label>Reference<select name="ref">'+rows.map(row=>'<option>'+esc(row[0])+'</option>').join('')+'</select></label><label>Review result<select name="state"><option>Open</option><option>Active and stocked</option><option>Accessible</option><option>Unavailable</option></select></label><label>Retained capacitance (%)<input type="number" name="retained" min="0" max="200" step="any"></label><label>MPN and dated supplier / bias curve or probe evidence<input required name="evidence" maxlength="400"></label><button>Save review</button></form>'+
 table(['Ref','Item','Review','Result','Retained','Evidence','UTC'],rows)+'</details>';
}
function connectWalkthrough(d){
 get('printSheets').onclick=()=>window.print();
 get('auditForm').onsubmit=e=>{
   e.preventDefault();
   const item=Object.fromEntries(new FormData(e.target));
   if(!item.evidence.trim())return status('Enter supporting evidence.');
   if(item.state!=='Open'&&item.ref.startsWith('TP')!==(item.state==='Accessible'))return status('Choose a pad access result for test pads and supplier status for components.');
   item.date=new Date().toISOString();
   (d.audit??={})[item.ref]=item;
   d.log.push(item.ref+' · '+item.state+' · '+item.evidence+' · '+item.date);
   render();
   get('auditPanel').open=true;
   get('auditForm').elements.ref.value=item.ref;
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d));status('Review recorded.')}
   catch{status('Export design JSON to preserve your review.')}
 };
}

function auditPassed(d,c){
 const a=d.audit?.[c.ref];
 if(!a)return false;
 if(c.ref.startsWith('TP'))return a.state==='Accessible';
 return a.state==='Active and stocked'&&(!/^C\d+$/.test(c.ref)||Number(a.retained)>=70);
}
function isolationIssues(d){
 const problems=[];
 const parts=new Map(d.components.map(c=>[c.ref,c]));
 const domains=new Map();
 for(const [net,pins] of Object.entries(d.nets)){
   const patient=net.endsWith('_ISO')||['3V0_AFE','ISO_RAW','AFE_RAW'].includes(net);
   const system=['GND','3V3_DIG','VBUS','VBAT','VSYS','SCLK','MISO','MOSI','CS','DRDY'].includes(net);
   const sides=new Set(patient?['patient']:system?['system']:[]);
   for(const pin of pins){
     const c=parts.get(pin.split('.')[0]);
     if(c?.sheet===4)sides.add('patient');
     if(c?.sheet===1||c?.sheet===2)sides.add('system');
     if(c?.ref==='J2'&&net.startsWith('SEC_'))problems.push('External debug access on '+net);
   }
   if(sides.size>1)problems.push('Mixed ground domains on '+net);
   for(const pin of pins){
     const ref=pin.split('.')[0];
     if(['U6','U8'].includes(ref))continue;
     if(!domains.has(ref))domains.set(ref,new Set());
     for(const side of sides)domains.get(ref).add(side);
   }
 }
 for(const [ref,sides] of domains)if(sides.size>1)problems.push('Possible barrier bypass at '+ref);
 return problems;
}
function reviewSteps(d){
 const issues=isolationIssues(d);
 const pads=d.components.filter(c=>c.ref.startsWith('TP'));
 const parts=d.components.filter(c=>!c.ref.startsWith('TP'));
 return '<h3>Pre-layout walkthrough</h3><p>Simulation draft · release held for patient protection, spacing, leakage and isolation qualification. Logical domain checks cover declared nets and direct bridges only.</p>'+
 '<p>'+esc(issues.join(' · ')||'No direct domain conflict detected in declared nets.')+'</p>'+
 table(['Review in order','Evidence'],[
 ['1 · Audit package pins',d.pinReview.filter(r=>r.state!=='User checked').length+' unresolved endpoints. Audit omitted pins separately.'],
 ['2 · Run KiCad ERC',d.cad?d.cad.findings.length+' findings':'Awaiting native schematic'],
 ['3 · Review supply and bias',parts.filter(c=>!auditPassed(d,c)).length+' items open'],
 ['4 · Confirm probe access',pads.filter(c=>!auditPassed(d,c)).length+' pads open'],
 ['5 · Assign CAD net classes','RF_FEED → 50_OHM_RF · ECG_INP / ECG_INN → DIFF_PAIR. Confirm stack-up and routing constraints in CAD.']
 ])+'<details><summary>Design assumptions and calculations</summary><p>200 mAh × 0.5 C = 100 mA example. Confirm the cell rating and BQ25180 startup and I²C settings. Confirm the digital converter at minimum cell voltage.</p><p>Equal crystal capacitors = 2 × (12 − 3) = 18 pF each. Replace the example load and stray estimates for each oscillator. Replicate bypass capacitors for every physical supply pin.</p><p>Two 10 kΩ branches with 47 nF across the inputs give an ideal differential pole near 169 Hz. Verify source impedance, passband and stability. No fault-current or defibrillation claim is established.</p></details>';
}
