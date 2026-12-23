"use strict";
const $ = s => document.querySelector(s), id = name => document.getElementById(name);
const canvas = $("canvas"), W = 2160, H = 2700;
const brands = [
  ["Amber","Industries","Amber","AMBER","#EE9723","#87341C"],
  ["SOFIA","Refrigeration – White","sofia-ref-white","SOFIA-REF","#27AAE2","#4D4D4F"],
  ["SOFIA","Refrigeration – Standard","sofia-ref-standard","SOFIA-REF","#27AAE2","#4D4D4F"],
  ["Mylisage","","mylisage","MYLISAGE","#383E42","#9F1D35"]
].map(([name,sub,file,prefix,color,secondary]) => ({
  name,sub,path:"templates/"+file+".png",prefix,color,secondary,
  sofia:file.startsWith("sofia-ref-"),white:file==="sofia-ref-white"
}));
let brand = brands[0], photos = [], index = 0, grid = 0, busy = false, preview = false;
const current = () => photos[index];
const defaults = () => ({x:W/2,y:H/2,z:100,a:0});
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const radians = p => p.a*Math.PI/180;
const base = p => Math.min(W/p.w,H/p.h);
function dimensions(p){
  const s = base(p)*p.z/100;
  return [p.w*s,p.h*s];
}
function rotate(x,y,a){
  return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
}
function corners(p){
  const [w,h] = dimensions(p);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
    const [x,y] = rotate(i*w/2,j*h/2,radians(p));
    return [x+p.x,y+p.y];
  });
}

// Scan once per centered logo. Include partially transparent edge pixels.
function artworkBounds(img){
  const probe=document.createElement("canvas");
  const w=probe.width=img.naturalWidth, h=probe.height=img.naturalHeight;
  const ctx=probe.getContext("2d");
  ctx.drawImage(img,0,0);
  const pixels=ctx.getImageData(0,0,w,h).data;
  let left=w,top=h,right=-1,bottom=-1;
  for(let y=0,i=3;y<h;y++){
    for(let x=0;x<w;x++,i+=4){
      if(!pixels[i])continue;
      left=Math.min(left,x);
      right=Math.max(right,x);
      top=Math.min(top,y);
      bottom=y;
    }
  }
  return right<0?null:{left,top,width:right-left+1,height:bottom-top+1};
}

