"""Joins a weapon sheet to the armour sheet it was drawn for, frame by frame.

  python3 tools/gear_join.py <weapon> <class> --src DIR [--k FACTOR]
  python3 tools/gear_join.py bow archer --src norm_dir        # reads norm_dir/archer/rank1..4.png and norm_dir/weapons/bow/rank1..4.png

The armour sheets and the weapon sheets are drawn together on the same 1024 px layout (5 idle, 6 walk, 5 attack, 5 cast, 2 hurt,
2 windup, flat magenta). build_sprites.character() cuts every frame of an armour sheet out, scales it by SCALE and plants its feet
on the baseline of the 208 px cell. This does exactly that to the weapon sheet, with the frame's own box and feet anchor taken from
the *armour* sheet (same rank), so a weapon lands on the body where the artist put it, in every frame. The weapon may stick out
past the body (a bow, a rifle), so each frame is cut from its whole column of the source rather than from the body's box.

Writes public/gear/male/ and public/gear/female/ weapon_<kind>_<rank>.png (1248 x 1248, magenta, like the other overlays);
build_gear_art.py --overlays then turns those into the preview stills and the shop pictures.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).parent))
import build_sprites as bs  # noqa: E402
from build_sprites import BASE, CELL, PAD, SCALE, cut_background, pick, scaled, segments  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ROWS = [("idle", 4), ("walk", 6), ("attack", 5), ("cast", 5), ("hurt", 2), ("windup", 2)]
MAGENTA = (255, 0, 255, 255)


def frames_of(body_src):
    """Per row, per frame: (column x0, x1 of the body, baseline y, foot anchor x), plus the row bands. Mirrors character(six=True)."""
    rgba = cut_background(str(body_src), False)
    solid = rgba[..., 3] > 128
    lab, k = ndi.label(solid)
    if k:
        solid = np.isin(lab, np.flatnonzero(ndi.sum(solid, lab, range(1, k + 1)) >= 60) + 1)
    rows = segments(solid.sum(1), 10, 20, thr=14)
    if len(rows) != 6:
        H = solid.shape[0]
        dens = np.convolve(solid.sum(1), np.ones(9), "same")
        cuts = [0] + [int(np.argmin(dens[int(H * j / 6 - H * 0.06):int(H * j / 6 + H * 0.06)]) + int(H * j / 6 - H * 0.06)) for j in range(1, 6)] + [H]
        rows = list(zip(cuts[:-1], cuts[1:]))
    out = []
    for (name, n), (y0, y1) in zip(ROWS, rows):
        band = solid[y0:y1]
        segs = segments(band.sum(0), 10, 14, thr=max(3, (y1 - y0) // 25))
        if (not 3 <= len(segs) <= 6 if name == "idle" else len(segs) != n):
            xs = np.flatnonzero(band.any(0))
            lo, hi = xs[0], xs[-1] + 1
            dens = np.convolve(band.sum(0), np.ones(5), "same")
            cw = (hi - lo) / n
            cuts = [lo] + [int(np.argmin(dens[int(lo + cw * j - cw * 0.3):int(lo + cw * j + cw * 0.3)]) + int(lo + cw * j - cw * 0.3)) for j in range(1, n)] + [hi]
            segs = [(cuts[i], cuts[i + 1]) for i in range(n) if band[:, cuts[i]:cuts[i + 1]].sum() > 20]
        info = []
        for x0, x1 in segs:
            m = band[:, x0:x1]
            ys = np.flatnonzero(m.sum(1) >= 2)
            top, bot = ys[0], ys[-1] + 1
            low = m[max(top, bot - max(8, (bot - top) // 3)):bot]
            info.append((x0, x1, y0 + bot, x0 + float(np.median(np.nonzero(low)[1]))))
        out.append((name, n, y0, y1, info))
    return out


def join(body_src, weapon_src, k=1.0):
    """The weapon sheet laid out like the armour sheet built from body_src: RGBA 1248 x 1248."""
    SC = SCALE * k  # k > 1 draws the sheet at the novice's size (armour sheets that were cut smaller are brought up by the game at draw time)
    layout = frames_of(body_src)
    w = cut_background(str(weapon_src), True)
    H, W = w.shape[:2]
    sheet = Image.new("RGBA", (CELL * 6, CELL * 6))
    bands = [(r[2], r[3]) for r in layout]
    for ri, (name, n, y0, y1, info) in enumerate(layout):
        up = (bands[ri - 1][1] + y0) // 2 if ri else 0  # a frame never reaches into the row above or below it
        down = (y1 + bands[ri + 1][0]) // 2 if ri + 1 < len(bands) else H
        cy0, cy1 = max(0, min(y0, up)), min(H, max(y1, down))
        rb = float(np.median([i[2] for i in info]))
        centres = [(i[0] + i[1]) / 2 for i in info]
        gap = float(np.median(np.diff(centres))) if len(centres) > 1 else W / 6
        # Each piece of the weapon belongs to the body whose centre it is nearest to. Cutting at the column boundaries would slice a
        # long blade or rifle in two, and the tip would show up in the next frame as a speck.
        band = w[cy0:cy1]
        grown = ndi.binary_dilation(band[..., 3] > 20, structure=np.ones((3, 3)), iterations=2)
        lab, nl = ndi.label(grown)
        owner = {}
        for i in range(1, nl + 1):
            xs = np.nonzero(lab == i)[1]
            if len(xs) < 12:
                continue
            owner[i] = int(np.argmin([abs(xs.mean() - c) for c in centres]))
        placed = []
        for k, (x0, x1, by, ax) in enumerate(info):
            mine = np.isin(lab, [i for i, o in owner.items() if o == k]) & (band[..., 3] > 0)
            tile = Image.new("RGBA", (CELL + 2 * PAD, CELL + 2 * PAD))
            if mine.any():
                ys, xs = np.nonzero(mine)
                bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
                part = band[by0:by1, bx0:bx1].copy()
                part[~mine[by0:by1, bx0:bx1]] = 0
                crop = scaled(part, SC)
                tile.paste(crop, (round(PAD + CELL / 2 + (bx0 - ax) * SC), round(PAD + BASE + (cy0 + by0 - rb) * SC)))
            placed.append(tile.crop((PAD, PAD, PAD + CELL, PAD + CELL)))
        for ci, t in enumerate(pick(placed, n, pingpong=(name == "idle"))):
            sheet.paste(t, (ci * CELL, ri * CELL))
    return sheet


def on_magenta(rgba):
    bg = Image.new("RGBA", rgba.size, MAGENTA)
    bg.alpha_composite(rgba)
    return bg.convert("RGB")


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    kind, cls = a[0], a[1]
    src = Path(a[a.index("--src") + 1])
    k = float(a[a.index("--k") + 1]) if "--k" in a else 1.0
    for rank in range(1, 5):
        sheet = join(src / cls / f"rank{rank}.png", src / "weapons" / kind / f"rank{rank}.png", k)
        for g in ("male", "female"):
            dst = ROOT / "public" / "gear" / g / f"weapon_{kind}_{rank}.png"
            dst.parent.mkdir(parents=True, exist_ok=True)
            on_magenta(sheet).save(dst, optimize=True)
        print(f"weapon_{kind}_{rank}: joined to {cls} rank {rank}")


if __name__ == "__main__":
    main()
