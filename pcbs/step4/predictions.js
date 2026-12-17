'use strict';
async function loadPredictions(){
 const board=flow.read(3),list=document.getElementById('simulationRuns');
 if(!board)return;
 const geometry=await flow.hash(flow.layout(board));
 const saved=JSON.parse(localStorage.getItem('pcbs7-lab-v1')||'null')||{};
 const rows=(saved.predictions||[]).filter(p=>p.geometry===geometry&&p.revision===board.revision);
 list.replaceChildren();
 for(const p of rows){
  const li=document.createElement('li');
  li.textContent=[p.net,p.condition,p.value.toPrecision(5)+' '+p.unit,p.date].join(' · ');list.append(li);
 }
 if(!rows.length)list.textContent='No saved predictions match this board revision.';
}
loadPredictions();
window.addEventListener('storage',loadPredictions);
