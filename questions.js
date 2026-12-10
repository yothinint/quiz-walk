/* ===================== คำถามที่ซุ้ม (แก้ตรงนี้) =====================
   เพิ่มซุ้มได้ด้วยการเพิ่มบรรทัด (เรียง x จากน้อยไปมาก ห่างกันประมาณ 600)
   แล้วเลื่อน FINISH_X / WORLD_W ใน QW_LAYOUT ด้านล่างให้อยู่ถัดจากซุ้มสุดท้าย
   - ไม่ใส่ answer = คำถามความเห็น เลือกข้อไหนก็ผ่าน แล้วโชว์ว่าผู้เล่นจริงเลือกแต่ละข้อกี่ %
   - ใส่ answer: "..." = คำถามมีข้อถูก ต้องตอบถูกถึงผ่าน
   แก้ข้อความคำถาม/ตัวเลือกเมื่อไหร่ ผลโหวตของข้อนั้นจะเริ่มนับใหม่จาก 0 อัตโนมัติ
   - ใส่ key: "..." = ล็อกรหัสนับโหวตไว้ แก้คำผิดได้โดยผลโหวตเดิมไม่หาย (ถ้าเปลี่ยนตัวเลือก/ความหมาย ให้ลบ key ออก) */
window.QW_BOOTHS = [
  { x: 1000, q: "If you were the business owner, what would you fix first: pricing, profit margins, or customer trust?",
    choices: ["Pricing", "Profit margins", "Customer trust"] },
  { x: 1650, q: "What do you think is the biggest cause of Ohkajhu's losses?",
    choices: ["Long-distance sourcing", "Big-store costs", "Menus that don't fit customers"] },
  { x: 2300, q: "If you were the business owner, what would you focus on first?",
    choices: ["Food safety", "Cost reduction", "New menu options"] },
  { x: 2950, q: "Which strategy should we prioritize first?",
    choices: ["Lower price", "Better value", "Stronger margin"] },
  { x: 3600, q: "Which would you connect with first to build Ohkajhu's health and wellness ecosystem?",
    choices: ["Running & fitness", "Health brands", "Nutrition application"] },
];

// รหัสของคำถาม ใช้เป็นกุญแจนับโหวตบนเซิร์ฟเวอร์ (เปลี่ยนเองเมื่อข้อความเปลี่ยน)
window.QW_boothKey = function (b) {
  if (b.key) return b.key;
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

// ผังโลก (ใช้ร่วมกันทั้งเกมและห้องควบคุม)
// หลังซุ้มสุดท้ายจะเป็นช่วง "วิ่งแข่ง" ไปเส้นชัย (แตะปุ่มรัว ๆ)
window.QW_LAYOUT = {
  START_X: 240,     // จุดเกิด
  FINISH_X: 6650,   // เส้นชัย (ช่วงวิ่งแข่งยาว ~2,780 พิกเซลเท่าเดิม)
  WORLD_W: 7050,    // ความยาวโลก
  GATE_OFFSET: 175, // ที่กั้นอยู่ก่อนกลางซุ้มกี่พิกเซล (แอดมินเป็นคนเปิด)
  RACE_START: 3870, // จุดเริ่มวิ่งแข่ง (มีที่กั้น แอดมินกดเริ่มให้ทุกคนออกตัวพร้อมกัน)
};
