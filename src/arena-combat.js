import { DurableObject } from "cloudflare:workers";
import { walletStub } from "./economy.js";
import { createCombat, combatInput, combatSnapshot, initRounds, advanceMatch, expireMatchPlayers, RECONNECT_GRACE_MS } from "./arena-combat-state.js";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const token=/^[a-f0-9]{64}$/;
export async function arenaCombat(request,env){
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Cross-origin request rejected"},403);
 const auth=request.headers.get("Authorization")||"";
 if(!/^Bearer [a-f0-9]{64}$/.test(auth))return json({error:"Invalid session"},401);
 if(!(request.headers.get("Content-Type")||"").includes("application/json"))return json({error:"JSON required"},415);
 const raw=await request.text();if(raw.length>1024)return json({error:"Request too large"},413);
 let body;try{body=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 if(!body||!uuid.test(body.matchId||"")||!["state","input","leave"].includes(body.op))return json({error:"Invalid combat request"},400);
 if(!env.ARENA_COMBAT)return json({error:"Combat unavailable"},503);
 return env.ARENA_COMBAT.get(env.ARENA_COMBAT.idFromName(body.matchId)).fetch("https://internal/"+body.op,{method:"POST",headers:{"Authorization":auth,"Content-Type":"application/json"},body:JSON.stringify({input:body.input})});
}
export class ArenaCombat extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.env=env;this.storage=ctx.storage;this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS combat (id INTEGER PRIMARY KEY,data TEXT NOT NULL)");}
 async fetch(request){
  const op=new URL(request.url).pathname,now=Date.now();
  let body;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
  if(!body||typeof body!=="object")return json({error:"Invalid request"},400);
  try{let reward=null;const response=this.storage.transactionSync(()=>{
   const row=this.sql.exec("SELECT data FROM combat WHERE id=1").toArray()[0];
   let record=row?JSON.parse(row.data):null;
   const save=()=>this.sql.exec("INSERT INTO combat(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",JSON.stringify(record));
   if(op==="/init"){
    const roster=body.roster;
    if(!Array.isArray(roster)||![2,4].includes(roster.length)||roster.some(p=>!p||!uuid.test(p.id)||(p.bot? p.actor!=null : !token.test(p.actor))||!["Blue","Red"].includes(p.team))||new Set(roster.filter(p=>!p.bot).map(p=>p.actor)).size!==roster.filter(p=>!p.bot).length||!roster.some(p=>!p.bot)||new Set(roster.map(p=>p.id)).size!==roster.length||roster.filter(p=>p.team==="Blue").length!==roster.length/2)return json({error:"Invalid roster"},400);
    if(record){const same=roster.length===record.roster.length&&roster.every(p=>record.roster.some(q=>p.actor===q.actor&&p.id===q.id&&p.team===q.team&&!!p.bot===!!q.bot));return json({ok:same},same?200:409);}
    record={roster,matchId:uuid.test(body.matchId||"")?body.matchId:null,created:now,state:createCombat(roster,now),last:{},ready:{},startAt:null};save();return json({ok:true});
   }
   const actor=(request.headers.get("Authorization")||"").slice(7);
   if(!token.test(actor))return json({error:"Invalid session"},401);
   if(!record)return json({error:"Match not initialized"},404);
   const player=record.roster.find(p=>!p.bot&&p.actor===actor);
   if(!player)return json({error:"Not a match member"},403);
   if(now-Math.max(record.created,...Object.values(record.last||{}))>600000)return json({error:"Match expired"},410);
   if(op!=="/state"&&op!=="/input"&&op!=="/leave")return json({error:"Unknown operation"},404);
   if(op!=="/leave"&&now-(record.last[player.id]||0)<35)return json({error:"Too many requests"},429);
   record.ready ||= {};
   record.firstReady ??= Object.values(record.last).length?Math.min(...Object.values(record.last)):now;
   if(record.startAt&&!record.state.round&&!record.state.winner)initRounds(record.state,Math.max(record.startAt,now));
   if(record.startAt&&now>=record.startAt)advanceMatch(record.state,record.roster,now);
   expireMatchPlayers(record.state,record.last,record.firstReady,now,op==="/leave"?player.id:null);
   record.last[player.id]=now;
   if(op!=="/leave")record.ready[player.id]=true;
   if(!record.startAt&&!record.state.winner&&record.roster.every(p=>p.bot||record.ready[p.id]||record.state.players.find(q=>q.id===p.id).forfeited)){
    record.startAt=now+2000;
    const forfeited=record.state.players.filter(p=>p.forfeited).map(p=>p.id);
    record.state=initRounds(createCombat(record.roster,record.startAt),record.startAt);
    for(const p of record.state.players)if(forfeited.includes(p.id)){p.hp=0;p.forfeited=true;}
   }
   const own=record.state.players.find(p=>p.id===player.id);
   if(record.startAt&&now>=record.startAt&&op==="/input"&&own.hp>0&&!record.state.winner&&!record.state.roundWinner&&!combatInput(record.state,player.id,body.input,now)){save();return json({error:"Invalid or stale input"},409);}
   if(!record.rewardSettled&&record.matchId&&["Blue","Red"].includes(record.state.winner)&&record.state.scores?.[record.state.winner]>=8&&record.roster.every(p=>!p.bot&&/^[a-f0-9]{24}$/.test(p.accountId||""))&&new Set(record.roster.map(p=>p.accountId)).size===record.roster.length&&!record.state.players.some(p=>p.forfeited))reward={matchId:record.matchId,winner:record.state.winner,roster:record.roster};
   save();return json({selfId:player.id,serverTime:now,startAt:record.startAt,readyCount:record.roster.filter(p=>p.bot||record.ready[p.id]).length,reconnectGraceMs:RECONNECT_GRACE_MS,combat:combatSnapshot(record.state)});
  });
  if(reward&&this.env.LEADERBOARD){
   const settled=await Promise.allSettled(reward.roster.map(p=>walletStub(this.env,p.accountId).fetch("https://internal/internal/economy",{method:"POST",body:JSON.stringify({op:"match-reward",matchId:reward.matchId,outcome:p.team===reward.winner?"win":"loss"})})));
   if(settled.every(r=>r.status==="fulfilled"&&r.value.ok))this.storage.transactionSync(()=>{const latest=JSON.parse(this.sql.exec("SELECT data FROM combat WHERE id=1").one().data);latest.rewardSettled=true;this.sql.exec("UPDATE combat SET data=? WHERE id=1",JSON.stringify(latest));});
  }
  return response;
  }catch(e){console.error("Arena combat:",e?.message);return json({error:"Combat unavailable"},503);}
 }
}
