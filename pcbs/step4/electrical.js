'use strict';
function topology(board,net,pads){
 const graph=new Map(), terminals=new Map();
 const copperLayers=board.layers===4?['F.Cu','In1.Cu','In2.Cu','B.Cu']:['F.Cu','B.Cu'];
 const anchors=new Map(copperLayers.map(l=>[l,new Map()]));
 function node(layer,p){
  const id=layer+'@'+p.map(round).join(',');
  if(!graph.has(id))graph.set(id,new Set());
  anchors.get(layer)?.set(id,p);
  return id;
 }
 function join(a,b){graph.get(a).add(b);graph.get(b).add(a)}
 function contact(p,layers){
  const ids=layers.map(l=>node(l,p));
  ids.slice(1).forEach(id=>join(ids[0],id));return ids;
 }
 for(const p of pads.filter(p=>p.net===net)){
  const ids=contact(p.pt,p.drill?copperLayers:[p.side]);
  terminals.set(p.id,[...(terminals.get(p.id)||[]),...ids]);
 }
 for(const v of board.vias.filter(v=>v.net===net))contact([v.x,v.y],copperLayers);
 const tracks=board.tracks.filter(t=>t.net===net);
 for(const t of tracks)for(const p of t.points)node(t.layer,p);
 // Same-layer centerlines can meet between two stored vertices.
 const segments=tracks.flatMap(t=>edges(t.points).map(([a,b])=>({a,b,layer:t.layer})));
 for(let i=0;i<segments.length;i++){
  const {a,b,layer}=segments[i],dx=b[0]-a[0],dy=b[1]-a[1];
  for(let j=i+1;j<segments.length;j++){
   const {a:c,b:d,layer:other}=segments[j];
   if(layer!==other)continue;
   const sx=d[0]-c[0],sy=d[1]-c[1],det=dx*sy-dy*sx;
   if(Math.abs(det)<1e-10)continue;
   const px=c[0]-a[0],py=c[1]-a[1],t=(px*sy-py*sx)/det,u=(px*dy-py*dx)/det;
   if(t>=0&&t<=1&&u>=0&&u<=1)node(layer,[a[0]+t*dx,a[1]+t*dy]);
  }
 }
 for(const t of tracks)for(const [a,b] of edges(t.points)){
  const points=[...(anchors.get(t.layer)||[])].filter(([,p])=>pointDistance(p,a,b)<.00001);
  points.sort((x,y)=>distance(x[1],a)-distance(y[1],a));
  for(let i=1;i<points.length;i++)join(points[i-1][0],points[i][0]);
 }
 function reach(id,blocked=[]){
  const seen=new Set(),skip=new Set(blocked),stack=[...(terminals.get(id)||[])];
  while(stack.length){const n=stack.pop();if(skip.has(n)||seen.has(n))continue;
   seen.add(n);for(const next of graph.get(n))stack.push(next);
  }return seen;
 }
 return {terminals,reach};
}
function electricalAudit(b,inputs){
 const pads=boardPads(b),groups={'Pad connectivity':[],'Required connection order':[],'Trace current estimates':[]};
 const orders=inputs.orders.trim().split(/\n/).filter(s=>s.trim()).map(line=>line.trim().split(/\s*>\s*/));
 const demands=new Map();
 for(const line of inputs.loads.split(/\n/).filter(s=>s.trim())){
  const tokens=line.trim().split(/\s+/),amps=Number(tokens.pop()),net=tokens.join(' ');
  if(!Object.hasOwn(b.nets,net)||!(amps>0&&Number.isFinite(amps))||demands.has(net))throw Error('Enter one known net and positive current per line: '+line);
  demands.set(net,amps);
 }
 const orderNet=new Map();
 for(const rule of orders){
  const net=Object.keys(b.nets).find(n=>rule.every(id=>b.nets[n].includes(id)));
  if(rule.length!==3||new Set(rule).size!==3||!net)throw Error('Enter three distinct same-net pads: '+rule.join(' > '));
  orderNet.set(rule,net);
 }
 const assigned=new Set(Object.values(b.nets).flat());
 for(const c of b.parts){
  if(!footprints[c.fp]?.pads?.length)groups['Pad connectivity'].push(c.ref+' · missing pad geometry');
 }
 for(const p of pads)if(!assigned.has(p.id))groups['Pad connectivity'].push(p.id+' · no net assignment');
 for(const [net,pins] of Object.entries(b.nets)){
  const g=topology(b,net,pads),components=new Map();
  for(const pin of pins){
   const nodes=g.terminals.get(pin);
   if(!nodes){groups['Pad connectivity'].push(pin+' · '+net+' · missing pad geometry');continue}
   if(!components.has(nodes[0])){
    const seen=g.reach(pin),members=pins.filter(id=>g.terminals.get(id)?.some(n=>seen.has(n)));
    for(const n of seen)components.set(n,members);
   }
   const members=components.get(nodes[0]);
   groups['Pad connectivity'].push(pin+' · '+net+' · '+members.length+'/'+pins.length+' net pads reachable on explicit centerlines');
  }
  for(const [rule,n] of orderNet)if(n===net){
   const [source,through,load]=rule,nodes=g.terminals.get(load)||[];
   const connected=nodes.some(id=>g.reach(source).has(id));
   const alternate=nodes.some(id=>g.reach(source,g.terminals.get(through)||[]).has(id));
   const result=!rule.every(id=>g.terminals.has(id))?'Missing geometry':!connected?'Open path':alternate?'Path bypasses required pad':'Required pad lies on every modeled path';
   groups['Required connection order'].push(rule.join(' → ')+' · '+result);
  }
  const tracks=b.tracks.filter(t=>t.net===net);
  if(!tracks.length)groups['Trace current estimates'].push(net+' · no routed trace to rate');
  for(const [i,t] of tracks.entries()){
   const area=t.width/.0254*b.copper/25.4;
   if(!(area>0)||!Number.isFinite(area))throw Error('Invalid copper dimensions on '+net);
   const k=['F.Cu','B.Cu'].includes(t.layer) ? 0.048 : 0.024;
   const rating=k*inputs.rise**.44*area**.725;
   const demand=demands.get(net);
   groups['Trace current estimates'].push(net+' #'+(i+1)+' · '+t.layer+' · '+t.width+' mm · '+rating.toFixed(3)+' A estimated · '+(demand?(demand>rating?'exceeds estimate':'within estimate')+' at '+demand+' A':'load unspecified'));
  }
 }
 if(!orders.length)groups['Required connection order'].push('No source → intermediate → load requirement supplied.');
 return groups;
}
