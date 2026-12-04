/* ===================== คำถามที่ซุ้ม (แก้ตรงนี้) =====================
   เพิ่มซุ้มได้ด้วยการเพิ่มบรรทัด (เรียง x จากน้อยไปมาก ห่างกันประมาณ 600)
   แล้วเลื่อน FINISH_X / WORLD_W ใน game.js ให้อยู่ถัดจากซุ้มสุดท้าย
   - ไม่ใส่ answer = คำถามความเห็น เลือกข้อไหนก็ผ่าน แล้วโชว์ว่าผู้เล่นจริงเลือกแต่ละข้อกี่ %
   - ใส่ answer: "..." = คำถามมีข้อถูก ต้องตอบถูกถึงผ่าน
   แก้ข้อความคำถาม/ตัวเลือกเมื่อไหร่ ผลโหวตของข้อนั้นจะเริ่มนับใหม่จาก 0 อัตโนมัติ        */
window.QW_BOOTHS = [
  { x: 1000, q: "โอ้กระจู๋เพิ่มเมนูอะไรดี",
    choices: ["ซอฟต์คุกกี้ผัก", "เฟรนฟรายต้ม", "แตงกวาน้ำมันงา", "พิซซ่าหน้าผักรวม"] },
  { x: 1650, q: "โอ้กระจู๋ควรทำ Marketing อย่างไร",
    choices: ["ขยายสาขา", "ลดปริมาณอาหาร", "จัดโปรโมชั่น", "ยิง AD"] },
];

// รหัสของคำถาม ใช้เป็นกุญแจนับโหวตบนเซิร์ฟเวอร์ (เปลี่ยนเองเมื่อข้อความเปลี่ยน)
window.QW_boothKey = function (b) {
  const s = b.q + "|" + b.choices.join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return "q" + h.toString(36);
};

window.QW_SERVER = (function () {
  const p = new URLSearchParams(location.search);
  if (p.get("server")) return p.get("server");
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return "ws://localhost:8787";
  return "wss://quiz-walk.server-mm.workers.dev";
})();
