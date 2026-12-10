// เซิร์ฟเวอร์ผู้เล่นหลายคนของเกม "เดินตอบคำถาม"
// Cloudflare Worker + Durable Object: หนึ่งห้อง = หนึ่ง Durable Object, คุยกันด้วย WebSocket
import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 80;
const WORLD_MAX_X = 10000;
const TICK_MS = 100; // รวมตำแหน่งทุกคนแล้วส่งพร้อมกัน 10 ครั้ง/วินาที
const MAX_GATES = 10;
const EMOTES = ["wave", "heart", "haha"];
const ACCS = ["none", "straw", "bandana", "sprout", "cap", "carrot", "flower", "party", "bow", "crown", "horns"];

const roomOf = (url) =>
  (url.searchParams.get("room") || "main").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "main";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName("room:" + roomOf(url))).fetch(req);
    }
    if (url.pathname === "/votes") {
      return env.ROOM.get(env.ROOM.idFromName("room:" + roomOf(url))).fetch(req);
    }
    return new Response("quiz-walk server ok", { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
};

function cleanName(s) {
  s = String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
  return s || "ผู้เล่น";
}
function cleanLook(l) {
  l = l || {};
  const color = /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : "#fff4e0";
  const acc = ACCS.includes(l.acc) ? l.acc : "none";
  return { color, acc };
}
function num(v, lo, hi, d = 0) {
  v = Number(v);
  if (!Number.isFinite(v)) return d;
  return Math.max(lo, Math.min(hi, Math.round(v)));
}
function pub(a) {
  return { id: a.id, name: a.name, look: a.look, x: a.x, f: a.f, w: a.w, c: a.c };
}
function sameKey(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    // ตอบ ping อัตโนมัติโดยไม่ต้องปลุก Durable Object
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.moved = new Map(); // id → [x, f, w] ที่ยังไม่ได้ส่ง
    this.tick = null;
    this.adminTimer = null;
  }

  async fetch(req) {
    // ผลโหวตทั้งหมดของห้องนี้ (สำหรับหน้า results.html)
    if (new URL(req.url).pathname === "/votes") {
      const all = await this.ctx.storage.list({ prefix: "v:" });
      const out = {};
      for (const [k, v] of all) out[k.slice(2)] = v.c;
      return new Response(JSON.stringify(out), {
        headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" },
      });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (this.players().length >= MAX_PLAYERS && !new URL(req.url).searchParams.get("admin")) {
      server.send(JSON.stringify({ t: "full" }));
      server.close(1013, "room full");
    } else {
      server.serializeAttachment({ id: crypto.randomUUID().slice(0, 8), joined: false });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- ตัวช่วย ----------
  players(except) {
    return this.ctx.getWebSockets().filter((s) => s !== except && s.deserializeAttachment()?.joined);
  }
  admins() {
    return this.ctx.getWebSockets().filter((s) => s.deserializeAttachment()?.admin);
  }
  broadcast(except, msg) {
    const data = JSON.stringify(msg);
    for (const s of this.players(except)) { try { s.send(data); } catch {} }
  }
  // ผลโหวตแบบ live: รวมโหวตที่เข้ามาภายใน 0.4 วินาทีแล้วส่งให้ทุกคนในห้องทีเดียว
  queueVotes(key, c) {
    (this.voteQ ||= new Map()).set(key, c);
    if (this.voteTimer) return;
    this.voteTimer = setTimeout(() => {
      this.voteTimer = null;
      for (const [k, cc] of this.voteQ) this.broadcast(null, { t: "votes", k, c: cc, live: 1 });
      this.voteQ.clear();
    }, 400);
  }
  async gates() {
    const g = (await this.ctx.storage.get("gates")) || [];
    return Array.from({ length: MAX_GATES }, (_, i) => !!g[i]);
  }
  // ส่งตำแหน่งที่เปลี่ยนแบบรวมก้อน แทนการส่งทีละข้อความ (n คน = n ข้อความ/รอบ แทน n×n)
  queueMove(a) {
    this.moved.set(a.id, [a.x, a.f, a.w ? 1 : 0]);
    if (!this.tick) this.tick = setTimeout(() => this.flushMoves(), TICK_MS);
  }
  flushMoves() {
    this.tick = null;
    if (!this.moved.size) return;
    const p = [];
    for (const [id, v] of this.moved) p.push([id, ...v]);
    this.moved.clear();
    const data = JSON.stringify({ t: "s", p });
    for (const s of this.players()) { try { s.send(data); } catch {} }
  }
  // ---------- ห้องควบคุม ----------
  async adminState() {
    const fin = (await this.ctx.storage.get("fin")) || [];
    return {
      t: "state",
      gates: await this.gates(),
      players: this.players().map((s) => {
        const a = s.deserializeAttachment();
        return { id: a.id, name: a.name, look: a.look, x: a.x, c: a.c, rank: a.rank || 0 };
      }),
      fin: fin.map((f) => ({ name: f.name, look: f.look })),
    };
  }
  pushAdmin() {
    if (this.adminTimer) return;
    this.adminTimer = setTimeout(async () => {
      this.adminTimer = null;
      const admins = this.admins();
      if (!admins.length) return;
      const data = JSON.stringify(await this.adminState());
      for (const s of admins) { try { s.send(data); } catch {} }
    }, 300);
  }
  async adminMessage(ws, m) {
    switch (m.t) {
      case "state":
        ws.send(JSON.stringify(await this.adminState()));
        return;
      case "gate": {
        const i = num(m.i, 0, MAX_GATES - 1, -1);
        if (i < 0) return;
        const g = await this.gates();
        g[i] = !!m.open;
        await this.ctx.storage.put("gates", g);
        this.broadcast(null, { t: "gates", g });
        break;
      }
      case "round": {
        // เริ่มรอบใหม่: ปิดที่กั้นทุกอัน ล้างตารางเส้นชัย ส่งทุกคนกลับจุดเริ่ม
        await this.ctx.storage.put("gates", []);
        await this.ctx.storage.delete("fin");
        for (const s of this.players()) {
          const a = s.deserializeAttachment();
          a.c = 0; a.fin = false; a.rank = 0;
          s.serializeAttachment(a);
        }
        this.broadcast(null, { t: "round", g: await this.gates() });
        break;
      }
      case "clearvotes": {
        const all = await this.ctx.storage.list({ prefix: "v:" });
        await this.ctx.storage.delete([...all.keys()]);
        this.broadcast(null, { t: "votesclear" });
        break;
      }
    }
    ws.send(JSON.stringify(await this.adminState()));
  }

  // ---------- ข้อความจากผู้เล่น ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const a = ws.deserializeAttachment();
    if (!a) return;

    if (m.t === "admin") {
      // กันเดารหัส: ใส่ผิดแล้วต้องรอ 3 วินาทีก่อนลองใหม่ (ลองระหว่างนั้น = ไม่ตรวจ ปฏิเสธเลย)
      const now = Date.now();
      if (now - (this.lastFail || 0) < 3000 || !sameKey(String(m.key || ""), this.env.ADMIN_KEY)) {
        this.lastFail = now;
        ws.send(JSON.stringify({ t: "denied" }));
        ws.close(1008, "denied");
        return;
      }
      a.admin = true; a.joined = false;
      ws.serializeAttachment(a);
      ws.send(JSON.stringify(await this.adminState()));
      return;
    }
    if (a.admin) return this.adminMessage(ws, m);

    if (m.t === "hello") {
      a.name = cleanName(m.name);
      a.look = cleanLook(m.look);
      a.x = num(m.x, 0, WORLD_MAX_X);
      a.f = m.f === -1 ? -1 : 1;
      a.w = false;
      a.c = num(m.c, 0, 50);
      a.fin = !!m.fin;
      // รหัสผู้เล่นถาวร (เก็บใน localStorage) ใช้กันโหวตซ้ำ
      if (typeof m.pid === "string" && /^[a-z0-9]{6,24}$/.test(m.pid)) a.pid = m.pid;
      const first = !a.joined;
      a.joined = true;
      ws.serializeAttachment(a);
      const fin = (await this.ctx.storage.get("fin")) || [];
      ws.send(JSON.stringify({
        t: "welcome",
        id: a.id,
        players: this.players(ws).map((s) => pub(s.deserializeAttachment())),
        fin: fin.map((f) => ({ name: f.name, look: f.look })),
        gates: await this.gates(),
      }));
      if (first) this.broadcast(ws, { t: "join", p: pub(a) });
      this.pushAdmin();
      return;
    }
    if (!a.joined) return;

    switch (m.t) {
      case "m":
        a.x = num(m.x, 0, WORLD_MAX_X, a.x);
        a.f = m.f === -1 ? -1 : 1;
        a.w = !!m.w;
        ws.serializeAttachment(a);
        this.queueMove(a);
        break;
      case "p":
        a.c = num(m.c, 0, 50, a.c);
        ws.serializeAttachment(a);
        this.broadcast(ws, { t: "p", id: a.id, c: a.c });
        this.pushAdmin();
        break;
      case "e":
        if (EMOTES.includes(m.e)) this.broadcast(ws, { t: "e", id: a.id, e: m.e });
        break;
      case "vote": {
        // นับโหวตคำถามความเห็น: k = รหัสคำถาม (เปลี่ยนเองเมื่อแก้ข้อความ), n = จำนวนตัวเลือก, c = ข้อที่เลือก
        const key = String(m.k || "");
        const n = num(m.n, 2, 8, 0);
        const ch = num(m.c, -1, 7, -1);
        if (!/^[a-z0-9-]{1,32}$/.test(key) || !n || ch < 0 || ch >= n) return;
        const sk = "v:" + key;
        let v = await this.ctx.storage.get(sk);
        if (!v || !Array.isArray(v.c) || v.c.length !== n) v = { c: Array(n).fill(0), by: {} };
        const prev = a.pid ? v.by[a.pid] : undefined;
        if (prev !== ch) {
          if (prev !== undefined) v.c[prev] = Math.max(0, v.c[prev] - 1); // เปลี่ยนใจ → ย้ายโหวต
          v.c[ch]++;
          if (a.pid && (prev !== undefined || Object.keys(v.by).length < 5000)) v.by[a.pid] = ch;
          await this.ctx.storage.put(sk, v);
          this.queueVotes(key, v.c);
        }
        ws.send(JSON.stringify({ t: "votes", k: key, c: v.c }));
        break;
      }
      case "reset":
        a.c = 0; a.fin = false; a.rank = 0;
        ws.serializeAttachment(a);
        this.broadcast(ws, { t: "p", id: a.id, c: 0 });
        this.pushAdmin();
        break;
      case "fin": {
        const fin = (await this.ctx.storage.get("fin")) || [];
        let rank = fin.findIndex((f) => f.id === a.id) + 1;
        if (!rank) {
          fin.push({ id: a.id, name: a.name, look: a.look });
          if (fin.length > 200) fin.shift();
          rank = fin.length;
          await this.ctx.storage.put("fin", fin);
        }
        a.fin = true; a.rank = rank;
        ws.serializeAttachment(a);
        const msg = { t: "fin", id: a.id, name: a.name, look: a.look, rank };
        ws.send(JSON.stringify(msg));
        this.broadcast(ws, msg);
        this.pushAdmin();
        break;
      }
    }
  }

  async leave(ws) {
    const a = ws.deserializeAttachment();
    try { ws.close(1000, "bye"); } catch {}
    if (a?.joined) {
      a.joined = false;
      try { ws.serializeAttachment(a); } catch {}
      this.moved.delete(a.id);
      this.broadcast(ws, { t: "leave", id: a.id });
      this.pushAdmin();
    }
    // ตารางเส้นชัยไม่ล้างเองแล้ว — แอดมินกด "เริ่มรอบใหม่" เพื่อล้าง
  }

  async webSocketClose(ws) { await this.leave(ws); }
  async webSocketError(ws) { await this.leave(ws); }
}
