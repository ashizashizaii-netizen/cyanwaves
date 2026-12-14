import { messagesStore } from "./messages.js";
import { miyuChat, miyuTts } from "./miyu.js";
import { economyApi, economyStore } from "./economy.js";
import { ArenaLobby, arenaLobby } from "./arena-lobby.js";
export { ArenaLobby };
import { ArenaCombat, arenaCombat } from "./arena-combat.js";
export { ArenaCombat };
import { DurableObject } from "cloudflare:workers";
const SCORE_BY_ANIMAL = [35, 70, 110, 160];
function boardJson(data, status=200) {
 return Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
function boardName(v){
 if(typeof v!=="string")return null;
 const n=v.normalize("NFC").replace(/\s+/gu," ").trim();
 return !n||[...n].length>30||/[<>\u0000-\u001f\u007f]/u.test(n)?null:n;
}
const validToken=t=>typeof t==="string"&&/^[0-9a-f-]{36}$/i.test(t);
export class LeaderboardStore extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);
  this.authStorage=ctx.storage;
  this.sql=ctx.storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS players (token TEXT PRIMARY KEY,name TEXT NOT NULL,points INTEGER NOT NULL DEFAULT 0,kills INTEGER NOT NULL DEFAULT 0,created_ms INTEGER NOT NULL,last_award_ms INTEGER NOT NULL DEFAULT 0)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS awarded_kills (token TEXT NOT NULL,event_id TEXT NOT NULL,animal INTEGER NOT NULL,PRIMARY KEY (token,event_id))");
  this.sql.exec("CREATE INDEX IF NOT EXISTS players_rank ON players(points DESC,kills DESC)");
  // Website-wide anonymous active-browser tracking; no names or IPs recorded.
  this.sql.exec("CREATE TABLE IF NOT EXISTS active_visitors (visitor_id TEXT PRIMARY KEY,last_seen_ms INTEGER NOT NULL)");
  // Permanent unique browser count begins when this feature is deployed.
  // A returning browser contributes only once; no IP addresses are stored.
  this.sql.exec("CREATE TABLE IF NOT EXISTS unique_visitors (visitor_id TEXT PRIMARY KEY,first_seen_ms INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS social_rank_links(public_id TEXT PRIMARY KEY,token TEXT NOT NULL UNIQUE)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS google_rank_players(token TEXT PRIMARY KEY)");
  this.lastPresenceCleanup=0;
 }
 async fetch(request){
  const path=new URL(request.url).pathname;
  try{
   if(path==="/message-center")return messagesStore(this.authStorage,await request.json());
   if(path==="/internal/economy"&&request.method==="POST")return economyStore(this.authStorage,await request.json());


   if(path==="/internal/social-ranking"){
    const data=await request.json(),id=data.publicId;
    if(!/^[a-f0-9]{24}$/.test(id||""))return boardJson({error:"Invalid public ID"},400);
    if(data.op==="link"){
      if(!validToken(data.token))return boardJson({error:"Invalid player session"},400);
      if(!this.sql.exec("SELECT 1 FROM players WHERE token=?",data.token).toArray().length)return boardJson({error:"Player not found"},404);
      const own=this.sql.exec("SELECT token FROM social_rank_links WHERE public_id=?",id).toArray()[0];
      const bound=this.sql.exec("SELECT public_id FROM social_rank_links WHERE token=?",data.token).toArray()[0];
      if((own&&own.token!==data.token)||(bound&&bound.public_id!==id))return boardJson({error:"Game score already linked to another profile or session"},409);
      this.sql.exec("INSERT OR IGNORE INTO social_rank_links(public_id,token) VALUES(?,?)",id,data.token);
    }else if(data.op==="rename"){
      const name=boardName(data.name);
      if(!name)return boardJson({error:"Invalid name"},400);
      this.authStorage.transactionSync(()=>{
        this.sql.exec("INSERT OR IGNORE INTO google_rank_players(token) SELECT token FROM social_rank_links WHERE public_id=?",id);
        this.sql.exec("UPDATE players SET name=? WHERE token=(SELECT token FROM social_rank_links WHERE public_id=?)",name,id);
      });
      return boardJson({ok:true});
    }else if(data.op!=="read")return boardJson({error:"Invalid operation"},400);
    const p=this.sql.exec("SELECT p.token,p.points,p.kills,p.created_ms FROM social_rank_links l JOIN players p ON p.token=l.token WHERE l.public_id=?",id).toArray()[0];
    if(!p)return boardJson({gameStats:{linked:false,points:null,kills:null,rank:null}});
    const rank=this.sql.exec("SELECT 1+COUNT(*) AS rank FROM players WHERE points>? OR (points=? AND kills>?) OR (points=? AND kills=? AND created_ms<?) OR (points=? AND kills=? AND created_ms=? AND token<?)",p.points,p.points,p.kills,p.points,p.kills,p.created_ms,p.points,p.kills,p.created_ms,p.token).one().rank;
    return boardJson({gameStats:{linked:true,points:p.points,kills:p.kills,rank:p.points?rank:null}});
   }
   if(path==="/public-chat"){
    const sql=this.sql,now=Date.now();
    sql.exec("CREATE TABLE IF NOT EXISTS chat_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,author TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,nonce TEXT NOT NULL,UNIQUE(author,nonce))");
    sql.exec("CREATE TABLE IF NOT EXISTS chat_rate(actor TEXT PRIMARY KEY,last INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS chat_reports(message_id INTEGER NOT NULL,reporter TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(message_id,reporter))");
    
    sql.exec("CREATE TABLE IF NOT EXISTS chat_profiles(actor TEXT PRIMARY KEY,public_id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,about TEXT NOT NULL DEFAULT '',photo TEXT NOT NULL DEFAULT '')");
    sql.exec("CREATE TABLE IF NOT EXISTS chat_reactions(actor TEXT NOT NULL,target TEXT NOT NULL,kind TEXT NOT NULL,PRIMARY KEY(actor,target,kind))");
    sql.exec("CREATE INDEX IF NOT EXISTS chat_reactions_target ON chat_reactions(target,kind)");
    sql.exec("CREATE TABLE IF NOT EXISTS chat_avatar_versions(actor TEXT PRIMARY KEY,version TEXT NOT NULL)");
    const data=await request.json(),actor=data.actor;
    if(!/^[a-f0-9]{64}$/.test(actor||""))return boardJson({error:"Chat session required"},401);

    if(data.op==="avatar"){
      if(!/^[a-f0-9]{24}$/.test(data.target||""))return boardJson({error:"Invalid profile"},400);
      const p=sql.exec("SELECT photo FROM chat_profiles WHERE public_id=?",data.target).toArray()[0];
      if(!p?.photo||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p.photo))return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
      try{const bytes=Uint8Array.from(atob(p.photo.slice(23)),x=>x.charCodeAt(0));
       if(bytes[0]!==255||bytes[1]!==216)return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
       return new Response(bytes,{headers:{"Content-Type":"image/jpeg","Cache-Control":"public, max-age=60","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
      }catch{return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});}
    }
    const savePublic=(allowNew)=>{
      const n=boardName(data.name);if(!n)return false;
      const about=typeof data.about==="string"?data.about.slice(0,240):"";
      const photo=typeof data.photo==="string"&&data.photo.length<=90000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.photo)?data.photo:"";
      const before=sql.exec("SELECT photo FROM chat_profiles WHERE actor=?",actor).toArray()[0];
      if(allowNew)sql.exec("INSERT INTO chat_profiles(actor,public_id,name,about,photo) VALUES(?,?,?,?,?) ON CONFLICT(actor) DO UPDATE SET name=excluded.name,about=excluded.about,photo=excluded.photo",actor,actor.slice(0,24),n,about,photo);
      else sql.exec("UPDATE chat_profiles SET name=?,about=?,photo=? WHERE actor=?",n,about,photo,actor);
      if((allowNew||before)&&(!before||before.photo!==photo))sql.exec("INSERT INTO chat_avatar_versions(actor,version) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET version=excluded.version",actor,crypto.randomUUID());
      return true;
    };
    const card=(target)=>{
      const p=sql.exec("SELECT name,about,photo,public_id FROM chat_profiles WHERE actor=?",target).toArray()[0];
      const count=k=>Number(sql.exec("SELECT COUNT(*) AS n FROM chat_reactions WHERE target=? AND kind=?",target,k).one().n);
      const has=k=>!!sql.exec("SELECT 1 FROM chat_reactions WHERE actor=? AND target=? AND kind=?",actor,target,k).toArray().length;
      return {profile:p?{id:p.public_id,name:p.name,about:p.about,photo:p.photo}:null,followers:count("follow"),followingCount:Number(sql.exec("SELECT COUNT(*) AS n FROM chat_reactions WHERE actor=? AND kind=\u0027follow\u0027",target).one().n),likes:count("like"),following:has("follow"),liked:has("like"),mine:actor===target};
    };
    if(data.op==="social-list"){
      const target=data.target ? sql.exec("SELECT actor FROM chat_profiles WHERE public_id=?",data.target).toArray()[0]?.actor : actor;
      if(!target)return boardJson({error:"Profile not found"},404);
      if(!["followers","following"].includes(data.tab))return boardJson({error:"Invalid list"},400);
      const offset=Math.min(100000,Math.max(0,Number.parseInt(data.offset,10)||0));
      const query=typeof data.query==="string"?data.query.trim().slice(0,64):"";
      const incoming=data.tab==="followers";
      const join=incoming?"r.actor":"r.target", filter=incoming?"r.target":"r.actor";
      const items=sql.exec(`SELECT p.public_id AS id,p.name,CASE WHEN p.photo<>'' THEN 1 ELSE 0 END AS photo,
        p.actor=? AS mine,EXISTS(SELECT 1 FROM chat_reactions f WHERE f.actor=? AND f.target=p.actor AND f.kind='follow') AS following
        FROM chat_reactions r JOIN chat_profiles p ON p.actor=${join}
        WHERE ${filter}=? AND r.kind='follow' AND (?=\u0027\u0027 OR instr(lower(p.name),lower(?))>0)
        ORDER BY lower(p.name),p.public_id LIMIT 21 OFFSET ?`,actor,actor,target,query,query,offset).toArray();
      const counts=sql.exec("SELECT (SELECT COUNT(*) FROM chat_reactions WHERE target=? AND kind='follow') AS followers,(SELECT COUNT(*) FROM chat_reactions WHERE actor=? AND kind='follow') AS following",target,target).one();
      return boardJson({items:items.slice(0,20),next:items.length>20?offset+20:null,...counts});
    }
    if(data.op==="social-me")return boardJson(card(actor));
    if(data.op==="profile-share"){
      if(data.allowPublish!==true)return boardJson({error:"Sign in to share your profile"},401);
      if(!savePublic(true))return boardJson({error:"Invalid profile"},400);
      return boardJson(card(actor));
    }
    if(data.op==="profile-sync"){
      const hasPosted=!!sql.exec("SELECT 1 FROM chat_messages WHERE author=? LIMIT 1",actor).toArray().length;
      savePublic(hasPosted);
      return boardJson({ok:true});
    }
    if(data.op==="social-card"||data.op==="social-react"){
      if(!/^[a-f0-9]{24}$/.test(data.target||""))return boardJson({error:"Invalid profile"},400);
      let target=sql.exec("SELECT actor FROM chat_profiles WHERE public_id=?",data.target).toArray()[0]?.actor;
      if(!target){
        const old=sql.exec("SELECT author,name FROM chat_messages WHERE substr(author,1,24)=? ORDER BY id DESC LIMIT 1",data.target).toArray()[0];
        if(!old)return boardJson({error:"Profile not found"},404);
        target=old.author;
        sql.exec("INSERT OR IGNORE INTO chat_profiles(actor,public_id,name,about,photo) VALUES(?,?,?,'','')",target,data.target,old.name);
      }
      if(data.op==="social-react"){
        if(target===actor)return boardJson({error:"You cannot react to your own profile"},400);
        if(!["follow","like"].includes(data.kind)||typeof data.active!=="boolean")return boardJson({error:"Invalid reaction"},400);
        const last=sql.exec("SELECT last FROM chat_rate WHERE actor=?","social:"+actor).toArray()[0];
        if(last&&now-last.last<700)return boardJson({error:"Please wait a moment"},429);
        sql.exec("INSERT INTO chat_rate(actor,last) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET last=excluded.last","social:"+actor,now);
        if(data.active)sql.exec("INSERT OR IGNORE INTO chat_reactions(actor,target,kind) VALUES(?,?,?)",actor,target,data.kind);
        else sql.exec("DELETE FROM chat_reactions WHERE actor=? AND target=? AND kind=?",actor,target,data.kind);
      }
      return boardJson(card(target));
    }
    if(data.op==="read"){
      const rows=sql.exec("SELECT m.id,m.author,COALESCE(p.name,m.name) AS name,m.body,m.created,CASE WHEN p.photo IS NOT NULL AND p.photo<>'' THEN COALESCE(v.version,'legacy') ELSE NULL END AS avatar_version FROM chat_messages m LEFT JOIN chat_profiles p ON p.actor=m.author LEFT JOIN chat_avatar_versions v ON v.actor=m.author WHERE m.created>=? ORDER BY m.id DESC LIMIT 100",now-7*86400000).toArray().reverse();
      return boardJson({messages:rows.map(m=>({id:m.id,name:m.name,body:m.body,created:m.created,mine:m.author===actor,author:m.author.slice(0,24),avatarVersion:m.avatar_version||null}))});
    }
    if(data.op==="moderate"){
      if(data.action==="reports")return boardJson({reports:sql.exec("SELECT r.message_id,r.reason,r.created,m.name,m.body FROM chat_reports r JOIN chat_messages m ON m.id=r.message_id ORDER BY r.created DESC LIMIT 100").toArray()});
      if(data.action==="delete"&&Number.isSafeInteger(data.id)){sql.exec("DELETE FROM chat_messages WHERE id=?",data.id);sql.exec("DELETE FROM chat_reports WHERE message_id=?",data.id);return boardJson({ok:true});}
      return boardJson({error:"Invalid moderation action"},400);
    }
    if(data.op==="report"){
      if(!Number.isSafeInteger(data.id)||!["spam","harassment","unsafe","other"].includes(data.reason))return boardJson({error:"Invalid report"},400);
      if(!sql.exec("SELECT 1 FROM chat_messages WHERE id=?",data.id).toArray().length)return boardJson({error:"Message not found"},404);
      const last=sql.exec("SELECT last FROM chat_rate WHERE actor=?","report:"+actor).toArray()[0];
      if(last&&now-last.last<3000)return boardJson({error:"Please wait before reporting again"},429);
      sql.exec("INSERT INTO chat_rate(actor,last) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET last=excluded.last","report:"+actor,now);
      sql.exec("INSERT OR IGNORE INTO chat_reports(message_id,reporter,reason,created) VALUES(?,?,?,?)",data.id,actor,data.reason,now);
      return boardJson({ok:true});
    }
    if(data.op!=="send")return boardJson({error:"Invalid chat operation"},400);
    const name=boardName(data.name),body=typeof data.body==="string"?data.body.trim():"",nonce=data.nonce;
    if(!name||!body||[...body].length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body)||!/^[-a-zA-Z0-9]{16,64}$/.test(nonce||""))return boardJson({error:"Enter a valid name and message (up to 500 characters)"},400);
    if(sql.exec("SELECT 1 FROM chat_messages WHERE author=? AND nonce=?",actor,nonce).toArray().length)return boardJson({ok:true});
    const last=sql.exec("SELECT last FROM chat_rate WHERE actor=?",actor).toArray()[0];
    const network=typeof data.network==="string"?data.network:"";
    const net=network?sql.exec("SELECT last FROM chat_rate WHERE actor=?","net:"+network).toArray()[0]:null;
    if((last&&now-last.last<3000)||(net&&now-net.last<1000))return boardJson({error:"Slow down and try again"},429);
    sql.exec("INSERT INTO chat_rate(actor,last) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET last=excluded.last",actor,now);
    if(network)sql.exec("INSERT INTO chat_rate(actor,last) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET last=excluded.last","net:"+network,now);
    savePublic(true);
    sql.exec("INSERT INTO chat_messages(author,name,body,created,nonce) VALUES(?,?,?,?,?)",actor,name,body,now,nonce);
    sql.exec("DELETE FROM chat_messages WHERE created<? OR id <= (SELECT MAX(id)-1000 FROM chat_messages)",now-7*86400000);
    sql.exec("DELETE FROM chat_reports WHERE message_id NOT IN (SELECT id FROM chat_messages)");
    sql.exec("DELETE FROM chat_rate WHERE last<?",now-86400000);
    return boardJson({ok:true});
   }
   if(path==="/auth-session"){
    const data=await request.json();
    if(!/^[a-f0-9]{64}$/.test(data.session||""))return boardJson({error:"Invalid session"},400);
    if(request.method==="POST"&&!data.profileRead){
      await this.authStorage.put("auth:"+data.session,{sub:data.sub,name:data.name,email:data.email,expires:Date.now()+86400000});
      return boardJson({ok:true});
    }
    if(request.method==="PUT"){
      const user=await this.authStorage.get("auth:"+data.session);
      if(!user||user.expires<Date.now()){await this.authStorage.delete("auth:"+data.session);return boardJson({user:null},401);}
      return boardJson({user:{name:user.name,email:user.email}});
    }
    if(request.method==="PATCH"||(request.method==="POST"&&data.profileRead===true)){
      const user=await this.authStorage.get("auth:"+data.session);
      if(!user||user.expires<Date.now())return boardJson({error:"Sign in required"},401);
      const key="profile:"+user.sub;
      if(request.method==="PATCH"){
        const name=boardName(data.name),about=data.about,photo=data.photo;
        if(!name||typeof about!=="string"||about.length>240||typeof photo!=="string"||photo.length>90000||(photo!==""&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))return boardJson({error:"Invalid profile fields"},400);
        await this.authStorage.put(key,{name,about,photo});
      }
      const profile=await this.authStorage.get(key);
      if(data.chatIdentity===true&&request.method==="POST")return boardJson({chatId:user.sub,name:boardName(profile?.name)||boardName([...user.name].slice(0,30).join(""))||"Player",about:profile?.about||"",photo:profile?.photo||""});
      const fallback={name:boardName([...user.name].slice(0,30).join(""))||"Player",about:"",photo:""};
      return boardJson({profile:profile||fallback,email:user.email,...(request.method==="PATCH"?{chatId:user.sub}:{})});
    }
    if(request.method==="DELETE"){
      await this.authStorage.delete("auth:"+data.session);
      return boardJson({ok:true});
    }
    return boardJson({error:"Method not allowed"},405);
   }
   if(path==="/api/presence"){
    const now=Date.now(),windowMs=120000;
    if(request.method==="POST"){
     const origin=request.headers.get("Origin");
     if(origin&&origin!==new URL(request.url).origin)return boardJson({error:"Cross-origin request rejected"},403);
     if(!(request.headers.get("Content-Type")||"").includes("application/json"))return boardJson({error:"JSON required"},415);
     const body=await request.text();
     if(body.length>256)return boardJson({error:"Request too large"},413);
     let data;try{data=JSON.parse(body)}catch{return boardJson({error:"Invalid JSON"},400)}
     const id=data?.id;
     if(typeof id!=="string"||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return boardJson({error:"Invalid browser session"},400);
     this.sql.exec("INSERT OR IGNORE INTO unique_visitors(visitor_id,first_seen_ms) VALUES(?,?)",id,now);
     this.sql.exec("INSERT INTO active_visitors(visitor_id,last_seen_ms) VALUES(?,?) ON CONFLICT(visitor_id) DO UPDATE SET last_seen_ms=excluded.last_seen_ms",id,now);
     if(now-this.lastPresenceCleanup>600000){
      this.sql.exec("DELETE FROM active_visitors WHERE last_seen_ms<?",now-3600000);
      this.lastPresenceCleanup=now;
     }
    }else if(request.method!=="GET"){
     return boardJson({error:"Method not allowed"},405);
    }
    const active=this.sql.exec("SELECT COUNT(*) AS total FROM active_visitors WHERE last_seen_ms>=?",now-windowMs).one().total;
    const total=this.sql.exec("SELECT COUNT(*) AS total FROM unique_visitors").one().total;
    return boardJson({online:Number(active)||0,totalVisitors:Number(total)||0,windowSeconds:120,definition:"unique browser IDs since counter activation"});
   }
   if(path==="/api/leaderboard/top"){
    if(request.method!=="GET")return boardJson({error:"Method not allowed"},405);
    const rows=this.sql.exec("SELECT name,points,kills FROM players WHERE points>0 ORDER BY points DESC,kills DESC,created_ms ASC,token ASC LIMIT 50").toArray();
    return boardJson({game:"Forest Survival",players:rows.map((p,i)=>({rank:i+1,...p})),scoring:SCORE_BY_ANIMAL});
   }
   if(request.method!=="POST"||!["/api/leaderboard/session","/api/leaderboard/me","/api/leaderboard/kill"].includes(path))return boardJson({error:"Endpoint not found"},404);
   const origin=request.headers.get("Origin");
   if(origin&&origin!==new URL(request.url).origin)return boardJson({error:"Cross-origin submission rejected"},403);
   if(!(request.headers.get("Content-Type")||"").includes("application/json"))return boardJson({error:"JSON required"},415);
   const raw=await request.text();
   if(raw.length>2500)return boardJson({error:"Request too large"},413);
   let data;try{data=JSON.parse(raw)}catch{return boardJson({error:"Invalid JSON"},400)}
   if(!data||typeof data!=="object"||Array.isArray(data))return boardJson({error:"Invalid request"},400);
   const accountId=request.headers.get("X-Dream-Account");
   const accountName=accountId?boardName(decodeURIComponent(request.headers.get("X-Dream-Name")||"")):null;
   if(path==="/api/leaderboard/kill"){
    const {animal,eventId}=data;
    if(!Number.isInteger(animal)||animal<0||animal>=SCORE_BY_ANIMAL.length||typeof eventId!=="string"||!/^[a-zA-Z0-9_-]{12,90}$/.test(eventId))return boardJson({error:"Invalid kill event"},400);
   }
   let token=validToken(data?.token)?data.token:null;
   if(accountId){
    if(!/^[a-f0-9]{24}$/.test(accountId)||!accountName)return boardJson({error:"Invalid player identity"},400);
    if(path==="/api/leaderboard/kill"&&data?.accountId!==accountId)return boardJson({error:"Player account changed"},409);
    token=this.authStorage.transactionSync(()=>{
     let id=this.sql.exec("SELECT token FROM social_rank_links WHERE public_id=?",accountId).toArray()[0]?.token;
     if(!id&&path!=="/api/leaderboard/me"){
      id=crypto.randomUUID();
      this.sql.exec("INSERT INTO players(token,name,created_ms) VALUES(?,?,?)",id,accountName,Date.now());
      this.sql.exec("INSERT INTO social_rank_links(public_id,token) VALUES(?,?)",accountId,id);
     }
     if(id){
      this.sql.exec("INSERT OR IGNORE INTO google_rank_players(token) VALUES(?)",id);
      this.sql.exec("UPDATE players SET name=? WHERE token=? AND name<>?",accountName,id,accountName);
     }
     return id;
    });
    if(!token)return boardJson({player:{name:accountName,points:0,kills:0,rank:null}});
   }else{
    if(data?.accountId)return boardJson({error:"Sign in to the original account to sync this score"},401);
    if(token&&this.sql.exec("SELECT 1 FROM google_rank_players WHERE token=?",token).toArray().length)token=null;
   }
   if(path==="/api/leaderboard/session"){
    const name=accountName||boardName(data?.name);
    if(!name)return boardJson({error:"Name must be 1–30 characters"},400);
    if(accountId)return boardJson({accountId});
    const old=token?this.sql.exec("SELECT token FROM players WHERE token=?",token).toArray()[0]:null;
    const id=old?token:crypto.randomUUID();
    if(old)this.sql.exec("UPDATE players SET name=? WHERE token=?",name,id);
    else this.sql.exec("INSERT INTO players(token,name,created_ms) VALUES(?,?,?)",id,name,Date.now());
    const player=this.sql.exec("SELECT name,points,kills FROM players WHERE token=?",id).one();
    return boardJson({token:id,player});
   }
   const p=token?this.sql.exec("SELECT token,name,points,kills,last_award_ms,created_ms FROM players WHERE token=?",token).toArray()[0]:null;
   if(!p)return boardJson({error:"Player session required"},401);
   if(path==="/api/leaderboard/me"){
    const rank=this.sql.exec("SELECT 1+COUNT(*) AS rank FROM players WHERE points>? OR (points=? AND kills>?) OR (points=? AND kills=? AND created_ms<?) OR (points=? AND kills=? AND created_ms=? AND token<?)",p.points,p.points,p.kills,p.points,p.kills,p.created_ms,p.points,p.kills,p.created_ms,p.token).one().rank;
    return boardJson({player:{name:p.name,points:p.points,kills:p.kills,rank:p.points?rank:null}});
   }
   const {animal,eventId}=data;
   if(this.sql.exec("SELECT 1 FROM awarded_kills WHERE token=? AND event_id=?",token,eventId).toArray().length)
    return boardJson({ok:true,duplicate:true,points:p.points,kills:p.kills});
   const now=Date.now();
   if(now-p.last_award_ms<1100)return boardJson({error:"Score update rate limited",retryAfterMs:1500},429);
   this.sql.exec("INSERT INTO awarded_kills(token,event_id,animal) VALUES(?,?,?)",token,eventId,animal);
   this.sql.exec("UPDATE players SET points=points+?,kills=kills+1,last_award_ms=? WHERE token=?",SCORE_BY_ANIMAL[animal],now,token);
   return boardJson({ok:true,points:p.points+SCORE_BY_ANIMAL[animal],kills:p.kills+1,awarded:SCORE_BY_ANIMAL[animal]});
  }catch(e){console.error("Leaderboard failed",e);return boardJson({error:"Leaderboard service unavailable"},503)}
 }
}

