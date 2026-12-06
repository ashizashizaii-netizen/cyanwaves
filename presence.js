/* Dream Games — anonymous active browsers counted over a 2-minute window. */
(()=>{
 const KEY="dreamGamesPresenceVisitorV1";
 let id;
 try{
  id=localStorage.getItem(KEY);
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id||"")){
   id=crypto.randomUUID();
   localStorage.setItem(KEY,id);
  }
 }catch(e){id=crypto.randomUUID()}
 const countEl=document.getElementById("onlineCount");
 const infoEl=document.getElementById("onlineInfo");
 const totalEl=document.getElementById("totalVisitors");
 const totalInfoEl=document.getElementById("totalInfo");
 let sending=false,lastBeat=0,lastFetch=0;
 function render(data){
  const nf=new Intl.NumberFormat("en-IN");
  if(countEl&&Number.isSafeInteger(data?.online)&&data.online>=0){
   countEl.textContent=nf.format(data.online);
   if(infoEl)infoEl.textContent="Active · last 2 min";
  }
  if(totalEl&&Number.isSafeInteger(data?.totalVisitors)&&data.totalVisitors>=0){
   totalEl.textContent=nf.format(data.totalVisitors);
   if(totalInfoEl)totalInfoEl.textContent="Unique browsers · since enabled";
  }
 }
 async function refreshCount(){
  if((!countEl&&!totalEl)||document.hidden)return;
  lastFetch=Date.now();
  try{
   const res=await fetch("/api/presence",{cache:"no-store"});
   if(!res.ok)throw Error("Status unavailable");
   render(await res.json());
  }catch(e){
   if(countEl&&countEl.textContent==="—"&&infoEl)infoEl.textContent="Status unavailable";
   if(totalEl&&totalEl.textContent==="—"&&totalInfoEl)totalInfoEl.textContent="Status unavailable";
  }
 }
 async function heartbeat(force=false){
  if(document.hidden||sending)return;
  const now=Date.now();
  if(!force&&now-lastBeat<35000){
   if((countEl||totalEl)&&now-lastFetch>25000)void refreshCount();
   return;
  }
  sending=true;lastBeat=now;
  try{
   const res=await fetch("/api/presence",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id}),cache:"no-store",keepalive:true});
   if(!res.ok)throw Error("Presence unavailable");
   render(await res.json());lastFetch=Date.now();
  }catch(e){if((countEl||totalEl)&&now-lastFetch>25000)void refreshCount()}
  finally{sending=false}
 }
 if(document.visibilityState==="visible")void heartbeat(true);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)void heartbeat()});
 window.addEventListener("online",()=>void heartbeat());
 window.addEventListener("pageshow",()=>void heartbeat());
 setInterval(()=>{if(!document.hidden)void heartbeat()},45000);
})();
