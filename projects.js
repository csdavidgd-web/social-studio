"use strict";
(() => {
  const manager=id("projects"), recovery=id("recovery");
  const nameInput=id("projectName"), search=id("projectSearch");
  const draftKey="draft", fileIds=new WeakMap();
  const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  const brandFor=state=>brands.find(b=>b.path===state.brandId);
  const label=b=>b?[b.name,b.sub].join(" ").trim():"Unknown template";
  const count=n=>n+" photo"+(n===1?"":"s");
  let db, library=[], timer, ready=false, working=false;
  let last="", revision=0, saved=0, writing=Promise.resolve();
  const status=(el,text,error=false)=>{
    el.textContent=text;
    el.classList.toggle("error",error);
  };
  function explain(err){
    if(err.name==="QuotaExceededError")return "Insufficient browser storage. Free up space and try again.";
    if(err.name==="ProjectError")return err.message;
    return "Could not access project storage. Check browser permissions and available space.";
  }
  function fail(message){throw new DOMException(message,"ProjectError")}

  function connect(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open("photo-editor-projects",1);
      req.onupgradeneeded=()=>{
        req.result.createObjectStore("states",{keyPath:"key"});
        req.result.createObjectStore("files");
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error("Blocked"));
    });
  }
  function read(store,key){
    return new Promise((resolve,reject)=>{
      const source=db.transaction(store).objectStore(store);
      const req=key===undefined?source.getAll():source.get(key);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }

  // Commit metadata, missing originals and removal of unreferenced files together.
  // The metadata check also guards against changes made in another tab.
  function commit(key,next,files=new Map(),expected){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(["states","files"],"readwrite");
      const states=tx.objectStore("states"), originals=tx.objectStore("files");
      const rows=states.getAll(), keys=originals.getAllKeys();
      let error;
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(error||tx.error||new Error("Aborted"));
      keys.onsuccess=()=>{
        try{
          const old=rows.result.find(item=>item.key===key);
          if(key!==draftKey && old?.version!==expected){
            fail("Projects changed in another tab. Reopen the manager and try again.");
          }
          if(next&&next.key!==key&&rows.result.some(item=>item.key===next.key)){
            fail("That project name is already in use.");
          }
          if(next&&next.key!==key)states.delete(key);
          const remaining=rows.result.filter(item=>item.key!==key);
          if(next)remaining.push(next);
          const used=new Set(remaining.flatMap(item=>item.photos.map(p=>p.fileId)));
          const stored=new Set(keys.result);
          for(const p of next?.photos||[]){
            if(stored.has(p.fileId))continue;
            if(!files.has(p.fileId))fail("An original photo is unavailable. The project was not changed.");
            originals.add(files.get(p.fileId),p.fileId);
            stored.add(p.fileId);
          }
          for(const k of keys.result)if(!used.has(k))originals.delete(k);
          if(next)states.put(next);
          else states.delete(key);
        }catch(err){error=err;tx.abort()}
      };
    });
  }

  // Only plain values enter a state record. The file identity survives undo/redo.
  function capture(){
    const files=new Map();
    const items=photos.map(({file,x,y,z,a,checked})=>{
      if(!fileIds.has(file))fileIds.set(file,uid());
      const fileId=fileIds.get(file);
      files.set(fileId,file);
      return {fileId,filename:file.name,x,y,z,a,checked};
    });
    return {state:{brandId:brand.path,index,photos:items},files};
  }
  function thumbnail(){
    const surface=document.createElement("canvas");
    surface.width=144;surface.height=180;
    render(surface.getContext("2d"),current(),current().small,brand);
    return surface.toDataURL("image/jpeg",.8);
  }

  // Compare only small metadata snapshots, ignoring grid and layout redraws.
  const signature=()=>photos.length?JSON.stringify(capture().state):"";
  window.draftPending=()=>revision!==saved||(!ready&&photos.length>0);
  window.trackDraft=()=>{
    if(!ready||busy)return;
    const value=signature();
    if(value===last)return;
    last=value;
    revision++;
    clearTimeout(timer);
    status(id("draftStatus"),"Saving draft…");
    timer=setTimeout(flush,2000);
  };
  function flush(){
    clearTimeout(timer);
    if(!ready||saved===revision)return writing;
    const version=revision;
    const {state,files}=capture();
    writing=writing.then(async()=>{
      if(saved>=version)return;
      try{
        await commit(draftKey,state.photos.length?{...state,key:draftKey}:null,files);
        saved=version;
        if(revision===version)status(id("draftStatus"),state.photos.length?"Draft saved":"");
      }catch(err){
        const msg="Draft not saved. "+explain(err);
        status(id("draftStatus"),msg,true);
        if(manager.open)status(id("projectStatus"),msg,true);
        else message(msg);
      }
    });
    return writing;
  }
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden&&revision!==saved)flush();
  });
  window.addEventListener("pagehide",()=>{if(revision!==saved)flush()});

  // Decode into a temporary list. A failed read must leave both editor and draft intact.
  async function openProject(row,notice){
    if(!row||!brandFor(row)||!row.photos[row.index])fail("This project cannot be opened. Your draft is unchanged.");
    if(row.key!==draftKey && photos.length &&
       !confirm("Replace the current editing session and its recovery draft? Save it as a named project first if you want to keep it."))return;
    await flush();
    const rebuilt=[],files=new Map();
    for(const item of row.photos){
      status(notice,"Opening photo "+(rebuilt.length+1)+" of "+row.photos.length+"…");
      const {fileId,filename,x,y,z,a,checked}=item;
      const stored=await read("files",fileId);
      if(!stored)fail("An original photo is missing. Your draft is unchanged.");
      const file=stored.name===filename?stored:new File([stored],filename,{type:stored.type});
      let photo;
      try{photo=await readPhoto(file)}
      catch{fail("Could not open "+filename+". Your draft is unchanged.")}
      fileIds.set(file,fileId);
      files.set(fileId,file);
      rebuilt.push({...photo,x,y,z,a,checked});
    }
    if(row.key!==draftKey){
      const {brandId,index,photos}=row;
      await commit(draftKey,{key:draftKey,brandId,index,photos},files);
    }
    photos=rebuilt;
    brand=brandFor(row);
    index=row.index;
    past.length=future.length=0;
    last=signature();
    saved=revision;
    ready=true;
    nameInput.value=row.name||"";
    status(id("draftStatus"),"Draft saved");
    refresh();
    if(manager.open)manager.close();
    if(recovery.open)recovery.close();
    id("list").querySelector(".active")?.scrollIntoView({block:"nearest",inline:"nearest"});
  }

  const keyFor=name=>"project:"+name.trim().toLowerCase();
  const photoName=row=>label(brandFor(row));
  function renderList(){
    const list=id("projectList"),query=search.value.trim().toLowerCase();
    list.replaceChildren();
    for(const row of library){
      if(!(row.name+" "+photoName(row)).toLowerCase().includes(query))continue;
      const item=document.createElement("div");
      item.className="projectItem";
      item.innerHTML='<img alt=""><div><strong></strong><small></small><small></small><div class="projectActions"></div></div>';
      item.querySelector("img").src=row.thumb;
      item.querySelector("strong").textContent=row.name;
      const [details,date]=item.querySelectorAll("small");
      details.textContent=photoName(row)+" · "+count(row.photos.length);
      date.textContent="Modified "+new Date(row.modified).toLocaleString();
      for(const action of ["Open","Rename","Duplicate","Delete"]){
        const btn=document.createElement("button");
        btn.textContent=action;
        btn.onclick=()=>run(manager,()=>manage(action,row));
        item.querySelector(".projectActions").append(btn);
      }
      list.append(item);
    }
    if(!list.children.length)list.textContent=query?"No matching projects.":"No saved projects yet.";
  }
  async function updateList(){
    library=(await read("states")).filter(r=>r.key!==draftKey).sort((a,b)=>b.modified-a.modified);
    renderList();
    const usage=id("storageUsage");
    try{
      const {usage:used,quota}=await navigator.storage.estimate();
      const size=n=>n>=1073741824?(n/1073741824).toFixed(1)+" GB":(n/1048576).toFixed(2)+" MB";
      usage.textContent="Browser storage used · "+size(used)+" of "+size(quota);
    }catch{usage.textContent="Browser storage estimate unavailable";}
  }

  async function saveNamed(){
    const name=nameInput.value.trim();
    if(!name)fail("Enter a project name.");
    if(!photos.length)fail("Add photos before saving.");
    const key=keyFor(name),old=await read("states",key);
    if(old&&!confirm('Overwrite “'+old.name+'” with the current photos and adjustments?'))return;
    const {state,files}=capture();
    await commit(key,{...state,name,key,version:uid(),modified:Date.now(),thumb:thumbnail()},files,old?.version);
    search.value="";
    await updateList();
    status(id("projectStatus"),"Project saved.");
  }
  async function manage(action,row){
    if(action==="Open")return openProject(await read("states",row.key),id("projectStatus"));
    if(action==="Delete"){
      if(!confirm('Delete “'+row.name+'”? This cannot be undone.'))return;
      await commit(row.key,null,undefined,row.version);
      if(keyFor(nameInput.value)===row.key)nameInput.value="";
    }else{
      let name=row.name;
      if(action==="Rename"){
        const response=prompt("New project name",name);
        if(response===null)return;
        name=response.trim();
        if(!name||name.length>100)fail("Use a project name between 1 and 100 characters.");
      }else{
        let n=1;
        do{
          const suffix=n===1?" copy":" copy "+n;
          name=row.name.slice(0,100-suffix.length)+suffix;
          n++;
        }while(library.some(item=>item.key===keyFor(name)));
      }
      const key=keyFor(name);
      if(key!==row.key&&library.some(item=>item.key===key))fail("That name is already in use. Choose a different name.");
      const next={...row,name,key,modified:Date.now(),version:uid()};
      if(action==="Rename"){
        await commit(row.key,next,undefined,row.version);
        if(keyFor(nameInput.value)===row.key)nameInput.value=name;
      }else await commit(key,next);
      search.value="";
    }
    await updateList();
  }
  async function run(dialog,operation){
    if(working)return;
    working=true;
    const notice=id(dialog===manager?"projectStatus":"recoveryStatus");
    status(notice,"");
    dialog.inert=true;
    try{
      if(!db)fail("Local storage is unavailable. Enable IndexedDB in this browser and reload.");
      await operation();
    }catch(err){status(notice,explain(err),true)}
    finally{dialog.inert=false;working=false}
  }
  manager.oncancel=e=>{if(working)e.preventDefault()};
  id("closeProjects").onclick=()=>manager.close();
  id("manageProjects").onclick=()=>{
    search.value="";
    id("projectCount").textContent=count(photos.length)+" included";
    id("saveProject").disabled=!photos.length;
    manager.showModal();
    run(manager,async()=>{await flush();await updateList()}).then(()=>nameInput.focus());
  };
  id("projectForm").onsubmit=e=>{e.preventDefault();run(manager,saveNamed)};
  search.oninput=renderList;

  recovery.oncancel=e=>{
    if(working){e.preventDefault();return}
    // Escape dismisses the prompt without deleting the previous session.
    status(id("draftStatus"),"Previous draft kept. Editing will replace it.");
    ready=true;
  };
  id("resumeDraft").onclick=()=>run(recovery,async()=>{
    await openProject(await read("states",draftKey),id("recoveryStatus"));
  });
  id("discardDraft").onclick=()=>run(recovery,async()=>{
    await commit(draftKey,null);
    ready=true;
    recovery.close();
  });

  async function init(){
    const editor=document.querySelectorAll("header,main,aside");
    editor.forEach(el=>el.inert=true);
    try{
      db=await connect();
      const draft=await read("states",draftKey);
      if(draft?.photos.length)recovery.showModal();
      else ready=true;
    }catch(err){
      status(id("draftStatus"),explain(err),true);
      message("Local project storage unavailable. Editing and export still work.");
    }finally{editor.forEach(el=>el.inert=false)}
  }
  init();
})();