// Dream Games — Cloudflare Worker. Public channel analysis uses a server-side YouTube Data API key.
function apiJson(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": status === 200 ? "public, max-age=300" : "no-store", "X-Content-Type-Options": "nosniff" } });
}
function parseChannel(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 300) return null;
  let input = value.trim();
  if (/^https?:\/\//i.test(input)) {
    let url;
    try { url = new URL(input); } catch { return null; }
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname.toLowerCase())) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length === 1 && parts[0].startsWith("@")) input = parts[0];
    else if (parts.length === 2 && parts[0] === "channel") input = parts[1];
    else if (parts.length === 2 && parts[0] === "user") input = "user:" + parts[1];
    else return null;
  }
  if (/^UC[A-Za-z0-9_-]{22}$/.test(input)) return { filter: "id", value: input };
  if (input.startsWith("@") && /^@[\p{L}\p{N}._-]{3,30}$/u.test(input)) return { filter: "forHandle", value: input };
  if (input.startsWith("user:") && /^user:[A-Za-z0-9._-]{1,100}$/.test(input)) return { filter: "forUsername", value: input.slice(5) };
  return null;
}
async function youtubeApi(endpoint, params, key) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + endpoint);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", key);
  const response = await fetch(url, { headers: { Accept: "application/json" }, cf: { cacheTtl: 300, cacheEverything: true } });
  if (!response.ok) {
    let details = "";
    try { const parsed = await response.json(); details = parsed.error?.errors?.[0]?.reason || parsed.error?.status || ""; } catch {}
    if (response.status === 403 && /quota/i.test(details)) throw { code: 429, message: "YouTube API quota has been reached. Please try again later." };
    if (response.status === 400 || response.status === 403) throw { code: 502, message: "YouTube API access is not configured or authorized correctly." };
    throw { code: 502, message: "YouTube could not provide channel data right now." };
  }
  return response.json();
}
async function channelAnalysis(request, env) {
  if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
  const url = new URL(request.url);
  const input = parseChannel(url.searchParams.get("channel"));
  if (!input) return apiJson({ error: "Use a YouTube @handle or channel URL (youtube.com/@handle or youtube.com/channel/UC...)." }, 400);
  if (!env.YOUTUBE_API_KEY) return apiJson({ error: "Channel Analysis needs a YouTube Data API key configured securely on the server." }, 503);
  try {
    const chData = await youtubeApi("channels", { part: "snippet,statistics,contentDetails", [input.filter]: input.value }, env.YOUTUBE_API_KEY);
    const ch = chData.items?.[0];
    if (!ch) return apiJson({ error: "No public YouTube channel matched that link or handle." }, 404);
    const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
    const list = uploads ? await youtubeApi("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "20" }, env.YOUTUBE_API_KEY) : { items: [] };
    const ids = (list.items || []).map(item => item.contentDetails?.videoId).filter(id => /^[A-Za-z0-9_-]{11}$/.test(id));
    const data = ids.length ? await youtubeApi("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") }, env.YOUTUBE_API_KEY) : { items: [] };
    const byId = new Map((data.items || []).map(video => [video.id, video]));
    const videos = ids.map(id => byId.get(id)).filter(Boolean).map(v => ({
      id: v.id, title: v.snippet?.title || "", description: v.snippet?.description || "",
      publishedAt: v.snippet?.publishedAt || "", duration: v.contentDetails?.duration || "",
      views: v.statistics?.viewCount === undefined ? null : Number(v.statistics.viewCount),
      likes: v.statistics?.likeCount === undefined ? null : Number(v.statistics.likeCount),
      comments: v.statistics?.commentCount === undefined ? null : Number(v.statistics.commentCount),
      url: "https://www.youtube.com/watch?v=" + v.id
    }));
    const sorted = [...videos].filter(v => v.views !== null).sort((a, b) => b.views - a.views);
    const count = sorted.length;
    const avg = count ? Math.round(sorted.reduce((sum, v) => sum + v.views, 0) / count) : null;
    return apiJson({
      channel: { id: ch.id, name: ch.snippet?.title || "", description: ch.snippet?.description || "",
        publishedAt: ch.snippet?.publishedAt || "", url: "https://www.youtube.com/channel/" + ch.id,
        subscribers: ch.statistics?.hiddenSubscriberCount ? null : (ch.statistics?.subscriberCount === undefined ? null : Number(ch.statistics.subscriberCount)),
        totalViews: ch.statistics?.viewCount === undefined ? null : Number(ch.statistics.viewCount),
        totalVideos: ch.statistics?.videoCount === undefined ? null : Number(ch.statistics.videoCount) },
      videos, sampleSize: videos.length, averageViewsInSample: avg,
      topInSample: sorted.slice(0, 5).map(v => v.id), analyzedAt: new Date().toISOString(),
      note: "Public data only. Top videos and average views refer only to the newest accessible 20 uploads, not the entire channel. Private watch time, audience retention and revenue require owner OAuth."
    });
  } catch (e) { return apiJson({ error: e?.message || "Could not retrieve YouTube channel data." }, e?.code || 502); }
}

