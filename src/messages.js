const reply = (data, status = 200) => Response.json(data, {
  status, headers: {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
});
const fail = (error, status) => reply({error}, status);
const publicId = /^[a-f0-9]{24}$/;
const roomId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const voiceLimit = 6;
const voiceLifetime = 45000;

export function messagesStore(storage, data) {
  const sql = storage.sql;
  const rows = (query, ...args) => sql.exec(query, ...args).toArray();
  const one = (query, ...args) => rows(query, ...args)[0];
  const {actor, name, op, room, target} = data;
  const now = Date.now();
  sql.exec(`CREATE TABLE IF NOT EXISTS message_requests(room TEXT PRIMARY KEY, sender TEXT NOT NULL, status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS message_users(id TEXT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS message_rooms(id TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,owner TEXT,created INTEGER NOT NULL,pair TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS message_members(room TEXT NOT NULL,user TEXT NOT NULL,read_id INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(room,user));
    CREATE INDEX IF NOT EXISTS message_members_user ON message_members(user,room);
    CREATE TABLE IF NOT EXISTS message_group_admins(room TEXT NOT NULL,user TEXT NOT NULL,PRIMARY KEY(room,user));
    CREATE TABLE IF NOT EXISTS message_invites(room TEXT NOT NULL,user TEXT NOT NULL,PRIMARY KEY(room,user));
    CREATE TABLE IF NOT EXISTS message_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL,author TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,nonce TEXT NOT NULL,UNIQUE(room,author,nonce));
    CREATE INDEX IF NOT EXISTS message_posts_room ON message_posts(room,id);
    CREATE INDEX IF NOT EXISTS message_posts_recent ON message_posts(room,author,created);
    CREATE TABLE IF NOT EXISTS message_reports(post INTEGER NOT NULL,reporter TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(post,reporter));
    CREATE TABLE IF NOT EXISTS message_mutes(user TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS message_voice(room TEXT NOT NULL,user TEXT NOT NULL,connection TEXT NOT NULL,heartbeat INTEGER NOT NULL,PRIMARY KEY(room,user));
    CREATE UNIQUE INDEX IF NOT EXISTS message_voice_connection ON message_voice(room,connection);
    CREATE TABLE IF NOT EXISTS message_signals(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL,source TEXT NOT NULL,recipient TEXT NOT NULL,payload TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS message_signals_room ON message_signals(room,recipient,id);`);
  if (op === "moderate") {
    if (data.action === "reports") return reply({reports: rows(`SELECT p.id AS message_id,r.created,u.name,p.body
      FROM message_reports r JOIN message_posts p ON p.id=r.post JOIN message_users u ON u.id=p.author
      ORDER BY r.created DESC LIMIT 100`)});
    if (data.action === "mute" && Number.isSafeInteger(data.id)) {
      const author = one("SELECT p.author FROM message_posts p JOIN message_reports r ON r.post=p.id WHERE p.id=? LIMIT 1", data.id)?.author;
      if (!author) return fail("Reported message not found", 404);
      sql.exec("INSERT INTO message_mutes VALUES(?,?) ON CONFLICT(user) DO UPDATE SET expires=excluded.expires", author, now+600000);
      return reply({ok:true});
    }
    if (data.action === "delete" && Number.isSafeInteger(data.id)) return storage.transactionSync(() => {
      sql.exec("DELETE FROM message_posts WHERE id=? AND EXISTS(SELECT 1 FROM message_reports WHERE post=?)", data.id, data.id);
      sql.exec("DELETE FROM message_reports WHERE post=?", data.id);
      return reply({ok:true});
    });
    return fail("Invalid moderation action", 400);
  }
  if (op === "rename") {
    sql.exec("UPDATE message_users SET name=? WHERE id=?", name, actor);
    return reply({ok:true});
  }
  if (one("SELECT name FROM message_users WHERE id=?", actor)?.name !== name) {
    sql.exec("INSERT INTO message_users VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name", actor, name);
  }
  const list = (query, ...values) => reply({items: rows(query, ...values)});
  if (op === "list") {
    return reply({me: actor, moderator:data.moderator === true, items: rows(`SELECT r.id,r.kind,r.owner,r.owner=? AS owned,
      (r.owner=m.user OR EXISTS(SELECT 1 FROM message_group_admins WHERE room=r.id AND user=m.user)) AS manages,
      CASE WHEN r.kind='personal' THEN COALESCE(peer.name,'Player') ELSE r.name END AS name,
      (SELECT body FROM message_posts WHERE room=r.id ORDER BY id DESC LIMIT 1) AS last,
      (SELECT COUNT(*) FROM message_posts WHERE room=r.id AND id>m.read_id AND author<>m.user) AS unread,
      (SELECT created FROM message_posts WHERE room=r.id ORDER BY id DESC LIMIT 1) AS lastAt
      FROM message_members m JOIN message_rooms r ON r.id=m.room
      LEFT JOIN message_members other ON r.kind='personal' AND other.room=r.id AND other.user<>m.user
      LEFT JOIN message_users peer ON peer.id=other.user
      WHERE m.user=? AND (r.kind<>'personal' OR EXISTS(SELECT 1 FROM message_requests q WHERE q.room=r.id AND (q.sender=m.user OR q.status<>'draft')) OR EXISTS(SELECT 1 FROM message_posts p WHERE p.room=r.id)) ORDER BY COALESCE(lastAt,r.created) DESC`, actor, actor),
      invites: rows("SELECT r.id,r.name,r.kind FROM message_invites i JOIN message_rooms r ON r.id=i.room WHERE i.user=?", actor)});
  }
  if (op === "discover") return list("SELECT id,name FROM message_rooms WHERE kind='public' ORDER BY created DESC LIMIT 100");
  if (op === "search") {
    const query = typeof data.query === "string" ? data.query.trim().slice(0, 64) : "";
    if (!query) return reply({items: []});
    return list("SELECT id,name FROM message_users WHERE id<>? AND (id=? OR instr(lower(name),lower(?))>0) ORDER BY id=? DESC,name LIMIT 20", actor, query.toLowerCase(), query, query.toLowerCase());
  }
  const addMember = id => sql.exec("INSERT OR IGNORE INTO message_members(room,user) VALUES(?,?)", id, actor);
  if (op === "create" || op === "direct") {
    let label = "", pair = null;
    const kind = op === "direct" ? "personal" : data.kind;
    if (op === "direct") {
      if (!publicId.test(target || "") || target === actor) return fail("Player not found", 404);
      if (!one("SELECT id FROM message_users WHERE id=?", target)) {
        if (typeof data.targetName !== "string" || !data.targetName.trim()) return fail("Player not found",404);
        sql.exec("INSERT OR IGNORE INTO message_users VALUES(?,?)",target,data.targetName);
      }
      pair = [actor, target].sort().join(":");
    } else {
      label = typeof data.label === "string" ? data.label.trim() : "";
      if (!label || label.length > 48 || !["public","private"].includes(kind)) return fail("Enter a group name and visibility", 400);
    }
    return storage.transactionSync(() => {
      const existing = pair && one("SELECT id FROM message_rooms WHERE pair=?", pair);
      if (existing) return reply({id: existing.id});
      if (one("SELECT COUNT(*) AS total FROM message_members WHERE user=?", actor).total >= 100) return fail("You have reached the conversation limit", 429);
      const id = crypto.randomUUID();
      sql.exec("INSERT INTO message_rooms VALUES(?,?,?,?,?,?)", id, label, kind, op === "create" ? actor : null, now, pair);
      addMember(id);
      if (pair) { sql.exec("INSERT INTO message_members(room,user) VALUES(?,?)", id, target); sql.exec("INSERT INTO message_requests VALUES(?,?,'draft')",id,actor); }
      return reply({id});
    });
  }
  if (!roomId.test(room || "")) return fail("Conversation not found", 404);
  const entry = one("SELECT * FROM message_rooms WHERE id=?", room);
  if (!entry) return fail("Conversation not found", 404);
  const member = user => one("SELECT 1 FROM message_members WHERE room=? AND user=?", room, user);
  if (op === "join") {
    if (entry.kind === "personal") return fail("Conversation not found", 404);
    if (entry.kind !== "public" && !one("SELECT 1 FROM message_invites WHERE room=? AND user=?", room, actor)) return fail("Invitation required", 403);
    return storage.transactionSync(() => {
      if (!member(actor) && one("SELECT COUNT(*) AS total FROM message_members WHERE user=?", actor).total >= 100) return fail("You have reached the conversation limit", 429);
      addMember(room);
      sql.exec("DELETE FROM message_invites WHERE room=? AND user=?", room, actor);
      return reply({ok:true});
    });
  }
  if (!member(actor)) return fail("Conversation not found", 404);
  const request = entry.kind === "personal" ? one("SELECT sender,status FROM message_requests WHERE room=?",room) : null;
  const consent = entry.kind !== "personal" ? "accepted" : request?.status || "draft";
  if (["request-chat","accept-chat","decline-chat"].includes(op)) {
    if (entry.kind !== "personal") return fail("Personal conversation required",400);
    if (op === "request-chat") {
      if (consent !== "draft") return fail("Request already processed",409);
      sql.exec("INSERT INTO message_requests VALUES(?,?,'pending') ON CONFLICT(room) DO UPDATE SET sender=excluded.sender,status='pending' WHERE status='draft'",room,actor);
    } else {
      if (consent !== "pending" || request.sender === actor) return fail("Only the recipient can respond",403);
      sql.exec("UPDATE message_requests SET status=? WHERE room=?",op==="accept-chat"?"accepted":"declined",room);
    }
    return reply({ok:true});
  }
  const owns = entry.owner === actor;
  const manages = owns || !!one("SELECT 1 FROM message_group_admins WHERE room=? AND user=?", room, actor);
  if (op === "leave" || op === "remove" || op === "set-admin") {
    if (entry.kind === "personal") return fail("Action is available for groups only", 400);
    const user = op === "leave" ? actor : target;
    if (!publicId.test(user || "") || user === entry.owner || !member(user)) return fail("Choose a group member other than the owner", 400);
    const isAdmin = !!one("SELECT 1 FROM message_group_admins WHERE room=? AND user=?", room, user);
    if ((op === "remove" && (!manages || (!owns && isAdmin))) || (op === "set-admin" && !owns)) return fail("Group permissions required", 403);
    return storage.transactionSync(() => {
      if (op === "set-admin" && data.active === true) {
        sql.exec("INSERT OR IGNORE INTO message_group_admins VALUES(?,?)", room, user);
      } else {
        sql.exec("DELETE FROM message_group_admins WHERE room=? AND user=?", room, user);
      }
      if (op !== "set-admin") {
        sql.exec("DELETE FROM message_members WHERE room=? AND user=?", room, user);
        sql.exec("DELETE FROM message_voice WHERE room=? AND user=?", room, user);
      }
      return reply({ok:true});
    });
  }
  if (op === "members" && entry.kind !== "personal") return list(`SELECT u.id,u.name,u.id=? AS owner, a.user IS NOT NULL AS admin
    FROM message_members m JOIN message_users u ON u.id=m.user
    LEFT JOIN message_group_admins a ON a.room=m.room AND a.user=m.user WHERE m.room=? ORDER BY owner DESC,admin DESC,u.name`, entry.owner, room);
  if (op === "settings") {
    const label = typeof data.label === "string" ? data.label.trim() : "";
    if (!owns) return fail("Only the group owner can edit settings", 403);
    if (!label || label.length > 48 || !["public","private"].includes(data.kind)) return fail("Enter a group name and visibility", 400);
    sql.exec("UPDATE message_rooms SET name=?,kind=? WHERE id=?", label, data.kind, room);
    return reply({ok:true});
  }
  if (op === "invite") {
    if (!manages || !publicId.test(target || "")) return fail("Group permissions required", 403);
    if (!one("SELECT id FROM message_users WHERE id=?", target)) return fail("Player not found", 404);
    if (one("SELECT 1 FROM message_members WHERE room=? AND user=?", room, target)) return fail("Already a group member", 409);
    sql.exec("INSERT OR IGNORE INTO message_invites VALUES(?,?)", room, target);
    return reply({ok:true});
  }
  if (op === "read") {
    const messages = rows(`SELECT p.id,p.author,p.body,p.created,u.name FROM message_posts p
      JOIN message_users u ON u.id=p.author WHERE p.room=? ORDER BY p.id DESC LIMIT 100`, room).reverse();
    const lastId = messages.at(-1)?.id;
    if (lastId && data.markRead === true) sql.exec("UPDATE message_members SET read_id=? WHERE room=? AND user=? AND read_id<?", lastId, room, actor, lastId);
    const voiceCount = entry.kind === "personal" ? 0 : one("SELECT COUNT(*) AS total FROM message_voice WHERE room=? AND heartbeat>?", room, now-voiceLifetime).total;
    return reply({messages:consent==='accepted'?messages:[], voiceCount, consent, requester:request?.sender||null});
  }
  if (op === "send") {
    if(consent !== "accepted") return fail("Chat request must be accepted first",403);
    if (one("SELECT 1 FROM message_mutes WHERE user=? AND expires>?", actor, now)) return fail("Messaging is temporarily muted", 403);
    const body = typeof data.body === "string" ? data.body.trim() : "";
    if (!body || body.length > 500 || !roomId.test(data.nonce || "")) return fail("Enter a valid message", 400);
    if (one("SELECT 1 FROM message_posts WHERE room=? AND author=? AND nonce=?", room, actor, data.nonce)) return reply({ok:true});
    if (one("SELECT 1 FROM message_posts WHERE room=? AND author=? AND created>?", room, actor, now-800)) return fail("Please wait before sending again", 429);
    sql.exec("INSERT INTO message_posts(room,author,body,created,nonce) VALUES(?,?,?,?,?)", room, actor, body, now, data.nonce);
    return reply({ok:true});
  }
  if (op === "report") {
    if (!Number.isSafeInteger(data.post) || !one("SELECT 1 FROM message_posts WHERE room=? AND id=?", room, data.post)) return fail("Message not found", 404);
    sql.exec("INSERT OR IGNORE INTO message_reports VALUES(?,?,?)", data.post, actor, now);
    return reply({ok:true});
  }
  if (entry.kind === "personal" || !roomId.test(data.connection || "")) return fail("Voice room unavailable", 404);
  const connection = data.connection;
  if (op === "voice-join") {
    return storage.transactionSync(() => {
      sql.exec("DELETE FROM message_voice WHERE room=? AND heartbeat<=?", room, now-voiceLifetime);
      sql.exec("DELETE FROM message_signals WHERE room=? AND created<?", room, now-voiceLifetime*2);
      const current = one("SELECT connection FROM message_voice WHERE room=? AND user=?", room, actor);
      if (!current && one("SELECT COUNT(*) AS total FROM message_voice WHERE room=?", room).total >= voiceLimit) return fail("Voice room is full", 409);
      const reused = one("SELECT user FROM message_voice WHERE room=? AND connection=?", room, connection);
      if (reused && reused.user !== actor) return fail("Voice session ID is already in use", 409);
      sql.exec("INSERT INTO message_voice VALUES(?,?,?,?) ON CONFLICT(room,user) DO UPDATE SET connection=excluded.connection,heartbeat=excluded.heartbeat", room, actor, connection, now);
      return reply({ok:true});
    });
  }
  if (op === "voice-leave") {
    sql.exec("DELETE FROM message_voice WHERE room=? AND user=? AND connection=?", room, actor, connection);
    return reply({ok:true});
  }
  if (!one("SELECT 1 FROM message_voice WHERE room=? AND user=? AND connection=? AND heartbeat>?", room, actor, connection, now-voiceLifetime)) return fail("Voice session ended. Join again.", 409);
  if (op === "voice-poll") {
    sql.exec("UPDATE message_voice SET heartbeat=? WHERE room=? AND user=? AND connection=?", now, room, actor, connection);
    sql.exec("DELETE FROM message_signals WHERE room=? AND recipient=? AND (id<=? OR created<?)", room, connection, Number.isSafeInteger(data.after) ? data.after : 0, now-voiceLifetime*2);
    return reply({
      people: rows("SELECT v.connection,u.name FROM message_voice v JOIN message_users u ON u.id=v.user WHERE v.room=? AND v.heartbeat>? ORDER BY v.connection", room, now-voiceLifetime),
      signals: rows("SELECT id,source,payload FROM message_signals WHERE room=? AND recipient=? ORDER BY id LIMIT 50", room, connection)
    });
  }
  if (op === "voice-signal") {
    if (!roomId.test(target || "") || target === connection || !one("SELECT 1 FROM message_voice WHERE room=? AND connection=? AND heartbeat>?", room, target, now-voiceLifetime)) return fail("Participant left", 404);
    const signal = data.signal;
    if (!["offer","answer"].includes(signal?.type) || typeof signal.sdp !== "string" || signal.sdp.length > 16000) return fail("Invalid voice signal", 400);
    if (one("SELECT COUNT(*) AS total FROM message_signals WHERE room=? AND source=? AND created>?", room, connection, now-5000).total >= 24) return fail("Too many voice signals", 429);
    sql.exec("INSERT INTO message_signals(room,source,recipient,payload,created) VALUES(?,?,?,?,?)", room, connection, target, JSON.stringify(signal), now);
    return reply({ok:true});
  }
  return fail("Unknown action", 400);
}

