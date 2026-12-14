import { VoiceRoom } from "./messages-voice.js";

const get = id => document.getElementById(id);
const create = (tag, label, className) => {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  if (className) node.className = className;
  return node;
};
const button = (label, action) => {
  const node = create("button", label);
  node.type = "button";
  node.onclick = action;
  return node;
};
async function api(op, params = {}, keepalive = false) {
  const res = await fetch("/api/messages", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({...params,op}), keepalive});
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || "Unable to connect"), {status:res.status});
  return data;
}
const showError = (panel, error) => {get(panel).textContent = error.message;};
let currentTab = ["groups","personal","ai-call"].includes(sessionStorage.getItem("dream-message-tab")) ? sessionStorage.getItem("dream-message-tab") : "personal";
let me = "", active = null, items = [], lastRender = "", pendingMessage = null, listFingerprint = "";
let voice = null, joiningVoice = false, listing = false, reading = false;
function selectTab(tab, focus = false) {
  currentTab = tab;
  sessionStorage.setItem("dream-message-tab", tab);
  for (const name of ["groups","ai-call","personal"]) {
    const selected = name === tab;
    get(name).hidden = !selected;
    get(name+"-tab").setAttribute("aria-selected", selected);
    get(name+"-tab").tabIndex = selected ? 0 : -1;
  }
  get("new-conversation").hidden = tab === "ai-call";
  get("new-conversation").setAttribute("aria-label", tab === "groups" ? "New group" : "New personal message");
  if (focus) get(tab+"-tab").focus();
}
for (const tab of ["groups","ai-call","personal"]) {
  get(tab+"-tab").onclick = () => selectTab(tab);
  get(tab+"-tab").onkeydown = event => {
    if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    selectTab(tab === "groups" ? "ai-call" : tab === "ai-call" ? (event.key === "ArrowLeft" ? "groups" : "personal") : "ai-call", true);
  };
}
let touch;
get("lists").ontouchstart = event => {touch = event.touches[0];};
get("lists").ontouchend = event => {
  if (!touch) return;
  const dx = event.changedTouches[0].clientX-touch.clientX;
  const dy = event.changedTouches[0].clientY-touch.clientY;
  touch = null;
  if (Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(dy)) selectTab(dx<0 ? "personal" : "groups");
};
function card(item, action, detail = "") {
  const row = button("", action);
  row.className = "conversation";
  const info = create("span");
  info.append(create("strong", item.name), create("small", detail || item.last || (item.kind === "personal" ? "" : item.kind === "private" ? "Private group" : "Public group")));
  if (item.lastAt) {
    const time = create("time", new Date(item.lastAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}));
    time.dateTime = new Date(item.lastAt).toISOString();
    info.firstChild.append(time);
  }
  row.append(create("span", item.kind === "personal" ? "@" : "#", "conversation-icon"), info);
  const end = create("span", item.unread ? String(item.unread) : "›", item.unread ? "unread" : "");
  if (item.unread) end.setAttribute("aria-label", item.unread + " unread messages");
  row.append(end);
  return row;
}
async function refreshList() {
  if (listing) return;
  listing = true;
  try {
    const data = await api("list");
    me = data.me;
    get("my-id").hidden = false;
    get("moderation").hidden = !data.moderator;
    items = data.items;
    get("new-conversation").disabled = false;
    get("sign-in").hidden = true;
    if (get("list-status").dataset.error) {
      get("list-status").textContent = "";
      delete get("list-status").dataset.error;
    }
    const fingerprint = JSON.stringify([items,data.invites]);
    if (fingerprint === listFingerprint) return;
    listFingerprint = fingerprint;
    get("group-list").replaceChildren(...items.filter(item => item.kind !== "personal").map(item => card(item, () => openRoom(item))));
    get("personal-list").replaceChildren(...items.filter(item => item.kind === "personal").map(item => card(item, () => openRoom(item))));
    get("invites").replaceChildren(...data.invites.map(item => card(item, () => joinGroup(item), "Accept group invite")));
    get("personal-empty").hidden = !!get("personal-list").childElementCount;
  } catch (error) {
    get("list-status").dataset.error = "true";
    get("new-conversation").disabled = !me || error.status === 401;
    get("sign-in").hidden = error.status !== 401;
    showError("list-status",error);
  } finally {listing = false;}
}
function openDialog(title, nodes) {
  get("dialog-title").textContent = title;
  get("dialog-status").textContent = "";
  get("dialog-body").replaceChildren(...nodes);
  if (!get("actions").open) get("actions").showModal();
}
get("close-dialog").onclick = () => get("actions").close();
async function openModeration() {
  const list = create("div","","moderation-posts");
  openDialog("Reported messages",[list]);
  try {
    const {reports} = await api("moderate",{action:"reports"});
    if (!reports.length) list.append(create("p","No reported messages."));
    for (const report of reports) {
      const row = create("article","","moderation-post");
      const change = async action => {
        try {
          await api("moderate",{action,id:report.message_id});
          if (action === "delete") return openModeration();
          get("dialog-status").textContent = "Sender muted for 10 minutes.";
        } catch(error) {showError("dialog-status",error);}
      };
      row.append(create("strong",report.name),create("p",report.body),button("Mute 10 min",() => change("mute")),button("Remove message",() => change("delete")));
      list.append(row);
    }
  } catch(error) {showError("dialog-status",error);}
}
get("moderation").onclick = openModeration;
function searchDialog(title, action) {
  const form = create("form");
  const query = create("input");
  query.placeholder = "Display name or user ID";
  query.setAttribute("aria-label", query.placeholder);
  query.required = true;
  const results = create("div");
  const search = create("button","Search","message-action");
  form.append(query,search);
  form.onsubmit = async event => {
    event.preventDefault();
    search.disabled = true;
    get("dialog-status").textContent = "";
    try {
      const data = await api("search",{query:query.value});
      results.replaceChildren(...data.items.map(player => card({...player,kind:"personal"}, () => action(player), player.id)));
      if (!data.items.length) results.append(create("p","No players found."));
    } catch(error) {showError("dialog-status",error);}
    finally {search.disabled = false;}
  };
  openDialog(title,[form,results]);
  query.focus();
}
async function openAfter(id, fallback) {
  get("actions").close();
  await refreshList();
  openRoom(items.find(item => item.id === id) || {...fallback,id});
}
async function joinGroup(item) {
  try {
    await api("join",{room:item.id});
    await openAfter(item.id,{...item,kind:item.kind || "public"});
  } catch(error) {showError(get("actions").open ? "dialog-status" : "list-status",error);}
}
get("my-id").onclick = async () => {
  try {
    await navigator.clipboard.writeText(me);
    get("list-status").textContent = "User ID copied.";
  } catch {
    get("list-status").textContent = "Your user ID is "+me;
  }
};
get("player-search-shortcut").onclick = () => searchDialog("Find a player", async player => {
  try { const result = await api("direct",{target:player.id}); await openAfter(result.id,{name:player.name,kind:"personal"}); }
  catch(error) { showError("dialog-status",error); }
});
get("new-conversation").onclick = () => {
  if (currentTab === "personal") return searchDialog("New personal message", async player => {
    try {
      const result = await api("direct",{target:player.id});
      await openAfter(result.id,{name:player.name,kind:"personal"});
    } catch(error) {showError("dialog-status",error);}
  });
  const form = create("form");
  const label = create("input");
  label.placeholder = "Group name";
  label.setAttribute("aria-label","Group name");
  label.required = true;
  label.maxLength = 48;
  const visibility = create("select");
  visibility.setAttribute("aria-label","Group visibility");
  visibility.add(new Option("Private","private"));
  visibility.add(new Option("Public","public"));
  const submit = create("button","Create","message-action");
  const groupResults = create("div");
  form.append(label,visibility,submit);
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const data = await api("create",{label:label.value,kind:visibility.value});
      await openAfter(data.id,{name:label.value,kind:visibility.value,owned:true,manages:true});
    } catch(error) {showError("dialog-status",error);}
    finally {submit.disabled = false;}
  };
  const discover = button("Find public groups", async () => {
    discover.disabled = true;
    try {
      const data = await api("discover");
      groupResults.replaceChildren(...data.items.map(item => card(item, () => joinGroup(item), "Join public group")));
      if (!data.items.length) groupResults.append(create("p","No public groups yet."));
    } catch(error) {showError("dialog-status",error);}
    finally {discover.disabled = false;}
  });
  openDialog("Groups",[form,discover,groupResults]);
};
async function groupSettings() {
  const room = active;
  const panel = create("div","","group-controls");
  const roster = create("div","","group-roster");
  const run = async (op, params, after = groupSettings) => {
    try {
      await api(op,{room:room.id,...params});
      if (active === room && get("actions").open) await after();
    } catch(error) {showError("dialog-status",error);}
  };
  if (room.manages || room.owned) panel.append(button("Invite player", () => searchDialog("Invite player", player =>
    run("invite",{target:player.id}, () => {get("dialog-status").textContent = "Invitation sent.";}))));
  if (room.owned) {
    const form = create("form");
    const label = create("input");
    label.value = room.name;
    label.maxLength = 48;
    label.required = true;
    label.setAttribute("aria-label","Group name");
    const visibility = create("select");
    visibility.setAttribute("aria-label","Group visibility");
    visibility.add(new Option("Private","private"));
    visibility.add(new Option("Public","public"));
    visibility.value = room.kind;
    const save = create("button","Save","message-action");
    form.append(label,visibility,save);
    form.onsubmit = event => {
      event.preventDefault();
      const settings = {label:label.value.trim(),kind:visibility.value};
      run("settings",settings, () => {
        Object.assign(room,{name:settings.label,kind:settings.kind});
        get("conversation-name").textContent = room.name;
        return groupSettings();
      });
    };
    panel.append(form);
  } else {
    panel.append(button("Leave group", () => {
      openDialog("Leave group?", [button("Cancel",groupSettings),button("Leave", () => run("leave",{}, () => {
        get("actions").close();
        return closeRoom();
      }))]);
    }));
  }
  openDialog(room.name,[panel,roster]);
  try {
    const {items:people} = await api("members",{room:room.id});
    for (const person of people) {
      const row = create("div","","group-member");
      row.append(create("span",person.name + (person.owner ? " · Owner" : person.admin ? " · Admin" : "")));
      if (room.owned && !person.owner) row.append(button(person.admin ? "Remove admin" : "Make admin", () =>
        run("set-admin",{target:person.id,active:!person.admin})));
      if (!person.owner && person.id !== me && (room.owned || (room.manages && !person.admin))) row.append(button("Remove", () =>
        run("remove",{target:person.id})));
      roster.append(row);
    }
  } catch(error) {if (roster.isConnected) showError("dialog-status",error);}
}
get("members").onclick = groupSettings;

