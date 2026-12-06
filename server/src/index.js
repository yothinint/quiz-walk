// เซิร์ฟเวอร์ผู้เล่นหลายคนของเกม "เดินตอบคำถาม"
// Cloudflare Worker + Durable Object: หนึ่งห้อง = หนึ่ง Durable Object, คุยกันด้วย WebSocket
import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 40;
const WORLD_MAX_X = 5000;
const EMOTES = ["wave", "heart", "haha"];
const ACCS = ["none", "straw", "bandana", "sprout", "cap", "carrot", "flower", "party", "bow", "crown", "horns"];

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      if (req.headers.get("Upgrade") !== "websocket") {
        return new Response("expected websocket", { status: 426 });
      }
      const room =
        (url.searchParams.get("room") || "main").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "main";
      const stub = env.ROOM.get(env.ROOM.idFromName("room:" + room));
      return stub.fetch(req);
    }
    if (url.pathname === "/votes") {
      const room =
        (url.searchParams.get("room") || "main").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "main";
      const stub = env.ROOM.get(env.ROOM.idFromName("room:" + room));
      return stub.fetch(req);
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
  const color = /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : "#ff8a65";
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

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // ตอบ ping อัตโนมัติโดยไม่ต้องปลุก Durable Object
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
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
    const joined = this.ctx.getWebSockets().filter((s) => s !== server && s.deserializeAttachment()?.joined).length;
    if (joined >= MAX_PLAYERS) {
      server.send(JSON.stringify({ t: "full" }));
      server.close(1013, "room full");
    } else {
      server.serializeAttachment({ id: crypto.randomUUID().slice(0, 8), joined: false });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  others(ws) {
    return this.ctx.getWebSockets().filter((s) => s !== ws && s.deserializeAttachment()?.joined);
  }

  broadcast(ws, msg) {
    const data = JSON.stringify(msg);
    for (const s of this.others(ws)) {
      try { s.send(data); } catch {}
    }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const a = ws.deserializeAttachment();
    if (!a) return;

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
        players: this.others(ws).map((s) => pub(s.deserializeAttachment())),
        fin: fin.map((f) => ({ name: f.name, look: f.look })),
      }));
      if (first) this.broadcast(ws, { t: "join", p: pub(a) });
      return;
    }
    if (!a.joined) return;

    switch (m.t) {
      case "m":
        a.x = num(m.x, 0, WORLD_MAX_X, a.x);
        a.f = m.f === -1 ? -1 : 1;
        a.w = !!m.w;
        ws.serializeAttachment(a);
        this.broadcast(ws, { t: "m", id: a.id, x: a.x, f: a.f, w: a.w });
        break;
      case "p":
        a.c = num(m.c, 0, 50, a.c);
        ws.serializeAttachment(a);
        this.broadcast(ws, { t: "p", id: a.id, c: a.c });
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
        }
        ws.send(JSON.stringify({ t: "votes", k: key, c: v.c }));
        break;
      }
      case "reset":
        a.c = 0;
        a.fin = false;
        ws.serializeAttachment(a);
        this.broadcast(ws, { t: "p", id: a.id, c: 0 });
        break;
      case "fin": {
        const fin = (await this.ctx.storage.get("fin")) || [];
        let rank = fin.findIndex((f) => f.id === a.id) + 1;
        if (!rank) {
          fin.push({ id: a.id, name: a.name, look: a.look });
          if (fin.length > 100) fin.shift();
          rank = fin.length;
          await this.ctx.storage.put("fin", fin);
        }
        a.fin = true;
        ws.serializeAttachment(a);
        const msg = { t: "fin", id: a.id, name: a.name, look: a.look, rank };
        ws.send(JSON.stringify(msg));
        this.broadcast(ws, msg);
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
      this.broadcast(ws, { t: "leave", id: a.id });
    }
    // ห้องว่างแล้ว → ล้างตารางเส้นชัย เริ่มรอบใหม่
    if (this.others(ws).length === 0) await this.ctx.storage.delete("fin");
  }

  async webSocketClose(ws) { await this.leave(ws); }
  async webSocketError(ws) { await this.leave(ws); }
}
