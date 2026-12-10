const catalog=Object.freeze([
 {id:"badge-founder",category:"badge",name:"Dream Badge",price:120,mark:"✦",available:true},
 {id:"banner-midnight",category:"banner",name:"Midnight Banner",price:300,mark:"◆",available:true},
 {id:"pose-victory",category:"emote",name:"Victory Pose",price:300,mark:"★",available:false,preview:"victory"},
 {id:"emote-wave",category:"emote",name:"Wave",price:300,mark:"✋",available:false,preview:"wave"},
 {id:"emote-dance",category:"emote",name:"Dance",price:300,mark:"♫",available:false,preview:"dance"},
 {id:"emote-standing-talk",category:"emote",name:"Standing Talk",price:300,mark:"…",available:false,preview:"talk"},
 {id:"outfit-street",category:"outfit",name:"Street Outfit",price:600,mark:"▣",available:false},
 {id:"outfit-ranger-male",category:"outfit",name:"Ranger · Male",price:0,mark:"▣",available:true,preview:"Idle_Loop",model:"/assets/quaternius-ranger-male-v1.glb"},
 {id:"outfit-ranger-female",category:"outfit",name:"Ranger · Female",price:0,mark:"▣",available:true,preview:"Idle_Loop",model:"/assets/quaternius-ranger-female-v1.glb"}
]);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export const walletStub=(env,accountId)=>env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-economy-v1:"+accountId));
export function economyStore(storage,data){
 if(!data||typeof data!=="object"||!["read","buy","equip","unequip","match-reward"].includes(data.op))return json({error:"Invalid operation"},400);
 const sql=storage.sql;
 return storage.transactionSync(()=>{
  sql.exec("CREATE TABLE IF NOT EXISTS economy_state (id INTEGER PRIMARY KEY, coins INTEGER NOT NULL CHECK(coins>=0), owned TEXT NOT NULL, equipped TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS economy_rewards (match_id TEXT PRIMARY KEY, coins INTEGER NOT NULL)");
  sql.exec("INSERT OR IGNORE INTO economy_state(id,coins,owned,equipped) VALUES(1,0,'[]','{}')");
  const row=sql.exec("SELECT coins,owned,equipped FROM economy_state WHERE id=1").one();
  let coins=row.coins,owned=JSON.parse(row.owned),equipped=JSON.parse(row.equipped);
  // Give new and previously unequipped accounts a playable default without overriding an existing choice.
  const defaultRanger="outfit-ranger-male";
  const validRangers=new Set(["outfit-ranger-male","outfit-ranger-female"]);
  let initialized=false;
  if(!validRangers.has(equipped.outfit)){
   equipped.outfit=defaultRanger;
   initialized=true;
  }
  if(!owned.includes(defaultRanger)){
   owned.push(defaultRanger);
   initialized=true;
  }
  const item=catalog.find(i=>i.id===data.itemId);
  if(data.op==="buy"){
   if(!item||!item.available)return json({error:"Item not available"},400);
   if(!owned.includes(item.id)){
    if(coins<item.price)return json({error:"Not enough Coins"},409);
    coins-=item.price;owned.push(item.id);
   }
  }else if(data.op==="equip"){
   if(!item||!item.available||(!owned.includes(item.id)&&item.price!==0))return json({error:"Item not owned or unavailable"},409);
   if(!owned.includes(item.id))owned.push(item.id);
   equipped[item.category]=item.id;
  }else if(data.op==="unequip"){
   if(!item||!owned.includes(item.id))return json({error:"Item not owned"},409);
   if(item.category==="outfit")return json({error:"Equip another character instead of leaving the character slot empty"},409);
   if(equipped[item.category]===item.id)delete equipped[item.category];
  }else if(data.op==="match-reward"){
   if(!uuid.test(data.matchId||"")||!["win","loss"].includes(data.outcome))return json({error:"Invalid match reward"},400);
   if(!sql.exec("SELECT 1 FROM economy_rewards WHERE match_id=?",data.matchId).toArray().length){
    const amount=data.outcome==="win"?30:10;
    sql.exec("INSERT INTO economy_rewards(match_id,coins) VALUES(?,?)",data.matchId,amount);
    coins+=amount;
   }
  }
  if(data.op!=="read"||initialized)sql.exec("UPDATE economy_state SET coins=?,owned=?,equipped=? WHERE id=1",coins,JSON.stringify(owned),JSON.stringify(equipped));
  return json({coins,owned,equipped,catalog});
 });
}
export async function economyApi(request,env,identity){
 if(!env.LEADERBOARD)return json({error:"Wallet unavailable"},503);
 const method=request.method;
 if(!["GET","POST"].includes(method))return json({error:"Method not allowed"},405);
 if(method==="POST"&&request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Cross-origin request rejected"},403);
 let data={op:"read"};
 if(method==="POST"){
  if(!(request.headers.get("Content-Type")||"").includes("application/json"))return json({error:"JSON required"},415);
  const raw=await request.text();if(raw.length>512)return json({error:"Request too large"},413);
  try{data=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
  if(!data||!["buy","equip","unequip"].includes(data.op)||typeof data.itemId!=="string")return json({error:"Invalid operation"},400);
 }
 try{
  const player=await identity();
  if(!player||!/^[a-f0-9]{24}$/.test(player.accountId))return json({error:"Sign in with Google to use Coins and Store"},401);
  return await walletStub(env,player.accountId).fetch("https://internal/internal/economy",{method:"POST",body:JSON.stringify({op:data.op,itemId:data.itemId})});
 }catch(e){console.error("Economy:",e?.message);return json({error:"Wallet unavailable"},503);}
}

