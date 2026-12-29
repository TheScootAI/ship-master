"""Paints what the planets are made of, as seen from orbit, and the clouds the pods fall through.
Too slow for a phone, so it is done once: python3 tools/bake-sky.py planet|cumulus (needs numpy and pillow).
Every picture is grey, in tiles side by side, because webp smears one color channel into the next."""
import sys
import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(7)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
norm = lambda v: (v - v.min()) / (v.max() - v.min())

def spectral(n, slope, lo=0, hi=1e9, seed=0, stretch=(1, 1)):
    """Noise that repeats without a seam, with this much in every size of wave."""
    r = np.random.default_rng(seed)
    f = np.hypot(np.fft.fftfreq(n)[:, None] * n * stretch[0], np.fft.fftfreq(n)[None] * n * stretch[1])
    s = np.fft.fft2(r.standard_normal((n, n))) * np.where((f > lo) & (f < hi), 1 / np.maximum(f, 1) ** slope, 0)
    s[0, 0] = 0
    v = np.fft.ifft2(s).real
    return v / v.std()

def take(m, x, y):
    n = m.shape[0]; x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x - x0; fy = y - y0
    x0 %= n; y0 %= n; x1 = (x0 + 1) % n; y1 = (y0 + 1) % n
    return (m[y0, x0] * (1 - fx) + m[y0, x1] * fx) * (1 - fy) + (m[y1, x0] * (1 - fx) + m[y1, x1] * fx) * fy

