"""Bakes the pictures the planet's ground is made of, each lit by the game's sun:
python3 tools/bake-ground.py <folder with the Poly Haven 1k pictures named in src/textures/CREDITS.md>
Rows run along +z and columns along +x, so what is lit here is lit the right way in the game. Needs numpy, scipy and Pillow."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

SRC, OUT = sys.argv[1], 'src/textures'
SUN = np.array([-0.66, 0.55, -0.5]); SUN /= np.linalg.norm(SUN)
rnd = np.random.default_rng(5)

def picture(name): return (np.asarray(Image.open(f'{SRC}/{name}.jpg').convert('RGB'), float) / 255) ** 2.2
def height(name): return np.asarray(Image.open(f'{SRC}/{name}__disp.jpg').convert('L'), float) / 255

def sunlit(h, texel, soft=0.02, steps=40):
    """How much sun each spot gets, with the shadows things throw on each other. `h` and `texel` in meters."""
    gz, gx = [np.roll(h, -1, a) - np.roll(h, 1, a) for a in (0, 1)]
    n = np.stack([-gx, np.full_like(h, 2 * texel), -gz], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    face = np.clip(n @ SUN, 0, None) / SUN[1]
    flat = math.hypot(SUN[0], SUN[2]); dx, dz, up = SUN[0] / flat, SUN[2] / flat, SUN[1] / flat
    jj, ii = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(float)
    over = np.full_like(h, -9.0); top = h.max() - h.min()
    for k in range(1, steps):
        d = (top / up) * (k / steps) ** 1.3
        over = np.maximum(over, map_coordinates(h, [jj + dz * d / texel, ii + dx * d / texel], order=1, mode='grid-wrap') - h - up * d)
    return face * np.clip(1 - over / soft, 0, 1) * (over < soft) + face * 0

def sky(h, texel, wide): # less light down in the holes
    return np.clip(1 + (h - gaussian_filter(h, wide / texel, mode='wrap')) / wide * 1.6, 0.35, 1.25)

def save(name, c, size=512, q=72, even=0.0):
    if even: # take out what is lighter or darker over a large part of the picture, or it shows when it repeats
        low = gaussian_filter(c, (c.shape[0] * 0.13, c.shape[1] * 0.13, 0), mode='wrap'); c = c * (c.mean((0, 1)) / low) ** even
    k = c.shape[0] // size; c = c.reshape(size, k, size, k, 3).mean((1, 3))
    print(name, 'mean', c.mean((0, 1)).round(3), 'lum', (c @ [0.3, 0.59, 0.11]).mean().round(3), 'dev', (c @ [0.3, 0.59, 0.11]).std().round(3))
    im = Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype('uint8')); im.save(f'{OUT}/{name}.webp', quality=q, method=6); im.save(f'/tmp/w-out/{name}.png')

def tussocks(N=2048, M=8.0):
    """Hill grass from above: tufts of bent blades, straw at the tips and green or brown down inside, short turf between them."""
    k = N / M; col = Image.new('RGB', (N, N), (66, 60, 34)); hi = Image.new('F', (N, N), 0.0); dc, dh = ImageDraw.Draw(col), ImageDraw.Draw(hi); blades = []
    def tuft(x, z, size, many, dry, lay):
        for _ in range(many):
            a = rnd.uniform(0, 6.283); lx, lz = math.cos(a) + lay * 0.95 + 0.4 * math.sin(z * 1.57 + x * 0.785), math.sin(a) + lay * 0.5 + 0.4 * math.sin(x * 1.57); q = math.hypot(lx, lz) or 1
            long = size * rnd.uniform(0.45, 1.1); ox, oz = rnd.normal(0, size * 0.17, 2)
            blades.append((x + ox, z + oz, lx / q, lz / q, long, size * rnd.uniform(0.55, 1.0), dry + rnd.normal(0, 0.16), rnd.uniform(-0.5, 0.5)))
    for _ in range(9000): tuft(rnd.uniform(0, M), rnd.uniform(0, M), rnd.uniform(0.05, 0.13), 7, rnd.uniform(0.2, 0.7), 0.8) # turf
    spots = []
    for _ in range(9000): # tufts keep their distance
        x, z = rnd.uniform(0, M, 2); s = 0.13 + 0.3 * rnd.uniform() ** 1.7
        if all(min(abs(x - a), M - abs(x - a)) ** 2 + min(abs(z - b), M - abs(z - b)) ** 2 > ((s + t) * 0.5) ** 2 for a, b, t in spots): spots.append((x, z, s))
    for x, z, s in spots: tuft(x, z, s, int(130 * (s / 0.3) ** 1.5) + 30, np.clip(0.55 + 0.22 * math.sin(x * 2.36 + 1) * math.sin(z * 1.57) + rnd.normal(0, 0.16), 0.15, 0.95), rnd.uniform(0.5, 1.3))
    green, straw, brown = np.array([70, 82, 32.]), np.array([205, 178, 108.]), np.array([112, 78, 44.])
    bits = []
    for x, z, dx, dz, long, tall, dry, bend in blades:
        px, pz = x, z
        for s in range(3):
            t = (s + 1) / 3; ang = bend * t; ux, uz = dx * math.cos(ang) - dz * math.sin(ang), dx * math.sin(ang) + dz * math.cos(ang)
            nx, nz = px + ux * long / 3, pz + uz * long / 3; y = tall * (1 - (1 - t) ** 2) * 0.8 if s < 2 else tall * 0.72
            c = green + (straw - green) * np.clip(dry * (0.45 + 0.8 * t), 0, 1) + (brown - green) * np.clip(0.5 - dry, 0, 0.4) * (1 - t); bits.append((y, px, pz, nx, nz, c * (0.8 + 0.25 * t), 3 - s)); px, pz = nx, nz
    bits.sort(key=lambda b: b[0])
    for y, a, b, c, d, rgb, w in bits:
        for ox in ([0, N] if min(a, c) < 0.4 else [0, -N] if max(a, c) > M - 0.4 else [0]):
            for oz in ([0, N] if min(b, d) < 0.4 else [0, -N] if max(b, d) > M - 0.4 else [0]):
                line = (a * k + ox, b * k + oz, c * k + ox, d * k + oz); dc.line(line, tuple(int(v) for v in np.clip(rgb, 0, 255)), w); dh.line(line, y, w)
    c, h = (np.asarray(col, float) / 255) ** 2.2, gaussian_filter(np.asarray(hi, float), 0.8, mode='wrap')
    lit = sunlit(gaussian_filter(h, 2.2, mode='wrap') * 0.75 + h * 0.25, M / N, 0.05)
    return c * (0.3 * sky(h, M / N, 0.16) + 0.75 * np.minimum(lit, 1.7))[..., None]

def relit(name, meters, tall, how=0.75, base=0.3):
    c, h = picture(name), gaussian_filter(height(name), 0.7, mode='wrap') * tall
    lit = sunlit(h, meters / h.shape[0], tall * 0.04)
    return c * (base * sky(h, meters / h.shape[0], meters * 0.012) + how * np.minimum(lit, 1.8))[..., None]

only = sys.argv[2:]
if not only or 'grass' in only: c = tussocks(); save('grass', c / (c @ [0.3, 0.59, 0.11]).mean() * 0.24, q=60, even=0.8)
if not only or 'soil' in only: c = relit('forest_ground_04', 3.15, 0.09); save('soil', c / (c @ [0.3, 0.59, 0.11]).mean() * 0.24, q=70, even=0.9)
if not only or 'rock' in only: c = relit('aerial_rocks_02', 50, 3.2); save('rock', c / (c @ [0.3, 0.59, 0.11]).mean() * 0.24, q=72, even=0.5)