const OAUTH_ORIGIN="https://cyanwaves.ashizaii7.workers.dev";
const OAUTH_CALLBACK=OAUTH_ORIGIN+"/auth/google/callback";
const cookie=(req,name)=>req.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1);
const randomAuth=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const authCookie=(name,value,age)=>name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const authRedirect=(path,cookies=[])=>{const h=new Headers({Location:OAUTH_ORIGIN+path,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"});for(const c of cookies)h.append("Set-Cookie",c);return new Response(null,{status:303,headers:h});};
const authError=(message,status=400)=>new Response(message,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8","Referrer-Policy":"no-referrer"}});
async function googleAuth(request,env,url){
 if(request.method!=="GET")return authError("Method not allowed",405);
 if(url.origin!==OAUTH_ORIGIN)return authError("Use the production website.");
 if(!env.GOOGLE_CLIENT_ID?.trim()||!env.GOOGLE_CLIENT_SECRET?.trim())return authError("Google sign-in is temporarily unavailable. The site administrator must restore the Google OAuth configuration. Continue as Guest remains available.",503);
 if(url.pathname==="/auth/google"){
  const state=randomAuth(), verifier=randomAuth();
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const target=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  for(const [k,v] of Object.entries({client_id:env.GOOGLE_CLIENT_ID.trim(),redirect_uri:OAUTH_CALLBACK,response_type:"code",scope:"openid email profile",state,code_challenge:challenge,code_challenge_method:"S256",prompt:"select_account"}))target.searchParams.set(k,v);
  const h=new Headers({Location:target.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"});
  h.append("Set-Cookie",authCookie("__Host-google_state",state,600));h.append("Set-Cookie",authCookie("__Host-google_pkce",verifier,600));
  return new Response(null,{status:302,headers:h});
 }
 const state=cookie(request,"__Host-google_state"),verifier=cookie(request,"__Host-google_pkce");
 if(!state||!verifier||url.searchParams.get("state")!==state)return authError("Sign-in session expired. Return to /login and try again.");
 const clear=[authCookie("__Host-google_state","",0),authCookie("__Host-google_pkce","",0)];
 if(url.searchParams.has("error")||!url.searchParams.get("code"))return authRedirect("/login?google=cancelled",clear);
 try{
  const token=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code:url.searchParams.get("code"),client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET.trim(),redirect_uri:OAUTH_CALLBACK,grant_type:"authorization_code",code_verifier:verifier})});
  if(!token.ok)return authRedirect("/login?google=failed",clear);
  const data=await token.json();
  if(!data.access_token)return authRedirect("/login?google=failed",clear);
  const info=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+data.access_token}});
  if(!info.ok)return authRedirect("/login?google=failed",clear);
  const user=await info.json();
  if(typeof user.sub!=="string"||user.email_verified!==true)return authRedirect("/login?google=failed",clear);
  const session=randomAuth();
  const store=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1"));
  const saved=await store.fetch("https://internal/auth-session",{method:"POST",body:JSON.stringify({session,sub:user.sub,name:String(user.name||"Google user").slice(0,100),email:String(user.email||"").slice(0,254)})});
  if(!saved.ok)return authRedirect("/login?google=failed",clear);
  return authRedirect("/home",[...clear,authCookie("__Host-dream_session",session,86400)]);
 }catch{return authRedirect("/login?google=failed",clear);}
}


