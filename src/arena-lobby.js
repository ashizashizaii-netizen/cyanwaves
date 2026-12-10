import { DurableObject } from "cloudflare:workers";
import { walletStub } from "./economy.js";
import { transition } from "./arena-lobby-state.js";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n%32]).join("");
export async function arenaLobby(request,env,playerIdentity){
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Cross-origin request rejected"},403);
 if(!/^Bearer [a-f0-9]{64}$/.test(request.headers.get("Authorization")||""))return json({error:"Invalid player session"},401);
 if(!(request.headers.get("Content-Type")||"").includes("application/json"))return json({error:"JSON required"},415);
 if(!env.ARENA_LOBBY)return json({error:"Lobby service unavailable"},503);
 const raw=await request.text();if(raw.length>1024)return json({error:"Request too large"},413);
 let input;
 try{input=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 if(!input||typeof input!=="object"||Array.isArray(input))return json({error:"Invalid request"},400);
 delete input.accountId;
 if(["random","host","join"].includes(input.op)){
  try{const identity=await playerIdentity();if(identity){input.name=identity.name;input.accountId=identity.accountId;}}
  catch{return json({error:"Account verification failed"},503);}
 }
 const body=JSON.stringify(input);
 return env.ARENA_LOBBY.get(env.ARENA_LOBBY.idFromName("arena-lobby-preview-v1")).fetch("https://internal/lobby",{method:"POST",headers:{"Authorization":request.headers.get("Authorization"),"Content-Type":"application/json"},body});
}
export class ArenaLobby extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.env=env;this.storage=ctx.storage;this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS lobby (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");}
 async fetch(request){
  const actor=(request.headers.get("Authorization")||"").slice(7);
  if(!/^[a-f0-9]{64}$/.test(actor))return json({error:"Invalid session"},401);
  let input;try{input=await request.json();}catch{return json({error:"Invalid JSON"},400);}
  if(!input||typeof input!=="object"||Array.isArray(input))return json({error:"Invalid request"},400);
  try{
   const result=this.storage.transactionSync(()=>{
    const stored=this.sql.exec("SELECT data FROM lobby WHERE id=1").toArray()[0];
    const state=stored?JSON.parse(stored.data):{rooms:{}};
    if(input.op==="combat-ticket"){
     const room=Object.values(state.rooms).find(r=>r.phase==="matched"&&r.players.some(p=>p.actor===actor&&!p.left));
     if(!room||Date.now()-room.matchedAt>600000||room.players.length!==room.capacity||!room.players.some(p=>!p.bot))return {status:409,body:{error:"Match is not ready."}};
     return {status:200,body:{matchId:room.id},roster:room.players.map(({id,actor,team,bot,accountId})=>({id,actor,team,bot,accountId:accountId||null}))};
    }
    const result=transition(state,actor,input,Date.now(),code,()=>crypto.randomUUID());
    this.sql.exec("INSERT INTO lobby(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",JSON.stringify(state));
    return result;
   });
   if(result.roster){
    if(!this.env.ARENA_COMBAT)return json({error:"Combat unavailable"},503);
    const stub=this.env.ARENA_COMBAT.get(this.env.ARENA_COMBAT.idFromName(result.body.matchId));
    await Promise.all(result.roster.map(async player=>{
    if(player.bot||!this.env.LEADERBOARD||!/^[a-f0-9]{24}$/.test(player.accountId||""))return;
    try{
     const response=await walletStub(this.env,player.accountId).fetch("https://internal/internal/economy",{
      method:"POST",body:JSON.stringify({op:"read"}),signal:AbortSignal.timeout(1800)
     });
     if(!response.ok)return;
     const {equipped}=await response.json();
     if(["outfit-ranger-male","outfit-ranger-female"].includes(equipped?.outfit))player.outfit=equipped.outfit;
    }catch{/* Cosmetic loading never blocks a match. */}
   }));
   const init=await stub.fetch("https://internal/init",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({roster:result.roster,matchId:result.body.matchId})});
    if(!init.ok)return json({error:"Combat initialization failed"},503);
   }
   return json(result.body,result.status);
  }catch(e){console.error("Arena lobby:",e?.message);return json({error:"Lobby unavailable. Try again."},503);}
 }
}
