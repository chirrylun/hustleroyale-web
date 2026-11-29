"""Draws the wide arena hall (public/arena/hall.png) and the matching tileable margin (public/arena/hall-tile.png) in the dungeon palette."""
import random
from PIL import Image, ImageDraw
PAL = [(58, 50, 82), (64, 55, 90), (68, 59, 94), (52, 45, 75), (72, 64, 96)]
MORTAR = (31, 27, 46); DARK = (26, 22, 40); RUNE = (92, 82, 122)
def shade(c, k): return tuple(max(0, min(255, int(v * k))) for v in c)
def bricks(im, x0, y0, w, h, rnd, bw=24, bh=12, wrap=None, dim=1.0):
    d = ImageDraw.Draw(im)
    rows = (h + bh - 1) // bh
    for r in range(rows):
        off = (bw // 2) if r % 2 else 0
        n = (w // bw) + 2
        for i in range(-1, n):
            x = x0 + i * bw - off; y = y0 + r * bh
            col = shade(rnd.choice(PAL), dim)
            d.rectangle([x, y, x + bw - 2, y + bh - 2], fill=col)
            d.line([x, y, x + bw - 2, y], fill=shade(col, 1.18))
            d.line([x, y + bh - 2, x + bw - 2, y + bh - 2], fill=shade(col, 0.82))
def tile():
    rnd = random.Random(7)
    big = Image.new("RGB", (48 * 3, 24 * 3), MORTAR)
    # brick colours must repeat every 48x24, so draw one tile's worth of brick colours and copy it
    t = Image.new("RGB", (48, 24), MORTAR); d = ImageDraw.Draw(t)
    cols = [[shade(rnd.choice(PAL), 0.72) for _ in range(2)] for _ in range(2)]
    for r in range(2):
        for i in range(2):
            col = cols[r][i]; xs = [(i * 24 + (12 if r else 0)) % 48]
            for x in xs:
                for dx in (0, -48):
                    xx = x + dx; y = r * 12
                    d.rectangle([xx, y, xx + 22, y + 10], fill=col)
                    d.line([xx, y, xx + 22, y], fill=shade(col, 1.18)); d.line([xx, y + 10, xx + 22, y + 10], fill=shade(col, 0.82))
    return t
def hall(W=360, H=214):
    rnd = random.Random(3)
    im = Image.new("RGB", (W, H), MORTAR); d = ImageDraw.Draw(im)
    band = int(H * 0.13)
    bricks(im, 0, 0, W, band, rnd, bw=18, bh=9, dim=0.8)
    bricks(im, 0, band, W, H - band, rnd)
    d.rectangle([0, band - 3, W, band], fill=(43, 37, 64)); d.line([0, band + 1, W, band + 1], fill=DARK)
    for x in range(36, W, 72):  # torches
        d.rectangle([x - 2, 3, x + 1, 13], fill=(94, 60, 40)); d.rectangle([x - 2, 0, x + 1, 4], fill=(255, 205, 117)); d.point((x - 1, 0), fill=(255, 241, 232))
    cx, cy = W // 2, band + (H - band) // 2
    def ring(rx, ry, step):
        import math
        for k in range(0, 360, step):
            a = math.radians(k); d.point((int(cx + rx * math.cos(a)), int(cy + ry * math.sin(a))), fill=RUNE)
    ring(92, 46, 2); ring(64, 32, 3); ring(40, 20, 5)
    for _ in range(26):  # cracks
        x = rnd.randrange(8, W - 20); y = rnd.randrange(band + 8, H - 8)
        for _ in range(rnd.randrange(3, 7)):
            d.point((x, y), fill=DARK); x += rnd.choice((-1, 1, 1)); y += rnd.choice((0, 1))
    px = im.load(); fade = 22
    for y in range(H):
        for x in range(W):
            e = min(x, W - 1 - x, y if y > band else 99, H - 1 - y)
            if e < fade:
                k = 0.62 + 0.38 * (e / fade); px[x, y] = shade(px[x, y], k)
    return im
hall().save("public/arena/hall.png"); tile().save("public/arena/hall-tile.png")