async function chatHash(value){const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,"0")).join("");}
async function playerIdentity(request,env){
 const session=cookie(request,"__Host-dream_session");
 if(!/^[a-f0-9]{64}$/.test(session||""))return null;
 const store=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1"));
 const res=await store.fetch("https://internal/auth-session",{method:"POST",body:JSON.stringify({session,profileRead:true,chatIdentity:true})});
 if(res.status===401)return null;
 if(!res.ok)throw Error("Account verification failed");
 const user=await res.json();
 const actor=await chatHash("google:"+user.chatId);
 return {actor,accountId:actor.slice(0,24),name:user.name};
}
async function updatePublicName(env,chatId,profile){
 const actor=await chatHash("google:"+chatId);
 const post=(store,path,data)=>env.LEADERBOARD.get(env.LEADERBOARD.idFromName(store)).fetch("https://internal"+path,{method:"POST",body:JSON.stringify(data)});
 const results=await Promise.allSettled([
  post("forest-survival-global-v1","/internal/social-ranking",{op:"rename",publicId:actor.slice(0,24),name:profile.name}),
  post("dream-message-center-v1","/message-center",{op:"rename",actor:actor.slice(0,24),name:profile.name}),
  post("dream-public-chat-v1","/public-chat",{op:"profile-sync",actor,...profile})
 ]);
 return results.every(result=>result.status==="fulfilled"&&result.value.ok);
}
async function publicChat(request,env,url){
 if(!env.LEADERBOARD)return boardJson({error:"Chat unavailable"},503);
 const method=request.method,admin=url.pathname.endsWith("/moderate");
 if(!["GET","POST"].includes(method)||admin&&method!=="POST")return boardJson({error:"Method not allowed"},405);
 if(method==="POST"&&!admin&&request.headers.get("Origin")!==url.origin)return boardJson({error:"Cross-origin request rejected"},403);
 let data={};
 if(method==="POST"){if(!(request.headers.get("Content-Type")||"").includes("application/json"))return boardJson({error:"JSON required"},415);const raw=await request.text();if(raw.length>100000)return boardJson({error:"Request too large"},413);try{data=JSON.parse(raw)}catch{return boardJson({error:"Invalid JSON"},400)}if(!data||typeof data!=="object")return boardJson({error:"Invalid request"},400);}
 let guest=cookie(request,"__Host-dream_chat"),fresh=false;
 if(!/^[a-f0-9]{64}$/.test(guest||"")){if(method!=="GET"&&!admin)return boardJson({error:"Open chat first"},401);guest=randomAuth();fresh=true;}
 let actor=await chatHash("guest:"+guest),name=data.name,about=data.about,photo=data.photo,signedIn=false;
 if(admin){if(!env.CHAT_ADMIN_SECRET||request.headers.get("Authorization")!=="Bearer "+env.CHAT_ADMIN_SECRET)return boardJson({error:"Forbidden"},403);return env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-public-chat-v1")).fetch("https://internal/public-chat",{method:"POST",body:JSON.stringify({actor,op:"moderate",action:data.action,id:data.id})});}
 const session=cookie(request,"__Host-dream_session");
 if(session&&/^[a-f0-9]{64}$/.test(session)){
  const auth=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1"));
  const res=await auth.fetch("https://internal/auth-session",{method:"POST",body:JSON.stringify({session,chatIdentity:true,profileRead:true})});
  if(res.ok){const user=await res.json();if(user.chatId){signedIn=true;actor=await chatHash("google:"+user.chatId);name=user.name;about=user.about;photo=user.photo;}}
  else if(res.status!==401)return boardJson({error:"Account verification failed"},503);
 }
 const ip=request.headers.get("CF-Connecting-IP");
 const network=ip?await chatHash("net:"+Math.floor(Date.now()/86400000)+":"+ip):"";
 const op=url.pathname.endsWith("/social/share")?"profile-share":url.pathname.endsWith("/social/list")?"social-list":url.pathname.endsWith("/social/me")?"social-me":url.pathname.endsWith("/social/card")?"social-card":url.pathname.endsWith("/social/react")?"social-react":url.pathname.endsWith("/social/sync")?"profile-sync":method==="GET"?"read":url.pathname.endsWith("/report")?"report":"send";
 if((["profile-share","social-react","profile-sync","report","send"].includes(op)&&method!=="POST")||(["social-list","social-card","social-me","read"].includes(op)&&method!=="GET"))return boardJson({error:"Method not allowed"},405);
 if(op==="profile-share"&&!signedIn)return boardJson({error:"Sign in to share your profile"},401);
 const response=await env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-public-chat-v1")).fetch("https://internal/public-chat",{method:"POST",body:JSON.stringify({op,actor,name,body:data.body,nonce:data.nonce,network,id:data.id,reason:data.reason,about,photo,target:url.searchParams.get("id")||data.target,kind:data.kind,active:data.active,allowPublish:op==="profile-share"&&signedIn,tab:url.searchParams.get("tab"),query:url.searchParams.get("q"),offset:url.searchParams.get("offset")})});
 let result=response;
 const ranking=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("forest-survival-global-v1"));
 const ownId=actor.slice(0,24);
 if(!signedIn&&response.ok&&["send","profile-sync"].includes(op)&&validToken(data.leaderboardToken)){
  try{
   const linked=await ranking.fetch("https://internal/internal/social-ranking",{method:"POST",body:JSON.stringify({op:"link",publicId:ownId,token:data.leaderboardToken})});
   if(!linked.ok&&op==="profile-sync"){const out=await linked.json().catch(()=>({}));result=boardJson({ok:true,rankLinkError:out.error||"Unable to link game statistics"});}
  }catch{if(op==="profile-sync")result=boardJson({ok:true,rankLinkError:"Game statistics unavailable"});}
 }
 if(response.ok&&["social-card","social-react","social-me"].includes(op)){
  const out=await response.json();
  const id=out.profile?.id||(op==="social-me"?ownId:null);
  let gameStats={linked:false,points:null,kills:null,rank:null};
  if(id){try{const res=await ranking.fetch("https://internal/internal/social-ranking",{method:"POST",body:JSON.stringify({op:"read",publicId:id})});if(res.ok)gameStats=(await res.json()).gameStats;else gameStats={...gameStats,unavailable:true};}catch{gameStats={...gameStats,unavailable:true};}}
  result=boardJson({...out,gameStats});
 }
 if(!fresh)return result;const h=new Headers(result.headers);h.append("Set-Cookie",authCookie("__Host-dream_chat",guest,2592000));return new Response(result.body,{status:result.status,headers:h});
}

