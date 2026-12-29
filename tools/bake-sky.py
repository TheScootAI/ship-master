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
