(() => {
"use strict";

/* ===================== ปรับแต่งเกมตรงนี้ =====================
   คำถามที่ซุ้มอยู่ในไฟล์ questions.js                            */
const BOOTHS = window.QW_BOOTHS;
const LAYOUT = window.QW_LAYOUT || {};          // ผังโลกอยู่ใน questions.js
const START_X = LAYOUT.START_X || 240;          // จุดเกิด
const FINISH_X = LAYOUT.FINISH_X || 4700;       // เส้นชัย
const WORLD_W = LAYOUT.WORLD_W || 5100;         // ความยาวโลก
const GATE_OFFSET = LAYOUT.GATE_OFFSET || 175;  // ที่กั้น (แอดมินเปิด) อยู่ก่อนกลางซุ้มกี่พิกเซล
const RACE_START = LAYOUT.RACE_START || 1920;   // จุดเริ่มวิ่งแข่ง (ที่กั้นอันสุดท้าย แอดมินกดเริ่มพร้อมกัน)
const RACE_GATE = BOOTHS.length;                // ลำดับของที่กั้นจุดเริ่มวิ่ง (ต่อจากซุ้มสุดท้าย)
const COUNTDOWN = 3;                            // นับถอยหลังก่อนออกตัว (วินาที)
const SPEED = 260;     // ความเร็วเดิน (พิกเซล/วินาที)
const GATE_GAP = 46;   // หยุดหน้าซุ้มกี่พิกเซล
// ช่วงวิ่งแข่งหลังซุ้มสุดท้าย: ความเร็ว = จำนวนแตะต่อวินาที × RACE_PX (แตะพร้อมกันนับได้สูงสุด 3 นิ้ว)
const RACE_PX = 13, RACE_MAX_RATE = 24, RACE_WINDOW = 0.8;
// โบนัสลับ: จำนวนข้อที่ตอบตรงกับคนส่วนใหญ่ → เร็วขึ้น 0 / 2 / 5 / 7 / 9 / 10% (ไม่แจ้งผู้เล่น)
const BONUS = [1, 1.02, 1.05, 1.07, 1.09, 1.10];
/* ============================================================ */

const COLORS = ["#fff4e0", "#ffcfa3", "#ffe797", "#cfe8a8", "#ace0d6", "#b5d8f7", "#d8c9f2", "#fcc6da"]; // โทนพาสเทล
// สีชุดเก่า (เข้มกว่า) ที่อาจบันทึกไว้ในเครื่องผู้เล่น → เปลี่ยนเป็นสีพาสเทลที่ตรงกัน
const OLD_COLORS = { "#ffb36b": "#ffcfa3", "#ffd966": "#ffe797", "#9ccc65": "#cfe8a8", "#4db6ac": "#ace0d6",
  "#64b5f6": "#b5d8f7", "#b39ddb": "#d8c9f2", "#f48fb1": "#fcc6da" };
const ACCS = [["none", "None"], ["straw", "Straw hat"], ["bandana", "Bandana"], ["sprout", "Sprout"], ["cap", "Cap"],
  ["carrot", "Carrot clip"], ["flower", "Flower crown"]];
const EMOTES = { wave: "👋", heart: "❤️", haha: "😂" };
const PRAISE = ["Great job!", "Correct! 🎉", "Awesome!", "Nailed it!"];
const SOFT = ["So close! Try again", "No worries, try another one", "Almost! Pick another"];
const ASK = ["Let's give it a try!", "This one's easy~", "You've got this!", "Answer right to move on"];
const FONT = '"Mitr", system-ui, sans-serif';

const params = new URLSearchParams(location.search);
const ROOM = (params.get("room") || "main").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "main";
const SERVER = window.QW_SERVER;
// รหัสผู้เล่นถาวรของเครื่องนี้ ใช้กันโหวตซ้ำ (เล่นซ้ำแล้วเลือกใหม่ = เปลี่ยนโหวต ไม่นับเพิ่ม)
const PID = (() => {
  let p = "";
  try { p = localStorage.getItem("qw-pid") || ""; } catch {}
  if (!/^[a-z0-9]{6,24}$/.test(p)) {
    p = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
    try { localStorage.setItem("qw-pid", p); } catch {}
  }
  return p;
})();

const $ = (id) => document.getElementById(id);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------------- สถานะ ---------------- */
const me = { id: null, name: "", look: { color: COLORS[0], acc: "straw" }, x: START_X, f: 1, w: false, c: 0, fin: false,
  phase: 0, emote: null, emoteT: 0, seed: Math.random() * 4 };
const others = new Map();
let finishers = [];
let myRank = 0;
let started = false, quizOpen = false, finishOpen = false, quizIdx = -1, quizLocked = false;
let camX = 0, t = 0;
const input = { left: false, right: false, kl: false, kr: false };
let gatesOpen = [];                 // ที่กั้นหน้าซุ้มแต่ละซุ้ม (true = แอดมินเปิดแล้ว)
const gateFx = {};                  // i → เวลาที่เริ่มเปิด (ใช้ทำแอนิเมชัน)
let picks = [];                     // ข้อที่ผู้เล่นเลือกในแต่ละซุ้ม
let matched = [];                   // ซุ้มไหนตอบตรงกับคนส่วนใหญ่
let racing = false, raceV = 0, raceGoT = -9, raceStartAt = -9;
const taps = [];                    // เวลาที่แตะในช่วงวิ่งแข่ง
const speedMult = () => BONUS[Math.min(BONUS.length - 1, matched.filter(Boolean).length)];
const particles = [];
const dust = []; // ฝุ่นฟุ้งหลังเท้าตอนวิ่งแข่ง
let dustT = 0;

/* ---------------- canvas ---------------- */
const cv = $("game");
const c = cv.getContext("2d");
let W = 0, H = 0, DPR = 1, GY = 0;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  GY = Math.round(H - Math.max(130, H * 0.24));
}
addEventListener("resize", resize);
resize();

/* ---------------- ภาพกราฟิก (img/ สร้างจาก tools/prepare_art.py) ----------------
   ถ้าโหลดภาพไม่ครบ เกมจะวาดแบบเดิม (รูปทรงง่าย ๆ) แทนอัตโนมัติ                          */
const ART_V = 4;
const IMG = {};
let artReady = false;
const ART_NAMES = ["sky", "hills", "ground", "body", "body-tired", "boots", "booth", "finish", "host-ok", "host-happy", "host-oops",
  "sign", "tree", "scarecrow", "barrow", "fence", "basket", "can", "flowers", ...ACCS.slice(1).map((a) => "acc-" + a[0])];
Promise.all(ART_NAMES.map((n) => new Promise((res) => {
  const im = new Image();
  im.onload = () => { IMG[n] = im; res(true); };
  im.onerror = () => res(false);
  im.src = `img/${n}.webp?v=${ART_V}`;
}))).then((ok) => { artReady = ok.every(Boolean); });
// ตำแหน่งในภาพ body.webp (320x284): จุดยืน = (160, 312) รวมรองเท้า · ของแต่งหัว = [กลาง x, กลาง y, กว้าง, หมุน]
const BODY_S = 0.2375; // หน่วยภาพ → พิกเซลบนจอ (ตัวกว้าง ~76px)
const ACC_POS = {
  straw: [148, 30, 290, 0], bandana: [150, 100, 340, 0], sprout: [148, -22, 110, 0],
  cap: [165, 26, 270, 0], carrot: [92, 50, 110, -0.3], flower: [150, 22, 255, 0],
};
// ลงสีขนตัวละคร: เฉพาะส่วนสีครีมอ่อน (ตา แก้ม ปาก เส้นขอบ คงสีเดิม)
const tintCache = {};
function tinted(hex, tired) {
  const key = hex + (tired ? "t" : "");
  if (tintCache[key]) return tintCache[key];
  const im = tired ? IMG["body-tired"] : IMG.body, cv2 = document.createElement("canvas");
  cv2.width = im.width; cv2.height = im.height;
  const x2 = cv2.getContext("2d");
  x2.drawImage(im, 0, 0);
  try {
    const d = x2.getImageData(0, 0, cv2.width, cv2.height), px = d.data;
    const n = parseInt(hex.slice(1), 16), tr = (n >> 16) / 247, tg = ((n >> 8) & 255) / 238, tb = (n & 255) / 226;
    const sm = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
      const w = sm(140, 200, lum) * (1 - sm(45, 85, sat));
      if (w <= 0) continue;
      px[i] = r + (clamp(r * tr, 0, 255) - r) * w;
      px[i + 1] = g + (clamp(g * tg, 0, 255) - g) * w;
      px[i + 2] = b + (clamp(b * tb, 0, 255) - b) * w;
    }
    x2.putImageData(d, 0, 0);
  } catch {}
  return (tintCache[key] = cv2);
}
// เหงื่อหยดกระเด็นจากหัวด้านหลังตอนวิ่งแข่ง (วนตามจังหวะก้าว)
function drawSweat(ctx, S, phase) {
  for (let k = 0; k < 2; k++) {
    const u = ((phase / (Math.PI * 2) + k * 0.5) % 1 + 1) % 1; // 0→1
    const x = (-150 - u * 90) * S, y = (-250 + u * 10 + u * u * 90) * S;
    ctx.save(); ctx.globalAlpha = Math.min(1, (1 - u) * 1.6); ctx.translate(x, y);
    ctx.rotate(-0.6 - u * 0.5); ctx.scale(S * 7, S * 7);
    ctx.fillStyle = "#8fd3ff"; ctx.strokeStyle = "#4a9fd8"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.quadraticCurveTo(3.6, 0, 0, 3.4); ctx.quadraticCurveTo(-3.6, 0, 0, -5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.ellipse(-0.9, 0, 0.8, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
function drawCharArt(ctx, x, y, look, f, phase, walking, tired) {
  const S = BODY_S;
  const s = walking ? Math.sin(phase) : 0;
  const bob = walking ? Math.abs(Math.sin(phase)) * 5 : Math.sin(phase * 0.5) * 1.2;
  const sq = walking ? 1 + Math.sin(phase * 2) * 0.035 : 1 + Math.sin(phase * 0.5) * 0.015;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = "rgba(60,40,20,.18)"; ell(ctx, 0, 0, 28 - bob, 6);
  ctx.scale(f, 1);
  // รองเท้า
  const bw = 150 * S, bh = bw * IMG.boots.height / IMG.boots.width;
  ctx.save(); ctx.translate((165 - 160) * S + s * 2, 0); ctx.rotate(s * 0.08);
  ctx.drawImage(IMG.boots, -bw / 2, -bh, bw, bh); ctx.restore();
  // ตัว + ของแต่งหัว (ยืด-ยุบนิด ๆ ตอนเดิน)
  ctx.translate(0, -28 * S - bob);
  ctx.scale(1 / Math.sqrt(sq), sq);
  ctx.drawImage(tinted(look.color, tired), -160 * S, -284 * S, 320 * S, 284 * S);
  const a = ACC_POS[look.acc], ai = IMG["acc-" + look.acc];
  if (a && ai) {
    const w = a[2] * S, h = w * ai.height / ai.width;
    ctx.save();
    ctx.translate((a[0] - 160) * S, (a[1] - 284) * S); ctx.rotate(a[3]);
    ctx.drawImage(ai, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  if (tired) drawSweat(ctx, S, phase); // วาดทีหลังของแต่งหัว จะได้ไม่ถูกบัง
  ctx.restore();
}

// วาดภาพซ้ำต่อกันแนวนอน สลับกลับด้านทุกแผ่น ทำให้รอยต่อเนียนเสมอ
function tileX(im, scale, par, top) {
  const w = im.width * scale, h = im.height * scale, off = camX * par;
  for (let k = Math.floor(off / w); k * w - off < W; k++) {
    const x = Math.round(k * w - off);
    if (((k % 2) + 2) % 2) { c.save(); c.translate(x + w, top); c.scale(-1, 1); c.drawImage(im, 0, 0, w + 1, h); c.restore(); }
    else c.drawImage(im, x, top, w + 1, h);
  }
}
const GROUND_S = 0.38, GROUND_PATH = 225; // แถวพิกเซลของกลางทางเดินในภาพ ground
// ของตกแต่งข้างทาง: วางเรียงอัตโนมัติตลอดโลก เว้นช่วงซุ้ม ที่กั้น จุดเริ่มวิ่ง และเส้นชัย (เพิ่ม/ย้ายซุ้มแล้วไม่ต้องแก้ตรงนี้)
const DECOR = (() => {
  const seq = [["tree", 150], ["flowers", 50], ["fence", 55], ["tree", 150], ["scarecrow", 110], ["flowers", 50],
    ["barrow", 70], ["tree", 150], ["basket", 55], ["can", 42]];
  const busy = [[START_X - 190, START_X + 40], [RACE_START - 110, RACE_START + 200], [FINISH_X - 200, FINISH_X + 200],
    ...BOOTHS.map((b) => [b.x - GATE_OFFSET - 100, b.x + 170])];
  const out = [];
  for (let x = 80, k = 0; x < WORLD_W; x += 130 + ((k * 37) % 70)) {
    if (busy.some(([a, b]) => x > a && x < b)) continue;
    const [n, h] = seq[k++ % seq.length];
    out.push([n, x, h]);
  }
  return out;
})();
function drawSceneArt() {
  const PY = GY + 20; // เส้นที่ตัวละครยืน
  c.fillStyle = "#4bb8b0"; c.fillRect(0, 0, W, H);
  const sky = IMG.sky, ss = Math.max((W + WORLD_W * 0.06) / sky.width, (PY + 40) / sky.height);
  tileX(sky, ss, 0.06, Math.max(PY + 40 - sky.height * ss, -sky.height * ss * 0.2));
  const hs = clamp(H / 1450, 0.45, 0.8);
  tileX(IMG.hills, hs, 0.3, PY - 40 - IMG.hills.height * hs);
  const gtop = PY - GROUND_PATH * GROUND_S, gh = IMG.ground.height * GROUND_S;
  c.fillStyle = "#4e321f"; c.fillRect(0, gtop + gh - 2, W, H);
  tileX(IMG.ground, GROUND_S, 1, gtop);
  // ของตกแต่งยืนอยู่หลังทางเดิน
  const back = PY - (GROUND_PATH - 160) * GROUND_S + 4;
  for (const [n, wx, hgt] of DECOR) {
    const im = IMG[n], w = hgt * im.width / im.height, sx = wx - camX;
    if (sx < -w || sx > W + w) continue;
    c.drawImage(im, sx - w / 2, back - hgt, w, hgt);
  }
  const sw = 92, sh = sw * IMG.sign.height / IMG.sign.width, sgx = START_X - 120 - camX;
  c.drawImage(IMG.sign, sgx - sw / 2, back - sh, sw, sh);
  c.fillStyle = "#6b4426"; c.font = `600 16px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("Start", sgx - 2, back - sh * 0.74);
}
function drawBoothArt(b, i, sx, done) {
  const PY = GY + 20, im = IMG.booth, w = 300, h = w * im.height / im.width, x0 = sx - w / 2, y0 = PY - 14 - h;
  c.drawImage(im, x0, y0, w, h);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = done ? "#2e7d32" : "#7a4a22"; c.font = `600 ${done ? 22 : 24}px ${FONT}`;
  c.fillText(done ? `Booth ${i + 1} ✓` : `Booth ${i + 1}`, sx, y0 + h * 0.135);
  const bx = x0 + w * 0.205, by = y0 + h * 0.865;
  c.fillStyle = done ? "#b9f6ca" : "#fff";
  c.font = `600 ${done ? 24 : 28}px ${FONT}`;
  c.fillText(done ? "✓" : "?", bx, by + (done ? 0 : Math.sin(t * 3) * 2));
}
function drawFinishArt(sx) {
  const PY = GY + 20, im = IMG.finish, w = 330, h = w * im.height / im.width, y0 = PY + 4 - h;
  c.drawImage(im, sx - w / 2, y0, w, h);
  c.fillStyle = "#fff"; c.font = `600 22px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("🏁 Finish", sx, y0 + h * 0.19);
}

// ที่กั้นหน้าซุ้ม: ปิดไว้จนกว่าแอดมินจะกดเปิดในห้องควบคุม (admin.html)
const gateX = (i) => (i < BOOTHS.length ? BOOTHS[i].x - GATE_OFFSET : RACE_START);
// เส้นเริ่มวิ่งบนทางเดิน + ป้ายธง (อยู่ตลอด)
function drawStartLine(sx) {
  const PY = GY + 20;
  c.save();
  c.fillStyle = "rgba(255,255,255,.85)";
  for (let k = 0; k < 6; k++) { c.beginPath(); c.ellipse(sx + 30 + k * 1.5, PY - 8 + k * 7, 5, 3.2, 0, 0, Math.PI * 2); c.fill(); }
  // เสาธงสูงกว่าป้ายรอ จะได้ไม่ทับกัน
  c.fillStyle = "#7a4a22"; rr(c, sx + 80, PY - 168, 6, 162, 3); c.fill();
  const wave = Math.sin(t * 3) * 2;
  c.fillStyle = "#ff8a3d"; c.beginPath(); c.moveTo(sx + 86, PY - 168); c.lineTo(sx + 186, PY - 166 + wave);
  c.lineTo(sx + 176, PY - 152 + wave); c.lineTo(sx + 186, PY - 138 + wave); c.lineTo(sx + 86, PY - 140); c.closePath(); c.fill();
  c.fillStyle = "#fff"; c.font = `600 14px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("🏁 Race start", sx + 131, PY - 153 + wave / 2);
  c.restore();
}
function drawGate(i, sx) {
  let k = 0; // 0 = ปิด → 1 = เปิดหมด (ลอยขึ้นแล้วจางหาย)
  if (gatesOpen[i]) {
    if (gateFx[i] === undefined) return;
    k = clamp((t - gateFx[i]) / 0.9, 0, 1);
    if (k >= 1) return;
  }
  const e = k * k, PY = GY + 20;
  c.save();
  c.globalAlpha = 1 - e;
  c.translate(sx, PY - 4 - e * 90);
  c.rotate(e * 0.35);
  const h = 88;
  if (artReady) {
    const im = IMG.fence, w = h * im.width / im.height;
    c.drawImage(im, -w / 2, -h, w, h);
  } else {
    c.fillStyle = "#a47a55";
    c.fillRect(-48, -h, 10, h); c.fillRect(38, -h, 10, h);
  }
  // ไม้คานลายขาว-แดง 2 แผ่น
  const bw = 140;
  for (const by of [-h * 0.66, -h * 0.34]) {
    c.save(); rr(c, -bw / 2, by, bw, 16, 6); c.clip();
    c.fillStyle = "#fff"; c.fillRect(-bw / 2, by, bw, 16);
    c.fillStyle = "#e4572e";
    for (let x = -bw / 2 - 16; x < bw / 2; x += 22) { c.beginPath(); c.moveTo(x, by + 16); c.lineTo(x + 11, by + 16); c.lineTo(x + 27, by); c.lineTo(x + 16, by); c.closePath(); c.fill(); }
    c.restore();
    c.strokeStyle = "rgba(90,50,30,.5)"; c.lineWidth = 1.5; rr(c, -bw / 2, by, bw, 16, 6); c.stroke();
  }
  // ป้ายรอ (แกว่งนิด ๆ) เยื้องขวา ไม่ให้ทับป้ายชื่อคนที่ยืนรอ
  c.save(); c.translate(34, -h - 4); c.rotate(Math.sin(t * 2) * 0.05);
  c.font = `600 14px ${FONT}`;
  const label = i === RACE_GATE ? "⏳ Wait for the start" : "⏳ Opening soon", lw = c.measureText(label).width + 22;
  c.fillStyle = "#fff8ec"; c.strokeStyle = "#e4572e"; c.lineWidth = 2.5;
  rr(c, -lw / 2, -28, lw, 28, 10); c.fill(); c.stroke();
  c.fillStyle = "#b2401c"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(label, 0, -13);
  c.restore();
  c.restore();
}

/* ---------------- วาดตัวละคร ---------------- */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); }
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawAcc(ctx, acc, f) {
  ctx.lineWidth = 2;
  if (acc === "party") {
    ctx.save(); ctx.translate(-f * 3, -54); ctx.rotate(-f * 0.15);
    ctx.fillStyle = "#7e57c2"; ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.lineTo(0, -26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#ffd54f"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(7, -9); ctx.moveTo(-4, -14); ctx.lineTo(4, -16); ctx.stroke();
    ctx.fillStyle = "#ff7043"; ell(ctx, 0, -27, 4.5, 4.5);
    ctx.restore();
  } else if (acc === "bow") {
    ctx.save(); ctx.translate(13 * -f + f * 4, -53);
    ctx.fillStyle = "#ff5c8a";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-12, -8); ctx.lineTo(-12, 8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, -8); ctx.lineTo(12, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e0436f"; ell(ctx, 0, 0, 4, 4);
    ctx.restore();
  } else if (acc === "crown") {
    ctx.fillStyle = "#ffc93c"; ctx.strokeStyle = "#e0a000";
    ctx.beginPath(); ctx.moveTo(-13, -52); ctx.lineTo(-14, -68); ctx.lineTo(-6, -60); ctx.lineTo(0, -71); ctx.lineTo(6, -60);
    ctx.lineTo(14, -68); ctx.lineTo(13, -52); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e53970"; ell(ctx, 0, -57, 2.6, 2.6);
  } else if (acc === "sprout") {
    ctx.strokeStyle = "#4e9a3f"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -56); ctx.quadraticCurveTo(f * 2, -64, 0, -70); ctx.stroke();
    ctx.fillStyle = "#7cc85a"; ell(ctx, -7, -72, 8, 4.5, 0.5); ell(ctx, 7, -72, 8, 4.5, -0.5);
  } else if (acc === "horns") {
    ctx.fillStyle = "#fff3d6"; ctx.strokeStyle = "#d9c49c";
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 8, -54); ctx.quadraticCurveTo(s * 18, -62, s * 17, -72); ctx.lineTo(s * 16, -52); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }
}

// mood: "ok" | "happy" | "oops"
function drawChar(ctx, x, y, look, f, phase, walking, tt, seed = 0, mood = "ok", tired = false) {
  if (artReady) return drawCharArt(ctx, x, y, look, f, phase, walking, tired);
  const col = look.color;
  const s = walking ? Math.sin(phase) : 0;
  const bob = walking ? -Math.abs(Math.sin(phase)) * 5 : Math.sin(phase * 0.5) * 1.2;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = "rgba(70,45,20,.16)"; ell(ctx, 0, 1, 24, 6);
  ctx.fillStyle = shade(col, -50);
  ell(ctx, -10 + s * 7, -5, 9, 6); ell(ctx, 10 - s * 7, -5, 9, 6);
  ctx.translate(0, bob);
  // แขน
  ctx.fillStyle = shade(col, -18);
  ell(ctx, -24, -24 - s * 3, 6, 8, 0.4); ell(ctx, 24, -24 + s * 3, 6, 8, -0.4);
  // ตัว
  ctx.fillStyle = col; ctx.strokeStyle = shade(col, -60); ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, -31, 25, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,.35)"; ell(ctx, f * 3, -23, 15, 12);
  // หน้า
  const ex = f * 5;
  const blink = ((tt + seed) % 4) < 0.12;
  for (const dx of [-8, 8]) {
    ctx.fillStyle = "#fff"; ell(ctx, ex + dx, -37, 6.5, blink ? 1.3 : 7.5);
    if (!blink) {
      ctx.fillStyle = "#3a2a20"; ell(ctx, ex + dx + f * 1.8, -36, 3.3, 4);
      ctx.fillStyle = "#fff"; ell(ctx, ex + dx + f * 1.8 + 1.2, -37.6, 1.2, 1.2);
    }
  }
  ctx.fillStyle = "rgba(255,110,140,.45)"; ell(ctx, ex - 16, -27, 4.5, 3); ell(ctx, ex + 16, -27, 4.5, 3);
  ctx.strokeStyle = "#3a2a20"; ctx.lineWidth = 2; ctx.lineCap = "round";
  if (mood === "happy") {
    ctx.fillStyle = "#a33b3b"; ctx.beginPath(); ctx.arc(ex, -28, 5.5, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (mood === "oops") {
    ctx.beginPath(); ctx.ellipse(ex, -26, 3, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(ex, -29.5, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  drawAcc(ctx, look.acc, f);
  ctx.restore();
}

function drawTag(x, y, name, isMe, stars, total) {
  c.font = `500 14px ${FONT}`;
  const label = name + (stars ? (total > 3 ? `  ⭐${Math.min(stars, total)}` : "  " + "⭐".repeat(Math.min(stars, total))) : "");
  const w = c.measureText(label).width + 18;
  c.fillStyle = isMe ? "rgba(255,138,61,.95)" : "rgba(255,248,236,.92)";
  rr(c, x - w / 2, y - 22, w, 24, 12); c.fill();
  if (!isMe) { c.strokeStyle = "#ecdcc4"; c.lineWidth = 1.5; c.stroke(); }
  c.fillStyle = isMe ? "#fff" : "#4a3626"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(label, x, y - 9.5);
}

function drawEmote(x, y, e, life) {
  const a = Math.min(1, life * 3);
  const up = (1 - Math.min(1, life)) * -4;
  c.globalAlpha = a;
  c.fillStyle = "#fff"; ell(c, x, y + up, 20, 18);
  c.beginPath(); c.moveTo(x - 6, y + 14 + up); c.lineTo(x, y + 24 + up); c.lineTo(x + 5, y + 14 + up); c.fill();
  c.font = `22px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(EMOTES[e] || "", x, y + up + 1);
  c.globalAlpha = 1;
}

/* ---------------- ฉาก ---------------- */
const clouds = Array.from({ length: 8 }, (_, i) => ({ x: i * 420 + Math.random() * 200, y: 40 + Math.random() * 120, s: 0.7 + Math.random() * 0.6 }));
const trees = DECOR.filter((d) => d[0] === "tree").map((d) => d[1]);
let seedN = 7; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
const flowers = Array.from({ length: 60 }, () => ({ x: rnd() * WORLD_W, dy: 14 + rnd() * 40, col: pick(["#ff7aa2", "#ffd54f", "#fff", "#b39ddb"]) }));

function drawSky() {
  const g = c.createLinearGradient(0, 0, 0, GY);
  g.addColorStop(0, "#a9e2ff"); g.addColorStop(1, "#fff1d6");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(255,221,120,.35)"; ell(c, W - 110, 90, 60, 60);
  c.fillStyle = "#ffe07a"; ell(c, W - 110, 90, 40, 40);
  c.fillStyle = "rgba(255,255,255,.9)";
  const span = W + 500;
  for (const cl of clouds) {
    const sx = ((cl.x - camX * 0.15) % span + span) % span - 200;
    ell(c, sx, cl.y, 46 * cl.s, 18 * cl.s); ell(c, sx - 26 * cl.s, cl.y + 4, 28 * cl.s, 14 * cl.s);
    ell(c, sx + 22 * cl.s, cl.y - 8 * cl.s, 30 * cl.s, 20 * cl.s);
  }
}
function drawHills(par, base, amp, col, k) {
  c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
  for (let sx = 0; sx <= W + 10; sx += 10) {
    const wx = sx + camX * par;
    c.lineTo(sx, base - Math.sin(wx * k) * amp - Math.sin(wx * k * 2.7 + 1) * amp * 0.35);
  }
  c.lineTo(W, H); c.closePath(); c.fill();
}
function drawGround() {
  c.fillStyle = "#8fd16a"; c.fillRect(0, GY - 6, W, H - GY + 6);
  c.fillStyle = "#7cc35a"; c.fillRect(0, GY - 6, W, 6);
  c.fillStyle = "#e9cf9c"; c.fillRect(0, GY + 6, W, 26);
  c.fillStyle = "#dcbd85";
  for (let wx = Math.floor(camX / 60) * 60; wx < camX + W + 60; wx += 60) ell(c, wx - camX + 20, GY + 19, 8, 2.5);
  for (const fl of flowers) {
    const sx = fl.x - camX; if (sx < -10 || sx > W + 10) continue;
    c.fillStyle = fl.col; ell(c, sx, GY + 32 + fl.dy, 3.5, 3.5);
    c.fillStyle = "#ffb300"; ell(c, sx, GY + 32 + fl.dy, 1.4, 1.4);
  }
}
function drawTree(sx) {
  c.fillStyle = "#9b7653"; rr(c, sx - 7, GY - 70, 14, 72, 5); c.fill();
  c.fillStyle = "#5fb75a"; ell(c, sx, GY - 92, 40, 34); ell(c, sx - 26, GY - 72, 26, 22); ell(c, sx + 26, GY - 74, 26, 22);
  c.fillStyle = "rgba(255,255,255,.18)"; ell(c, sx - 10, GY - 104, 16, 10);
}
function drawSign(sx) {
  c.fillStyle = "#9b7653"; c.fillRect(sx - 4, GY - 60, 8, 62);
  c.fillStyle = "#f6d9a8"; c.strokeStyle = "#9b7653"; c.lineWidth = 3;
  c.beginPath(); c.moveTo(sx - 40, GY - 76); c.lineTo(sx + 28, GY - 76); c.lineTo(sx + 44, GY - 62); c.lineTo(sx + 28, GY - 48);
  c.lineTo(sx - 40, GY - 48); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "#6b4a2f"; c.font = `500 15px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("Start →", sx, GY - 61);
}

function drawBooth(b, i, sx, done) {
  const L = sx - 72, R = sx + 72, top = GY - 175;
  // เสา
  c.fillStyle = "#a47a55"; c.strokeStyle = "#7d5a3c"; c.lineWidth = 2;
  rr(c, L - 9, top, 18, 177, 6); c.fill(); c.stroke();
  rr(c, R - 9, top, 18, 177, 6); c.fill(); c.stroke();
  // โค้ง
  c.strokeStyle = "#8a6544"; c.lineWidth = 16; c.lineCap = "round";
  c.beginPath(); c.moveTo(L - 6, top + 8); c.quadraticCurveTo(sx, top - 46, R + 6, top + 8); c.stroke();
  // พวงดอกไม้บนโค้ง
  const fc = done ? ["#7cd67a", "#fff59d", "#a5d6a7"] : ["#ff8fb1", "#ffd54f", "#b39ddb", "#80deea"];
  for (let k = 0; k <= 10; k++) {
    const u = k / 10, px = (1 - u) * (1 - u) * (L - 6) + 2 * (1 - u) * u * sx + u * u * (R + 6);
    const py = (1 - u) * (1 - u) * (top + 8) + 2 * (1 - u) * u * (top - 46) + u * u * (top + 8);
    c.fillStyle = fc[k % fc.length]; ell(c, px, py, 6, 6);
  }
  // ธงราว
  for (let k = 0; k < 6; k++) {
    const px = L + 16 + k * 22;
    c.fillStyle = ["#ff8a65", "#ffd54f", "#66bb6a", "#42a5f5", "#ab47bc", "#ec407a"][k];
    c.beginPath(); c.moveTo(px - 8, top + 24); c.lineTo(px + 8, top + 24); c.lineTo(px, top + 38); c.closePath(); c.fill();
  }
  c.strokeStyle = "rgba(90,60,40,.5)"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(L + 6, top + 22); c.quadraticCurveTo(sx, top + 30, R - 6, top + 22); c.stroke();
  // ป้าย
  c.fillStyle = done ? "#d7f2d0" : "#fff3c4"; c.strokeStyle = done ? "#6bb85f" : "#d9a441"; c.lineWidth = 3;
  rr(c, sx - 60, top - 62, 120, 40, 12); c.fill(); c.stroke();
  c.fillStyle = done ? "#2e7d32" : "#7a5320"; c.font = `600 17px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(done ? `Booth ${i + 1} ✓` : `Booth ${i + 1}`, sx, top - 42);
  // เชือกกั้น + ป้าย ?
  if (!done) {
    c.strokeStyle = "#c0392b"; c.lineWidth = 4;
    c.beginPath(); c.moveTo(L + 8, GY - 58); c.quadraticCurveTo(sx, GY - 36, R - 8, GY - 58); c.stroke();
    const sw = Math.sin(t * 2.2) * 0.12;
    c.save(); c.translate(sx, GY - 47); c.rotate(sw);
    c.fillStyle = "#fff"; c.strokeStyle = "#c0392b"; c.lineWidth = 2.5; rr(c, -16, 0, 32, 32, 8); c.fill(); c.stroke();
    c.fillStyle = "#c0392b"; c.font = `600 22px ${FONT}`; c.fillText("?", 0, 17);
    c.restore();
  }
}
function drawFinish(sx) {
  const L = sx - 80, R = sx + 80, top = GY - 190;
  c.fillStyle = "#eee"; c.strokeStyle = "#999"; c.lineWidth = 2;
  rr(c, L - 8, top, 16, 192, 5); c.fill(); c.stroke(); rr(c, R - 8, top, 16, 192, 5); c.fill(); c.stroke();
  const bw = R - L + 30, sq = 12;
  for (let row = 0; row < 3; row++) for (let col = 0; col * sq < bw; col++) {
    c.fillStyle = (row + col) % 2 ? "#333" : "#fff"; c.fillRect(L - 15 + col * sq, top - 10 + row * sq, sq, sq);
  }
  c.fillStyle = "#ff8a3d"; rr(c, sx - 62, top - 52, 124, 36, 12); c.fill();
  c.fillStyle = "#fff"; c.font = `600 18px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("🏁 Finish", sx, top - 33);
}

function drawMiniMap() {
  if (W < 520 && !racing) return; // จอแคบ: แสดงเฉพาะตอนวิ่งแข่ง
  const w = Math.min(380, W - 48), x0 = (W - w) / 2, y0 = H < 560 ? 54 : 60;
  c.fillStyle = "rgba(255,248,236,.85)"; rr(c, x0 - 10, y0 - 12, w + 20, 24, 12); c.fill();
  c.strokeStyle = "#e3cfae"; c.lineWidth = 4; c.lineCap = "round";
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + w, y0); c.stroke();
  const px = (wx) => x0 + (wx / WORLD_W) * w;
  c.font = `11px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  BOOTHS.forEach((b, i) => { c.fillStyle = i < me.c ? "#66bb6a" : "#d9a441"; ell(c, px(b.x), y0, 5, 5); });
  c.fillText("🏁", px(FINISH_X), y0 - 1);
  for (const o of others.values()) { c.fillStyle = o.look.color; ell(c, px(o.rx), y0, 4, 4); }
  c.fillStyle = me.look.color; c.strokeStyle = "#4a3626"; c.lineWidth = 2;
  c.beginPath(); c.arc(px(me.x), y0, 5.5, 0, Math.PI * 2); c.fill(); c.stroke();
}

/* ---------------- อนุภาค (คอนเฟตติ) ---------------- */
function burst(wx, wy, n = 40) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260;
    particles.push({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 180, life: 1.4 + Math.random() * 0.6,
      col: pick(["#ff8a65", "#ffd54f", "#66bb6a", "#42a5f5", "#ab47bc", "#ec407a"]), r: Math.random() * 6, s: 4 + Math.random() * 4 });
  }
}

/* ---------------- อัปเดตและวาด ---------------- */
let lastSend = 0, sent = { x: -1, f: 0, w: null }, gateToastT = -9;
function update(dt) {
  t += dt;
  const blocked = !started || quizOpen || finishOpen;
  let nx;
  if (racing && raceStartAt > 0 && t >= raceStartAt && $("tapBtn").classList.contains("wait")) {
    $("tapBtn").classList.remove("wait");
    burst(gateX(RACE_GATE), GY - 70, 40);
  }
  if (racing) {
    // วิ่งแข่ง: ยิ่งแตะถี่ (และหลายนิ้วพร้อมกัน สูงสุด 3) ยิ่งเร็ว
    while (taps.length && t - taps[0] > RACE_WINDOW) taps.shift();
    const rate = Math.min(RACE_MAX_RATE, taps.length / RACE_WINDOW);
    const target = blocked || t < raceStartAt ? 0 : rate * RACE_PX * speedMult();
    raceV += (target - raceV) * Math.min(1, dt * (target > raceV ? 8 : 3));
    if (raceV < 3) raceV = 0;
    me.w = raceV > 12;
    if (me.w) me.f = 1;
    nx = me.x + raceV * dt;
  } else {
    const dir = blocked ? 0 : (input.left || input.kl ? -1 : 0) + (input.right || input.kr ? 1 : 0);
    me.w = dir !== 0;
    if (dir) me.f = dir;
    nx = me.x + dir * SPEED * speedMult() * dt;
    const booth = BOOTHS[me.c];
    if (!me.fin && me.c <= RACE_GATE && !gatesOpen[me.c] && dir > 0) {
      // ที่กั้นยังปิดอยู่ → เดินผ่านไม่ได้ (หน้าซุ้ม หรือจุดเริ่มวิ่ง)
      const stop = gateX(me.c) - 66;
      if (nx > stop) {
        nx = Math.max(me.x, Math.min(nx, stop));
        if (t - gateToastT > 4) {
          gateToastT = t;
          toast(me.c === RACE_GATE ? "Wait at the start line — everyone starts together ⏳" : "Not yet! The team will open the gate soon ⏳");
        }
      }
    }
    if (booth && nx >= booth.x - GATE_GAP) {
      nx = booth.x - GATE_GAP;
      if (dir > 0 && !quizOpen) openQuiz(me.c);
    }
  }
  me.x = clamp(nx, 40, WORLD_W - 40);
  if (!me.fin && me.x >= FINISH_X) reachFinish();
  me.phase += dt * (me.w ? (racing ? 7 + raceV / 30 : 11) : 3);
  if (racing && raceV > 70 && (dustT -= dt) <= 0) {
    dustT = clamp(0.12 - raceV / 6000, 0.04, 0.12);
    dust.push({ x: me.x - 22 + Math.random() * 8, y: GY + 14 + Math.random() * 4, vx: -30 - Math.random() * 40, vy: -18 - Math.random() * 20,
      r: 5 + Math.random() * 4 + raceV / 120, life: 0.55 });
  }
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i];
    d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 30 * dt; d.r += dt * 14; d.life -= dt;
    if (d.life <= 0) dust.splice(i, 1);
  }
  if (me.emoteT > 0) me.emoteT -= dt;

  for (const o of others.values()) {
    o.rx += (o.tx - o.rx) * Math.min(1, dt * 10);
    const walking = o.w || Math.abs(o.tx - o.rx) > 2;
    o.phase += dt * (walking ? 11 : 3);
    o.walking = walking;
    o.dx += ((walking ? 0 : o.idleDx) - o.dx) * Math.min(1, dt * (walking ? 6 : 1.5));
    if (o.emoteT > 0) o.emoteT -= dt;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.vy += 520 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 6; p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  const target = clamp(me.x - W * 0.42, 0, Math.max(0, WORLD_W - W));
  camX += (target - camX) * Math.min(1, dt * 6);

  // ส่งตำแหน่ง ~10 ครั้ง/วินาที เฉพาะตอนที่เปลี่ยน
  const rx = Math.round(me.x);
  if (t - lastSend > 0.1 && (rx !== sent.x || me.f !== sent.f || me.w !== sent.w)) {
    if (send({ t: "m", x: rx, f: me.f, w: me.w })) { sent = { x: rx, f: me.f, w: me.w }; lastSend = t; }
  }
}

function render() {
  const vis = (wx, pad = 200) => wx - camX > -pad && wx - camX < W + pad;
  if (artReady) {
    drawSceneArt();
    BOOTHS.forEach((b, i) => { if (vis(b.x)) drawBoothArt(b, i, b.x - camX, i < me.c); });
    if (vis(FINISH_X)) drawFinishArt(FINISH_X - camX);
  } else {
    drawSky();
    drawHills(0.25, GY - 70, 40, "#bfe5a8", 0.003);
    drawHills(0.5, GY - 20, 26, "#a6db8a", 0.005);
    drawGround();
    for (const tx of trees) if (vis(tx)) drawTree(tx - camX);
    if (vis(START_X - 110)) drawSign(START_X - 110 - camX);
    BOOTHS.forEach((b, i) => { if (vis(b.x)) drawBooth(b, i, b.x - camX, i < me.c); });
    if (vis(FINISH_X)) drawFinish(FINISH_X - camX);
  }
  if (vis(RACE_START)) drawStartLine(RACE_START - camX);
  for (let i = 0; i <= RACE_GATE; i++) if (vis(gateX(i))) drawGate(i, gateX(i) - camX);
  const TAG = artReady ? GY - 78 : GY - 52, EMO = TAG - 50;

  const total = BOOTHS.length;
  const seen = [];
  for (const o of others.values()) { const sx = o.rx + o.dx - camX; if (sx > -60 && sx < W + 60) seen.push([sx, o]); }
  seen.sort((a, b) => a[1].dy - b[1].dy); // แถวหลังวาดก่อน
  const crowded = seen.length > 10;       // คนเยอะ: ซ่อนป้ายชื่อคนอื่น (เหลือแต่ของเรา) จะได้ไม่รก
  for (const [sx, o] of seen) {
    const oTired = o.walking && o.c >= BOOTHS.length && o.rx > RACE_START && o.rx < FINISH_X;
    drawChar(c, sx, GY + 20 + o.dy, o.look, o.f, o.phase, o.walking, t, o.seed, "ok", oTired);
    if (!crowded) drawTag(sx, TAG + o.dy, o.name, false, o.c, total);
    if (o.emoteT > 0) drawEmote(sx, EMO + o.dy, o.emote, o.emoteT);
  }
  for (const d of dust) { c.fillStyle = `rgba(240,222,192,${(d.life / 0.55) * 0.55})`; ell(c, d.x - camX, d.y, d.r, d.r * 0.8); }
  if (started) {
    const sx = me.x - camX;
    drawChar(c, sx, GY + 20, me.look, me.f, me.phase, me.w, t, me.seed, "ok", racing && me.w);
    drawTag(sx, TAG, me.name, true, me.c, total);
    if (me.emoteT > 0) drawEmote(sx, EMO, me.emote, me.emoteT);
  }
  for (const p of particles) {
    c.save(); c.globalAlpha = Math.min(1, p.life); c.translate(p.x - camX, p.y); c.rotate(p.r);
    c.fillStyle = p.col; c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); c.restore();
  }
  if (started) drawMiniMap();
  // นับถอยหลัง 3-2-1 ก่อนออกตัว
  if (racing && t < raceStartAt) {
    const left = raceStartAt - t, n = Math.ceil(left), fr = n - left; // fr: 0→1 ภายในแต่ละวินาที
    c.save(); c.globalAlpha = 1 - fr * 0.5; c.translate(W / 2, H * 0.36); c.scale(1.4 - fr * 0.4, 1.4 - fr * 0.4);
    c.font = `600 ${Math.min(96, W / 4)}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineWidth = 12; c.strokeStyle = "#fff"; c.strokeText(String(n), 0, 0);
    c.fillStyle = "#e8701f"; c.fillText(String(n), 0, 0);
    c.restore();
  }
  // ป้าย "วิ่ง!" ตอนเริ่มช่วงวิ่งแข่ง
  const gt = t - raceGoT;
  if (gt >= 0 && gt < 1.6) {
    const a = gt < 1.1 ? 1 : 1 - (gt - 1.1) / 0.5, sc = 0.6 + Math.min(1, gt * 5) * 0.4;
    c.save(); c.globalAlpha = a; c.translate(W / 2, H * 0.36); c.scale(sc, sc);
    c.font = `600 ${Math.min(64, W / 7)}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineWidth = 10; c.strokeStyle = "#fff"; c.strokeText("Run! 🏃", 0, 0);
    c.fillStyle = "#e8701f"; c.fillText("Run! 🏃", 0, 0);
    c.restore();
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  update(dt); render(); drawPreview(); drawHost();
  requestAnimationFrame(frame);
}

/* ---------------- หน้าเริ่ม ---------------- */
const pv = $("preview"), pctx = pv.getContext("2d");
function drawPreview() {
  if (started) return;
  pctx.clearRect(0, 0, pv.width, pv.height);
  pctx.save();
  if (artReady) { pctx.translate(90, 142); pctx.scale(1.4, 1.4); } else { pctx.translate(90, 128); pctx.scale(1.6, 1.6); }
  drawChar(pctx, 0, 0, me.look, 1, t * 3, false, t, me.seed, "happy");
  pctx.restore();
}
function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem("qw-profile") || "null");
    if (p) { me.name = String(p.name || "").slice(0, 16); const col = OLD_COLORS[p.color] || p.color; if (COLORS.includes(col)) me.look.color = col; if (ACCS.some((a) => a[0] === p.acc)) me.look.acc = p.acc; return; }
  } catch {}
  me.look.color = pick(COLORS);
}
function saveProfile() {
  try { localStorage.setItem("qw-profile", JSON.stringify({ name: me.name, color: me.look.color, acc: me.look.acc })); } catch {}
}
function buildPickers() {
  const cr = $("colorRow"), ar = $("accRow");
  cr.innerHTML = ""; ar.innerHTML = "";
  for (const col of COLORS) {
    const b = document.createElement("button");
    b.className = "swatch" + (col === me.look.color ? " sel" : ""); b.style.background = col; b.setAttribute("aria-label", "Color " + col);
    b.onclick = () => { me.look.color = col; buildPickers(); };
    cr.appendChild(b);
  }
  for (const [k, label] of ACCS) {
    const b = document.createElement("button");
    b.className = "chip" + (k === me.look.acc ? " sel" : ""); b.textContent = label;
    b.onclick = () => { me.look.acc = k; buildPickers(); };
    ar.appendChild(b);
  }
}
function startGame() {
  const nm = $("nameInput").value.replace(/[<>]/g, "").trim().slice(0, 16);
  me.name = nm || "Walker" + Math.floor(10 + Math.random() * 90);
  saveProfile();
  $("start").classList.add("hidden");
  $("hud").classList.remove("hidden"); $("controls").classList.remove("hidden");
  started = true; renderBoard();
  camX = clamp(me.x - W * 0.42, 0, Math.max(0, WORLD_W - W));
  updateHud();
  connect();
  toast("Walk right to find the first booth →");
}