const guides=[];
// Export and preview share the same 2160 × 2700 coordinate system.
function render(ctx,p,source,b,editing=false){
  ctx.save();
  ctx.scale(ctx.canvas.width/W,ctx.canvas.height/H);
  ctx.fillStyle="white";
  ctx.fillRect(0,0,W,H);
  if(p){
    const [w,h] = dimensions(p);
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.rotate(radians(p));
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,-w/2,-h/2,w,h);
    ctx.restore();
  }
  if(b.image){
    const img=b.image;
    if(b.sofia){
      ctx.drawImage(img,96,96,600,600*img.naturalHeight/img.naturalWidth);
    }else{
      const bounds=b.bounds;
      const mylisage=b.prefix==="MYLISAGE";
      // Match Amber's original 840px full-PNG scale while centering its artwork.
      const width=mylisage?998.784:840*bounds.width/img.naturalWidth;
      const height=width*bounds.height/bounds.width;
      const x=(W-width)/2;
      const y=mylisage?H-height-160:270;
      ctx.drawImage(img,bounds.left,bounds.top,bounds.width,bounds.height,x,y,width,height);
    }
  }
  else {
    ctx.textAlign="center";
    ctx.fillStyle=b.color;
    ctx.font="bold 138px Arial";
    if(b.sub) ctx.fillText(b.name,W/2,380);
    else {
      const left=(W-ctx.measureText(b.name).width)/2;
      ctx.textAlign="left";
      ctx.fillText("Myli",left,410);
      ctx.fillStyle=b.secondary;
      ctx.fillText("sage",left+ctx.measureText("Myli").width,410);
      ctx.textAlign="center";
    }
    ctx.fillStyle=b.secondary;
    ctx.font="52px Arial";
    ctx.fillText(b.sub.toUpperCase(),W/2,458);
    ctx.fillStyle="#777";
    ctx.font="38px Arial";
    ctx.fillText("PLACEHOLDER",W/2,535);
  }
  if(editing){
    const unit=W/Math.max(1,canvas.clientWidth);
    ctx.lineWidth=unit;
    if(grid){
      for(let i=1;i<grid;i++){
        ctx.beginPath();
        ctx.moveTo(W*i/grid,0); ctx.lineTo(W*i/grid,H);
        ctx.moveTo(0,H*i/grid); ctx.lineTo(W,H*i/grid);
        ctx.strokeStyle="#2226"; ctx.stroke();
        ctx.save(); ctx.translate(unit,unit); ctx.strokeStyle="#fff8"; ctx.stroke(); ctx.restore();
      }
    }
    if(p){
      const points=corners(p);
      ctx.strokeStyle="#555b63";
      ctx.beginPath();
      points.forEach(pt=>ctx.lineTo(...pt));
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle="white";
      ctx.lineWidth=2*unit;
      for(const pt of points){
        ctx.beginPath(); ctx.arc(...pt,7*unit,0,2*Math.PI); ctx.fill(); ctx.stroke();
      }
      for(const [axis,value] of guides){
        const pos=clamp(value,unit,(axis==="x"?W:H)-unit);
        ctx.beginPath();
        if(axis==="x"){ctx.moveTo(pos,0);ctx.lineTo(pos,H)}
        else{ctx.moveTo(0,pos);ctx.lineTo(W,pos)}
        ctx.strokeStyle="#ffffffaa";ctx.lineWidth=3*unit;ctx.stroke();
        ctx.strokeStyle="#0075d6";ctx.lineWidth=1.5*unit;ctx.stroke();
      }
    }
  }
  ctx.restore();
}
// Keep the handle at a constant screen size, outside the exported bitmap.
const spin=id("spin");
let spinning=null;
function positionRotation(p){
  id("rotationUI").hidden=!p||preview;
  if(!p||preview)return;
  const {width:w,height:h}=canvas.getBoundingClientRect();
  const s=w/W, [dx,dy]=rotate(0,-1,radians(p));
  const radius=dimensions(p)[1]*s/2;
  const topX=p.x*s+dx*radius, topY=p.y*s+dy*radius;
  // Pin the control to the editing area when the top edge is cropped.
  const x=clamp(topX+dx*28,16,w-16), y=clamp(topY+dy*28,-28,h-16);
  spin.style.left=x+"px";
  spin.style.top=y+"px";
  const line=id("stem");
  const visible=topX>=0&&topX<=w&&topY>=0&&topY<=h;
  line.hidden=!visible;
  if(visible){
    line.style.left=topX+"px";
    line.style.top=topY+"px";
    line.style.width=Math.hypot(x-topX,y-topY)+"px";
    line.style.transform="rotate("+Math.atan2(y-topY,x-topX)+"rad)";
  }
  id("degrees").hidden=!spinning;
  id("degrees").textContent=p.a+"°";
}
function draw(){
  const p=current();
  positionRotation(p);
  render(canvas.getContext("2d"),p,p?.small,brand,!preview);
  window.trackDraft?.();
  id("zoom").value=id("scale").value=Math.round(p?.z??100);
  id("angle").value=id("rotate").value=p?.a??0;
  id("warning").textContent=p && base(p)*p.z>100.01 ? "Low resolution at this zoom. The photo may look soft." : "";
}
new ResizeObserver(draw).observe(canvas);

