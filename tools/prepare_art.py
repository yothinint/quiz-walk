"""ตัด/ย่อภาพจาก assets/ (ไฟล์ต้นฉบับจาก ChatGPT) ให้เป็นไฟล์พร้อมใช้ใน img/ (WebP เล็ก โหลดเร็ว)

รัน:  python3 tools/prepare_art.py
ถ้าเปลี่ยนภาพ ให้วางทับใน assets/ ด้วยชื่อเดิม (หรือแก้ชื่อใน SRC ด้านล่าง) แล้วรันใหม่
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image
import sys
sys.path.insert(0, str(Path(__file__).parent))
from bandana import make_bandana  # noqa: E402
from tired_face import make_tired  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR, OUT = ROOT / "assets", ROOT / "img"
OUT.mkdir(exist_ok=True)

SRC = {
    "sky": "ภูเขาและทุ่งนารับแสงอรุณ.png",
    "hills": "ภูเขาขั้นบันไดท่ามกลางหมอก.png",
    "ground": "สวนผักการ์ตูนริมรั้วไม้ไผ่.png",
    "body": "เจ้าก้อนฟูน้อยแก้มชมพู.png",
    "boots": "รองเท้าบูทกันฝนสีส้มคู่สดใส.png",
    "acc": "ไอคอนเครื่องประดับน่ารักหกชิ้น.png",
    "booth": "คีออสก์สลัดตลาดเกษตรแสนอบอุ่น.png",
    "finish": "ซุ้มเทศกาลเก็บเกี่ยวแสนอบอุ่น.png",
    "host": "แก๊งชาวสวนส้มจ้ำม่ำสามอารมณ์.png",
    "decor": "สติกเกอร์ของตกแต่งฟาร์มน่ารัก.png",
}
ACC_NAMES = ["straw", "bandana", "sprout", "cap", "carrot", "flower"]          # เรียงตามตาราง 3x2
DECOR_NAMES = ["sign", "tree", "scarecrow", "barrow", "fence", "basket", "can", "flowers"]  # 4x2
HOST_NAMES = ["host-ok", "host-happy", "host-oops"]


def load(key):
    return Image.open(SRC_DIR / SRC[key]).convert("RGBA")


def alpha(im):
    return np.array(im)[:, :, 3] > 24


def runs(mask1d, min_gap):
    """ช่วงที่มีภาพ (True) ต่อเนื่อง โดยยอมให้มีช่องว่างสั้นกว่า min_gap ภายในช่วง"""
    out, start, gap = [], None, 0
    for i, v in enumerate(mask1d):
        if v:
            if start is None:
                start = i
            gap = 0
            end = i
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                out.append((start, end + 1)); start = None
    if start is not None:
        out.append((start, end + 1))
    return out


def bbox(im, pad=4):
    a = alpha(im)
    ys, xs = np.where(a)
    x0, x1 = max(0, xs.min() - pad), min(im.width, xs.max() + 1 + pad)
    y0, y1 = max(0, ys.min() - pad), min(im.height, ys.max() + 1 + pad)
    return im.crop((x0, y0, x1, y1))


def grid(im, n_expected, gap=12):
    """แยกชิ้นจากแผ่นรวม: แบ่งแถวตามแถบว่างแนวนอน แล้วแบ่งคอลัมน์ในแต่ละแถว"""
    a = alpha(im)
    pieces = []
    for y0, y1 in runs(a.any(axis=1), gap):
        row = a[y0:y1]
        for x0, x1 in runs(row.any(axis=0), gap):
            if (x1 - x0) * (y1 - y0) < 2500:
                continue
            pieces.append(bbox(im.crop((x0, y0, x1, y1))))
    assert len(pieces) == n_expected, f"expected {n_expected} pieces, got {len(pieces)}"
    return pieces


def fit(im, max_w=None, max_h=None):
    s = 1.0
    if max_w: s = min(s, max_w / im.width)
    if max_h: s = min(s, max_h / im.height)
    if s < 1:
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    return im


meta = {}


def save(name, im, q=86):
    im.save(OUT / f"{name}.webp", "WEBP", quality=q, method=6)
    meta[name] = [im.width, im.height]
    print(f"{name:12s} {im.width}x{im.height}  {(OUT / f'{name}.webp').stat().st_size // 1024} KB")


# ฉากหลัง: เก็บขนาดเต็ม (ใช้ซ้ำแบบสะท้อนซ้าย-ขวาให้ต่อกันเนียน)
save("sky", load("sky").convert("RGB"), 80)
# ตัดขอบซ้าย-ขวา 4px (ขอบภาพจาก ChatGPT โปร่งนิด ๆ ทำให้เห็นเส้นรอยต่อตอนวางภาพต่อกัน)
hl = load("hills")
save("hills", hl.crop((4, 0, hl.width - 4, hl.height)), 82)
g = load("ground")
ys = np.where(alpha(g).any(axis=1))[0]
save("ground", g.crop((4, max(0, ys.min() - 4), g.width - 4, g.height)), 84)

save("body", fit(bbox(load("body")), 320))
save("body-tired", make_tired(Image.open(OUT / "body.webp")), 88)  # หน้าเหนื่อย >< ตอนวิ่งแข่ง
save("boots", fit(bbox(load("boots")), 200))
for n, p in zip(ACC_NAMES, grid(load("acc"), 6)):
    if n == "bandana":  # วาดใหม่ให้แนบหัว (ดู tools/bandana.py)
        save("acc-bandana", make_bandana(Image.open(OUT / "body.webp"), fit(p, 260, 260)), 90)
    else:
        save("acc-" + n, fit(p, 260, 260))
save("booth", fit(bbox(load("booth")), 640))
fin = bbox(load("finish"))
save("finish", fit(fin.crop((0, 0, fin.width, fin.height - 14)), 640))  # ตัดเส้นพื้นบาง ๆ ใต้ซุ้ม
for n, p in zip(HOST_NAMES, grid(load("host"), 3)):
    save(n, fit(p, 320, 320))
def blobs(im, n_expected, k=4):
    """แยกชิ้นด้วยก้อนภาพที่ต่อกัน (ลดความละเอียด k เท่าเพื่อความเร็ว) เรียงซ้าย→ขวา บน→ล่าง
    พิกเซลของชิ้นอื่นที่ล้นเข้ามาในกรอบจะถูกลบออก"""
    from collections import deque
    full = np.array(im)
    small = alpha(im)[::k, ::k]
    H, W = small.shape
    lab = np.zeros((H, W), int)
    comps = []
    for y in range(H):
        for x in range(W):
            if small[y, x] and not lab[y, x]:
                idx = len(comps) + 1
                q = deque([(y, x)]); lab[y, x] = idx; pts = []
                while q:
                    cy, cx = q.popleft(); pts.append((cy, cx))
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < H and 0 <= nx < W and small[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = idx; q.append((ny, nx))
                comps.append(pts)
    big = sorted(range(len(comps)), key=lambda i: -len(comps[i]))[:n_expected]
    assert len(comps[big[-1]]) > 200, "pieces too small — check the sheet"
    out = []
    for i in big:
        ys = [p[0] for p in comps[i]]; xs = [p[1] for p in comps[i]]
        out.append((sum(ys) / len(ys), sum(xs) / len(xs), i, min(ys), max(ys), min(xs), max(xs)))
    rows_h = H / 2
    out.sort(key=lambda o: (int(o[0] // rows_h), o[1]))
    labfull = np.kron(lab, np.ones((k, k), int))[: im.height, : im.width]
    pieces = []
    for _, _, i, y0, y1, x0, x1 in out:
        Y0, Y1, X0, X1 = max(0, y0 * k - 6), min(im.height, (y1 + 1) * k + 6), max(0, x0 * k - 6), min(im.width, (x1 + 1) * k + 6)
        crop = full[Y0:Y1, X0:X1].copy()
        sub = labfull[Y0:Y1, X0:X1]
        crop[(sub != 0) & (sub != i + 1), 3] = 0
        pieces.append(bbox(Image.fromarray(crop)))
    return pieces


for n, p in zip(DECOR_NAMES, blobs(load("decor"), 8)):
    save(n, fit(p, 300, 300))

(OUT / "sizes.json").write_text(json.dumps(meta, indent=1))
total = sum(f.stat().st_size for f in OUT.glob("*.webp"))
print(f"total {total // 1024} KB")
