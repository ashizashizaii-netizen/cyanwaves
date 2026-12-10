// Server-authoritative arena combat and vertical movement. Speeds match the existing animation clips.
import { arenaLayoutVersion, arenaObstacles, arenaPositionClear, fighterRadius, nearestClearArenaPosition, spawnSlots } from '../arena-layout.js';

export function createCombat(players, now) {
 const slots={Blue:0,Red:0};
 return {time:now,startedAt:now,winner:null,arenaLayoutVersion,players:players.map(p=>{
 const {x,z,yaw}=spawnSlots[p.team][slots[p.team]++];
 return {id:p.id,team:p.team,bot:!!p.bot,outfit:p.bot?null:p.outfit||null,x,z,hp:100,y:1,vy:0,motion:'ground',motionTime:0,crouch:false,shots:0,weapon:"rifle",ammo:{rifle:24,shotgun:5,sniper:4},nextFire:now,reloadUntil:0,reloadWeapon:null,input:{seq:-1,x:0,z:0,yaw,sprint:false,ads:false,pitch:0,crouch:false,fire:false,reload:false,at:now}};
 })};
}

export function combatInput(state,id,input,now) {
 const p=state.players.find(p=>p.id===id&&!p.bot);
 if(!p||p.hp<=0||state.winner||!input||!Number.isSafeInteger(input.seq)||input.seq<=p.input.seq||!Number.isFinite(input.x)||!Number.isFinite(input.z)||!Number.isFinite(input.yaw))return false;
 if(input.weapon!==undefined&&!["rifle","shotgun","sniper"].includes(input.weapon))return false;
 const x=Math.max(-1,Math.min(1,input.x)),z=Math.max(-1,Math.min(1,input.z)),n=Math.max(1,Math.hypot(x,z));
 if(input.weapon&&p.weapon!==input.weapon){p.weapon=input.weapon;p.reloadUntil=0;p.reloadWeapon=null;p.nextFire=Math.max(p.nextFire,now+220);}
 if(input.jump===true&&(p.motion||'ground')==='ground'){p.motion='prepare';p.motionTime=0;p.crouch=false;}
 p.input={seq:input.seq,x:x/n,z:z/n,yaw:Math.atan2(Math.sin(input.yaw),Math.cos(input.yaw)),sprint:input.sprint===true,ads:input.ads===true,pitch:Number.isFinite(input.pitch)?Math.max(-.6,Math.min(.6,input.pitch)):0,crouch:input.crouch===true,fire:input.fire===true,reload:input.reload===true,at:now};
 return true;
}