function openRoom(item) {
  active = item;
  lastRender = "";
  pendingMessage = null;
  get("body").value = "";
  get("posts").replaceChildren();
  get("lists").hidden = true;
  get("message-tabs").hidden = true;
  get("conversation").hidden = false;
  get("conversation-name").textContent = item.name;
  get("members").hidden = item.kind === "personal";
  get("join-voice").hidden = item.kind === "personal";
  get("join-voice").textContent = "Join voice";
  get("conversation-status").textContent = "";
  get("composer").hidden = item.kind === "personal";
  readRoom();
}
async function readRoom() {
  const room = active;
  if (!room || reading || document.hidden) return;
  reading = true;
  try {
    const data = await api("read",{room:room.id,markRead:true});
    if (active !== room) return;
    get("join-voice").textContent = data.voiceCount ? "Join voice · "+data.voiceCount : "Join voice";
    const allowed = room.kind !== "personal" || data.consent === "accepted";
    get("composer").hidden = !allowed;
    const fingerprint = JSON.stringify([data.messages,data.consent,data.requester]);
    if (fingerprint === lastRender) return;
    const posts = get("posts");
    if (!allowed) {
      const box = create("div","","post");
      const state = data.consent;
      box.append(create("p",state==="pending" ? (data.requester===me ? "Chat request pending." : "This player sent you a chat request.") : state==="declined" ? "Chat request declined." : "Send a chat request to start messaging."));
      const act = op => async () => {
        try { await api(op,{room:room.id}); lastRender=""; await readRoom(); }
        catch(error) {showError("conversation-status",error);}
      };
      if (state==="draft") box.append(button("Send Chat Request",act("request-chat")));
      if (state==="pending" && data.requester!==me) box.append(button("Accept",act("accept-chat")),button("Decline",act("decline-chat")));
      posts.replaceChildren(box);
      lastRender=fingerprint;
      return;
    }
    const nearBottom = posts.scrollHeight-posts.scrollTop-posts.clientHeight < 100;
    posts.replaceChildren(...data.messages.map(message => {
      const mine = message.author === me;
      const post = create("article","",mine ? "post mine" : "post");
      const heading = create("small", mine ? "You" : message.name);
      if (!mine) heading.append(button("Report", async () => {
        try {
          await api("report",{room: room.id,post:message.id});
          get("conversation-status").textContent = "Message reported.";
        } catch(error) {showError("conversation-status",error);}
      }));
      post.append(heading,create("div",message.body));
      return post;
    }));
    if (!lastRender || nearBottom) posts.scrollTop = posts.scrollHeight;
    lastRender = fingerprint;
  } catch(error) {if(active === room) showError("conversation-status",error);}
  finally {reading = false;}
}
async function closeRoom() {
  if (voice) await stopVoice();
  active = null;
  get("conversation").hidden = true;
  get("lists").hidden = false;
  get("message-tabs").hidden = false;
  await refreshList();
}
get("back").onclick = closeRoom;
get("composer").onsubmit = async event => {
  event.preventDefault();
  const room = active;
  const field = get("body");
  const submit = event.currentTarget.querySelector("button");
  const body = field.value.trim();
  if (!room || !body || submit.disabled || get("composer").hidden) return;
  if (pendingMessage?.body !== body) pendingMessage = {body,nonce:crypto.randomUUID()};
  submit.disabled = true;
  try {
    await api("send",{room:room.id,...pendingMessage});
    if (active !== room) return;
    if (field.value.trim() === body) field.value = "";
    pendingMessage = null;
    get("conversation-status").textContent = "";
    await readRoom();
  } catch(error) {if(active === room) showError("conversation-status",error);}
  finally {submit.disabled = false;}
};
// Voice card uses the existing room lifecycle.
const voicePanel = get("voice-panel");
const voiceHead = voicePanel.firstElementChild;
const voiceGrid = document.createElement("div");
voiceGrid.className = "voice-grid";
const voiceControls = document.createElement("div");
voiceControls.className = "voice-controls";
const voiceFooter = document.createElement("div");
voiceFooter.className = "voice-footer";
const voiceMin = document.createElement("button");
voiceMin.type = "button";
voiceMin.textContent = "−";
voiceMin.setAttribute("aria-label","Minimize voice room");
const voiceHeader = document.createElement("div");
voiceHeader.className = "voice-head";
voicePanel.prepend(voiceHeader);
voiceHeader.append(voiceHead,voiceMin);
const voiceIcons = {
mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
micOff:'<path d="m3 3 18 18M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v3M5 10v2a7 7 0 0 0 12 5M19 10v2a7 7 0 0 1-.3 2M12 19v3M8 22h8"/>',
speaker:'<path d="M3 9v6h4l5 4V5L7 9H3Z M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
speakerOff:'<path d="M3 9v6h4l5 4V5L7 9H3Z M16 9l6 6m0-6-6 6"/>',
leave:'<path d="M3 15v-3a2 2 0 0 1 1-1.7 16 16 0 0 1 16 0 2 2 0 0 1 1 1.7v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-2a10 10 0 0 0-6 0v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>'
};
function setVoiceIcon(button, icon, label) {
button.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+voiceIcons[icon]+'</svg>';
button.setAttribute("aria-label",label); button.title=label;
Object.assign(button.style,{width:"48px",height:"48px",minWidth:"48px",minHeight:"48px",padding:"0",borderRadius:"50%",display:"inline-flex",alignItems:"center",justifyContent:"center",flex:"0 0 48px",color:"white"});
}
const speaker = document.createElement("button");
speaker.type = "button";
setVoiceIcon(speaker,"speaker","Mute speaker");
speaker.setAttribute("aria-pressed","true");
let speakerMuted = false, voiceMembers = [], voiceStarted = 0;
let meterContext, meters = new Map();
function refreshVoiceCards() {
  voiceGrid.replaceChildren();
  for (const person of voiceMembers) {
    const tile = document.createElement("div");
    tile.className = "voice-member";
    tile.dataset.connection = person.connection;
    const avatar = document.createElement("span");
    avatar.className = "voice-avatar";
    avatar.textContent = (person.name || "?").slice(0,1).toUpperCase();
    const name = document.createElement("strong");
    name.textContent = person.name || "Member";
    const state = document.createElement("small");
    state.textContent = person.connection === voice?.connection ? (voice?.stream?.getAudioTracks()[0]?.enabled ? "Mic on" : "Muted") : "Listening";
    tile.append(avatar,name,state);
    voiceGrid.append(tile);
  }
}
function resetVoiceMeters() {
  for (const m of meters.values()) {try {m.source.disconnect();m.analyser.disconnect();} catch {}}
  meters.clear();
}
voiceMin.onclick = () => {
  const mini = voicePanel.classList.toggle("minimized");
  voiceMin.textContent = mini ? "+" : "−";
  voiceMin.setAttribute("aria-label",mini ? "Expand voice room" : "Minimize voice room");
};
speaker.onclick = () => {
  speakerMuted = !speakerMuted;
  setVoiceIcon(speaker,speakerMuted ? "speakerOff" : "speaker",speakerMuted ? "Unmute speaker" : "Mute speaker");
  speaker.setAttribute("aria-pressed",String(!speakerMuted));
  for (const media of get("voice-audio").querySelectorAll("audio")) media.muted = speakerMuted;
};
voicePanel.append(voiceGrid,voiceControls,voiceFooter,get("voice-audio"));
voiceControls.append(get("mic"),speaker,get("leave-voice"));
setVoiceIcon(get("mic"),"micOff","Unmute microphone");
setVoiceIcon(get("leave-voice"),"leave","Disconnect");
get("mic").setAttribute("aria-pressed","false");
setInterval(() => {
  if (!voice) return;
  const seconds = Math.floor((Date.now()-voiceStarted)/1000);
  voiceFooter.textContent = "Voice room · " + Math.floor(seconds/60).toString().padStart(2,"0") + ":" + (seconds%60).toString().padStart(2,"0");
  for (const media of get("voice-audio").querySelectorAll("audio")) media.muted = speakerMuted;
  for (const tile of voiceGrid.children) {
    const id = tile.dataset.connection;
    const local = id === voice.connection;
    const stream = local ? voice.stream : voice.peers.get(id)?.media.srcObject;
    const track = stream?.getAudioTracks()[0];
    let speaking = false;
    if (track?.enabled && !track.muted && track.readyState === "live" && meterContext?.state === "running") {
      try {
        let m = meters.get(id);
        if (!m || m.stream !== stream) {
          if (m) {m.source.disconnect();m.analyser.disconnect();}
          const source = meterContext.createMediaStreamSource(stream);
          const analyser = meterContext.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          m = {stream,source,analyser,data:new Uint8Array(256)};
          meters.set(id,m);
        }
        m.analyser.getByteTimeDomainData(m.data);
        speaking = Math.sqrt(m.data.reduce((sum,x)=>sum+((x-128)/128)**2,0)/m.data.length) > 0.025;
      } catch {}
    }
    tile.classList.toggle("speaking",speaking);
    tile.lastElementChild.textContent = local ? (track?.enabled ? (speaking?"Speaking":"Mic on") : "Muted") : (speaking?"Speaking":"In room");
  }
  for (const [id,m] of meters) if (!voiceMembers.some(p=>p.connection===id)) {m.source.disconnect();m.analyser.disconnect();meters.delete(id);}
},160);
let voiceSoundContext;
function unlockVoiceSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return Promise.resolve(false);
    if (!voiceSoundContext || voiceSoundContext.state === "closed") voiceSoundContext = new Audio();
    return voiceSoundContext.resume().then(() => voiceSoundContext.state === "running").catch(() => false);
  } catch { return Promise.resolve(false); }
}
async function playVoiceSound(joined, ready = unlockVoiceSound()) {
  try {
    if (!await ready || voiceSoundContext?.state !== "running") return;
    const ctx = voiceSoundContext;
    const start = ctx.currentTime + 0.025;
    (joined ? [520, 780] : [780, 520]).forEach((frequency, i) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const time = start + i * 0.13;
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(0.16, time + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.17);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    });
  } catch { /* Notification failure must not interrupt voice. */ }
}