// Replace the four PNGs in templates/ and reload to update the cards.
id("brands").addEventListener("dragstart",event=>event.preventDefault());
brands.forEach(b=>{
  const btn=document.createElement("button");
  b.btn=btn;
  btn.innerHTML='<b style="color:'+b.color+'">'+b.name+'</b><span style="color:'+b.secondary+'">'+b.sub+'</span>';
  if(!b.sub)btn.innerHTML='<b style="color:#383E42">Myli<span style="color:#9F1D35">sage</span></b>';
  btn.onclick=()=>{if(brand!==b){record();brand=b;refresh()}};
  id("brands").append(btn);
  const img=new Image();
  img.draggable=false;
  img.onload=()=>{
    if(img.naturalWidth && img.naturalHeight){
      if(b.white)img.classList.add("white-logo");
      if(!b.sofia){
        b.bounds=artworkBounds(img);
        if(!b.bounds)return;
      }
      b.image=img;
      img.alt="";
      btn.replaceChildren(img,b===brands[3]?"Mylisage":b.name+" "+b.sub);
    }
    refresh();
  };
  img.src=b.path;
});
function targets(){
  return $("select").selectedIndex===0?[current()].filter(Boolean):$("select").selectedIndex===1?photos.filter(p=>p.checked):photos;
}
function refresh(){
  if(sortDrag)finishSort(false);
  const n=photos.length,p=current();
  brands.forEach(b=>b.btn.classList.toggle("active",brand===b));
  id("notice").textContent=brand.image?"":"Placeholder · Export requires a PNG at "+brand.path;
  id("count").textContent=n+"/20";
  id("drop").hidden=!!n;
  $("nav").hidden=!n;
  $("footer").textContent=p?(index+1)+" / "+n+"  ·  "+p.file.name+"  ·  Drag to move":"Your template stays locked on every photo";
  $("fieldset").disabled=!p;
  for(const key of ["remove","replace","clear"]) id(key).disabled=!p;
  id("upload").disabled=n>=20;
  id("undo").disabled=!past.length;
  id("redo").disabled=!future.length;
  id("all").disabled=photos.every(x=>x.checked);
  id("none").disabled=photos.every(x=>!x.checked);
  const list=id("list");
  const scroll=[list.scrollLeft,list.scrollTop];
  list.replaceChildren();
  photos.forEach((item,i)=>{
    const fig=document.createElement("figure"),btn=document.createElement("button"),check=document.createElement("input");
    btn.title=item.file.name;
    btn.classList.toggle("active",i===index);
    btn.onclick=e=>{
      if(e.detail&&btn===suppressClick)return;
      index=i;refresh();
    };
    item.thumb.draggable=false;
    btn.append(item.thumb);
    check.type="checkbox";check.checked=item.checked;
    check.setAttribute("aria-label","Export "+item.file.name);
    check.onchange=()=>{item.checked=check.checked;refresh()};
    fig.append(btn,check);list.append(fig);
  });
  list.scrollTo(...scroll);
  id("save").disabled=!brand.image||!targets().length||busy;
  id("save").textContent="Export "+targets().length+(targets().length>1?" photos · ZIP":" photo · JPG");
  draw();
}
$("select").onchange=refresh;

