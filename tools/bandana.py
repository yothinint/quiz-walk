"""ผ้าโพกหัว: วาดผืนผ้าใหม่ให้แนบไปตามรูปหัวของ body (ภาพสติกเกอร์จาก ChatGPT เป็นแผ่นแบน ๆ ลอยเหนือหัว)
แล้วใช้ "ปมผ้า" จากภาพเดิมแปะไว้ด้านหลัง  ผลลัพธ์กว้าง 340 x สูง 200 วางทับ body โดยมุมซ้ายบนอยู่ที่ x=-20, y=0
→ ใน game.js ใช้ ACC_POS.bandana = [150, 100, 340, 0]"""
import numpy as np
from PIL import Image, ImageFilter

SS = 3                      # วาดใหญ่ 3 เท่าแล้วย่อ ให้ขอบเนียน
OX, CW, CH = 20, 340, 200


def make_bandana(body, src):
    body = body.convert("RGBA"); src = src.convert("RGBA")
    # 1) รูปหัวแบบเรียบ (ตัดขนฟูออก) = alpha เบลอแล้วตัดเกณฑ์สูง → อยู่ด้านในขนเล็กน้อย
    al = Image.new("L", (CW, CH), 0)
    al.paste(body.getchannel("A").crop((0, 0, 320, CH)), (OX, 0))
    al = al.resize((CW * SS, CH * SS), Image.BICUBIC).filter(ImageFilter.GaussianBlur(9 * SS))
    head = np.array(al) > 170

    # 2) ขอบล่างของผ้า: โค้งจากท้ายทอย (ซ้าย ต่ำ) ไปหน้าผาก (ขวา สูงกว่า) ตกท้องช้างนิด ๆ
    def lower(x):  # x, y ในหน่วยภาพตัว
        p0, p1, p2 = (8, 116), (150, 122), (290, 70)
        # หา u จาก x (แก้สมการกำลังสองแบบตัวเลข)
        us = np.linspace(0, 1, 400)
        xs = (1 - us) ** 2 * p0[0] + 2 * (1 - us) * us * p1[0] + us ** 2 * p2[0]
        ys = (1 - us) ** 2 * p0[1] + 2 * (1 - us) * us * p1[1] + us ** 2 * p2[1]
        return np.interp(x, xs, ys)
    H, Wd = head.shape
    yy, xx = np.mgrid[0:H, 0:Wd]
    bx = xx / SS - OX; by = yy / SS
    low = lower(bx)
    cap = head & (by < low)

    # 3) ลงสีผ้า: เขียวอมฟ้า ไล่เงาลงล่าง/ด้านหลัง + ไฮไลต์บนขวา + จุดลายครีม
    base = np.array([78, 158, 140], float); dark = np.array([46, 110, 100], float); lite = np.array([122, 196, 176], float)
    img = np.zeros((H, Wd, 4), float)
    k = np.clip((by - 10) / 110, 0, 1) * 0.55 + np.clip((60 - bx) / 120, 0, 1) * 0.35
    col = base[None, None] * (1 - k[..., None]) + dark[None, None] * k[..., None]
    hl = np.exp(-(((bx - 205) / 70) ** 2 + ((by - 34) / 26) ** 2))
    col = col * (1 - 0.55 * hl[..., None]) + lite[None, None] * 0.55 * hl[..., None]
    # จุดลาย: วางบนตาราง แล้วบีบให้เล็กลงใกล้ขอบหัว (ดูเหมือนผ้าโค้งรอบหัว)
    dots = np.zeros_like(bx, bool)
    for j, cy in enumerate(range(14, 130, 27)):
        for cx in range(-10 + (j % 2) * 15, 330, 30):
            r = 6.2
            d = ((bx - cx) / r) ** 2 + ((by - cy) / (r * 0.85)) ** 2
            dots |= d < 1
    col = np.where(dots[..., None], np.array([243, 232, 205], float) * (1 - 0.25 * k[..., None]), col)
    # แถบพับขอบล่าง (ขอบผ้าม้วน)
    hem = (low - by) < 13
    col = np.where(hem[..., None], col * 0.86, col)
    img[..., :3] = col; img[..., 3] = cap * 255
    im = Image.fromarray(img.astype(np.uint8))

    # 4) เส้นขอบเข้ม รอบผ้า + เส้นแถบพับ
    m = Image.fromarray((cap * 255).astype(np.uint8))
    outer = m.filter(ImageFilter.MaxFilter(2 * SS + 1))
    inner = m.filter(ImageFilter.MinFilter(2 * SS + 1))
    ring = np.array(outer).astype(int) - np.array(inner).astype(int)
    line = np.zeros((H, Wd, 4), np.uint8); line[..., :3] = (52, 66, 58); line[..., 3] = np.clip(ring, 0, 255)
    im.alpha_composite(Image.fromarray(line))
    hemline = cap & (np.abs((low - by) - 13) < 1.1)
    hl2 = np.zeros((H, Wd, 4), np.uint8); hl2[..., :3] = (40, 92, 84); hl2[..., 3] = hemline * 200
    im.alpha_composite(Image.fromarray(hl2))

    # 5) ปมผ้าด้านหลัง: ตัดจากภาพเดิม (ส่วนซ้ายล่าง)
    knot = src.crop((0, 88, 108, 185))
    kw = int(knot.width * 0.95 * SS); kh = int(knot.height * 0.95 * SS)
    knot = knot.resize((kw, kh), Image.LANCZOS).rotate(8, expand=True, resample=Image.BICUBIC)
    kx, ky = int((OX - 2) * SS), int(96 * SS)   # มุมซ้ายบนของปม
    im.alpha_composite(knot, (kx - knot.width // 2 + int(14 * SS), ky - knot.height // 2 + int(12 * SS)))

    return im.resize((CW, CH), Image.LANCZOS)
