/* ===================== บอททดสอบ (ใช้ในห้องควบคุมแอดมิน) =====================
   บอทแต่ละตัวต่อเซิร์ฟเวอร์เหมือนผู้เล่นจริง: เดินไปทางขวา หยุดรอที่กั้น ตอบคำถามที่ซุ้ม
   ไปรอที่จุดเริ่มวิ่ง แล้ววิ่งแข่งเข้าเส้นชัยเมื่อแอดมินกด "เริ่มวิ่ง!"
   บอทอยู่ในแท็บนี้เท่านั้น ปิดหน้าห้องควบคุม = บอทออกจากเกมทั้งหมด */
window.QW_Bots = (function () {
  const BOOTHS = window.QW_BOOTHS, L = window.QW_LAYOUT;
  const RACE = BOOTHS.length, COUNTDOWN = 3000;
  const COLORS = ["#fff4e0", "#ffcfa3", "#ffe797", "#cfe8a8", "#ace0d6", "#b5d8f7", "#d8c9f2", "#fcc6da"];
  const ACCS = ["none", "straw", "bandana", "sprout", "cap", "carrot", "flower"];
  const gateX = (i) => (i < RACE ? BOOTHS[i].x - L.GATE_OFFSET : L.RACE_START);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // แต่ละซุ้มสุ่มว่าบอทชอบข้อไหน (มีข้อนำ ข้อรอง ข้อท้าย) ผลโหวต live จะได้เห็นแนวโน้มชัด ๆ
  const LEAN = BOOTHS.map((b) => {
    const w = b.choices.map((_, j) => (j === 0 ? 0.55 : j === 1 ? 0.3 : 0.15 / Math.max(1, b.choices.length - 2)));
    for (let i = w.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
    return w;
  });
  // ความชอบของบอทค่อย ๆ เปลี่ยนไปเรื่อย ๆ → เปอร์เซ็นต์ขยับตลอด บางทีข้อนำก็สลับกัน
  function drift() {
    for (const w of LEAN) {
      for (let j = 0; j < w.length; j++) w[j] = Math.max(0.05, w[j] + rnd(-0.07, 0.07));
      const sum = w.reduce((a, v) => a + v, 0);
      for (let j = 0; j < w.length; j++) w[j] /= sum;
    }
  }
  // ซุ้มที่กำลังตอบกันอยู่ = ซุ้มล่าสุดที่แอดมินเปิดที่กั้น
  const liveIdx = (b) => { for (let i = RACE - 1; i >= 0; i--) if (b.gates[i]) return i; return -1; };
  function castVote(b, i) {
    const bo = BOOTHS[i];
    if (bo.answer || b.ws.readyState !== 1) return;
    b.ws.send(JSON.stringify({ t: "vote", k: window.QW_boothKey(bo), n: bo.choices.length, c: lean(i) }));
    b.nextVote = performance.now() + rnd(3000, 10000);
  }
  const lean = (i) => { let r = Math.random(); const w = LEAN[i]; for (let j = 0; j < w.length; j++) { r -= w[j]; if (r < 0) return j; } return w.length - 1; };

  let room = "main", vote = true, seq = 0, timer = null, onChange = () => {};
  const bots = new Set();

  function makeBot() {
    const n = ++seq;
    const b = {
      n, name: "Bot " + String(n).padStart(2, "0"),
      look: { color: pick(COLORS), acc: pick(ACCS) },
      pid: "bot" + Math.random().toString(36).slice(2, 12),
      x: L.START_X - rnd(0, 120), c: 0, fin: false, gates: [], raceAt: 0,
      speed: rnd(200, 280),            // ความเร็วเดิน
      raceSpeed: rnd(55, 200),         // ความเร็ววิ่งแข่ง (คนแตะช้า ~ แตะหลายนิ้ว)
      think: 0,                        // เวลาที่ยังยืนตอบคำถามอยู่ (ms) สุ่ม 2–14 วินาที โหวตจะได้ทยอยเข้าแบบ live
      lag: rnd(0, 90),                 // ยืนห่างที่กั้นนิดหน่อย จะได้ไม่ทับกันหมด
      sent: null, lastSend: 0, ws: null, ready: false,
    };
    const ws = new WebSocket(`${window.QW_SERVER}/ws?room=${encodeURIComponent(room)}`);
    b.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: "hello", name: b.name, look: b.look, x: Math.round(b.x), f: 1, c: 0, fin: false, pid: b.pid }));
    };
    ws.onmessage = (e) => {
      // แท็บที่ถูกพับไว้ เบราว์เซอร์จะหน่วง setInterval → ใช้ข้อความจากเซิร์ฟเวอร์ช่วยขยับบอทด้วย
      if (performance.now() - last > 90) loop();
      if (e.data === "pong") return;
      const m = JSON.parse(e.data);
      if (m.t === "welcome") { b.ready = true; setGates(b, m.gates, true); onChange(); }
      else if (m.t === "gates") setGates(b, m.g);
      else if (m.t === "round") { b.c = 0; b.fin = false; b.think = 0; b.x = L.START_X - rnd(0, 120); b.gates = []; setGates(b, m.g, true); }
      else if (m.t === "full") { b.full = true; }
    };
    ws.onclose = () => { bots.delete(b); onChange(); };
    bots.add(b);
    return b;
  }

  function setGates(b, g, quiet) {
    g = Array.isArray(g) ? g : [];
    const wasRace = !!b.gates[RACE];
    b.gates = g.map(Boolean);
    if (b.gates[RACE] && !wasRace) b.raceAt = quiet ? 0 : performance.now() + COUNTDOWN;
  }

  function step(b, dt, now) {
    if (!b.ready) return;
    // ตอบซุ้มที่เปิดล่าสุดไปแล้ว → เปลี่ยนใจโหวตใหม่ทุก 3–10 วินาที (จนกว่าแอดมินจะเริ่มวิ่งแข่ง)
    const li = liveIdx(b);
    if (vote && li >= 0 && b.c > li && !b.gates[RACE] && now >= (b.nextVote || 0)) castVote(b, li);
    if (b.fin) return;
    let target, speed = b.speed;
    if (b.think > 0) {                         // ยืนตอบคำถามที่ซุ้ม
      b.think -= dt * 1000;
      if (b.think <= 0) {
        if (vote) castVote(b, b.c);
        b.c++;
        b.ws.send(JSON.stringify({ t: "p", c: b.c }));
      }
      return send(b, now, false);
    }
    if (b.c < RACE) {
      const stopAt = BOOTHS[b.c].x - 46;
      target = b.gates[b.c] ? stopAt : gateX(b.c) - 66 - b.lag;
      if (b.gates[b.c] && b.x >= stopAt - 1) { b.think = rnd(2000, 14000); return send(b, now, false); }
    } else if (b.gates[RACE] && now >= b.raceAt) {
      target = L.FINISH_X; speed = b.raceSpeed;
      if (b.x >= L.FINISH_X - 1) { b.fin = true; b.ws.send(JSON.stringify({ t: "fin" })); return send(b, now, false); }
    } else target = gateX(RACE) - 66 - b.lag;
    const before = b.x;
    if (b.x < target) b.x = Math.min(target, b.x + speed * dt);
    send(b, now, b.x !== before);
  }

  function send(b, now, walking) {
    const x = Math.round(b.x);
    const s = b.sent;
    if (s && s.x === x && s.w === walking) return;
    if (walking && now - b.lastSend < 100) return;
    if (b.ws.readyState !== 1) return;
    b.ws.send(JSON.stringify({ t: "m", x, f: 1, w: walking }));
    b.sent = { x, w: walking }; b.lastSend = now;
  }

  let last = 0, lastDrift = 0;
  function loop() {
    const now = performance.now();
    if (now - lastDrift > 3000) { lastDrift = now; drift(); }
    const dt = Math.min(3, (now - last) / 1000); last = now;
    for (const b of bots) step(b, dt, now);
  }

  return {
    // เพิ่มบอท n ตัว (ทยอยเข้าทีละตัว ไม่ให้เซิร์ฟเวอร์สะดุด)
    add(n, opts) {
      room = opts.room; vote = opts.vote !== false; onChange = opts.onChange || onChange;
      if (!timer) { last = performance.now(); timer = setInterval(loop, 50); }
      for (let i = 0; i < n; i++) setTimeout(makeBot, i * 120);
    },
    setVote(v) { vote = !!v; },
    clear() {
      for (const b of bots) { try { b.ws.close(1000, "bye"); } catch {} }
      bots.clear(); seq = 0; onChange();
    },
    count: () => [...bots].filter((b) => b.ready).length,
  };
})();