// Reorder only photo thumbnails. Keep the data unchanged until the drop so
// autosave, export and undo never see intermediate positions.
const strip=id("list");
let sortDrag=null,suppressClick=null;
strip.addEventListener("pointerdown",e=>{
  suppressClick=null;
  const button=e.target.closest("button");
  if(!button||photos.length<2||sortDrag||e.button||!e.isPrimary||busy||spinning||pointers.size)return;
  const items=[...strip.children],item=button.parentElement;
  const from=items.indexOf(item),rect=item.getBoundingClientRect();
  const across=getComputedStyle(strip).display==="flex";
  const stride=across?items[1].offsetLeft-items[0].offsetLeft:items[1].offsetTop-items[0].offsetTop;
  if(stride<=0)return;
  button.setPointerCapture(e.pointerId);
  const d=sortDrag={
    button,items,item,from,to:from,across,stride,rect,id:e.pointerId,
    x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,
    scroll:across?strip.scrollLeft:strip.scrollTop
  };
  // A quick swipe scrolls the touch strip. Holding first lifts the photo.
  if(e.pointerType==="touch")d.hold=setTimeout(()=>startSort(d),220);
});
strip.addEventListener("contextmenu",e=>{
  if(sortDrag)e.preventDefault();
});
function startSort(d){
  if(d!==sortDrag||d.ghost)return;
  d.ghost=d.item.cloneNode(true);
  d.ghost.className="sortGhost";
  d.ghost.inert=true;
  d.ghost.style.width=d.rect.width+"px";
  document.body.append(d.ghost);
  document.body.classList.add("sorting");
  d.item.classList.add("sortSlot");
  d.lastTime=performance.now();
  sortFrame(d,d.lastTime);
}
function sortFrame(d,time){
  if(d!==sortDrag)return;
  const r=strip.getBoundingClientRect();
  const pos=d.across?d.x:d.y;
  const lo=d.across?r.left:r.top,hi=d.across?r.right:r.bottom;
  const edge=Math.min(44,(hi-lo)/4);
  const speed=clamp((pos-hi+edge)/edge,0,1)-clamp((lo+edge-pos)/edge,0,1);
  const step=speed*Math.min(40,time-d.lastTime)*.6;
  d.lastTime=time;
  if(step)strip.scrollBy(d.across?step:0,d.across?0:step);
  const dx=d.x-d.startX,dy=d.y-d.startY;
  d.ghost.style.transform="translate("+(d.rect.left+dx)+"px,"+(d.rect.top+dy)+"px)";
  const travel=(d.across?dx+strip.scrollLeft:dy+strip.scrollTop)-d.scroll;
  const to=clamp(d.from+Math.round(travel/d.stride),0,d.items.length-1);
  if(to!==d.to){
    d.to=to;
    d.items.forEach((item,i)=>{
      let offset=0;
      if(i===d.from)offset=to-i;
      else if(i>d.from&&i<=to)offset=-1;
      else if(i<d.from&&i>=to)offset=1;
      item.style.transform=(d.across?"translateX(":"translateY(")+offset*d.stride+"px)";
    });
  }
  d.frame=requestAnimationFrame(t=>sortFrame(d,t));
}
strip.addEventListener("pointermove",e=>{
  const d=sortDrag;
  if(!d||e.pointerId!==d.id)return;
  d.x=e.clientX;d.y=e.clientY;
  if(d.ghost)return;
  if(!d.scrolling&&Math.hypot(d.x-d.startX,d.y-d.startY)<6)return;
  if(d.hold){
    clearTimeout(d.hold);
    d.scrolling=true;
    if(d.across)strip.scrollLeft=d.scroll+d.startX-d.x;
    else strip.scrollTop=d.scroll+d.startY-d.y;
  }else startSort(d);
});
function finishSort(commit){
  const d=sortDrag;
  if(!d)return;
  sortDrag=null;
  clearTimeout(d.hold);
  cancelAnimationFrame(d.frame);
  if(d.button.hasPointerCapture(d.id))d.button.releasePointerCapture(d.id);
  if(!d.ghost&&!d.scrolling)return;
  // A drag must never trigger the normal thumbnail click on release.
  suppressClick=d.button;
  d.ghost?.remove();
  document.body.classList.remove("sorting");
  d.item.classList.remove("sortSlot");
  d.items.forEach(item=>item.style.transform="");
  if(commit&&d.from!==d.to){
    const active=current();
    record();
    const [moved]=photos.splice(d.from,1);
    photos.splice(d.to,0,moved);
    index=photos.indexOf(active);
    lastWheel=-Infinity;
    refresh();
  }
}
strip.addEventListener("pointerup",e=>{
  const d=sortDrag;
  if(!d||e.pointerId!==d.id)return;
  if(d.ghost){
    cancelAnimationFrame(d.frame);
    d.x=e.clientX;d.y=e.clientY;
    sortFrame(d,d.lastTime);
  }
  finishSort(true);
});
for(const type of ["pointercancel","lostpointercapture"]){
  strip.addEventListener(type,e=>{if(e.pointerId===sortDrag?.id)finishSort(false)});
}
window.addEventListener("blur",()=>finishSort(false));
window.addEventListener("resize",()=>finishSort(false));

