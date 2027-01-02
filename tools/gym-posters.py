"""The posters in the gym, from two pictures of our own model: python3 tools/gym-posters.py <arms.png> <launcher.png> <bold font> <out.webp>

Both pictures come from the game itself: the crewman of the gym with a headband and dark glasses, in front of plain magenta. Here he gets cut out,
painted in a few flat colors, and put in front of an explosion with a film title under him. Nobody real is on them. Prints the average color, which
`picture` in src/scene/posters.ts has to know.
"""
import math
import random
import sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ARMS, GUN, FONT, OUT = sys.argv[1:5]
W, H, S = 384, 544, 3
w, h = W * S, H * S
rnd = random.Random(4)


def cut(path):
    im = Image.open(path).convert('RGB'); a = np.asarray(im).astype(float)
    pink = np.clip((np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / 90, 0, 1)
    alpha = Image.fromarray(((1 - pink) * 255).astype('uint8')).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(alpha.point(lambda v: 0 if v < 110 else min(255, int((v - 110) * 1.9))))
    return im


def painted(im, warm, dark):
    """Flat steps of light, a hot edge and a dark outline, like something from a cheap printing press."""
    rgb, a = im.convert('RGB'), im.getchannel('A')
    rgb = ImageEnhance.Color(ImageEnhance.Contrast(rgb.filter(ImageFilter.ModeFilter(5))).enhance(1.35)).enhance(1.25)
    v = np.asarray(rgb).astype(float) / 255; light = v.max(2, keepdims=True); step = (np.floor(light * 6) + 0.5) / 6; v = v / np.maximum(light, 1e-3) * step
    v = np.clip(v * np.array(warm), 0, 1); out = Image.fromarray((v * 255).astype('uint8')); out.putalpha(a)
    line = a.filter(ImageFilter.MaxFilter(9)); back = Image.new('RGBA', im.size, dark + (0,)); back.putalpha(line); back.alpha_composite(out)
    return back


def sky(top, low, rays, at):
    g = np.linspace(0, 1, h)[:, None, None]; im = Image.fromarray((np.array(top) * (1 - g) + np.array(low) * g).repeat(w, 1).astype('uint8')).convert('RGBA'); d = Image.new('RGBA', (w, h)); q = ImageDraw.Draw(d)
    for i in range(18):
        a, b = i / 18 * 6.283, (i + 0.5) / 18 * 6.283; q.polygon([at, (at[0] + 2500 * math.cos(a), at[1] + 2500 * math.sin(a)), (at[0] + 2500 * math.cos(b), at[1] + 2500 * math.sin(b))], fill=rays)
    im.alpha_composite(d); return im


def blast(im, x, y, r):
    d = ImageDraw.Draw(im)
    for k, c in [(1.22, (74, 18, 14)), (1, (214, 60, 18)), (0.78, (250, 140, 24)), (0.55, (255, 214, 70)), (0.3, (255, 250, 214))]:
        for i in range(13):
            a = i / 13 * 6.283 + k; e = r * k; n = e * (0.34 + 0.12 * rnd.random()); cx, cy = x + math.cos(a) * e * 0.72, y + math.sin(a) * e * 0.6; d.ellipse([cx - n, cy - n, cx + n, cy + n], fill=c)
        d.ellipse([x - r * k * 0.8, y - r * k * 0.66, x + r * k * 0.8, y + r * k * 0.66], fill=c)


def words(im, text, y, size, fill, edge, lean=0.0, wide=0.9):
    f = ImageFont.truetype(FONT, size * S); box = f.getbbox(text); tw = box[2] - box[0]
    if tw > w * wide: f = ImageFont.truetype(FONT, int(size * S * w * wide / tw)); box = f.getbbox(text); tw = box[2] - box[0]
    t = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(t); at = ((w - tw) / 2 - box[0], y * S - box[1]); k = max(2, size * S // 14)
    if edge: d.text((at[0] + k, at[1] + k), text, font=f, fill=edge, stroke_width=k, stroke_fill=edge)
    d.text(at, text, font=f, fill=fill, stroke_width=k if edge else 0, stroke_fill=edge)
    im.alpha_composite(t.rotate(lean, center=(w / 2, y * S)))


def place(im, hero, box, wide, x, y):
    c = hero.crop(box); c = c.resize((int(wide * S), int(c.height * wide * S / c.width)), Image.LANCZOS); im.alpha_composite(c, (int(x * S), int(y * S)))


def worn(im):
    """The fold lines, the scuffs and the tape of something that has been on a wall for thirty years."""
    a = np.asarray(im.convert('RGB')).astype(float); g = np.random.default_rng(3).normal(0, 1, (h, w)); n = np.asarray(Image.fromarray((g * 30 + 128).clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(float) - 128
    a = a * 0.94 + 12 + n[..., None] * 0.9
    for v in (h // 2,): a[v - 2:v + 1] = a[v - 2:v + 1] * 0.75 + 55
    for v in (w // 2,): a[:, v - 2:v + 1] = a[:, v - 2:v + 1] * 0.75 + 55
    out = Image.fromarray(a.clip(0, 255).astype('uint8')); d = ImageDraw.Draw(out); d.rectangle([0, 0, w - 1, h - 1], outline=(236, 226, 200), width=9 * S)
    for x, y in [(0, 0), (w, 0), (0, h), (w, h)]: t = 30 * S; d.polygon([(x, y), (x + (t if x == 0 else -t), y), (x, y + (t if y == 0 else -t))], fill=(216, 200, 150))
    return out.resize((W, H), Image.LANCZOS)


arms, gun = cut(ARMS), cut(GUN)
bb = arms.getbbox(); print('arms', bb, 'gun', gun.getbbox(), gun.size)
ax = (bb[0] + bb[2]) // 2
one = sky((40, 12, 60), (236, 96, 30), (255, 170, 60, 60), (w // 2, int(h * 0.45))); blast(one, w * 0.5, h * 0.5, w * 0.4)
place(one, painted(gun, (1.1, 0.98, 0.86), (20, 8, 16)), (60, gun.getbbox()[1] - 20, 1170, gun.getbbox()[1] + 1000), 372, 6, 92)
fade = Image.new('RGBA', (w, h)); ImageDraw.Draw(fade).rectangle([0, 392 * S, w, h], fill=(18, 8, 14, 255)); one.alpha_composite(fade.filter(ImageFilter.GaussianBlur(14 * S)))
words(one, 'HE RAN OUT OF ENEMIES.', 22, 21, (255, 232, 170), None); words(one, 'SO HE WENT TO GET MORE.', 46, 21, (255, 232, 170), None)
words(one, 'ONE-MAN', 394, 70, (255, 214, 60), (120, 16, 10), 2); words(one, 'DEMOCRACY', 458, 62, (250, 84, 30), (52, 6, 8), 2)
two = sky((12, 44, 92), (250, 180, 80), (255, 240, 190, 50), (w // 2, int(h * 0.55))); d = ImageDraw.Draw(two); d.ellipse([w * 0.14, h * 0.22, w * 0.86, h * 0.22 + w * 0.72], fill=(255, 226, 120))
for i in range(5): d.rectangle([0, h * (0.5 + 0.045 * i), w, h * (0.5 + 0.045 * i) + (3 + i * 3) * S / 2], fill=(246, 150, 70))
place(two, painted(arms, (1.08, 1, 0.9), (14, 12, 28)), (bb[0] - 12, bb[1] - 12, bb[2] + 12, bb[1] + int((bb[2] - bb[0]) * 0.86)), 366, 9, 104)
fade = Image.new('RGBA', (w, h)); ImageDraw.Draw(fade).rectangle([0, 388 * S, w, h], fill=(10, 20, 44, 255)); two.alpha_composite(fade.filter(ImageFilter.GaussianBlur(12 * S)))
words(two, 'THIS TIME HE BROUGHT SLEEVES.', 24, 20, (255, 240, 200), None); words(two, 'NOT FOR LONG.', 48, 20, (255, 240, 200), None)
words(two, 'MAXIMUM', 396, 60, (255, 246, 220), (24, 70, 130), -2); words(two, 'LIBERTY II', 456, 64, (255, 92, 50), (16, 22, 52), -2)
three = sky((96, 12, 20), (16, 8, 18), (255, 90, 40, 46), (w // 2, int(h * 0.4)))
big = painted(arms, (1.16, 0.92, 0.82), (24, 4, 10)); mid = ax
place(three, big, (bb[0] - 8, bb[1] - 10, mid + 60, bb[1] + int((mid - bb[0]) * 1.25)), 400, 4, 84)
fade = Image.new('RGBA', (w, h)); ImageDraw.Draw(fade).rectangle([0, 402 * S, w, h], fill=(14, 6, 12, 255)); three.alpha_composite(fade.filter(ImageFilter.GaussianBlur(12 * S)))
words(three, 'GET TO THE', 20, 42, (255, 226, 90), (70, 8, 10)); words(three, 'PELICAN!', 400, 74, (255, 226, 90), (120, 14, 12), 2); words(three, 'STARRING HIS RIGHT ARM', 484, 24, (255, 236, 210), None)
sheet = Image.new('RGB', (W * 3, H))
for i, p in enumerate((one, two, three)): sheet.paste(worn(p), (i * W, 0))
sheet.save(OUT, quality=84, method=6); m = np.asarray(Image.open(OUT).convert('RGB')).reshape(-1, 3).mean(0); print('average', [round(v) for v in m])
