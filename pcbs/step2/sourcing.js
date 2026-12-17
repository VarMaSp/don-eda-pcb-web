'use strict';
function purchasable(c){
 return !/^TP\d+$/.test(c.ref)&&!/^DNP\b/i.test(c.name);
}
function tiCandidate(c){
 const model=modelFor(c);
 if(model==='TMP117xxDRV')return ['TMP117','TMP117AIDRVR'];
 if(model==='TMP117xxYBG')return ['TMP117','TMP117AIYBGR'];
 if(c.name==='BQ25180')return ['BQ25180','BQ25180YBGR'];
 if(c.name==='ADS1292R candidate')return ['ADS1292R','ADS1292RIPBSR'];
 return ['',''];
}
function quoteStatus(q,quantity,now=Date.now()){
 if(!q)return 'No quote';
 const age=now-Date.parse(q.date);
 if(!Number.isFinite(age)||age< -60000||age>86400000)return 'Stale · refresh';
 if(q.lifecycle!=='ACTIVE')return 'Lifecycle review';
 if(q.availability==='OutOfStock'||q.stock===0)return 'Out of stock';
 if(!Number.isSafeInteger(q.stock))return 'Quantity unknown';
 if(q.stock<quantity)return 'Short by '+(quantity-q.stock);
 if(!(q.price>0)||!q.currency)return 'Price missing';
 if(q.quotedFor!==quantity)return 'Requote quantity';
 return 'Covered';
}
function purchasePlan(d){
 const parts=d.components.filter(purchasable);
 const boards=d.buildCount||1;
 const groups=new Map(),amounts={},lines=[];
 for(const c of parts){
   const quote=d.offers?.[c.ref]?.[0];
   const key=quote?JSON.stringify([quote.vendor.toLowerCase(),quote.mpn.toUpperCase()]):c.ref;
   groups.set(key,(groups.get(key)||0)+boards);
   lines.push({c,quote,key});
 }
 let covered=0;
 for(const line of lines){
   const {key,quote}=line;
   line.quantity=groups.get(key);
   line.state=quoteStatus(quote,line.quantity);
   if(line.state==='Covered'){
     covered++;
     amounts[quote.currency]=(amounts[quote.currency]||0)+quote.price*boards;
   }
 }
 return {lines,covered,amounts,boards};
}
function sourcePanel(d){
 const plan=purchasePlan(d);
 const costs=Object.entries(plan.amounts).map(([code,value])=>code+' '+value.toFixed(2)).join(' · ');
 const options=plan.lines.map(({c})=>'<option value="'+esc(c.ref)+'">'+esc(c.ref+' · '+c.name)+'</option>').join('');
 const rows=plan.lines.map(({c,quote:q,state,quantity})=>[c.ref,q?.mpn,q?.vendor,q?.lifecycle,q?.availability,q?.stock??'—',quantity,q?.price? q.currency+' '+q.price:'—',state]);
 const comparisons=plan.lines.flatMap(({c})=>(d.offers?.[c.ref]||[]).map((q,i)=>{
   const demand=plan.boards*plan.lines.filter(line=>line.c.ref===c.ref||
     (line.quote?.vendor.toLowerCase()===q.vendor.toLowerCase()&&line.quote.mpn.toUpperCase()===q.mpn.toUpperCase())).length;
   return [c.ref,i?'Previous':'Selected',q.vendor,q.mpn,q.price?q.currency+' '+q.price:'—',q.stock??'—',demand,quoteStatus(q,demand),q.date];
 }));
 const history=plan.lines.flatMap(({c})=>(d.offers?.[c.ref]||[]).map((q,i)=>
   '<div class="row"><b>'+esc(c.ref+' · '+q.mpn+' · '+q.vendor+' · '+(i?'Previous':'Current'))+'</b> '+
   esc([q.origin,q.date,q.lifecycle,q.availability,q.stock??'Quantity unknown',q.price?q.currency+' '+q.price:'No price'].join(' · '))+
   (i?'<button type="button" data-quote="'+i+'" data-component="'+esc(c.ref)+'">Use this quote</button> ':'')+
   (/^https:\/\//i.test(q.url)?' <a href="'+esc(q.url)+'" target="_blank" rel="noopener">Source</a>':'')+'</div>'));
 return '<details id="sourcing"><summary>Component sourcing · '+plan.covered+' of '+plan.lines.length+' covered</summary>'+
 '<p>'+esc(costs||'No confirmed cost')+' · subtotal for covered lines only, '+plan.boards+' board(s). Excludes shipping, taxes, test pads and DNP parts. Recheck after 24 hours.</p>'+
 '<form id="batchSize"><label>Board quantity<input name="count" type="number" required min="1" max="1000000" value="'+plan.boards+'"></label><button>Update quantity</button></form>'+
 '<p>The selected record per reference drives the estimate. New records become selected automatically. Quantity is combined across references with the same supplier and part number. Confirm package compatibility separately.</p>'+
 table(['Ref','MPN','Supplier','Lifecycle','Listing','Stock','Required','Unit price','Status'],rows)+
 (comparisons.length?'<details><summary>Compare supplier records</summary>'+table(['Ref','Choice','Supplier','MPN','Unit price','Stock','Demand','Status','UTC'],comparisons)+'</details>':'')+
 '<form id="supplierForm"><label>Component<select name="ref">'+options+'</select></label>'+
 '<label>Orderable part number<input name="mpn" maxlength="80" required></label><label>TI product family<input name="family" maxlength="40" placeholder="TMP117"></label>'+
 '<button type="button" id="tiLookup">Check TI listing</button><p>Live lookup requires Start-PCBS.cmd and sends only the product family and order code. Suggested order codes require confirmation.</p>'+
 '<label>Supplier<input name="vendor" required maxlength="80"></label><label>Listing URL<input name="url" required type="url" pattern="https://.+" maxlength="700"></label>'+
 '<label>Lifecycle<select name="lifecycle"><option>Unknown</option><option>ACTIVE</option><option>NRND</option><option>Obsolete</option></select></label>'+
 '<label>Units available<input name="stock" required type="number" min="0" max="1000000000"></label><label>Unit price for this quantity<input name="price" type="number" step="any" min="0.00000001" required></label>'+
 '<label>Currency code<input name="currency" value="USD" required pattern="[a-zA-Z]{3}"></label><label>Quote time (local)<input required type="datetime-local" name="date"></label>'+
 '<button>Record supplier quote</button></form><p id="supplierMessage" role="status"></p>'+history.join('')+'</details>';
}
function bindSources(d){
 const form=get('supplierForm'),fields=form.elements;
 const message=text=>{get('supplierMessage').textContent=text};
 function choose(){
   const ref=fields.ref.value;
   const c=d.components.find(item=>item.ref===ref);
   if(!c)return;
   form.reset();
   fields.ref.value=ref;
   const [family,mpn]=tiCandidate(c);
   fields.family.value=family;
   fields.mpn.value=d.offers?.[ref]?.[0]?.mpn||mpn;
   const now=new Date();
   fields.date.value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
 }
 fields.ref.onchange=choose;
 choose();
 function save(ref,text){
   d.log.push(new Date().toISOString()+' · '+text);
   render();
   get('sourcing').open=true;
   if(ref){
     const selector=get('supplierForm').elements.ref;
     selector.value=ref;
     selector.onchange();
   }
   try{localStorage.setItem('pcbs2-design-v1',JSON.stringify(d));message(text)}
   catch{message('Storage unavailable. Export design JSON to retain these records.')}
 }
 for(const button of get('sourcing').querySelectorAll('[data-quote]')){
   button.onclick=()=>{
     const ref=button.dataset.component;
     const list=d.offers[ref];
     const [selected]=list.splice(Number(button.dataset.quote),1);
     list.unshift(selected);
     save(ref,ref+' · selected '+selected.vendor+' '+selected.mpn+' · '+selected.date);
   };
 }
 function record(ref,q){
   const offers=d.offers??={};
   offers[ref]=[q,...(offers[ref]||[])];
   save(ref,ref+' · '+q.vendor+' · '+q.mpn+' · '+q.availability);
 }
 get('batchSize').onsubmit=e=>{
   e.preventDefault();
   d.buildCount=e.target.elements.count.valueAsNumber;
   save(fields.ref.value,'Updated build quantity to '+d.buildCount);
 };
 form.onsubmit=e=>{
   e.preventDefault();
   const values=Object.fromEntries(new FormData(form));
   const date=new Date(values.date);
   if(!values.mpn.trim()||!values.vendor.trim()||!Number.isFinite(+date)||date>Date.now())return message('Check supplier, order code and quote time.');
   const stock=Number(values.stock);
   const quotedFor=(d.buildCount||1)*d.components.filter(c=>{
     if(c.ref===values.ref)return true;
     const q=d.offers?.[c.ref]?.[0];
     return purchasable(c)&&q?.mpn.toUpperCase()===values.mpn.trim().toUpperCase()&&q.vendor.toLowerCase()===values.vendor.trim().toLowerCase();
   }).length;
   record(values.ref,{quotedFor,origin:'Manual quote',vendor:values.vendor.trim(),mpn:values.mpn.trim(),url:values.url,
     lifecycle:values.lifecycle,stock,availability:stock?'InStock':'OutOfStock',price:Number(values.price),
     currency:values.currency.toUpperCase(),date:date.toISOString()});
 };
 get('tiLookup').onclick=async e=>{
   const ref=fields.ref.value,mpn=fields.mpn.value.trim().toUpperCase(),family=fields.family.value.trim().toUpperCase();
   if(!ref||![mpn,family].every(v=>/^[A-Z0-9-]{2,40}$/.test(v)))return message('Enter the TI family and exact order code.');
   if(location.protocol==='file:')return message('Use Start-PCBS.cmd for live TI access. Manual quotes work here.');
   e.target.disabled=true;
   message('Checking TI for '+mpn+'…');
   try{
     const response=await fetch('/api/ti?'+new URLSearchParams({family,mpn}),{headers:{'X-PCBS':'lookup'},signal:AbortSignal.timeout(14000)});
     if(!response.ok)throw Error();
     const q=await response.json();
     if(q.mpn!==mpn||q.origin!=='TI live'||!q.url.startsWith('https://www.ti.com/'))throw Error();
     if(!form.isConnected||current!==d)return;
     if(fields.ref.value!==ref||fields.mpn.value.trim().toUpperCase()!==mpn)return message('Selection changed. Check the current part again.');
     record(ref,q);
   }catch{
     if(form.isConnected)message('Exact TI listing unavailable. Existing records retained. Check the order code and Windows launcher.');
   }finally{e.target.disabled=false}
 };
}

function bomSource(d,c){
 const line=purchasePlan(d).lines.find(row=>row.c.ref===c.ref);
 if(!line)return ['','','','','','','','Excluded','',''];
 const q=line.quote;
 return [q?.mpn,q?.vendor,q?.lifecycle,q?.stock,line.quantity,q?.price,q?.currency,line.state,q?.date,q?.url];
}