// Bounded snapshots share immutable files and downsampled images.
const past=[],future=[];
function snapshot(){return {photos:photos.map(p=>({...p})),brand,index}}
function record(){
  past.push(snapshot());
  if(past.length>30)past.shift();
  // Limit retained preview buffers even after repeated batch replacement.
  const retained=new Set();
  for(let i=past.length-1;i>=0;i--){
    past[i].photos.forEach(p=>retained.add(p.small));
    if(retained.size>40){past.splice(0,i+1);break}
  }
  future.length=0;
  id("undo").disabled=false;id("redo").disabled=true;
}
function restore(from,to){
  if(!from.length)return;
  to.push(snapshot());
  ({photos,brand,index}=from.pop());
  refresh();
}
id("undo").onclick=()=>restore(past,future);
id("redo").onclick=()=>restore(future,past);
window.onbeforeunload=e=>{
  if(busy||(window.draftPending?.()??photos.length)){e.preventDefault();e.returnValue=true}
};
let timer;
function message(msg){
  clearTimeout(timer);
  $("output").hidden=!msg;
  $("output").textContent=msg;
  if(!busy&&msg)timer=setTimeout(()=>message(""),5000);
}
function lock(value){
  busy=value;
  for(const el of document.querySelectorAll("header,main,aside"))el.inert=value;
  refresh();
}
async function readPhoto(file){
  if(!/image\/(jpeg|png|webp)$/i.test(file.type))throw Error("Unsupported image");
  const original=await createImageBitmap(file);
  try{
    const {width:w,height:h}=original;
    const ratio=Math.min(1,1350/Math.max(w,h));
    const small=document.createElement("canvas");
    small.width=Math.max(1,Math.round(w*ratio));small.height=Math.max(1,Math.round(h*ratio));
    small.getContext("2d").drawImage(original,0,0,small.width,small.height);
    const mini=document.createElement("canvas");
    mini.width=128;mini.height=160;
    const s=base({w,h})/W*128;
    mini.getContext("2d").drawImage(small,(128-w*s)/2,(160-h*s)/2,w*s,h*s);
    const thumb=new Image();thumb.alt=file.name;thumb.src=mini.toDataURL();
    return {file,w,h,small,thumb,checked:true,...defaults()};
  }finally{original.close()}
}
async function add(files,replace=false){
  if(busy||preview||!files.length)return;
  lock(true);
  const batch=files.slice(0,replace?1:20-photos.length),errors=[];
  if(files.length>batch.length)errors.push("20 photo limit. Extra files skipped.");
  let first=true;
  try{
    for(const [i,file] of batch.entries()){
      message("Loading "+(i+1)+" of "+batch.length);
      try{
        const p=await readPhoto(file);
        if(first){record();first=false;if(!replace)index=photos.length}
        if(replace){p.checked=current().checked;photos[index]=p}
        else photos.push(p);
      }catch{errors.push("Could not open "+file.name+". Use JPG, PNG or WebP.")}
    }
  }finally{
    lock(false);
    id("list").querySelector(".active")?.scrollIntoView({block:"nearest",inline:"nearest"});
    message(errors.slice(0,2).join(" "));
  }
}
const picker=$("input[type=file]");
function browse(replace){
  picker.multiple=!replace;
  picker.value="";
  picker.onchange=()=>{
    const files=[...picker.files];
    picker.value="";
    add(files,replace);
  };
  picker.click();
}
id("upload").onclick=id("drop").onclick=()=>browse(false);
id("replace").onclick=()=>browse(true);
window.ondragover=e=>{e.preventDefault();if(!$("dialog[open]"))document.body.classList.add("drag")};
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove("drag")};
window.ondrop=e=>{e.preventDefault();document.body.classList.remove("drag");if(!$("dialog[open]"))add([...e.dataTransfer.files])};
id("remove").onclick=()=>{record();photos.splice(index,1);index=Math.max(0,Math.min(index,photos.length-1));refresh()};
id("clear").onclick=()=>{if(confirm("Remove all photos from this batch?")){record();photos=[];index=0;refresh()}};
for(const key of ["all","none"])id(key).onclick=()=>{photos.forEach(p=>p.checked=key==="all");refresh()};
function change(fn){if(current()){record();fn(current());draw()}}
function zoom(p,z){p.z=clamp(z,1,800)}
for(const [key,prop] of Object.entries({zoom:"z",angle:"a",scale:"z",rotate:"a"})){
  const el=id(key);
  if(el.type==="range"){
    let sliding=false;
    el.oninput=()=>{if(!sliding)record();sliding=true;current()[prop]=+el.value;draw()};
    el.onchange=el.onblur=()=>sliding=false;
  }else{
    el.onchange=()=>change(p=>{
      if(el.value)p[prop]=prop==="a"?normalizeAngle(+el.value):clamp(Math.round(+el.value),+el.min,+el.max);
    });
    el.onkeydown=e=>{if(e.key==="Enter")el.blur()};
  }
}
id("plus").onclick=()=>change(p=>zoom(p,p.z+10));
id("minus").onclick=()=>change(p=>zoom(p,p.z-10));
function normalizeAngle(value){
  const a=Math.round((value%360)*10)/10;
  return a>180?+(a-360).toFixed(1):a< -180?+(a+360).toFixed(1):a;
}
id("left90").onclick=()=>change(p=>p.a=normalizeAngle(p.a-90));
id("turn").onclick=()=>change(p=>p.a=normalizeAngle(p.a+90));
id("reset").onclick=()=>change(p=>Object.assign(p,defaults()));
[...id("grid").children].forEach((btn,i)=>{
  btn.onclick=()=>{
    id("grid").querySelector(".active")?.classList.remove("active");
    btn.classList.add("active");grid=[0,3,6,12][i];draw();
  };
});
id("grid").firstElementChild.click();

