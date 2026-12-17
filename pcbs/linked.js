"use strict";
const params=new URLSearchParams(location.hash.slice(1)), channel=params.get("channel"), origin=params.get("origin");
if(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))throw Error("Use the ARUNA local editor");
const $=id=>document.getElementById(id);
const stages=["Architecture","Schematic","Layout","Placement review","Manufacturing","Bring-up","Simulation"];
stages.forEach((label,i)=>$("stage").add(new Option((i+1)+" · "+label,i+1)));
let data,records,notes={},draftOrigin,storage={};
function send(type,extra={}){parent.postMessage({channel,type,...extra},origin)}
function draw(){
 const g=data.geometry, s=$("drawing");s.replaceChildren();
 const ns="http://www.w3.org/2000/svg";
 function shape(tag,attrs){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);s.append(el);return el}
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 function bound(p){const x=Number(p[0]),y=Number(p[1]);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
 for(const edge of g.edges){edge.forEach(bound);shape("polyline",{points:edge.map(p=>p.join(",")).join(" "),stroke:"#ffd78a","stroke-width":0.26,fill:"none"})}
 for(const t of g.tracks){bound(t.start);bound(t.end);if($("layer").value && t.layer!==$("layer").value)continue;shape("line",{x1:t.start[0],y1:t.start[1],x2:t.end[0],y2:t.end[1],stroke:"#75ccb9","stroke-width":t.width})}
 for(const v of g.vias){bound(v.at);shape("circle",{cx:v.at[0],cy:v.at[1],r:v.size/2,fill:"#d39cff"})}
 for(const p of g.parts){bound(p.at);shape("text",{x:p.at[0],y:p.at[1],fill:p.side==="B.Cu"?"#ff8fcc":"white","font-size":1.4}).textContent=p.ref}
 if(isFinite(minX))s.setAttribute("viewBox",[minX-2,minY-2,maxX-minX+4,maxY-minY+4].join(" "));
}
function checklist(message){
 const list=$("checklist");list.replaceChildren();const add=t=>{const li=document.createElement("li");li.textContent=t;list.append(li)};
 const last=records.checks?.at(-1),current=last && last.revision===data.revision && last.sha256===data.geometry.sha256;
 $("status").textContent=message;
 add("Electrical and routing · "+(current?last.tool+" · ERC "+last.erc+" · DRC "+last.drc:message));
 if(current){for(const issue of last.problems||[])add(issue.kind+" · "+issue.description);add("Cutout body checks · "+(last.cutout?.join(", ")||"No conflicts reported"));}
 if(data.geometry.referenceHold){add("CM4IO reference hold · five PoE clearance errors, including 0.2965 mm spacing against the 1.000 mm rule.");add("Mechanical hold · J6/J8 courtyard overlap. Footprint-library review · 128 warnings. Source: bundled v7.10 disposition.");}
 for(const name of ["Assembly","Physical test"]){const gate=records.draft?.gates?.[name];add(name+" · "+(gate?.text&&gate.revision===data.revision?"Recorded evidence: "+gate.text:"Evidence pending for this revision"));}
}
let active=1,gates={};
for(const [field,name] of [["assembly","Assembly"],["physical","Physical test"]])$(field).oninput=()=>{gates[name]={revision:data.revision,text:$(field).value};};
function stageChange(){notes[active]=$("note").value;active=Number($("stage").value);$("note").value=notes[active]||"";$("stageFrame").hidden=true;$("stageFrame").removeAttribute("src");}
$("stage").onchange=stageChange;
$("open").onclick=()=>{const f=$("stageFrame");f.hidden=false;f.src=active===1?"step1.html":"step"+active+"/index.html";};
$("stageFrame").onload=()=>{
 const f=$("stageFrame");if(f.hidden)return;
 let path;try{path=f.contentWindow.location.pathname;}catch{return;}
 const match=path.match(/\/step([1-7])(?:\.html|\/)/);
 if(match&&Number(match[1])!==active){notes[active]=$("note").value;active=Number(match[1]);$("stage").value=active;$("note").value=notes[active]||"";}
};
window.arunaStageStorage=()=>storage;
$("layer").onchange=draw;
$("check").onclick=()=>{$("check").disabled=$("save").disabled=true;$("status").textContent="Running KiCad...";send("check")};
$("save").onclick=()=>{notes[active]=$("note").value;$("save").disabled=$("check").disabled=true;send("save",{draft:{stage:active,note:notes[active],notes,storage,gates,originRevision:draftOrigin}})};
window.addEventListener("message",e=>{
 if(e.origin!==origin||e.source!==parent||e.data?.channel!==channel)return;
 const m=e.data;
 if(m.type==="capture"){$("save").click();return;}
 if(m.type==="load"){
   data=m;records=m.state;const draft=records.draft||{};storage={...(draft.storage||{})};notes={...(draft.notes||{})};active=draft.stage||1;gates={...draft.gates};$("assembly").value=gates.Assembly?.text||"";$("physical").value=gates["Physical test"]?.text||"";
   draftOrigin=draft.originRevision||m.revision;$("stage").value=active;$("note").value=notes[active]||draft.note||"";
   const g=m.geometry;$("title").textContent=m.name;$("identity").textContent=m.id+" · Revision "+m.revision+" · "+g.sha256;
   $("layer").add(new Option("All copper",""));for(const l of g.layers)$("layer").add(new Option(l,l));
   $("handoff").textContent=[m.source+" · "+g.primary+" · "+g.units,g.layers.join(" → "),g.nets.length+" nets · "+g.tracks.length+" straight tracks · "+g.vias.length+" vias",g.parts.map(p=>p.ref+" "+p.side).join(", "),"Preview shows board edges, straight tracks, vias and component origins. Pads and zones are retained in the native input. Other unrendered geometry: "+(g.omitted.join(", ")||"none detected"),...(m.limitations||[]),...(draftOrigin!==m.revision?["Saved stage data retained from "+draftOrigin+". Review against the new revision."]:[])].join("\n");
   draw();checklist(m.summary);
 }else if(m.type==="saved"){records=m.state;checklist(m.summary+" · Stage records saved");}
 else if(m.type==="error")$("status").textContent=m.message;
 $("save").disabled=$("check").disabled=false;
});
send("ready");
