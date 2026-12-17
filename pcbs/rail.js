'use strict';
function assessRail(budget,review={}){
 const selected=budget.filter(r=>(review.loads||[]).includes(r.name));
 const status=(message,detail)=>({message,detail});
 if(!selected.length)return status('Select loads','Choose the loads powered by one physical regulator output.');
 const positive=value=>value!==''&&value!=null&&Number.isFinite(Number(value))&&Number(value)>0;
 if(selected.some(r=>!positive(r.v)))return status('Voltage needed','Enter a positive rail voltage for every selected load.');
 if(new Set(selected.map(r=>Number(r.v))).size>1)return status('Mixed voltages','Review each regulator output separately.');
 if(selected.some(r=>r.peak==null||r.peak===''||!Number.isFinite(+r.peak)||+r.peak<0))return status('Peak current needed','Enter a nonnegative peak current for every selected load.');
 if(selected.some(r=>r.typ!==''&&r.typ!=null&&+r.typ>+r.peak))return status('Check load currents','A typical current exceeds its peak current.');
 if(!positive(review.capacity))return status('Capacity needed','Enter the available output current at the intended operating temperature.');
 const peak=selected.reduce((sum,r)=>sum+Number(r.peak),0);
 const spare=Number(review.capacity)-peak;
 const percent=100*spare/Number(review.capacity);
 const tolerance=1e-9*Math.max(1,Number(review.capacity),peak);
 const message=spare < -tolerance?'Over capacity':Math.abs(spare)<=tolerance?'At capacity':'Within capacity';
 return {message,peakMA:peak,remainingMA:spare,remainingPercent:percent,detail:peak.toFixed(2)+' mA simultaneous peak. '+Math.abs(spare).toFixed(2)+' mA '+(message==='Over capacity'?'over capacity':'remaining')+' ('+Math.abs(percent).toFixed(1)+'% of rated output).'};
}
function railSummary(){const result=assessRail(state.budget,state.railReview);return row(result.message,result.detail)}
function railPanel(){
 const review=state.railReview||{};
 return '<h3>Regulator capacity check</h3><p>Select loads connected to the same physical output. This check assumes simultaneous peaks.</p>'+state.budget.map((r,i)=>'<label class="check"><input type="checkbox" data-rail-load="'+i+'" '+((review.loads||[]).includes(r.name)?'checked':'')+'> '+safe(r.name)+'</label>').join('')+'<label>Available regulator output (mA) <input type="number" min="0" step="any" data-capacity="1" value="'+safe(review.capacity||'')+'"></label><div id="railResult" aria-live="polite">'+railSummary()+'</div>';
}
function updateRail(target){
 const review=state.railReview??={loads:[],capacity:''};
 if(target.dataset.railLoad!==undefined){
 const name=state.budget[target.dataset.railLoad].name;
 review.loads=review.loads.filter(load=>load!==name);
 if(target.checked)review.loads.push(name);
 }else review.capacity=target.value;
 el('railResult').innerHTML=railSummary();save();
}