async function stopVoice() {
  const call = voice;
  voice = null;
  call?.close();
  if (call) void playVoiceSound(false);
  get("voice-panel").hidden = true;
  voicePanel.classList.remove("minimized"); voiceMin.textContent = "−"; voiceMin.setAttribute("aria-label","Minimize voice room");
  voiceMembers = []; voiceGrid.replaceChildren(); resetVoiceMeters();
  get("mic").setAttribute("aria-pressed","false");
  get("voice-people").textContent = "";
  get("join-voice").hidden = active?.kind === "personal";
  setVoiceIcon(get("mic"),"micOff","Unmute microphone");
}
get("join-voice").onclick = async () => {
  if (!active || joiningVoice || voice) return;
  const soundReady = unlockVoiceSound();
  meterContext = voiceSoundContext;
  const room = active;
  joiningVoice = true;
  get("join-voice").disabled = true;
  get("conversation-status").textContent = "";
  const call = new VoiceRoom(room.id,api,get("voice-audio"), {
    people(people) { if (voice !== call) return; voiceMembers = people; get("voice-people").textContent = people.length + " in voice"; refreshVoiceCards(); },
    status(text) {get("voice-title").textContent = text;},
    end(error) {if (voice === call) {stopVoice();showError("conversation-status",error);}}
  });
  try {
    await call.join();
    if (active !== room) {call.close();return;}
    voice = call;
    voiceStarted = Date.now(); speakerMuted = false; setVoiceIcon(speaker,"speaker","Mute speaker"); speaker.setAttribute("aria-pressed","true");
    get("join-voice").hidden = true;
    get("voice-panel").hidden = false;
    void playVoiceSound(true, soundReady);
  } catch(error) {call.close();if(active === room) showError("conversation-status",error);}
  finally {joiningVoice = false;get("join-voice").disabled = false;}
};
get("mic").onclick = async () => {
  const call = voice;
  if (!call) return;
  get("mic").disabled = true;
  try {
    const muted = await call.toggleMic();
    if (call === voice) {setVoiceIcon(get("mic"),muted ? "micOff" : "mic",muted ? "Unmute microphone" : "Mute microphone");get("mic").setAttribute("aria-pressed",String(!muted));}
  } catch(error) {showError("conversation-status",error);}
  finally {get("mic").disabled = false;}
};
get("leave-voice").onclick = stopVoice;
window.addEventListener("pagehide", () => {stopVoice();});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) active ? readRoom() : refreshList();
});
selectTab(currentTab);
const profileTarget = new URLSearchParams(location.search).get("target");
if (/^[a-f0-9]{24}$/.test(profileTarget||"")) {
  (async()=>{
    selectTab("personal");
    await refreshList();
    try {
      const result=await api("direct",{target:profileTarget});
      await refreshList();
      openRoom(items.find(item=>item.id===result.id)||{id:result.id,name:"Player",kind:"personal"});
      history.replaceState(null,"",location.pathname);
    } catch(error) {showError("list-status",error);}
  })();
} else refreshList();
setInterval(() => {if (!document.hidden) active ? readRoom() : refreshList();}, 12000);