/* ---------------- คำถาม ---------------- */
const hv = $("host"), hctx = hv.getContext("2d");
let hostMood = "ok";
const HOST_LOOK = { color: "#ffb74d", acc: "party" };
function drawHost() {
  if (!quizOpen) return;
  hctx.clearRect(0, 0, hv.width, hv.height);
  const him = IMG["host-" + hostMood];
  if (artReady && him) {
    const h = hv.height - 8, w = h * him.width / him.height;
    const jump = hostMood === "happy" ? Math.abs(Math.sin(t * 9)) * 6 : Math.sin(t * 2) * 1.5;
    hctx.drawImage(him, (hv.width - w) / 2, hv.height - h - 2 - jump, w, h);
    return;
  }
  hctx.save(); hctx.scale(hv.width / 110, hv.height / 100); hctx.translate(55, 92); hctx.scale(1.15, 1.15);
  drawChar(hctx, 0, 0, HOST_LOOK, 1, hostMood === "happy" ? t * 14 : t * 3, hostMood === "happy", t, 1, hostMood);
  hctx.restore();
}
const isPoll = (b) => b.answer === undefined;
// แปลงจำนวนโหวตเป็น % ให้รวมกันได้ 100 พอดี (ปัดแบบเศษเหลือมากสุดได้ก่อน)
function toPct(c) {
  const N = c.reduce((a, v) => a + v, 0);
  if (!N) return c.map(() => 0);
  const raw = c.map((v) => (v * 100) / N), p = raw.map(Math.floor);
  let left = 100 - p.reduce((a, v) => a + v, 0);
  raw.map((v, i) => [v - p[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { p[i]++; left--; } });
  return p;
}
let pendingVote = null;
const POLL_ASK = ["What do you think?", "No wrong answers — pick your favorite!", "If it were you, which would you pick?"];
const POLL_SAME = ["You think like most people!", "Great minds think alike!", "That's the popular pick!"];
const POLL_RARE = ["Love the bold idea!", "A unique point of view!", "Nice — thinking differently!"];

function openQuiz(i) {
  const b = BOOTHS[i];
  const poll = isPoll(b);
  quizIdx = i; quizOpen = true; quizLocked = false; hostMood = "ok"; liveCard = null;
  input.left = input.right = input.kl = input.kr = false;
  $("qNum").textContent = i + 1;
  $("qText").textContent = b.q;
  $("qText").className = b.q.length > 60 ? "long xlong" : b.q.length > 12 ? "long" : "";
  $("qBubble").textContent = pick(poll ? POLL_ASK : ASK);
  $("qMsg").textContent = ""; $("qMsg").className = "msg";
  $("qNext").classList.add("hidden"); $("qLater").classList.remove("hidden");
  const box = $("qChoices"); box.innerHTML = "";
  box.className = "choices" + (poll || b.choices.some((ch) => String(ch).length > 6) ? " list" : "");
  b.choices.forEach((ch, k) => {
    const bt = document.createElement("button");
    bt.className = "choice";
    bt.innerHTML = `<span class="no">${k + 1}</span><span class="txt"></span><span class="pct"></span>`;
    bt.querySelector(".txt").textContent = ch;
    bt.onclick = () => (poll ? vote(k) : answer(ch, bt));
    box.appendChild(bt);
  });
  $("quiz").classList.remove("hidden");
}
function closeQuiz() { quizOpen = false; liveCard = null; $("quiz").classList.add("hidden"); }
function passBooth() {
  me.c = quizIdx + 1;
  send({ t: "p", c: me.c });
  closeQuiz(); updateHud();
  if (me.c < BOOTHS.length) toast(`Booth ${me.c} done! Keep walking →`);
  else if (!me.fin) {
    refreshBonus();
    if (gatesOpen[RACE_GATE]) beginRace(0); // แอดมินเริ่มไปแล้ว (มาช้า) → วิ่งได้เลย
    else toast("All booths done! Head to the race start line 🏁 →");
  }
}
// เทียบกับผลโหวตล่าสุดของทั้งห้อง (ตอนตอบอาจยังมีคนตอบน้อย)
const isMajority = (cnt, k) => { const mx = Math.max(...cnt); return mx > 0 && cnt[k] === mx; };
async function refreshBonus() {
  try {
    const r = await fetch(`${SERVER.replace(/^ws/, "http")}/votes?room=${encodeURIComponent(ROOM)}`, { cache: "no-store" });
    const all = await r.json();
    BOOTHS.forEach((b, i) => {
      const cnt = all[window.QW_boothKey(b)];
      if (isPoll(b) && picks[i] !== undefined && Array.isArray(cnt)) matched[i] = isMajority(cnt, picks[i]);
    });
  } catch {}
}
function setRace(on) {
  racing = on; raceV = 0; taps.length = 0;
  input.left = input.right = input.kl = input.kr = false;
  $("controls").classList.toggle("race", on);
  $("tapBtn").classList.toggle("hidden", !on);
  if (!on) raceStartAt = raceGoT = -9;
}
// เริ่มช่วงวิ่งแข่ง: ขึ้นปุ่มแตะทันที (วางนิ้วรอได้) แต่จะนับแตะหลังนับถอยหลังจบ
function beginRace(countdown) {
  setRace(true);
  raceStartAt = raceGoT = t + countdown;
  $("tapBtn").classList.toggle("wait", countdown > 0);
  if (countdown > 0) toast("🏁 Get ready! The race is about to start");
  else toast("🏁 Race time! Tap fast to reach the finish first");
}
function vote(k) {
  if (quizLocked) return;
  quizLocked = true;
  const b = BOOTHS[quizIdx];
  [...$("qChoices").children].forEach((bt, j) => {
    bt.disabled = true;
    bt.classList.add("voted");
    if (j === k) bt.classList.add("mine");
  });
  $("qMsg").textContent = "Counting votes…"; $("qMsg").className = "msg";
  $("qBubble").textContent = "Thanks for sharing your opinion!";
  hostMood = "happy";
  burst(b.x, GY - 130, 25);
  $("qLater").classList.add("hidden");
  $("qNext").classList.remove("hidden");
  const key = window.QW_boothKey(b);
  picks[quizIdx] = k;
  renderBoard();
  pendingVote = { key, k, idx: quizIdx, timer: setTimeout(() => showVotes(null), 3500) };
  if (!send({ t: "vote", k: key, n: b.choices.length, c: k })) showVotes(null);
}
function showVotes(counts) {
  const pv = pendingVote;
  if (!pv) return;
  clearTimeout(pv.timer); pendingVote = null;
  if (counts) matched[pv.idx] = isMajority(counts, pv.k);
  if (!quizOpen || quizIdx !== pv.idx) return;
  const msg = $("qMsg");
  if (!counts) {
    msg.textContent = "You're offline, so votes can't be counted right now. Go ahead and continue!";
    msg.className = "msg soft";
    return;
  }
  msg.innerHTML = '<span id="qHead"></span> <small id="qLive"></small>';
  msg.className = "msg good";
  liveCard = { key: pv.key, idx: pv.idx, k: pv.k, same: pick(POLL_SAME), rare: pick(POLL_RARE) };
  renderCardVotes(counts);
}
const c_isTop = (c, k) => c[k] === Math.max(...c);
// ผลโหวตบนการ์ดคำถาม: อัปเดตเองทุกครั้งที่มีคนในห้องโหวตเพิ่ม (ระหว่างที่การ์ดยังเปิดอยู่)
let liveCard = null;
function renderCardVotes(counts) {
  const lc = liveCard;
  if (!lc || !quizOpen || quizIdx !== lc.idx) return;
  const N = counts.reduce((a, v) => a + v, 0), p = toPct(counts);
  [...$("qChoices").children].forEach((bt, j) => {
    bt.querySelector(".pct").textContent = p[j] + "%";
    requestAnimationFrame(() => bt.style.setProperty("--p", p[j] + "%"));
  });
  const hd = $("qHead");
  if (hd) hd.textContent = N <= 1 ? "You're the first to answer this booth! 🎉" : c_isTop(counts, lc.k) ? lc.same : lc.rare;
  const sm = $("qLive");
  if (sm) sm.innerHTML = `<span class="live">LIVE</span> ${N <= 1 ? "1 person has answered so far" : `${N} answered · ${p[lc.k]}% picked the same as you`}`;
}

/* ---------------- แถบผลโหวต live (มุมขวาบน) ----------------
   โชว์เฉพาะซุ้มที่แอดมินเปิดที่กั้นล่าสุด (= คำถามที่ทุกคนกำลังตอบอยู่) แค่ 2 อันดับแรก
   คนที่ยังไม่ได้ตอบซุ้มนั้นจะเห็นแบบล็อกไว้ ไม่ให้ผลไปชี้นำคำตอบ */
const liveVotes = {};               // รหัสคำถาม → จำนวนโหวตแต่ละข้อ (ล่าสุด)
let boardOpen = true, boardBooth = -1;
async function loadAllVotes() {
  try {
    const r = await fetch(`${SERVER.replace(/^ws/, "http")}/votes?room=${encodeURIComponent(ROOM)}`, { cache: "no-store" });
    Object.assign(liveVotes, await r.json());
  } catch {}
}
function onLiveVotes(key, c) {
  liveVotes[key] = c;
  BOOTHS.forEach((b, i) => {
    if (isPoll(b) && picks[i] !== undefined && window.QW_boothKey(b) === key) matched[i] = isMajority(c, picks[i]);
  });
  if (liveCard && liveCard.key === key) renderCardVotes(c);
  renderBoard();
}
function liveBooth() {
  for (let i = BOOTHS.length - 1; i >= 0; i--) if (gatesOpen[i] && isPoll(BOOTHS[i])) return i;
  return -1;
}
function renderBoard() {
  const i = liveBooth();
  if (i !== boardBooth) { boardBooth = i; if (i >= 0) loadAllVotes().then(renderBoard); }
  $("boardBtn").classList.toggle("hidden", i < 0);
  $("board").classList.toggle("hidden", i < 0 || !boardOpen || !started);
  $("boardBtn").classList.toggle("on", boardOpen);
  if (i < 0) return;
  const b = BOOTHS[i];
  $("boardTitle").textContent = `Booth ${i + 1}`;
  const box = $("boardList"); box.innerHTML = "";
  if (picks[i] === undefined) {
    box.innerHTML = `<div class="bd-lock">🔒 Answer booth ${i + 1} to see the live results</div>`;
    return;
  }
  const c = liveVotes[window.QW_boothKey(b)] || b.choices.map(() => 0);
  const p = toPct(c), N = c.reduce((a, v) => a + v, 0);
  const top = b.choices.map((_, j) => j).sort((x, y) => c[y] - c[x] || x - y).slice(0, 2);
  top.forEach((j, r) => {
    const row = document.createElement("div");
    row.className = "bd-row" + (j === picks[i] ? " mine" : "");
    row.style.setProperty("--p", p[j] + "%");
    row.innerHTML = `<span class="t"></span><span class="n">${p[j]}%</span>`;
    row.querySelector(".t").textContent = (r === 0 && N ? "👑 " : "") + b.choices[j];
    box.appendChild(row);
  });
  const tot = document.createElement("div"); tot.className = "bd-tot";
  tot.textContent = N === 1 ? "1 answer" : `${N} answers`;
  box.appendChild(tot);
}
$("boardBtn").onclick = () => { boardOpen = !boardOpen; renderBoard(); };
$("boardClose").onclick = () => { boardOpen = false; renderBoard(); };
$("qNext").onclick = passBooth;
function answer(ch, bt) {
  if (quizLocked || bt.disabled) return;
  const b = BOOTHS[quizIdx];
  if (String(ch) === String(b.answer)) {
    quizLocked = true;
    bt.classList.add("right");
    $("qMsg").textContent = pick(PRAISE); $("qMsg").className = "msg good";
    $("qBubble").textContent = "Yay! Let's go";
    hostMood = "happy";
    burst(b.x, GY - 130);
    setTimeout(passBooth, 1000);
  } else {
    bt.classList.add("wrong"); bt.disabled = true;
    $("qMsg").textContent = pick(SOFT); $("qMsg").className = "msg soft";
    $("qBubble").textContent = "Oops~ no worries";
    hostMood = "oops";
    setTimeout(() => { if (!quizLocked) hostMood = "ok"; }, 900);
  }
}
$("qLater").onclick = () => { closeQuiz(); me.x -= 70; me.f = -1; };

/* ---------------- เส้นชัย ---------------- */
function reachFinish() {
  me.fin = true; myRank = 0;
  setRace(false);
  burst(FINISH_X, GY - 160, 70);
  input.left = input.right = input.kl = input.kr = false;
  if (!send({ t: "fin" })) $("rankText").textContent = "Well done! (You're offline, so we can't count your place)";
  else $("rankText").textContent = "Counting your place…";
  renderFinList();
  setTimeout(() => { finishOpen = true; $("finish").classList.remove("hidden"); }, 600);
}
function renderFinList() {
  const ol = $("finList"); ol.innerHTML = "";
  finishers.slice(0, 20).forEach((f, i) => {
    const li = document.createElement("li");
    li.textContent = f.name;
    if (myRank && i + 1 === myRank) li.className = "me";
    ol.appendChild(li);
  });
}
$("keepBtn").onclick = () => { finishOpen = false; $("finish").classList.add("hidden"); };
function resetRun(msg) {
  closeQuiz(); quizLocked = false;
  finishOpen = false; $("finish").classList.add("hidden");
  me.x = START_X; me.f = 1; me.c = 0; me.fin = false; myRank = 0;
  picks = []; matched = []; setRace(false); dust.length = 0; renderBoard();
  camX = 0; updateHud();
  toast(msg);
}
$("againBtn").onclick = () => { send({ t: "reset" }); resetRun("Here we go again — good luck!"); };

/* ---------------- HUD / toast ---------------- */
function updateHud() {
  $("stars").textContent = `⭐ ${me.c}/${BOOTHS.length}` + (ROOM !== "main" ? `  · Room ${ROOM}` : "");
  const n = $("net"), txt = $("netText");
  n.className = "pill " + netState;
  txt.textContent = netState === "online" ? `${others.size + 1} online` : netState === "offline" ? "Offline (reconnecting)" : "Connecting…";
}
function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg;
  const box = $("toasts"); box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.classList.add("out"), 2600);
  setTimeout(() => el.remove(), 3100);
}