export function advanceCombat(state,now) {
 const specs={rifle:{cap:24,damage:23,range:46,cool:190,reload:1650},shotgun:{cap:5,damage:72,range:16,cool:820,reload:2100},sniper:{cap:4,damage:85,range:80,cool:1350,reload:2600}};
 const clear=arenaPositionClear;
 const rayBox=(x,z,dx,dz,a,b,h)=>{let lo=0,hi=Infinity;for(const [v,d,c] of [[x,dx,a],[z,dz,b]]){if(Math.abs(d)<1e-9){if(Math.abs(v-c)>h)return Infinity;continue;}let l=(c-h-v)/d,r=(c+h-v)/d;if(l>r)[l,r]=[r,l];lo=Math.max(lo,l);hi=Math.min(hi,r);if(hi<lo)return Infinity;}return lo;};
 if(!Number.isFinite(now)||now<=state.time||state.winner)return;
 if(state.arenaLayoutVersion!==arenaLayoutVersion){
  let needsRelocation=false;
  for(const p of state.players){
   if(p.hp<=0||clear(p.x,p.z))continue;
   const safe=nearestClearArenaPosition(p.x,p.z,(x,z)=>!state.players.some(q=>
    q!==p&&q.hp>0&&Math.hypot(x-q.x,z-q.z)<2*fighterRadius));
   if(safe)[p.x,p.z]=safe;
   else needsRelocation=true;
  }
  if(!needsRelocation)state.arenaLayoutVersion=arenaLayoutVersion;
 }
 if(now-state.time>500)state.time=now-500;
 while(state.time<now&&!state.winner){
  const dt=Math.min(50,now-state.time);state.time+=dt;const t=state.time;
  for(const p of state.players){
   if(p.hp<=0)continue;
   if(p.bot){
    const enemies=state.players.filter(q=>q.team!==p.team&&q.hp>0).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z));
    const target=enemies[0];
    if(target){
     const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
     const visible=!arenaObstacles.some(({x,z,half})=>rayBox(p.x,p.z,Math.sin(yaw),Math.cos(yaw),x,z,half)<d);
     let mx=0,mz=0;
     if(d>8||!visible){
      const offsets=[0,.65,-.65,1.3,-1.3,Math.PI/2,-Math.PI/2,Math.PI];
      for(const angle of offsets){const vx=Math.sin(yaw+angle),vz=Math.cos(yaw+angle);
       if(clear(p.x+vx*.7,p.z+vz*.7)&&!state.players.some(q=>q!==p&&q.hp>0&&Math.hypot(p.x+vx*.7-q.x,p.z+vz*.7-q.z)<.9)){mx=vx;mz=vz;break;}
      }
     }
     p.input={...p.input,x:mx,z:mz,yaw,sprint:d>12,fire:visible&&d<22,reload:p.ammo[p.weapon]===0,at:t};
    }else p.input={...p.input,x:0,z:0,fire:false,reload:false,at:t};
   }
   const i=p.input,active=t-i.at<=300,seconds=dt/1000;
   p.y??=1;p.vy??=0;p.motion??='ground';p.motionTime??=0;p.motionTime+=seconds;
   if(p.motion==='prepare'&&p.motionTime>=.13){p.motion='air';p.motionTime=0;p.vy=5.3;}
   if(p.motion==='air'){p.y+=p.vy*seconds-8*seconds*seconds;p.vy-=16*seconds;if(p.y<=1){p.y=1;p.vy=0;p.motion='land';p.motionTime=0;}}
   if(p.motion==='land'&&p.motionTime>=.20){p.motion='ground';p.motionTime=0;}
   p.crouch=p.motion==='ground'&&active&&i.crouch===true;
   if(active){const speed=(p.crouch?.85:i.ads?.95:i.sprint?2.93554:1.20792)*(p.motion==='prepare'?.62:p.motion==='land'?.8:1),dx=i.x*speed*dt/1000,dz=i.z*speed*dt/1000;
    const free=(x,z)=>clear(x,z)&&!state.players.some(q=>q!==p&&q.hp>0&&Math.hypot(x-q.x,z-q.z)<.9);
    if(free(p.x+dx,p.z))p.x+=dx;if(free(p.x,p.z+dz))p.z+=dz;}
   if(p.reloadUntil&&t>=p.reloadUntil){p.ammo[p.reloadWeapon]=specs[p.reloadWeapon].cap;p.reloadUntil=0;p.reloadWeapon=null;}
  }
  const hits=[];
  for(const p of state.players){
   if(p.hp<=0||t-p.input.at>300)continue;
   const i=p.input,w=specs[p.weapon];
   if(!p.reloadUntil&&(i.reload||(i.fire&&p.ammo[p.weapon]===0))&&p.ammo[p.weapon]<w.cap){p.reloadUntil=t+w.reload;p.reloadWeapon=p.weapon;}
   if(!i.fire||p.reloadUntil||t<p.nextFire||p.ammo[p.weapon]<=0)continue;
   p.ammo[p.weapon]--;p.shots++;p.nextFire=t+(p.bot?Math.max(950,w.cool):w.cool);
   const aim=i.yaw+(p.bot?Math.sin(p.shots*2.4+p.x)*.10:0);const dx=Math.sin(aim),dz=Math.cos(aim);
   const originY=(p.y??1)+(p.crouch?.11:.34),slope=p.bot?0:-Math.tan(i.pitch||0);
   const verticalInterval=(bottom,top)=>{if(Math.abs(slope)<1e-8)return originY>=bottom&&originY<=top?[0,Infinity]:[Infinity,-Infinity];const a=(bottom-originY)/slope,b=(top-originY)/slope;return [Math.max(0,Math.min(a,b)),Math.max(a,b)];};
   let distance=w.range*Math.cos(i.pitch||0),target=null;
   for(const {x:a,z:b,half:h,height} of arenaObstacles){const entry=rayBox(p.x,p.z,dx,dz,a,b,h),[lo,hi]=verticalInterval(0,height);if(!Number.isFinite(entry))continue;const exit=Math.min(Math.abs(dx)>1e-8?((dx>0?a+h:a-h)-p.x)/dx:Infinity,Math.abs(dz)>1e-8?((dz>0?b+h:b-h)-p.z)/dz:Infinity);const hit=Math.max(entry,lo);if(hit<=Math.min(exit,hi))distance=Math.min(distance,hit);}
   for(const q of state.players){if(q===p||q.hp<=0)continue;const x=q.x-p.x,z=q.z-p.z,along=x*dx+z*dz,perp=x*x+z*z-along*along;if(along<=0||perp>.45*.45)continue;const radius=Math.sqrt(Math.max(0,.45*.45-perp)),[lo,hi]=verticalInterval((q.y??1)-1,(q.y??1)+(q.crouch?.30:.95));const entry=Math.max(0,along-radius,lo);if(entry<=Math.min(along+radius,hi)&&entry<distance){distance=entry;target=q;}}
   if(target&&target.team!==p.team)hits.push([target,p.weapon==="shotgun"?Math.round(w.damage*Math.max(.25,1-distance/w.range*.65)):w.damage]);
  }
  for(const [p,d] of hits)p.hp=Math.max(0,p.hp-d);
  const blue=state.players.some(p=>p.team==="Blue"&&p.hp>0),red=state.players.some(p=>p.team==="Red"&&p.hp>0);
  if(!blue||!red)state.winner=blue?"Blue":red?"Red":"Draw";
 }
}