const pointers=new Map();
let gesture;
function point(e){
  const r=canvas.getBoundingClientRect();
  return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height];
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const middle=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function pointerAngle(e,p){
  const [x,y]=point(e);
  return Math.atan2(y-p.y,x-p.x)*180/Math.PI;
}
spin.onpointerdown=e=>{
  if(e.button||spinning||pointers.size||!current()||preview)return;
  const p=current();
  spin.setPointerCapture(e.pointerId);
  spinning={p,id:e.pointerId,offset:p.a-pointerAngle(e,p),recorded:false};
  positionRotation(p);
};
spin.onpointermove=e=>{
  if(spinning?.id!==e.pointerId||current()!==spinning.p)return;
  const p=spinning.p;
  const raw=pointerAngle(e,p)+spinning.offset;
  const nearest=Math.round(raw/90)*90;
  const angle=normalizeAngle(e.shiftKey?Math.round(raw/15)*15:Math.abs(raw-nearest)<=4?nearest:raw);
  if(angle===p.a)return;
  if(!spinning.recorded){record();spinning.recorded=true}
  p.a=angle;
  draw();
};
spin.onlostpointercapture=e=>{
  if(spinning?.id!==e.pointerId)return;
  spinning=null;
  positionRotation(current());
};
function handle(p,pt){return corners(p).findIndex(c=>distance(c,pt)<18*W/canvas.clientWidth)}
function begin(){
  const [a,b]=pointers.values(),p={...current()},i=handle(p,a);
  gesture={p,start:b?middle(a,b):a};
  if(b)gesture.span=Math.max(1,distance(a,b));
  else if(i>=0)gesture.anchor=corners(p)[(i+2)%4];
}
function snap(value,max,size,axis){
  const targets=[[max/2,max/2],[size/2,0],[max-size/2,max]];
  let nearest=value, distance=7*W/canvas.clientWidth;
  for(const [target] of targets){
    const gap=Math.abs(value-target);
    if(gap<distance){nearest=target;distance=gap}
  }
  for(const [target,line] of targets){
    if(Math.abs(nearest-target)<1e-6)guides.push([axis,line]);
  }
  return nearest;
}
function around(p,start,end,z){
  const before=p.z;
  zoom(p,z);
  p.x=end[0]+(p.x-start[0])*p.z/before;
  p.y=end[1]+(p.y-start[1])*p.z/before;
}
canvas.onpointerdown=e=>{
  if(!current()||spinning||e.button||pointers.size>=2)return;
  canvas.setPointerCapture(e.pointerId);
  if(!pointers.size)record();
  pointers.set(e.pointerId,point(e));begin();
  if(guides.length){guides.length=0;draw()}
};
canvas.onpointermove=e=>{
  const p=current();
  if(!p)return;
  if(!pointers.has(e.pointerId)){
    const i=handle(p,point(e));
    canvas.style.cursor=i<0?"move":i%2?"nesw-resize":"nwse-resize";return;
  }
  pointers.set(e.pointerId,point(e));
  guides.length=0;
  const [a,b]=pointers.values(),{start,anchor,span}=gesture;
  Object.assign(p,gesture.p);
  if(b)around(p,start,middle(a,b),p.z*distance(a,b)/span);
  else if(anchor){
    const dx=p.x-anchor[0],dy=p.y-anchor[1];
    const k=1+((a[0]-start[0])*dx+(a[1]-start[1])*dy)/(2*(dx*dx+dy*dy));
    around(p,anchor,anchor,p.z*k);
  }else{
    const [w,h]=dimensions(p),c=Math.abs(Math.cos(radians(p))),s=Math.abs(Math.sin(radians(p)));
    p.x+=a[0]-start[0];
    p.y+=a[1]-start[1];
    if(!e.altKey){
      p.x=snap(p.x,W,w*c+h*s,"x");
      p.y=snap(p.y,H,h*c+w*s,"y");
    }
  }
  draw();
};
canvas.onlostpointercapture=e=>{
  pointers.delete(e.pointerId);
  if(pointers.size)begin();else gesture=null;
  if(guides.length){guides.length=0;draw()}
};
let lastWheel=-Infinity;
canvas.onwheel=e=>{
  if(!current()||spinning||pointers.size)return;
  e.preventDefault();
  if(e.timeStamp-lastWheel>300||!past.length||future.length)record();
  lastWheel=e.timeStamp;
  const pt=point(e),p=current();
  around(p,pt,pt,p.z*Math.exp(-clamp(e.deltaY,-150,150)*.0015));draw();
};
const main=$("main");
function showPreview(value){
  preview=value;main.classList.toggle("preview",value);id("exit").hidden=!value;draw();
}
id("full").onclick=async()=>{
  showPreview(true);
  try{await main.requestFullscreen()}catch{/* CSS fallback */}
};
id("exit").onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();showPreview(false)};
document.onfullscreenchange=()=>showPreview(document.fullscreenElement===main);
window.onkeydown=e=>{
  if(sortDrag){if(e.key==="Escape")finishSort(false);return}
  if($("dialog[open]"))return;
  if(preview){if(e.key==="Escape")id("exit").click();return}
  if(busy||spinning||pointers.size||e.target.matches('input[type=number],select'))return;
  if(e.ctrlKey||e.metaKey){
    const key=e.key.toLowerCase();
    if(["z","y"].includes(key)){e.preventDefault();id(key==="y"||e.shiftKey?"redo":"undo").click()}
    return;
  }
  if(!current())return;
  if(e.key==="Delete")id("remove").click();
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(delta&&!e.target.matches("input,#rotate")){
    e.preventDefault();
    change(p=>{p.x+=delta[0]*(e.shiftKey?10:1);p.y+=delta[1]*(e.shiftKey?10:1)});
  }
};