/* ---------------- เครือข่าย ---------------- */
let ws = null, netState = "connecting", retry = 0, pingTimer = null;
function send(o) {
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; }
  return false;
}
function addOther(p) {
  // ตอนยืนนิ่ง เลื่อนตำแหน่งที่วาดไปข้างหลังนิดหน่อย (คงที่ต่อคน) ให้คนที่รอจุดเดียวกันเรียงเป็นแถว ไม่ทับเป็นตัวเดียว
  // ตอนเดิน/วิ่งจะกลับมาอยู่ตำแหน่งจริง (ลำดับการแข่งจึงไม่เพี้ยน)
  let h = 0; for (const ch of String(p.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  others.set(p.id, { id: p.id, name: p.name, look: p.look, tx: p.x, rx: p.x, f: p.f || 1, w: !!p.w, c: p.c || 0,
    idleDx: -(h % 150), dx: 0, dy: ((h >> 8) % 15) - 9,
    phase: Math.random() * 6, walking: false, emote: null, emoteT: 0, seed: Math.random() * 4 });
}
function connect() {
  netState = "connecting"; updateHud();
  try { ws = new WebSocket(`${SERVER}/ws?room=${encodeURIComponent(ROOM)}`); } catch { return reconnect(); }
  const sock = ws;
  sock.onopen = () => {
    retry = 0;
    send({ t: "hello", name: me.name, look: me.look, x: Math.round(me.x), f: me.f, c: me.c, fin: me.fin, pid: PID });
    sent = { x: Math.round(me.x), f: me.f, w: false };
    clearInterval(pingTimer);
    pingTimer = setInterval(() => { if (sock.readyState === 1) sock.send("ping"); }, 25000);
  };
  sock.onmessage = (e) => {
    if (e.data === "pong") return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    onMsg(m);
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    clearInterval(pingTimer);
    others.clear(); netState = "offline"; updateHud();
    reconnect();
  };
}
function reconnect() {
  retry++;
  setTimeout(connect, Math.min(10000, 800 * 2 ** Math.min(retry, 4)));
}
// คนเยอะ ๆ ข้อความแจ้งเตือนจะรัว → จำกัดความถี่ตามหัวข้อ
const toastAt = {};
function toastSome(kind, msg, gap = 2.5) {
  if (t - (toastAt[kind] ?? -99) < gap) return;
  toastAt[kind] = t; toast(msg);
}
function setGates(g, animate) {
  const prev = gatesOpen;
  gatesOpen = Array.from({ length: RACE_GATE + 1 }, (_, i) => !!(g && g[i]));
  const atLine = started && me.c === RACE_GATE && !me.fin && !racing;
  gatesOpen.forEach((open, i) => {
    if (!open) { delete gateFx[i]; return; }
    if (prev[i]) return;
    if (i === RACE_GATE) {
      // จุดเริ่มวิ่ง: ที่กั้นหายตอนนับถอยหลังจบ · คนที่รออยู่นับถอยหลังพร้อมกัน
      if (animate) gateFx[i] = t + COUNTDOWN;
      if (atLine) beginRace(animate ? COUNTDOWN : 0);
      return;
    }
    if (!animate) return;
    gateFx[i] = t;
    burst(gateX(i), GY - 70, 40);
    if (started && me.c === i) toast(`🚀 The gate to booth ${i + 1} is open! Let's go`);
  });
  renderBoard();
}
function onMsg(m) {
  switch (m.t) {
    case "welcome":
      me.id = m.id; others.clear();
      for (const p of m.players) addOther(p);
      finishers = m.fin || [];
      setGates(m.gates, false);
      netState = "online"; updateHud();
      break;
    case "join":
      addOther(m.p); updateHud(); toastSome("join", `${m.p.name} joined 👋`);
      break;
    case "leave": {
      const o = others.get(m.id);
      if (o) { others.delete(m.id); updateHud(); toastSome("leave", `${o.name} left`, 5); }
      break;
    }
    case "s": // ตำแหน่งของทุกคนที่ขยับ (เซิร์ฟเวอร์รวมส่งทุก 0.1 วินาที)
      for (const [id, x, f, w] of m.p) {
        const o = id !== me.id && others.get(id);
        if (o) { o.tx = x; o.f = f; o.w = !!w; }
      }
      break;
    case "m": {
      const o = others.get(m.id);
      if (o) { o.tx = m.x; o.f = m.f; o.w = m.w; }
      break;
    }
    case "p": {
      const o = others.get(m.id);
      if (o) { if (m.c > o.c && others.size < 10) toastSome("p", `${o.name} passed booth ${m.c} ⭐`); o.c = m.c; }
      break;
    }
    case "gates":
      setGates(m.g, true);
      break;
    case "round":
      setGates(m.g, false);
      finishers = [];
      for (const o of others.values()) o.c = 0;
      if (started) resetRun("🔄 New round! Back to the start");
      else { me.x = START_X; me.c = 0; me.fin = false; }
      break;
    case "e": {
      const o = others.get(m.id);
      if (o) { o.emote = m.e; o.emoteT = 2.2; }
      break;
    }
    case "fin":
      finishers.push({ name: m.name, look: m.look });
      if (m.id === me.id) {
        myRank = m.rank;
        $("rankText").textContent = m.rank === 1 ? "You finished first! 🥇" : `You finished #${m.rank} 🎊`;
        renderFinList();
      } else {
        if (m.rank <= 3) toast(`🎉 ${m.name} finished #${m.rank}!`);
        if (finishOpen) renderFinList();
      }
      break;
    case "votes":
      if (!Array.isArray(m.c)) break;
      if (pendingVote && m.k === pendingVote.key) showVotes(m.c);
      onLiveVotes(m.k, m.c);
      break;
    case "votesclear":
      for (const k in liveVotes) delete liveVotes[k];
      renderBoard();
      break;
    case "full":
      toast("This room is full — try another one with ?room=name");
      break;
  }
}

/* ---------------- ปุ่มควบคุม ---------------- */
function emote(e) {
  if (!started) return;
  me.emote = e; me.emoteT = 2.2;
  send({ t: "e", e });
}
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") { if (e.key === "Enter") startGame(); return; }
  if (quizOpen) {
    const n = parseInt(e.key, 10);
    const btns = $("qChoices").children;
    if (n >= 1 && n <= btns.length) btns[n - 1].click();
    if (e.key === "Enter" && !$("qNext").classList.contains("hidden")) $("qNext").click();
    if (e.key === "Escape" && !$("qLater").classList.contains("hidden")) $("qLater").click();
    return;
  }
  if (finishOpen) { if (e.key === "Escape" || e.key === "Enter") $("keepBtn").click(); return; }
  if (racing) {
    if (["ArrowRight", "d", "D", " ", "ArrowUp"].includes(e.key)) { e.preventDefault(); if (!e.repeat) addTaps(1); }
    return;
  }
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { input.kl = true; e.preventDefault(); }
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { input.kr = true; e.preventDefault(); }
  if (e.key === "1") emote("wave");
  if (e.key === "2") emote("heart");
  if (e.key === "3") emote("haha");
});
addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") input.kl = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") input.kr = false;
});
addEventListener("blur", () => { input.left = input.right = input.kl = input.kr = false; });
function holdButton(el, key) {
  const on = (e) => { e.preventDefault(); input[key] = true; el.classList.add("on"); try { el.setPointerCapture(e.pointerId); } catch {} };
  const off = () => { input[key] = false; el.classList.remove("on"); };
  el.addEventListener("pointerdown", on);
  el.addEventListener("pointerup", off);
  el.addEventListener("pointercancel", off);
  el.addEventListener("lostpointercapture", off);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
// ปุ่มแตะรัว ๆ ช่วงวิ่งแข่ง: นับทุกนิ้วที่แตะ แต่พร้อมกันได้ไม่เกิน 3 นิ้ว
const tapBtn = $("tapBtn");
let tapHitT = 0;
// คำน่ารัก ๆ เด้งขึ้นจากจุดที่แตะ
const POP_WORDS = ["Run!", "Go!", "Zoom~", "Whoosh!", "💨", "🏃", "Tap tap!", "Faster!", "✨", "Vroom!", "You got this!", "Yay!"];
const POP_COLORS = ["#ff8a3d", "#ff6f91", "#4db6ac", "#7e8ef1", "#f6b93b", "#66bb6a"];
const tapFx = $("tapFx");
function popWord(x, y) {
  if (tapFx.childElementCount > 14) tapFx.firstChild.remove();
  const el = document.createElement("span");
  el.className = "pop";
  el.textContent = pick(POP_WORDS);
  el.style.left = x + (Math.random() - 0.5) * 30 + "px";
  el.style.top = y - 10 + "px";
  el.style.setProperty("--c", pick(POP_COLORS));
  el.style.setProperty("--dx", (Math.random() - 0.5) * 90 + "px");
  el.style.setProperty("--r", (Math.random() - 0.5) * 30 + "deg");
  el.style.fontSize = 18 + Math.random() * 10 + "px";
  el.addEventListener("animationend", () => el.remove());
  tapFx.appendChild(el);
}
function addTaps(n, pts) {
  if (!racing || n <= 0 || quizOpen || finishOpen || t < raceStartAt) return;
  for (let i = 0; i < n; i++) taps.push(t);
  if (taps.length > 60) taps.splice(0, taps.length - 60);
  tapBtn.classList.add("hit");
  clearTimeout(tapHitT); tapHitT = setTimeout(() => tapBtn.classList.remove("hit"), 70);
  const r = tapBtn.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const p = pts && pts[i];
    popWord(p ? p[0] : r.left + r.width * (0.25 + Math.random() * 0.5), p ? p[1] : r.top + r.height * 0.4);
  }
}
tapBtn.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const before = e.touches.length - e.changedTouches.length;
  const n = Math.min(e.changedTouches.length, 3 - before);
  addTaps(n, [...e.changedTouches].slice(0, Math.max(0, n)).map((tc) => [tc.clientX, tc.clientY]));
}, { passive: false });
tapBtn.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") { e.preventDefault(); addTaps(1, [[e.clientX, e.clientY]]); } });
tapBtn.addEventListener("contextmenu", (e) => e.preventDefault());
holdButton($("btnLeft"), "left");
holdButton($("btnRight"), "right");
document.querySelectorAll(".emote").forEach((b) => (b.onclick = () => emote(b.dataset.e)));
$("startBtn").onclick = startGame;

/* ---------------- เริ่ม ---------------- */
loadProfile();
$("nameInput").value = me.name;
buildPickers();
updateHud();
requestAnimationFrame(frame);
})();