export function combatSnapshot(state) {
 return {time:state.time,winner:state.winner,round:state.round||1,scores:state.scores||{Blue:0,Red:0},roundWinner:state.roundWinner||null,roundEndsAt:state.roundEndsAt||null,nextRoundAt:state.nextRoundAt||null,roundFinishedAt:state.roundFinishedAt||null,players:state.players.map(p=>({id:p.id,team:p.team,bot:p.bot,outfit:p.outfit||null,x:p.x,z:p.z,y:p.y??1,vy:p.vy??0,motion:p.motion||'ground',motionTime:p.motionTime||0,crouch:!!p.crouch,ads:!!p.input.ads,pitch:p.input.pitch||0,hp:p.hp,shots:p.shots,yaw:p.input.yaw,weapon:p.weapon,ammo:p.ammo[p.weapon],reloadUntil:p.reloadUntil,seq:p.input.seq,forfeited:!!p.forfeited}))};
}

export const RECONNECT_GRACE_MS=30000;
// Heartbeats are server timestamps; a reconnect never resets HP, ammo or position.
export function expireDisconnected(state,last,firstReady,now,leavingId=null){
 if(state.winner||(!firstReady&&!leavingId))return;
 for(const p of state.players){
  if(p.bot||p.hp<=0)continue;
  if(p.id===leavingId||now-(last[p.id]??firstReady??now)>=RECONNECT_GRACE_MS){
   p.hp=0;p.forfeited=true;
   p.input={...p.input,x:0,z:0,fire:false,reload:false,sprint:false};
  }
 }
 const blue=state.players.some(p=>p.team==="Blue"&&p.hp>0);
 const red=state.players.some(p=>p.team==="Red"&&p.hp>0);
 if(!blue||!red)state.winner=blue?"Blue":red?"Red":"Draw";
}

export const ROUND_MS=90000, ROUND_BREAK_MS=5000, WINS_REQUIRED=8;
// Keep match scores and forfeits across respawns; state.winner means final match winner.
export function initRounds(state,startAt){
 state.round=1;state.scores={Blue:0,Red:0};state.roundWinner=null;
 state.roundEndsAt=startAt+ROUND_MS;state.nextRoundAt=null;state.roundFinishedAt=null;
 return state;
}
export function finishRound(state,winner,now){
 if(state.roundWinner||state.winner)return;
 state.roundWinner=winner;state.roundFinishedAt=now;
 if(winner!=="Draw")state.scores[winner]++;
 const blue=state.players.some(p=>p.team==="Blue"&&!p.forfeited);
 const red=state.players.some(p=>p.team==="Red"&&!p.forfeited);
 if(!blue||!red){state.winner=blue?"Blue":red?"Red":"Draw";return;}
 if(state.scores.Blue>=WINS_REQUIRED||state.scores.Red>=WINS_REQUIRED){state.winner=winner;return;}
 state.nextRoundAt=now+ROUND_BREAK_MS;
}
export function advanceMatch(state,roster,now){
 if(!state.round||state.winner)return;
 if(state.roundWinner){
  if(now<state.nextRoundAt)return;
  const previous=state.players, next=createCombat(roster,now);
  for(const p of next.players){const old=previous.find(q=>q.id===p.id);if(old){p.input.seq=old.input.seq;p.weapon=old.weapon;if(old.forfeited){p.hp=0;p.forfeited=true;}}}
  state.players=next.players;state.arenaLayoutVersion=next.arenaLayoutVersion;state.time=now;state.round++;state.roundWinner=null;
  state.roundFinishedAt=null;state.nextRoundAt=null;state.roundEndsAt=now+ROUND_MS;
  return;
 }
 advanceCombat(state,Math.min(now,state.roundEndsAt));
 if(state.winner){const w=state.winner;state.winner=null;finishRound(state,w,now);return;}
 if(now>=state.roundEndsAt){
  const count=t=>state.players.filter(p=>p.team===t&&p.hp>0).length;
  const hp=t=>state.players.filter(p=>p.team===t).reduce((a,p)=>a+p.hp,0);
  const delta=count("Blue")-count("Red")||hp("Blue")-hp("Red");
  finishRound(state,delta>0?"Blue":delta<0?"Red":"Draw",now);
 }
}
export function expireMatchPlayers(state,last,firstReady,now,leavingId=null){
 if(state.winner)return;
 // Dead but disconnected fighters must also forfeit future rounds.
 for(const p of state.players){
  if(p.bot||p.forfeited)continue;
  if(p.id===leavingId||(firstReady!=null&&now-(last[p.id]??firstReady)>=RECONNECT_GRACE_MS)){
   p.hp=0;p.forfeited=true;p.input={...p.input,x:0,z:0,fire:false,reload:false,sprint:false};
  }
 }
 const eligible=t=>state.players.some(p=>p.team===t&&!p.forfeited);
 if(!eligible("Blue")||!eligible("Red")){state.winner=eligible("Blue")?"Blue":eligible("Red")?"Red":"Draw";state.roundFinishedAt??=now;return;}
 if(state.round&&!state.roundWinner){
  const alive=t=>state.players.some(p=>p.team===t&&p.hp>0);
  if(!alive("Blue")||!alive("Red"))finishRound(state,alive("Blue")?"Blue":alive("Red")?"Red":"Draw",now);
 }
}
