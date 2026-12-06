"""หน้าเหนื่อย (ตา >< ปากอ้าหอบ) สำหรับช่วงวิ่งแข่ง: ลบตา/ปากเดิมใน body แล้ววาดใหม่ → img/body-tired.webp
ตำแหน่งอ้างอิงภาพ body.webp (320x284): ตาซ้าย ~(190,126) ตาขวา ~(253,115) ปาก ~(232,144)"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

INK = (82, 48, 34, 255)


def make_tired(body):
    body = body.convert("RGBA")
    W, H = body.size
    out = body.copy()
    # 1) กลบตาและปากเดิมด้วยสีขน (เอาสีจากแก้มบริเวณใกล้ ๆ ที่ไม่มีลาย) ขอบนุ่ม
    a = np.array(body).astype(float)
    fur = a[100:112, 215:228, :3].reshape(-1, 3).mean(0)  # หน้าผากระหว่างตา
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse((169, 101, 212, 152), fill=255)   # ตาซ้าย
    md.ellipse((239, 92, 268, 139), fill=255)    # ตาขวา
    md.ellipse((214, 127, 250, 161), fill=255)   # ปาก
    mask = mask.filter(ImageFilter.GaussianBlur(2.2))
    patch = Image.new("RGBA", (W, H), tuple(int(v) for v in fur) + (255,))
    out = Image.composite(patch, out, mask)
    out.putalpha(body.getchannel("A"))
    # 2) วาดตา >< และปากหอบ บนภาพใหญ่ 4 เท่าแล้วย่อให้ขอบเนียน
    S = 4
    ov = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    P = lambda pts: [(x * S, y * S) for x, y in pts]
    def chevron(pts, w):
        d.line(P(pts), fill=INK, width=w * S, joint="curve")
        for x, y in pts[::2]:
            d.ellipse(((x - w / 2) * S, (y - w / 2) * S, (x + w / 2) * S, (y + w / 2) * S), fill=INK)
    chevron([(178, 113), (201, 127), (178, 141)], 6)   # >
    chevron([(262, 104), (246, 117), (262, 130)], 5)   # <
    # ปากอ้าหอบ: วงรีเข้ม + ลิ้นชมพู
    d.ellipse(P([(222, 136), (243, 157)]), fill=INK)
    d.ellipse(P([(225.5, 139), (239.5, 154)]), fill=(168, 60, 58, 255))
    d.ellipse(P([(227, 147), (238, 155)]), fill=(240, 120, 125, 255))
    ov = ov.resize((W, H), Image.LANCZOS)
    out.alpha_composite(ov)
    return out


if __name__ == "__main__":
    import sys
    make_tired(Image.open(sys.argv[1])).save(sys.argv[2], "WEBP", quality=88, method=6)
