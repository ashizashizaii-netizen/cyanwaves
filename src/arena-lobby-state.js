export function transition(state, actor, input, now, makeCode, makeId) {
 const rooms=state.rooms;
 const err=(error,status=400)=>({status,body:{error}});
 const ok=(room)=>({status:200,body:{room:room?{id:room.id,code:room.kind==="room"?room.code:null,kind:room.kind,mode:room.mode,capacity:room.capacity,phase:room.phase,deadline:room.deadline,serverTime:now,players:room.players.map(p=>({id:p.id,name:p.name,team:p.team,bot:p.bot,self:p.actor===actor,host:p.actor===room.host&&!p.bot})),isHost:room.host===actor,combatReady:room.mode==="1v1"&&room.players.length===2&&room.players.filter(p=>!p.bot).length===1&&room.players.filter(p=>p.bot).length===1&&room.phase==="matched"}:null}});
 const teamCount=(r,t)=>r.players.filter(p=>p.team===t).length;
 const freeTeam=r=>teamCount(r,"Blue")<=teamCount(r,"Red")?"Blue":"Red";
 const addBot=r=>r.players.push({id:makeId(),name:"Bot "+(r.players.filter(p=>p.bot).length+1),team:freeTeam(r),bot:true});
 const start=r=>{r.phase="matched";r.matchedAt=now;};
 const op=input.op;
 for(const [key,r] of Object.entries(rooms)){
  if(r.phase==="matched"){if(now-r.matchedAt>600000)delete rooms[key];continue;}
  r.players=r.players.filter(p=>p.bot||p.actor===actor||now-p.seen<=30000);
  const humans=r.players.filter(p=>!p.bot);
  if(!humans.length){delete rooms[key];continue;}
  if(r.kind==="room"&&!humans.some(p=>p.actor===r.host))r.host=humans[0].actor;
  if(r.kind==="random"&&now>=r.deadline){while(r.players.length<r.capacity)addBot(r);start(r);}
 }
 let room=Object.values(rooms).find(r=>r.players.some(p=>p.actor===actor&&!p.left));
 if(op==="leave"){
  if(room){if(room.phase==="matched"){const player=room.players.find(p=>p.actor===actor);player.left=true;}else{room.players=room.players.filter(p=>p.actor!==actor);const humans=room.players.filter(p=>!p.bot);if(!humans.length)delete rooms[room.code];else if(room.host===actor)room.host=humans[0].actor;}}
  return ok(null);
 }
 if(room&&room.phase==="waiting"){const p=room.players.find(p=>p.actor===actor);p.seen=now;}
 if(op==="status")return ok(room);
 if(["random","host","join"].includes(op)){
  if(room)return err("Leave your current match first.",409);
  let name=typeof input.name==="string"?[...input.name.normalize("NFC").trim().replace(/\s+/g," ")].slice(0,30).join(""):"";
  if(!name||/[\u0000-\u001f\u007f<>]/.test(name))name="Player";
  if(op==="join"){
   const code=typeof input.code==="string"?input.code.trim().toUpperCase():"";
   if(!/^[A-Z0-9]{6}$/.test(code))return err("Enter a valid 6-character room code.");
   room=Object.hasOwn(rooms,code)?rooms[code]:null;
   if(!room||room.kind!=="room")return err("Room not found.",404);
   if(room.phase!=="waiting")return err("Match already started.",409);
   if(room.players.length>=room.capacity)return err("Room is full.",409);
  }else{
   if(!["1v1","2v2"].includes(input.mode))return err("Invalid match mode.");
   if(op==="random")room=Object.values(rooms).filter(r=>r.kind==="random"&&r.mode===input.mode&&r.phase==="waiting"&&r.deadline>now&&r.players.length<r.capacity).sort((a,b)=>a.deadline-b.deadline)[0];
   if(!room){
    if(Object.values(rooms).filter(r=>r.phase==="waiting").length>=128||Object.keys(rooms).length>=1024)return err("Matchmaking is busy. Try again.",503);
    let code;for(let i=0;i<20;i++){const c=makeCode();if(!Object.hasOwn(rooms,c)){code=c;break;}}
    if(!code)return err("Could not create a room. Try again.",503);
    room={code,id:makeId(),kind:op==="random"?"random":"room",mode:input.mode,capacity:input.mode==="1v1"?2:4,host:op==="host"?actor:null,deadline:op==="random"?now+30000:null,phase:"waiting",players:[]};
    rooms[code]=room;
   }
  }
  room.players.push({actor,id:makeId(),name,team:freeTeam(room),bot:false,seen:now,accountId:/^[a-f0-9]{24}$/.test(input.accountId||"")?input.accountId:null});
  if(room.kind==="random"&&room.players.length===room.capacity)start(room);
  return ok(room);
 }
 if(!room)return err("Join a room first.",404);
 if(room.phase!=="waiting"||room.kind!=="room")return err("Lobby is locked.",409);
 if(op==="team"){
  const p=room.players.find(p=>p.actor===actor),team=input.team;
  if(!["Blue","Red"].includes(team))return err("Invalid team.");
  if(p.team!==team&&teamCount(room,team)>=room.capacity/2)return err("Team is full.",409);
  p.team=team;return ok(room);
 }
 if(room.host!==actor)return err("Only the host can do that.",403);
 if(op==="bot"){if(room.players.length>=room.capacity)return err("Room is full.",409);addBot(room);return ok(room);}
 if(op==="remove-bot"){const i=room.players.findIndex(p=>p.bot&&p.id===input.id);if(i<0)return err("Bot not found.",404);room.players.splice(i,1);return ok(room);}
 if(op==="start"){if(room.players.length!==room.capacity||teamCount(room,"Blue")!==room.capacity/2||teamCount(room,"Red")!==room.capacity/2)return err("Fill both teams before starting.",409);start(room);return ok(room);}
 return err("Unknown action.");
}
