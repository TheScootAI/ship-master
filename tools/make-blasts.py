#!/usr/bin/env python3
"""Makes the shots and explosions of the new extraction (src/blasts/*.mp3), from nothing but noise and sine waves, so they cost nothing and are ours.

    python3 tools/make-blasts.py            # needs numpy and ffmpeg
    python3 tools/make-blasts.py --report   # only says how loud each one is, and where

A name is <what>-<number>, and the game plays them in turn, a little higher or lower every time (`blast` in src/ui/sound.ts).
"""
import subprocess, sys, tempfile, wave
from pathlib import Path
import numpy as np

RATE, TO = 32000, Path(__file__).parent.parent / 'src/blasts'
t = lambda s: np.arange(int(s * RATE)) / RATE


def noise(rng, s, low, high, slope=0.0):
    """Noise between two pitches with soft edges. A slope of -1 makes it darker, like something far off."""
    n = int(s * RATE); f = np.fft.rfftfreq(n, 1 / RATE); w = np.fft.rfft(rng.standard_normal(n))
    w *= 1 / np.sqrt(1 + (low / np.maximum(f, 1)) ** 4) / np.sqrt(1 + (f / high) ** 4) * np.maximum(f / 300, 0.1) ** slope
    x = np.fft.irfft(w, n); return x / np.sqrt(np.mean(x ** 2))


def fade(s, into, out, power=1.0):
    """Starts within `into` seconds and dies away: after `out` seconds a third of it is left."""
    x = t(s); return np.minimum(1, x / into) * np.exp(-((x / out) ** power))


def thump(s, top, low, falls, out):
    """A sine wave that drops: what you feel in the chest."""
    x = t(s); f = low + (top - low) * np.exp(-x / falls); return np.sin(2 * np.pi * np.cumsum(f) / RATE) * fade(s, 0.002, out)


def rolls(rng, s, beat):
    """Thunder is never even: this goes up and down about `beat` times a second."""
    n = max(4, int(s * beat)); return np.interp(t(s), np.linspace(0, s, n), 0.35 + 0.65 * rng.random(n))


def put(x, y, at, level=1.0):
    i = int(at * RATE); n = min(len(y), len(x) - i)
    if n > 0: x[i:i + n] += y[:n] * level


def debris(rng, x, start, stop, many, level):
    """Pieces of metal and crackle, fewer and fewer of them."""
    for _ in range(many):
        at = start + (stop - start) * rng.random() ** 1.7; k = level * (0.3 + 0.7 * rng.random()) * (1 - 0.6 * (at - start) / (stop - start)); s = 0.03 + 0.07 * rng.random()
        put(x, noise(rng, s, 900, 2200 + 2600 * rng.random()) * fade(s, 0.001, s * 0.25), at, k * 0.8)
        if rng.random() < 0.35:
            f = 320 + 900 * rng.random(); y = t(0.25); put(x, sum(np.sin(2 * np.pi * f * m * y) * np.exp(-y * (16 + 9 * m)) / m for m in (1, 2.76, 5.4)), at, k * 0.3)


def boom(rng, s, size):
    """One explosion: a crack, the body of it that gets darker, the thump, and what rolls on."""
    x = np.zeros(int(s * RATE))
    put(x, noise(rng, 0.12, 400, 5200) * fade(0.12, 0.001, 0.022), 0, 0.5)
    for low, high, out, k in ((1100, 3600, 0.08, 0.42), (380, 1400, 0.19, 0.8), (170, 620, 0.36, 1.0), (60, 230, 0.55, 0.6)): d = min(s, out * size * 5); put(x, noise(rng, d, low, high) * fade(d, 0.004, out * size) * (0.45 + 0.55 * rolls(rng, d, 17)), 0, k)
    put(x, thump(min(s, 1.6 * size), 165 / size ** 0.5, 44, 0.07 * size, 0.28 * size), 0, 1.2)
    d = s - 0.1; put(x, noise(rng, d, 90, 600, -0.3) * fade(d, 0.12, 0.45 * size) * rolls(rng, d, 9), 0.1, 0.5)
    return x