async function messageCenter(request,env,url){
 if(request.method!=="POST")return boardJson({error:"Method not allowed"},405);
 if(!env.LEADERBOARD)return boardJson({error:"Messages unavailable"},503);
 const admin=url.pathname==="/api/messages/moderate";
 if(admin&&(!env.CHAT_ADMIN_SECRET||request.headers.get("Authorization")!=="Bearer "+env.CHAT_ADMIN_SECRET))return boardJson({error:"Forbidden"},403);
 if(!admin&&request.headers.get("Origin")!==url.origin)return boardJson({error:"Cross-origin request rejected"},403);
 const session=cookie(request,"__Host-dream_session");
 if(!admin&&(!session||!/^[a-f0-9]{64}$/.test(session)))return boardJson({error:"Sign in to use group and personal messages"},401);
 if(!(request.headers.get("Content-Type")||"").startsWith("application/json"))return boardJson({error:"JSON required"},415);
 const raw=await request.text();
 if(raw.length>20000)return boardJson({error:"Request too large"},413);
 let body;
 try{body=JSON.parse(raw)}catch{return boardJson({error:"Invalid request"},400);}
 if(!body||typeof body!=="object")return boardJson({error:"Invalid request"},400);
 const store=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-message-center-v1"));
 if(admin)return store.fetch("https://internal/message-center",{method:"POST",body:JSON.stringify({op:"moderate",action:body.action,id:body.id})});
 if(typeof body.op!=="string")return boardJson({error:"Invalid request"},400);
 const auth=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1"));
 const account=await auth.fetch("https://internal/auth-session",{method:"POST",body:JSON.stringify({session,chatIdentity:true,profileRead:true})});
 if(!account.ok)return boardJson({error:"Sign in to use group and personal messages"},account.status===401?401:503);
 const identity=await account.json();
 if(typeof identity.chatId!=="string")return boardJson({error:"Sign in required"},401);
 const actor=(await chatHash("google:"+identity.chatId)).slice(0,24);
 const moderator=(env.MESSAGE_MODERATOR_IDS||"").split(/[\s,]+/).includes(actor);
 if(body.op==="moderate"&&!moderator)return boardJson({error:"Forbidden"},403);
 const act=data=>store.fetch("https://internal/message-center",{method:"POST",body:JSON.stringify({...data,actor,moderator,name:boardName(identity.name)||"Player"})});
 if(body.op==="direct" && /^[a-f0-9]{24}$/.test(body.target||"") && body.target!==actor){
  const publicStore=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-public-chat-v1"));
  const card=await publicStore.fetch("https://internal/public-chat",{method:"POST",body:JSON.stringify({op:"social-card",actor:await chatHash("google:"+identity.chatId),target:body.target})});
  if(card.ok){const profile=(await card.json()).profile;if(profile?.id===body.target)body.targetName=boardName(profile.name)||"Player";}
 }
 const result=await act(body);
 if(body.op!=="voice-join"||!result.ok)return result;
 const fallback=[{urls:"stun:stun.cloudflare.com:3478"}];
 if(!env.TURN_KEY_ID||!env.TURN_KEY_API_TOKEN)return boardJson({iceServers:fallback,relay:false});
 try{
  const key=encodeURIComponent(env.TURN_KEY_ID);
  const turn=await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/"+key+"/credentials/generate-ice-servers",{
   method:"POST",headers:{Authorization:"Bearer "+env.TURN_KEY_API_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({ttl:86400}),
   signal:AbortSignal.timeout(4000)
  });
  if(turn.ok){const {iceServers}=await turn.json();if(Array.isArray(iceServers))return boardJson({iceServers,relay:true});}
 }catch{}
 return boardJson({iceServers:fallback,relay:false});
}

