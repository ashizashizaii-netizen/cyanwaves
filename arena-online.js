(()=>{"use strict";
window.ArenaOnline={create(matchId,readInput,onState,onStatus,onExit){
 const token=sessionStorage.getItem("dream.arena.lobby.token");
 let active=false,timer=null,seq=-1,hasState=false,ended=false,request=null,leaving=false,failures=0;
 async function post(path,body,signal){const res=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body),signal});const data=await res.json();if(!res.ok){const err=Error(data.error||"Connection error");err.status=res.status;throw err;}return data;}
 async function tick(){
  if(!active)return;request=new AbortController();const timeout=setTimeout(()=>request?.abort(),4500);
  try{
   const input=hasState&&!ended?{...readInput(),seq:++seq}:null;
   const data=await post("/api/arena/combat",{matchId,op:input?"input":"state",input},request.signal);
   if(!active)return;
   const me=data.combat.players.find(p=>p.id===data.selfId);
   if(!me)throw Error("Match identity unavailable");
   seq=Math.max(seq,me.seq);hasState=true;ended=!!data.combat.winner||me.hp<=0;failures=0;onState(data);
   if(data.combat.winner){active=false;return;}
  }catch(e){if(!active)return;failures++;if([401,403,404,410].includes(e.status)){active=false;onStatus(e.message+" · Leave to return");return;}if(e.status===409){hasState=false;}onStatus("Reconnecting…");}
  finally{clearTimeout(timeout);request=null;if(active)timer=setTimeout(tick,failures?Math.min(2000,250*failures):100);}
 }
 return {start(){if(!/^[a-f0-9-]{36}$/i.test(matchId||"")||!/^[a-f0-9]{64}$/.test(token||"")){onStatus("Invalid match session · Leave to return");return;}active=true;tick();},async leave(){if(leaving)return;leaving=true;active=false;clearTimeout(timer);request?.abort();try{await post("/api/arena/lobby",{op:"leave"},AbortSignal.timeout(3500));onExit();}catch(e){leaving=false;onStatus("Could not leave · Retry");}}};
}};
})();