def press(x, drive, peak):
    """Squeezes it, the way a loud thing overloads a microphone, and fades the very end."""
    x = np.tanh(x * drive) / np.tanh(drive); n = int(0.06 * RATE); x[-n:] *= np.linspace(1, 0, n); return x / np.max(np.abs(x)) * peak


def shot(rng):
    """Our gun: a round, padded thump. It is heard hundreds of times a flight, so there is nothing sharp in it, and nothing that rings."""
    s = 0.42; x = np.zeros(int(s * RATE))
    put(x, thump(s, 250 + 25 * rng.random(), 82, 0.04, 0.085), 0, 1.0); put(x, noise(rng, s, 130, 620) * fade(s, 0.003, 0.055), 0, 0.4); put(x, noise(rng, 0.1, 500, 1700) * fade(0.1, 0.002, 0.014), 0, 0.22); put(x, noise(rng, s, 90, 380) * fade(s, 0.03, 0.13), 0, 0.14)
    return press(x, 1.1, 0.8)


def down(rng):
    s = 1.9; x = boom(rng, s, 1.0); debris(rng, x, 0.16, 1.3, 20, 0.3); put(x, boom(rng, 0.8, 0.5), 0.3 + 0.25 * rng.random(), 0.3); return press(x, 1.5, 0.9)


def big(rng):
    s = 3.4; x = boom(rng, s, 1.7)
    for at, size, k in ((0.1, 0.9, 0.7), (0.28, 1.1, 0.8), (0.75, 0.6, 0.35), (1.5, 1.3, 0.75)): put(x, boom(rng, s - at, size), at, k) # the same moments as on the screen
    y = t(1.5); put(x, sum(np.sin(2 * np.pi * np.cumsum(f * (1 - 0.28 * y / 1.5)) / RATE + 2 * np.sin(y * 23)) for f in (92, 139, 211)) * fade(1.5, 0.3, 0.9, 3), 0.35, 0.12) # the hull gives way
    debris(rng, x, 0.3, 2.8, 42, 0.3); return press(x, 1.6, 0.95)


def hit(rng):
    """On the big one, which takes it: a short blast, and armor that rings low."""
    s = 0.8; x = boom(rng, s, 0.5); y = t(0.6)
    put(x, sum(np.sin(2 * np.pi * f * y) * np.exp(-y * d) * k for f, d, k in ((214, 9, 0.5), (347, 12, 0.35), (561, 17, 0.25), (903, 26, 0.14))), 0, 0.5); debris(rng, x, 0.08, 0.5, 7, 0.2); return press(x, 1.4, 0.85)


def pop(rng):
    """A round that met nothing, or theirs next to us: short and muffled."""
    return press(boom(rng, 0.7, 0.42), 1.2, 0.75)


def report(name, x):
    w = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / RATE); share = lambda a, b: 100 * w[(f >= a) & (f < b)].sum() / w.sum(); m = int(0.05 * RATE); loud = max(np.sqrt(np.mean(x[i:i + m] ** 2)) for i in range(0, max(1, len(x) - m), m // 2))
    print(f'{name:10} {len(x) / RATE:.2f} s  loudest 50 ms {loud:.2f}   below 120 Hz {share(0, 120):3.0f}%   120-500 {share(120, 500):3.0f}%   500-2000 {share(500, 2000):3.0f}%   above {share(2000, 16000):3.0f}%')


KINDS = {'shot': (shot, 3), 'down': (down, 4), 'big': (big, 1), 'hit': (hit, 2), 'pop': (pop, 2)}
if __name__ == '__main__':
    TO.mkdir(exist_ok=True)
    for k, (name, (make, many)) in enumerate(KINDS.items()):
        for i in range(many):
            x = make(np.random.default_rng(100 * k + i + 7)); report(f'{name}-{i}', x)
            if '--report' in sys.argv: continue
            with tempfile.NamedTemporaryFile(suffix='.wav') as f:
                with wave.open(f.name, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((x * 32000).astype('<i2').tobytes())
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f.name, '-c:a', 'libmp3lame', '-b:a', '48k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0', str(TO / f'{name}-{i}.mp3')], check=True)