const forestModelSources = new Map([
  [
    "/api/forest/models/doe.glb",
    "https://gobkit.com/freebies/animal006/Doe.glb"
  ],
  [
    "/api/forest/models/bear.glb",
    "https://raw.githubusercontent.com/ashizaii7-beep/Cyan-Waves/main/assets/grizzly-bear.glb"
  ],
  [
    "/api/forest/models/tiger.glb",
    "https://gobkit.com/freebies/animal008/Tiger.glb"
  ],
  [
    "/api/forest/models/lion.glb",
    "https://gobkit.com/freebies/animal006/Lion.glb"
  ]
]);

async function serveForestModel(request, source) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  try {
    const upstream = await fetch(source, { signal: AbortSignal.timeout(20000), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86400, "400-599": 0 } } });
    if (!upstream.ok || upstream.headers.get("content-type")?.includes("text/html")) {
      return new Response(null, { status: 502 });
    }
    return new Response(upstream.body, { headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=86400" } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const modelSource = forestModelSources.get(url.pathname);
    if (modelSource) return serveForestModel(request, modelSource);
    if(url.pathname === "/api/economy") return economyApi(request,env,()=>playerIdentity(request,env));
    if(url.pathname === "/api/arena/lobby") return arenaLobby(request,env,()=>playerIdentity(request,env));
    if(url.pathname === "/api/arena/combat") return arenaCombat(request,env);
    if (["/auth/google","/auth/google/callback"].includes(url.pathname)) return googleAuth(request,env,url);
    if(["/api/messages","/api/messages/moderate"].includes(url.pathname))return messageCenter(request,env,url);
    if(url.pathname==="/api/chat/avatar"){
      if(request.method!=="GET")return boardJson({error:"Method not allowed"},405);
      const target=url.searchParams.get("id");if(!/^[a-f0-9]{24}$/.test(target||""))return boardJson({error:"Invalid profile"},400);
      if(!env.LEADERBOARD)return boardJson({error:"Chat unavailable"},503);
      return env.LEADERBOARD.get(env.LEADERBOARD.idFromName("dream-public-chat-v1")).fetch("https://internal/public-chat",{method:"POST",body:JSON.stringify({op:"avatar",actor:"0".repeat(64),target})});
    }
    if (["/api/chat","/api/chat/report","/api/chat/moderate","/api/chat/social/share","/api/chat/social/list","/api/chat/social/me","/api/chat/social/card","/api/chat/social/react","/api/chat/social/sync"].includes(url.pathname))return publicChat(request,env,url);
    if (url.pathname === "/chat" || url.pathname === "/chat/"){
      if(!["GET","HEAD"].includes(request.method))return boardJson({error:"Method not allowed"},405);
      return env.ASSETS.fetch(new Request(new URL("/chat",url),request));
    }
    if (url.pathname === "/api/profile" || url.pathname === "/api/auth/logout") {
      const logout=url.pathname.endsWith("/logout"), method=request.method;
      if(logout?method!=="POST":!["GET","PUT"].includes(method))return boardJson({error:"Method not allowed"},405);
      if(method!=="GET"&&request.headers.get("Origin")!==url.origin)return boardJson({error:"Cross-origin request rejected"},403);
      const session=cookie(request,"__Host-dream_session");
      if(!session||!env.LEADERBOARD)return boardJson({error:"Sign in required"},401);
      let data={};
      if(method==="PUT"){
        if(!(request.headers.get("Content-Type")||"").includes("application/json"))return boardJson({error:"JSON required"},415);
        const raw=await request.text();
        if(raw.length>100000)return boardJson({error:"Profile too large"},413);
        try{data=JSON.parse(raw)}catch{return boardJson({error:"Invalid JSON"},400)}
      }
      const store=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1"));
      // Internal requests carry JSON; use PATCH for updates and a separate internal method for reads.
      const res=await store.fetch("https://internal/auth-session",{method:logout?"DELETE":method==="PUT"?"PATCH":"POST",body:JSON.stringify({ ...data,session,profileRead:method==="GET"})});
      if(logout&&res.ok){const h=new Headers(res.headers);h.append("Set-Cookie",authCookie("__Host-dream_session","",0));return new Response(res.body,{status:res.status,headers:h});}
      if(method==="PUT"&&res.ok){
        const {profile,email,chatId}=await res.json();
        const synced=await updatePublicName(env,chatId,profile);
        return boardJson({profile,email,synced});
      }
      return res;
    }
    if(url.pathname==="/api/player"){
      if(request.method!=="GET")return boardJson({error:"Method not allowed"},405);
      if(!env.LEADERBOARD)return boardJson({error:"Account verification unavailable"},503);
      try{
        const identity=await playerIdentity(request,env);
        return boardJson({player:identity?{name:identity.name,accountId:identity.accountId}:null});
      }catch{return boardJson({error:"Account verification failed"},503);}
    }
    if (url.pathname === "/api/auth/status") {
      if (request.method !== "GET") return new Response("Method not allowed", {status:405});
      const clientId = typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.trim().length > 0;
      const clientSecret = typeof env.GOOGLE_CLIENT_SECRET === "string" && env.GOOGLE_CLIENT_SECRET.trim().length > 0;
      return new Response(JSON.stringify({configured:clientId&&clientSecret,clientId,clientSecret}),{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
    }
    if (url.pathname === "/api/auth/me") {
      const session=cookie(request,"__Host-dream_session");
      if(!session||!env.LEADERBOARD)return boardJson({user:null},401);
      return env.LEADERBOARD.get(env.LEADERBOARD.idFromName("google-auth-sessions-v1")).fetch("https://internal/auth-session",{method:"PUT",body:JSON.stringify({session})});
    }
    if (url.pathname === "/profile-edit" || url.pathname === "/profile-edit/") {
      if (!["GET","HEAD"].includes(request.method)) return boardJson({error:"Method not allowed"},405);
      return env.ASSETS.fetch(new Request(new URL("/profile-edit",url),request));
    }
    if (url.pathname === "/profile" || url.pathname === "/profile/") {
      if (!["GET","HEAD"].includes(request.method)) return boardJson({error:"Method not allowed"},405);
      return env.ASSETS.fetch(new Request(new URL("/profile",url),request));
    }
    if (url.pathname === "/leaderboard" || url.pathname === "/leaderboard/") {
      if (!["GET","HEAD"].includes(request.method)) return boardJson({error:"Method not allowed"},405);
      return env.ASSETS.fetch(new Request(new URL("/leaderboard",url),request));
    }
    if (url.pathname === "/api/presence" || url.pathname.startsWith("/api/leaderboard/")) {
      if (!env.LEADERBOARD) return boardJson({error:"Leaderboard storage not configured"},503);
      const ranking=env.LEADERBOARD.get(env.LEADERBOARD.idFromName("forest-survival-global-v1"));
      const headers=new Headers(request.headers);
      headers.delete("X-Dream-Account");
      headers.delete("X-Dream-Name");
      if(request.method==="POST"&&url.pathname.startsWith("/api/leaderboard/")){
        try{
          const identity=await playerIdentity(request,env);
          if(identity){
            headers.set("X-Dream-Account",identity.accountId);
            headers.set("X-Dream-Name",encodeURIComponent(identity.name));
          }
        }catch{return boardJson({error:"Account verification failed"},503);}
      }
      return ranking.fetch(new Request(request,{headers}));
    }
    if (url.pathname === "/") return Response.redirect(new URL("/login", url).href, 302);
    if (url.pathname === "/home" || url.pathname === "/home/") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    if (url.pathname === "/login" || url.pathname === "/login/") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return env.ASSETS.fetch(new Request(new URL("/login", url), request));
    }
    // Same-origin proxy for the licensed 3D explorer. Third-party CDNs
    // may not permit direct cross-origin WebGL/GLB loads in mobile browsers.
    // This avoids a CORS dependency without changing the model's licence.
    if (url.pathname === "/api/forest-character.glb") {
      if (!["GET", "HEAD"].includes(request.method))
        return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      const source = "https://vinish-models.pages.dev/casual-people/man-with-backpack.glb";
      try {
        const upstream = await fetch(source, { cf: { cacheEverything: true, cacheTtl: 86400 } });
        const type = upstream.headers.get("Content-Type") || "";
        if (!upstream.ok || /text\/html|application\/json/i.test(type)) {
          return new Response("3D character asset unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
        }
        const headers = new Headers({
          "Content-Type": "model/gltf-binary",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff"
        });
        const size = upstream.headers.get("Content-Length");
        if (size) headers.set("Content-Length", size);
        return new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers });
      } catch (error) {
        console.error("Forest GLB fetch failed", String(error));
        return new Response("3D character asset fetch failed", { status: 502, headers: { "Cache-Control": "no-store" } });
      }
    }
    // Same-origin proxy for the one-handed sword models (CC BY 4.0).
    // Keeps the GLB load working even when the source CDN blocks browser CORS.
    if (url.pathname === "/api/forest-sword.glb" || url.pathname === "/api/forest-gladius.glb") {
      if (!["GET", "HEAD"].includes(request.method))
        return new Response("Method Not Allowed", {status:405,headers:{Allow:"GET, HEAD"}});
      try {
        const source=url.pathname === "/api/forest-gladius.glb"
          ? "https://models.vinish.dev/swords/gladius.glb"
          : "https://vinish-models.pages.dev/swords/viking-sword.glb";
        const upstream=await fetch(source,{cf:{cacheEverything:true,cacheTtl:86400}});
        const contentType=upstream.headers.get("Content-Type")||"";
        if(!upstream.ok || /text\/html|application\/json/i.test(contentType))
          return new Response("Sword model unavailable",{status:502,headers:{"Cache-Control":"no-store"}});
        const headers=new Headers({
          "Content-Type":"model/gltf-binary",
          "Cache-Control":"public, max-age=86400",
          "X-Content-Type-Options":"nosniff"
        });
        const size=upstream.headers.get("Content-Length");
        if(size)headers.set("Content-Length",size);
        return new Response(request.method==="HEAD"?null:upstream.body,{status:200,headers});
      }catch(err){
        console.error("Forest sword model fetch error",String(err));
        return new Response("Sword model fetch failed",{status:502,headers:{"Cache-Control":"no-store"}});
      }
    }
    if (url.pathname === "/api/miyu/chat") return miyuChat(request, env);
    if (url.pathname === "/api/miyu/tts") return miyuTts(request, env);
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      return apiJson({ status: "ok", service: "dream-show-studio", authentication: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "configured" : "awaiting-credentials", database: "not-configured", channelAnalysis: env.YOUTUBE_API_KEY ? "configured" : "awaiting-api-key" });
    }
    if (url.pathname === "/api/channel-analysis") return channelAnalysis(request, env);
    if (url.pathname.startsWith("/api/")) return apiJson({ error: "Endpoint not available" }, 404);
    return env.ASSETS.fetch(request);
  }
};