function filename(p,b,used){
  const stem=b.prefix+"_"+p.file.name.replace(/\.[^.]+$/,"").replace(/[\\/:*?"<>|]/g,"_");
  let name=stem+".jpg",i=2;
  while(used.has(name.toLowerCase()))name=stem+"_"+i+++".jpg";
  used.add(name.toLowerCase());return name;
}
async function jpeg(surface,p,b){
  if(!b.image)throw Error("Missing overlay");
  const image=await createImageBitmap(p.file);
  try{render(surface.getContext("2d"),p,image,b)}
  finally{image.close()}
  return new Promise((resolve,reject)=>surface.toBlob(blob=>blob?resolve(blob):reject(Error("JPEG failed")),"image/jpeg",.95));
}
function download(blob,name){
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
id("save").onclick=async()=>{
  const batch=targets(),b=brand;
  if(busy||!batch.length||!b.image)return;
  const surface=document.createElement("canvas"),used=new Set();
  surface.width=W;surface.height=H;
  lock(true);
  let result="Download prepared";
  try{
    const zip=batch.length>1?new JSZip():null;
    for(const [i,p] of batch.entries()){
      message("Exporting "+(i+1)+" of "+batch.length);
      const data=await jpeg(surface,p,b),name=filename(p,b,used);
      if(zip)zip.file(name,data);else download(data,name);
    }
    if(zip)download(await zip.generateAsync({type:"blob"},m=>message("Creating ZIP "+Math.round(m.percent)+"%")),b.prefix+".zip");
  }catch(err){console.error(err);result="Export failed. Try fewer photos and check the template."}
  finally{surface.width=0;lock(false);message(result)}
};
refresh();