def cells(n, many, seed):
    """How far it is to the nearest of many points, and to the next one."""
    r = np.random.default_rng(seed); y, x = np.mgrid[0:n, 0:n] / n * many
    p = r.random((many, many, 2)); best = np.full((n, n), 9.0); second = np.full((n, n), 9.0); cx = x.astype(int); cy = y.astype(int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            q = p[(cy + dy) % many, (cx + dx) % many]; d = np.hypot(cx + dx + q[..., 0] - x, cy + dy + q[..., 1] - y)
            second = np.minimum(second, np.maximum(best, d)); best = np.minimum(best, d)
    return best, second

def blur(m, s):
    n = m.shape[0]; f = np.fft.fftfreq(n); g = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + f[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(m) * g).real

def planet():
    y, x = np.mgrid[0:N, 0:N].astype(float)
    # Weather: moist and dry air, stirred by a wind that turns, so it gets fronts, hooks and long torn bands.
    psi = spectral(N, 2.6, 0, 14, 3) * 26
    for cx, cy, turn, wide in [(120, 150, 60, 34), (380, 330, -70, 40), (300, 90, 40, 22), (70, 420, -45, 26), (460, 190, 36, 18)]:
        dx = (x - cx + N / 2) % N - N / 2; dy = (y - cy + N / 2) % N - N / 2; psi += turn * np.exp(-(dx * dx + dy * dy) / (2 * wide * wide))
    u = (np.roll(psi, -1, 0) - np.roll(psi, 1, 0)) / 2; v = -(np.roll(psi, -1, 1) - np.roll(psi, 1, 1)) / 2
    u += 0.5 * np.sin(y / N * 4 * np.pi)
    moist = spectral(N, 1.5, 1, 40, 5, (1.6, 1))
    px, py = x.copy(), y.copy()
    for _ in range(60):
        px, py = px - take(u, px, py) * 0.42, py - take(v, px, py) * 0.42
    sheet = take(moist, px, py); sheet = sheet - blur(sheet, 60) * 0.5
    puff1, puff2 = cells(N, 46, 1), cells(N, 96, 2)
    lumps = (1 - puff1[0]) * 0.6 + (1 - puff2[0]) * 0.4
    fine = spectral(N, 1.15, 12, 256, 8)
    streaks = take(spectral(N, 1.1, 10, 200, 9), px * 1.0, py * 1.0)
    where = smooth(-0.3, 0.9, blur(spectral(N, 2.2, 0, 8, 12), 6))
    body = sheet * 0.6 + where * (lumps - 0.45) * 2.6 + (1 - where) * streaks * 0.42 + fine * 0.2
    body = (body - body.mean()) / body.std()
    cloud = smooth(-0.6, 3.3, body) ** 0.85
    # Ground: ridges and old valleys, sharp coasts.
    wx = spectral(N, 2.2, 0, 60, 21) * 9; wy = spectral(N, 2.2, 0, 60, 22) * 9
    base = take(spectral(N, 1.9, 0, 200, 23), x + wx, y + wy); ridge = 0
    for i, (lo, amp) in enumerate([(3, 1), (8, 0.55), (20, 0.3), (48, 0.17)]):
        m = take(spectral(N, 1.0, lo, lo * 2.6, 30 + i), x + wx, y + wy); ridge = ridge + amp * (1 - np.abs(m)) * smooth(-0.6, 0.9, base)
    land = norm(np.clip(base * 0.62 + ridge * 0.42 + spectral(N, 1.2, 40, 256, 40) * 0.05, -2.2, 2.2))
    # People: towns that thin out from the middle, and roads between them, mostly on low ground.
    r = np.random.default_rng(77); town = np.zeros((N, N)); sites = []
    while len(sites) < 46:
        a, b = r.random(2) * N
        if 0.35 < land[int(b), int(a)] < 0.72 and all(np.hypot((a - c + 256) % N - 256, (b - d + 256) % N - 256) > 22 for c, d, _ in sites): sites.append((a, b, r.random() ** 3))
    def dot(a, b, k): town[int(b) % N, int(a) % N] += k
    for a, b, big in sites:
        many = int(26 + 620 * big); wide = 1.6 + 9 * big
        for _ in range(many): t = r.random() * 6.283; q = wide * r.exponential(0.8); arm = 1 + 0.9 * np.cos(3 * t + a) ; dot(a + np.cos(t) * q * arm, b + np.sin(t) * q * arm, 0.35 + 1.4 * r.random() ** 5)
        near = sorted(sites, key=lambda s: np.hypot((a - s[0] + 256) % N - 256, (b - s[1] + 256) % N - 256))[1:4]
        for c, d, _ in near:
            dx = (c - a + 256) % N - 256; dy = (d - b + 256) % N - 256; far = np.hypot(dx, dy); bend = r.normal() * far * 0.12
            for t in np.arange(0, 1, 1.7 / far):
                if r.random() < 0.6: w = np.sin(t * np.pi) * bend; dot(a + dx * t - dy / far * w, b + dy * t + dx / far * w, 0.16 + 0.2 * r.random())
    lights = np.clip(blur(town, 0.6) * 0.62 + blur(town, 3) * 0.16, 0, 1)
    # A world without air keeps its craters.
    pits = spectral(N, 1.7, 2, 256, 50) * 0.12
    for i in range(900):
        big = 2 / (r.random() ** 0.6 + 0.07); a, b = r.random(2) * N; w = int(big * 2.4) + 2
        yy, xx = np.mgrid[-w:w + 1, -w:w + 1]; d = np.hypot(xx - a % 1, yy - b % 1) / big
        shape = np.where(d < 1, 0.95 * d ** 2.4 - 0.62, 0.33 * np.exp(-(d - 1) * 3.4)) * big * 0.05
        pits[np.ix_((int(b) + np.arange(-w, w + 1)) % N, (int(a) + np.arange(-w, w + 1)) % N)] += shape
    pits = norm(np.clip(pits, *np.percentile(pits, [0.2, 99.8])))
    g = lambda m: np.uint8(np.clip(m, 0, 1) * 255)
    for name, tiles in [('orbit-air', [cloud, lights]), ('orbit-ground', [land, pits])]:
        Image.fromarray(np.hstack([g(t) for t in tiles])).convert('RGB').save(f'src/textures/{name}.webp', quality=62, method=6)
        Image.fromarray(np.hstack([g(t) for t in tiles])).save(f'/tmp/sp/{name}.png')

if sys.argv[1] == 'planet': planet()

def cumulus():
    """Towers of cloud with the sun low behind them on the right, marched through a real density, one tile for each light: straight sun, sun through thin edges, and open sky. The last tile is how thick it is."""
    W, H, D = 768, 384, 224; K = 512 / W
    tiles = []
    for which in (0, 1):
        r = np.random.default_rng(100 + which)
        def solid(cells, seed):
            q = np.random.default_rng(seed); n = [max(2, int(round(cells * k))) for k in (H / W, 1, D / W)]; g = q.random(n).astype(np.float32)
            ax = [np.arange(s) / s * m for s, m in zip((H, W, D), n)]; out = g
            for a, pos in enumerate(ax):
                i = np.floor(pos).astype(int); f = pos - i; f = (f * f * (3 - 2 * f)).astype(np.float32); m = out.shape[a]; shape = [1, 1, 1]; shape[a] = -1; f = f.reshape(shape)
                out = np.take(out, i % m, a) * (1 - f) + np.take(out, (i + 1) % m, a) * f
            return out
        def lumps(cells, seed):  # round heads: how near the closest of many centers is
            q = np.random.default_rng(seed); size = W / cells; n = [int(np.ceil(s / size)) + 2 for s in (H, W, D)]; c = q.random((*n, 3)).astype(np.float32)
            z, y, x = [(np.arange(s, dtype=np.float32) + 0.5) / size + 0.5 for s in (H, W, D)]; best = np.full((H, W, D), 9, np.float32)
            iz, iy, ix = [np.floor(v).astype(int) for v in (z, y, x)]
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    for e in (-1, 0, 1):
                        A = np.clip(iz + a, 0, n[0] - 1); B = np.clip(iy + b, 0, n[1] - 1); E = np.clip(ix + e, 0, n[2] - 1); p = c[A[:, None, None], B[None, :, None], E[None, None, :]]
                        d = (A[:, None, None] + p[..., 0] - z[:, None, None]) ** 2 + (B[None, :, None] + p[..., 1] - y[None, :, None]) ** 2 + (E[None, None, :] + p[..., 2] - x[None, None, :]) ** 2
                        np.minimum(best, d, out=best)
            return 1 - np.sqrt(np.minimum(best, 1.4))
        up = 1 - (np.arange(H, dtype=np.float32) + 0.5) / H; across = (np.arange(W, dtype=np.float32) + 0.5) / W; deep = (np.arange(D, dtype=np.float32) + 0.5) / D * 2 - 1
        shape = np.full((H, W, D), -1, np.float32)  # big heads on heads, highest in the middle
        many = 58
        for i in range(many):
            x = r.beta(1.7, 1.7); top = (0.74 if which == 0 else 0.5) * np.sin(np.pi * np.clip(x, 0.06, 0.94)) ** 0.8 * (0.5 + 0.5 * np.sin(x * 11 + which * 2) ** 2) * (0.55 + 0.45 * r.random()); size = (0.055 + 0.075 * r.random()) * (1.15 - 0.5 * i / many)
            y = top * r.random() ** 0.35; z = np.clip(r.normal() * 0.3 + 0.08, -0.62 + size * 2.6, 0.7); squash = 0.85
            d = 1 - np.sqrt((((across - x) * 2 / (size * 2))[None, :, None]) ** 2 + (((up - y) / (size * 2 * squash))[:, None, None]) ** 2 + (((deep - z) * D / H / 2 / (size * 2))[None, None, :]) ** 2)
            np.maximum(shape, d, out=shape)
        base = 0.16 + 0.05 * np.sin(across * 9 + which)[None, :, None]; shape = np.maximum(shape, np.broadcast_to((base - up[:, None, None] - np.maximum(0, -0.25 - deep)[None, None, :] * 0.42) * 4, shape.shape).astype(np.float32) * np.sin(np.pi * across).astype(np.float32)[None, :, None] ** 0.5)
        body = shape * 1.0 + (lumps(13, 5 + which) - 0.45) * 0.62 + (lumps(28, 8 + which) - 0.45) * 0.36 + (lumps(60, 11 + which) - 0.45) * 0.2 + (solid(150, 21 + which) - 0.5) * 0.13
        rho = np.clip(body * 3.2 - 0.12, 0, 1) * smooth(0.0, 0.05, across)[None, :, None] * smooth(1.0, 0.95, across)[None, :, None]; rho = rho.astype(np.float32)
        # Light, by walking away from the sun a slice at a time and losing some in every step.
        def shine(sx, sy, sz, thick):
            left = np.ones((H, W), np.float32); out = np.zeros_like(rho); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            for z in (range(D - 1, -1, -1) if sz > 0 else range(D)):
                X = xx + sx / abs(sz); Y = yy - sy / abs(sz); inside = (X < W - 1) & (Y > 0)
                x0 = np.clip(X, 0, W - 1.001); y0 = np.clip(Y, 0, H - 1.001); i = x0.astype(int); j = y0.astype(int); f = x0 - i; g = y0 - j
                before = (left[j, i] * (1 - f) + left[j, np.minimum(i + 1, W - 1)] * f) * (1 - g) + (left[np.minimum(j + 1, H - 1), i] * (1 - f) + left[np.minimum(j + 1, H - 1), np.minimum(i + 1, W - 1)] * f) * g
                left = np.where(inside, before, 1) * np.exp(-rho[:, :, z] * thick); out[:, :, z] = left
            return out
        # z runs away from you. The first sun stands to the right and a little to your side of the cloud, the second right behind it.
        key = shine(1.25, 0.9, -1, 0.1 * K) * 0.85 + shine(0.8, 1.6, -1, 0.03 * K) * 0.15; behind = shine(0.55, 0.5, 1, 0.055 * K)
        sky = sum(shine(a, b, c, 0.03 * K) for a, b, c in ((-1.1, 1.3, -1), (0.2, 2.2, -1), (1.3, 1.2, 1), (-0.4, 2.6, 1))) / 4 * 0.8 + 0.2 * up[:, None, None]
        seen = np.exp(-np.cumsum(rho, 2) * 0.14 * K); before = np.concatenate([np.ones((H, W, 1), np.float32), seen[:, :, :-1]], 2); take = before - seen; full = 1 - seen[:, :, -1]
        flat = lambda v: (take * v).sum(2) / np.maximum(full, 1e-3)
        powder = 1 - np.exp(-np.cumsum(rho, 2) * 0.35 * K) * 0.35
        tiles.append([flat(key * powder), flat(behind), flat(sky), full * smooth(0.0, 0.16, up)[:, None]])
    def pad(a, cover):  # what lies past the edge takes the color of the edge, so that nothing dark or grey bleeds in
        w = np.clip(cover * 4, 0, 1); out = a * w
        for _ in range(40): w2 = sum(np.roll(w, s, x) for s in (-1, 1) for x in (0, 1)) / 4; a2 = sum(np.roll(out, s, x) for s in (-1, 1) for x in (0, 1)) / 4; m = w < 0.98; out = np.where(m, out + a2 * (1 - w), out); w = np.where(m, w + w2 * (1 - w), w)
        return np.where(w > 0.01, out / np.maximum(w, 0.01), 0.8)
    rows = []
    for t in tiles:
        print([round(float(v.max()), 2) for v in t]); rows += [np.hstack([pad(np.clip(t[0], 0, 1) ** 0.7, t[3]), pad(np.clip(t[1], 0, 1) ** 0.6, t[3])]), np.hstack([pad(np.clip(t[2], 0, 1), t[3]), t[3]])]
    for i in (0, 1):
        im = Image.fromarray(np.uint8(np.clip(np.vstack(rows[i * 2:i * 2 + 2]), 0, 1) * 255)); im.convert('RGB').save(f'src/textures/cumulus-{i}.webp', quality=58, method=6)

if sys.argv[1] == 'cumulus': cumulus()
