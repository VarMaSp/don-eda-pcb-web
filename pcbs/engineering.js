'use strict';
const domainTerms = {
  'Medical & healthcare': /max30102|wearable|patient|oximet|spo2|medical|healthcare|ecg/i,
  'Motherboards & mainboards': /mini[- ]?itx|micro[- ]?atx|motherboard|mainboard|pcie|ddr[45]/i,
  'Security': /smart lock|access control|tamper|secure element|security/i,
  'Maritime': /\bboat\b|marine|maritime|shipboard|nmea/i,
  'Aerospace & defense': /aircraft|aerospace|avionics|satellite/i,
  'Automotive': /\bobd(?:[- ]?ii|2)?\b|vehicle|automotive|can bus/i,
  'Renewable energy': /solar|wind turbine|renewable|mppt/i,
  'Lighting': /lighting|luminaire|led driver|string of leds/i,
  'Industrial equipment': /\bplc\b|industrial|din.rail|rs.?485|modbus/i,
  'Telecommunications': /\brouter\b|telecom|serdes|base station/i,
  'Home IoT': /thermostat|smart home|home automation|zigbee|matter device/i,
  'Consumer electronics': /earbuds?|earphones?|consumer|handheld|headphone|game controller/i
};
function inferDomain(text) {
  return Object.keys(domainTerms).find(key=>domainTerms[key].test(text)) || 'Embedded computing';
}
const energyFields=[
 ['days','Target runtime (days)'],['capacity','Usable battery capacity (mAh)'],
 ['active','Active battery current (mA)'],['sleep','Sleep battery current (mA)'],
 ['duty','Time active (%)']
];
function readEnergy(text) {
  const result={};
  const patterns={
    days:/(\d+(?:\.\d+)?)\s*[- ]?days?\b/i,
    capacity:/(\d+(?:\.\d+)?)\s*mAh\s+usable|usable\s+(\d+(?:\.\d+)?)\s*mAh/i,
    active:/(\d+(?:\.\d+)?)\s*mA\s+active\b|active(?: battery)? current\s*(?:of|=|:)?\s*(\d+(?:\.\d+)?)\s*mA\b/i,
    sleep:/(\d+(?:\.\d+)?)\s*mA\s+sleep\b|sleep(?: battery)? current\s*(?:of|=|:)?\s*(\d+(?:\.\d+)?)\s*mA\b/i,
    duty:/(\d+(?:\.\d+)?)\s*%\s*(?:active|duty)/i
  };
  for(const [key,re] of Object.entries(patterns)){const match=text.match(re);if(match)result[key]=match[1]??match[2]}
  return result;
}
function energyReview(data) {
  const missing=energyFields.filter(([k])=>data[k]==null||String(data[k]).trim()==='').map(([,label])=>label);
  if(missing.length)return {status:'Inputs needed',detail:missing.join(' · ')};
  const {days,capacity,active,sleep,duty}=Object.fromEntries(energyFields.map(([k])=>[k,Number(data[k])]));
  if(![days,capacity,active,sleep,duty].every(Number.isFinite)||days<=0||capacity<=0||active<0||sleep<0||duty<0||duty>100)return {status:'Check inputs',detail:'Use positive capacity and target, nonnegative currents, and an active fraction from 0 to 100%.'};
  const avg=active*duty/100+sleep*(1-duty/100);
  if(avg===0)return {status:'Check load',detail:'Average battery current must exceed zero for a runtime estimate.'};
  const runtime=capacity/(24*avg),needed=days*24*avg;
  return {status:runtime>=days?'Meets runtime target':'Below runtime target',runtimeDays:runtime,averageMA:avg,requiredMAh:needed,detail:runtime.toFixed(2)+' days estimated at '+avg.toFixed(3)+' mA average. The '+days+'-day target needs '+needed.toFixed(1)+' mAh usable capacity. Verify with a full discharge test.'};
}
function isBattery(){return state.nodes[0].name==='Battery pack'}
function energyPanel(){
 const values=state.energy??readEnergy(state.brief);
 return '<h3>Battery life review</h3><p>Use whole-board currents measured at the battery terminals, including converter losses. Enter usable capacity at the intended temperature and cutoff.</p><div class="energy-grid">'+energyFields.map(([key,label])=>'<label>'+label+'<input data-energy="'+key+'" type="number" step="any" min="0" value="'+safe(values[key]??'')+'"></label>').join('')+'</div><div id="energyResult" aria-live="polite">'+energySummary(values)+'</div>';
}
function energySummary(values){const verdict=energyReview(values);return row(verdict.status,verdict.detail)}
function connectionReview(index){
 return '<h3>Connected interfaces</h3>'+state.edges.filter(e=>e.a===index||e.b===index).map(e=>row(state.nodes[e.a].name+' → '+state.nodes[e.b].name,e.label+' · '+(e.power?'Check supply limits, peak current and startup order.':'Confirm direction, electrical levels and timing at both endpoints.'))).join('');
}
function sensorEvidence(nodes){
 if(nodes.some(n=>['Optical AFE','MAX30102'].includes(n.name)))return {name:'MAX30102 optical sensor candidate',url:'https://www.analog.com/media/en/technical-documentation/data-sheets/MAX30102.pdf#page=1',detail:'Analog Devices, Rev 1, p. 1. This candidate uses I²C with separate 1.8 V core and nominal 3.3 V LED supplies. Budget both rails if selected.'};
 if(nodes.some(n=>n.name==='Temperature sensor'))return {name:'TMP117 temperature sensor candidate',url:'https://www.ti.com/product/TMP117',detail:'Texas Instruments product data and datasheet. Check I²C or SMBus support, address assignment and the supply range at the required operating temperature.'};
 return null;
}
function evidenceCard(reference){
 return '<div class="row"><small>MANUFACTURER REFERENCE</small><a href="'+safe(reference.url)+'" target="_blank" rel="noopener">'+safe(reference.name)+'</a><p>'+safe(reference.detail)+'</p></div>';
}
function applyOpticalChoice(draft, selectedPart){
 const sensor=draft.nodes[2];
 if(!['Optical AFE','MAX30102'].includes(sensor.name)||Boolean(draft.opticalPart)===selectedPart)return;
 const oldRows=draft.budget.filter(r=>r.name===sensor.name||r.sensorRail);
 draft.opticalBudgets??={};
 draft.opticalBudgets[selectedPart?'generic':'specific']=oldRows;
 const otherRows=draft.budget.filter(r=>!oldRows.includes(r));
 const name=selectedPart?'MAX30102':'Optical AFE';
 const note=selectedPart?'Budget core and pulsed LED loads separately. Confirm I²C pull-up voltage and host timing against both datasheets.':'Confirm sensor range, sampling rate, rail requirements and host interface.';
 sensor.name=name;sensor.detail=note;
 draft.parts[2]={role:name,selection:note};
 draft.edges=draft.edges.filter(e=>!(e.power&&e.b===2));
 const rails=selectedPart?[['Core · 1.8 V','1.8'],['LED · 3.3 V','3.3']]:[['VDD · TBD','']];
 for(const [label] of rails)draft.edges.push({a:1,b:2,label,power:true});
 const hostLink=draft.edges.find(e=>e.a===2&&e.b===3&&!e.power);
 if(hostLink)hostLink.label=selectedPart?'I²C':'I²C candidate';
 const restored=draft.opticalBudgets[selectedPart?'specific':'generic'];
 draft.budget=[...(restored||rails.map(([label,v])=>({name:selectedPart?name+' '+label:name,v,typ:'',peak:'',sensorRail:selectedPart}))),...otherRows];
 draft.requirements=draft.requirements.filter(([title])=>title!=='MAX30102 power and interface');
 if(selectedPart)draft.requirements.push(['MAX30102 power and interface','Provide independent nominal 1.8 V core and 3.3 V LED supplies and an I²C host connection.','Check operating limits at both pins during LED pulses and verify I²C logic thresholds on both endpoints.']);
 draft.opticalPart=selectedPart?'MAX30102':'';
}
function opticalControl(){
 if(!['MAX30102','Optical AFE'].includes(state.nodes[2].name))return '';
 return '<div class="rows"><div class="row"><b>Optical sensor selection</b><p>'+ (state.opticalPart?'Using the MAX30102 reference rails.':'Select a candidate to resolve its power and interface requirements.')+'</p><button data-optical="toggle">'+(state.opticalPart?'Return to generic sensor':'Use MAX30102')+'</button></div></div>';
}
