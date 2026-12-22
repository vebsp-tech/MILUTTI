# -*- coding: utf-8 -*-
import os
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from collections import deque

BASE = r"C:\Users\Андрей\Desktop\ПРОЕКТЫ GPT\Баннеры DD-ZG-PL\Баннеры DD"
TMP = r"C:\Users\A4F7~1\AppData\Local\Temp\rufp"
F_BAHN = r"C:\Windows\Fonts\bahnschrift.ttf"
F_ROBOTO = os.path.join(TMP, "fonts", "roboto", "Roboto-Thin.ttf")

PRODUCT = os.path.join(BASE, "DD9617345.970@2x.jpg")
PROMO = "25OKT26"
LEGAL1 = "Акция распространяется на изделия с бриллиантами с 25.10.26 по 31.10.26"
LEGAL1_SQ = "Акция распространяется на изделия с бриллиантами\nс 25.10.26 по 31.10.26"
LEGAL2 = "Реклама ООО \"Даймонд Дистрикт\" ОГРН 1227700460998 ИНН 9709084021"
TAG = "970-2510"


def np_img(im):
    return np.array(im)


def pil_img(a):
    return Image.fromarray(a)


# ---------- product cutout ----------
def make_cutout(path):
    im = Image.open(path).convert("RGB")
    a = np_img(im).astype(np.int16)
    h, w = a.shape[:2]
    near_white = (a.min(axis=2) > 225)
    bg = np.zeros((h, w), bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near_white[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near_white[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and near_white[ny, nx]:
                bg[ny, nx] = True
                dq.append((ny, nx))
    alpha = np.where(bg, 0, 255).astype(np.uint8)

    body = (alpha > 127).astype(np.uint8)
    ys0, xs0 = np.where(body > 0)
    ybot = np.full(w, -1.0)
    np.maximum.at(ybot, xs0, ys0.astype(np.float64))
    vx = np.where(ybot >= 0)[0]
    g = a.astype(np.float32).mean(axis=2)
    cut = np.full(w, np.nan)
    for x in vx:
        b = int(ybot[x])
        lo = max(0, b - 160)
        col = np.nonzero(g[lo:b + 1, x] < 130)[0]
        for t in col[::-1]:
            ty = lo + int(t)
            top = g[max(0, ty - 9):max(1, ty - 2), x]
            if top.size and top.max() > 200:
                cut[x] = ty + 2.0
                break
    good = ~np.isnan(cut)
    print("contour cut: %d/%d cols" % (int(good.sum()), len(vx)))
    if good.sum() >= 0.5 * len(vx):
        idx = np.arange(w)
        cut = np.interp(idx, idx[good], cut[good])
        k = 9
        cut = np.convolve(np.pad(cut, k // 2, mode="edge"), np.full(k, 1.0 / k), mode="valid")
    else:
        sel = vx
        coef = np.polyfit(vx, ybot[vx], 2)
        for _ in range(4):
            coef = np.polyfit(sel, ybot[sel], 2)
            resid = ybot[vx] - np.polyval(coef, vx)
            mad = np.median(np.abs(resid - np.median(resid)))
            thr = np.median(resid) + 3.0 * 1.4826 * mad + 8.0
            sel = vx[resid < thr]
        cut = np.polyval(coef, np.arange(w)) + 18.0
    below = np.arange(h)[:, None] > cut[None, :]
    alpha = np.where(below, 0, alpha).astype(np.uint8)

    body = (alpha > 127).astype(np.uint8)
    er = cv2.erode(body, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(er, 4)
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        rec = (lab == big).astype(np.uint8)
        kd = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
        while True:
            nxt = ((cv2.dilate(rec, kd) > 0) & (body > 0)).astype(np.uint8)
            if (nxt == rec).all():
                break
            rec = nxt
        alpha = np.where((body > 0) & (rec > 0), 255, 0).astype(np.uint8)

    opaque = alpha > 0
    nw2 = (a.min(axis=2) > 205) & opaque
    n, lab, stats, _ = cv2.connectedComponentsWithStats(nw2.astype(np.uint8), 4)
    border = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    hole = np.zeros((h, w), bool)
    for i in range(1, n):
        if i in border:
            continue
        x, y, bw2, bh2, ar2 = stats[i]
        if ar2 < 20000:
            continue
        comp = lab == i
        vals = a[comp]
        if vals.mean() > 243 and vals.std() < 13:
            hole |= comp
    if 0 < hole.sum() < 0.35 * h * w:
        hole = cv2.dilate(hole.astype(np.uint8),
                          cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0
        hs = cv2.GaussianBlur((hole * 255).astype(np.uint8), (0, 0), 3.0).astype(np.float32)
        alpha = np.clip(alpha.astype(np.float32) * (1.0 - hs / 255.0), 0, 255).astype(np.uint8)

    am = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))
    alpha = np_img(am)
    rgba = np.dstack([a.astype(np.uint8), alpha])
    af = alpha.astype(np.float32) / 255.0
    soft = (af > 0.02) & (af < 0.985)
    cc = rgba[:, :, :3].astype(np.float32)
    with np.errstate(divide="ignore", invalid="ignore"):
        un = (cc - (1.0 - af[:, :, None]) * 255.0) / np.maximum(af[:, :, None], 1e-3)
    cc[soft] = np.clip(un[soft], 0, 255)
    rgba[:, :, :3] = cc.astype(np.uint8)
    ys, xs = np.where(alpha > 8)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    out = pil_img(rgba).crop(box)
    return out


# ---------- clean plate ----------
def inpaint_diffuse(img, mask):
    levels = []
    ci, cm = img.copy(), mask.copy()
    while min(ci.shape[:2]) > 64 and len(levels) < 3:
        mi = cm.astype(np.float32)
        num = cv2.blur(ci * (1.0 - mi)[:, :, None], (5, 5))
        den = cv2.blur(1.0 - mi, (5, 5))
        nh, nw = ci.shape[0] // 2, ci.shape[1] // 2
        rn = cv2.resize(num, (nw, nh), interpolation=cv2.INTER_AREA)
        rd = cv2.resize(den, (nw, nh), interpolation=cv2.INTER_AREA)
        ni = rn / np.maximum(rd, 1e-6)[:, :, None]
        nm = cv2.resize(mi, (nw, nh), interpolation=cv2.INTER_AREA) > 0.97
        levels.append((ci, cm))
        ci, cm = ni, nm
    for _ in range(800):
        sm = cv2.blur(ci, (3, 3))
        ci[cm] = sm[cm]
    for li, lm in reversed(levels):
        up = cv2.resize(ci, (li.shape[1], li.shape[0]), interpolation=cv2.INTER_LINEAR)
        li = li.copy()
        li[lm] = up[lm]
        for _ in range(60):
            sm = cv2.blur(li, (3, 3))
            li[lm] = sm[lm]
        ci = li
    return ci


def clean_plate(base_rgba, zone, dilate=25, gold_x=None):
    bgr = cv2.cvtColor(np_img(base_rgba.convert("RGB")), cv2.COLOR_RGB2BGR)
    x0, y0, x1, y1 = zone
    mg = 70
    X0, Y0, X1, Y1 = max(0, x0 - mg), max(0, y0 - mg), min(bgr.shape[1], x1 + mg), min(bgr.shape[0], y1 + mg)
    roi8 = bgr[Y0:Y1, X0:X1]
    g8 = cv2.cvtColor(roi8, cv2.COLOR_BGR2GRAY)
    roi = roi8.astype(np.float32)
    gf = g8.astype(np.float32)
    med = float(np.median(g8))
    sw, sh = max(8, g8.shape[1] // 4), max(8, g8.shape[0] // 4)
    small = cv2.resize(g8, (sw, sh), interpolation=cv2.INTER_AREA)
    ks = min(41, min(sw, sh) - (1 - min(sw, sh) % 2))
    if ks % 2 == 0:
        ks -= 1
    ref = cv2.medianBlur(small, ks)
    ref = cv2.GaussianBlur(cv2.resize(ref, (g8.shape[1], g8.shape[0]), interpolation=cv2.INTER_CUBIC),
                           (0, 0), 6).astype(np.float32)
    plate = (np.abs(gf - ref) < 12) & (np.abs(gf - med) < 45)
    obj = ~plate
    b, r = roi[:, :, 0], roi[:, :, 2]
    gold = ((r - b) > 18) & (r > 85)
    gold = cv2.dilate(gold.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    if gold_x is not None:
        xs_g = np.arange(roi.shape[1])[None, :] + X0
        obj &= ~(gold & (xs_g >= gold_x))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(obj.astype(np.uint8), 8)
    mask = np.zeros_like(obj)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= 400:
            mask |= (lab == i)
    inv = (~mask).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, 4)
    for i in range(1, n2):
        ix, iy, iw, ih, ia = st2[i]
        if not (ix == 0 or iy == 0 or ix + iw == inv.shape[1] or iy + ih == inv.shape[0]):
            if ia < 0.5 * inv.size:
                mask |= (lab2 == i)
    mask = cv2.dilate(mask.astype(np.uint8),
                      cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate, dilate))) > 0

    high = 0.0
    ys, xs = np.where(mask)
    if ys.size:
        my0, my1 = int(ys.min()), int(ys.max())
        mx0, mx1 = int(xs.min()), int(xs.max())
        hm, wm = my1 - my0 + 1, mx1 - mx0 + 1
        pad = 24
        ringd = cv2.dilate(mask.astype(np.uint8), np.ones((41, 41), np.uint8)) > 0
        ring_only = ringd & ~mask
        tgt = float(gf[ring_only].mean()) if ring_only.any() else float(gf[~mask].mean())
        H, W = bgr.shape[:2]
        best = None
        for oy in (-1, 0, 1):
            for ox in (-1, 0, 1):
                if ox == 0 and oy == 0:
                    continue
                sy0 = Y0 + my0 - pad + (hm + pad * 2) * oy
                sx0 = X0 + mx0 - pad + (wm + pad * 2) * ox
                sy1, sx1 = sy0 + hm + pad * 2, sx0 + wm + pad * 2
                if sy0 < 0 or sx0 < 0 or sy1 > H or sx1 > W:
                    continue
                ry0c, rx0c = max(0, sy0 - Y0), max(0, sx0 - X0)
                ry1c, rx1c = min(roi.shape[0], sy1 - Y0), min(roi.shape[1], sx1 - X0)
                if ry0c < ry1c and rx0c < rx1c:
                    if mask[ry0c:ry1c, rx0c:rx1c].any() or gold[ry0c:ry1c, rx0c:rx1c].any():
                        continue
                sub = bgr[sy0:sy1, sx0:sx1]
                gsub = cv2.cvtColor(sub, cv2.COLOR_BGR2GRAY)
                score = abs(float(gsub.mean()) - tgt)
                if best is None or score < best[0]:
                    best = (score, sub)
        if best is not None:
            src = cv2.flip(best[1], 1).astype(np.float32)
            high = src - cv2.GaussianBlur(src, (0, 0), 10)

    zf = inpaint_diffuse(roi, mask)
    if isinstance(high, np.ndarray):
        zf = zf + np.where(mask, high, 0.0)
    hp = gf - cv2.GaussianBlur(gf, (0, 0), 3)
    grain_std = float(hp[~mask][::5].std())
    noise = np.random.default_rng(7).normal(0, max(grain_std * 0.9, 0.8), zf.shape[:2]).astype(np.float32)
    zf = np.clip(zf + np.where(mask, noise, 0.0)[:, :, None], 0, 255)
    mb = cv2.GaussianBlur((mask * 255).astype(np.uint8), (0, 0), 6).astype(np.float32) / 255.0
    out = np.clip(roi * (1 - mb[:, :, None]) + zf * mb[:, :, None], 0, 255).astype(np.uint8)
    cv2.imwrite(os.path.join(TMP, "dbgmask_%d.png" % x0), (mask * 255).astype(np.uint8))
    res = bgr.copy()
    res[y0:y1, x0:x1] = out[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0]
    cv2.imwrite(os.path.join(TMP, "dbgclean_%d.png" % x0),
                res[max(0, y0 - 70):y1, max(0, x0 - 70):X1])
    return pil_img(cv2.cvtColor(res, cv2.COLOR_BGR2RGB)).convert("RGBA")


# ---------- shadow / reflection / product ----------
def ell_layer(size, cx, cy, rx, ry, color, alpha, blur):
    L = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=color + (alpha,))
    return L.filter(ImageFilter.GaussianBlur(blur))


def place_product(canvas, cutout, cx, contact_y, target_h, refl_h, refl_op=0.20, sh_scale=1.0, rot=0):
    im = cutout
    if rot:
        im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
    s = target_h / im.height
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    w, h = im.size
    px = cx - w // 2
    py = contact_y - h

    a = ell_layer(canvas.size, cx, contact_y + 10 * sh_scale, w * 0.62 * sh_scale, 26 * sh_scale, (12, 15, 11), 70, 30 * sh_scale)
    canvas.alpha_composite(a)
    a = ell_layer(canvas.size, cx, contact_y + 6 * sh_scale, w * 0.42 * sh_scale, 15 * sh_scale, (10, 13, 9), 110, 14 * sh_scale)
    canvas.alpha_composite(a)

    rh = min(refl_h, int(h * 0.6))
    refl = im.crop((0, 0, w, rh)).transpose(Image.FLIP_TOP_BOTTOM)
    refl = refl.resize((w, int(rh * 0.92)), Image.LANCZOS).filter(ImageFilter.GaussianBlur(9))
    ra = np_img(refl)[:, :, 3].astype(np.float32)
    grad = np.linspace(1.0, 0.0, refl.height)[:, None] ** 1.5
    ra = ra * grad * refl_op
    refl.putalpha(pil_img(ra.astype(np.uint8)))
    canvas.alpha_composite(refl, (px, contact_y - 1))

    a = ell_layer(canvas.size, cx, contact_y + 2 * sh_scale, w * 0.30 * sh_scale, 9 * sh_scale, (8, 10, 7), 150, 6 * sh_scale)
    canvas.alpha_composite(a)

    canvas.alpha_composite(im, (px, py))
    return canvas


# ---------- text rendering ----------
def fit_font(path, text, target_h, axes=None, target_w=None):
    lo, hi = 8, 400

    def ink(sz):
        f = ImageFont.truetype(path, sz)
        if axes:
            f.set_variation_by_axes(axes)
        b = f.getbbox(text)
        return b[3] - b[1], b[2] - b[0], b, f

    for _ in range(24):
        mid = (lo + hi) // 2
        ih, iw, b, f = ink(mid)
        if ih < target_h:
            lo = mid
        else:
            hi = mid
    sz = hi
    if target_w and len(text) > 1 and ink(sz)[1] > target_w:
        lo2, hi2 = 8, sz
        while lo2 < hi2:
            mid = (lo2 + hi2 + 1) // 2
            if ink(mid)[1] <= target_w:
                lo2 = mid
            else:
                hi2 = mid - 1
        sz = lo2
    ih, iw, b, f = ink(sz)
    tracking = 0.0
    if target_w and len(text) > 1:
        tracking = (target_w - iw) / (len(text) - 1)
    return f, b, tracking, sz


def render_text(text, path, axes, target_h, target_w=None, color=(255, 255, 255), font=None):
    if font is None:
        f, b, tracking, sz = fit_font(path, text, target_h, axes, target_w)
    else:
        f = font
        b = f.getbbox(text)
        iw = b[2] - b[0]
        tracking = 0.0
        if target_w and len(text) > 1:
            tracking = (target_w - iw) / (len(text) - 1)
    pad = 20
    W = int((b[2] - b[0]) + tracking * (len(text) - 1)) + pad * 2 + 8
    H = int(b[3] - b[1]) + pad * 2
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    if abs(tracking) > 0.01:
        x = float(pad - b[0])
        for ch in text:
            d.text((x, pad - b[1]), ch, font=f, fill=color + (255,))
            adv = f.getlength(ch)
            x += adv + tracking
    else:
        d.text((pad - b[0], pad - b[1]), text, font=f, fill=color + (255,))
    bb = L.getbbox()
    crop = L.crop(bb)
    return crop, f


def put_text(canvas, L, x0, y0):
    canvas.alpha_composite(L, (x0, y0))


# ---------- build ----------
FORMATS = {
    "1920": dict(
        bg=os.path.join(TMP, "psd1920", "raw_Слой_33.png"),
        logo=(os.path.join(TMP, "psd1920", "raw_Слой_12.png"), (810, 13)),
        zone=(720, 200, 1200, 575), thr=7, gold_x=1120,
        place=dict(cx=958, contact_y=510, target_h=240, refl_h=90, sh_scale=1.0, rot=-90, refl_op=0.10),
        texts=[
            ("доп.", F_BAHN, [520, 100], 34, 81, (453, 291), None),
            ("скидка", F_BAHN, [520, 100], 34, 145, (390, 334), None),
            ("25%", F_BAHN, [600, 100], 82, 179, (549, 282), None),
            ("ПРОМОКОД", F_BAHN, [560, 100], 46, 260, (1195, 256), None),
            (PROMO, F_BAHN, [600, 100], 75, 337, (1192, 305), None),
            (LEGAL1, F_ROBOTO, None, 29, 1077, (421, 551), None),
            (LEGAL2, F_ROBOTO, None, 28, 859, (531, 592), None),
        ],
        out=("DD1920x630-%s.png" % TAG, "DD1920x630-%s.webp" % TAG),
    ),
    "1000": dict(
        bg=os.path.join(TMP, "psd1000", "raw_Слой_14.png"),
        logo=(os.path.join(TMP, "psd1000", "raw_Слой_1.png"), (326, 48)),
        zone=(230, 360, 800, 800), thr=5, gold_x=740,
        place=dict(cx=460, contact_y=690, target_h=265, refl_h=95, sh_scale=1.0, rot=-90, refl_op=0.10),
        texts=[
            (PROMO, F_BAHN, [600, 100], 65, 294, (144, 281), None),
            ("ПРОМОКОД", F_BAHN, [560, 100], 40, 226, (149, 352), None),
            ("25%", F_BAHN, [600, 100], 82, 179, (644, 596), None),
            ("доп.", F_BAHN, [520, 100], 34, 81, (591, 688), None),
            ("скидка", F_BAHN, [520, 100], 34, 145, (679, 688), None),
            (LEGAL1_SQ, F_ROBOTO, None, 28, 759, (121, 853), 59),
            (LEGAL2, F_ROBOTO, None, 28, 859, (71, 935), None),
        ],
        out=("DD1000x1000-%s.png" % TAG, "DD1000x1000-%s.webp" % TAG),
    ),
}


def build(fmt):
    cfg = FORMATS[fmt]
    bg = Image.open(cfg["bg"]).convert("RGBA")
    canvas = clean_plate(bg, cfg["zone"], dilate=25, gold_x=cfg["gold_x"])
    place_product(canvas, CUTOUT, **cfg["place"])
    logo_path, logo_pos = cfg["logo"]
    canvas.alpha_composite(Image.open(logo_path), logo_pos)
    for item in cfg["texts"]:
        txt, fpath, axes, th, tw, (x0, y0) = item[:6]
        total_h = item[6]
        if "\n" in txt:
            lines = txt.split("\n")
            first, font = render_text(lines[0], fpath, axes, th, tw)
            parts = [first]
            for ln in lines[1:]:
                part, _ = render_text(ln, fpath, axes, th, None, font=font)
                parts.append(part)
            gap = 8
            if total_h:
                gap = max(2, int(total_h - sum(p.height for p in parts)) // (len(parts) - 1))
            W = max(p.width for p in parts)
            H = sum(p.height for p in parts) + gap * (len(parts) - 1)
            block = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            yy = 0
            for p in parts:
                block.alpha_composite(p, ((W - p.width) // 2, yy))
                yy += p.height + gap
            put_text(canvas, block, x0, y0)
        else:
            L, _ = render_text(txt, fpath, axes, th, tw)
            put_text(canvas, L, x0, y0)
    canvas.convert("RGB").save(os.path.join(BASE, cfg["out"][0]))
    canvas.convert("RGB").save(os.path.join(BASE, cfg["out"][1]), "WEBP", quality=92, method=6)
    canvas.convert("RGB").save(os.path.join(TMP, "preview_" + cfg["out"][0]))
    print("built", cfg["out"][0])


CUTOUT = make_cutout(PRODUCT)
CUTOUT.save(os.path.join(TMP, "cutout_new.png"))
print("cutout:", CUTOUT.size)
build("1920")
build("1000")
print("done")
