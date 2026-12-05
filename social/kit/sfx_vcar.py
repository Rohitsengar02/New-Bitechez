"""Synthesised SFX bed for the BiteChez logo animation (no samples, no third-party audio).
python3 kit/sfx_vcar.py out.wav K -> 8.0 s (video carousel clip K) stereo 48 kHz. Cue sheet below: one line per sound."""
import sys, wave, numpy as np
SR, DUR = 48000, 8.0
rng = np.random.default_rng(7)
out = np.zeros((int(SR * DUR), 2))

def env(n, a, d):  # attack/decay envelope in seconds
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / d)
    return e

def put(sig, at, gain=1.0, pan=0.0):
    i = int(at * SR); sig = sig[: len(out) - i]
    out[i:i + len(sig), 0] += sig * gain * (1 - max(0, pan))
    out[i:i + len(sig), 1] += sig * gain * (1 + min(0, pan))

def lp(x, k):  # crude one-pole low-pass, k in (0,1)
    y = np.empty_like(x); acc = 0.0
    for i, v in enumerate(x): acc += k * (v - acc); y[i] = acc
    return y

def click(f=2600, d=0.012):
    n = int(SR * 0.05); t = np.arange(n) / SR
    return np.sin(2 * np.pi * f * t) * env(n, 0.0005, d)

def pop(f0=520, f1=180, d=0.06):
    n = int(SR * 0.25); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, d)

def whoosh(length=0.35, bright=0.25):
    n = int(SR * length); x = rng.standard_normal(n)
    hp = x - lp(x, 0.08); body = lp(hp, bright)
    t = np.arange(n) / n
    return body * np.sin(np.pi * t) ** 2 * 1.8

def sweep(f0, f1, length, gain=1):
    n = int(SR * length); t = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (t / length)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / length) * gain

def chime(freqs=(1318.5, 1975.5, 2637), d=0.5, length=1.4):
    n = int(SR * length); t = np.arange(n) / SR
    return sum(np.sin(2 * np.pi * f * t) * env(n, 0.003, d * (1 - i * .2)) / (i + 1) for i, f in enumerate(freqs))

def impact():
    n = int(SR * 2.0); t = np.arange(n) / SR
    f = 38 + 90 * np.exp(-t / 0.08)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.003, 0.45)
    noise = lp(rng.standard_normal(n), 0.15) * env(n, 0.001, 0.08) * 0.8
    shimmer = chime((1567.98, 2349.3, 3135.9, 4186), 0.9, 2.0) * 0.35
    return boom * 1.3 + noise + shimmer

def printer(length=0.6):
    s = np.zeros(int(SR * length))
    for k in range(int(length / 0.028)):
        c = click(900 + 300 * (k % 2), 0.006); i = int(k * 0.028 * SR); s[i:i + len(c)] += c[: len(s) - i]
    return s * 0.6


def bell():
    return chime((1318.5, 1975.5, 2637, 3520), .6, 1.4)
def ding(f=1568):
    return chime((f, f * 1.5), .18, .6)
def step(): return pop(180, 90, .03) * .5
def pad():
    n = len(out); t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * t) * (1 + .3 * np.sin(2 * np.pi * .25 * t + i)) for i, f in enumerate((130.8, 196, 261.6, 329.6)))
    e = np.minimum(1, t / 1.0) * np.minimum(1, (DUR - t) / .8)
    return lp(s * e, .05) * .05
K = int(sys.argv[2])
put(pad(), 0, 1)
put(whoosh(.35, .3), 0.05, .6)
if K == 1:
    for k, t0 in enumerate((0.8, 1.6, 2.4, 3.2)):
        for j in range(6): put(step(), t0 + .05 + j * .25, .5, (j % 2 - .5) * .4)
        put(pop(500 + k * 120, 200, .06), t0 + 1.5, .8, (k - 1.5) * .3)
    put(chime((1318.5, 1661, 1975.5, 2637), .5, 1.4), 4.8, .5)
    put(click(2600), 6.2, .3)
elif K == 2:
    put(whoosh(.4, .3), .3, .7, -.4); put(whoosh(.45, .35), .6, .8, .4)
    put(sweep(500, 1800, 1.0, .1), 1.5, 1, -.3)
    put(ding(1760), 2.4, .5, .3)
    for i, t in enumerate((3.4, 3.85, 4.3)): put(whoosh(.3, .4), t, .55, -.3); put(pop(650 + i * 110, 220, .05), t + .5, .7, .3)
    put(impact(), 5.3, .55)
elif K == 3:
    put(whoosh(.4, .3), .3, .6, -.4); put(whoosh(.4, .3), .5, .6, .4)
    put(pop(620, 220, .05), 1.0, .8, -.3); put(click(3000), 1.3, .4, -.3)
    put(sweep(400, 1600, .8, .1), 1.8, 1, 0); put(whoosh(.8, .35), 1.8, .7)
    put(printer(1.4), 2.8, .8, .3)
    put(bell(), 4.6, .6, .3); put(bell(), 5.0, .4, .3)
    put(whoosh(.3, .3), 5.4, .5, .3)
else:
    for t in (.8, 2.0, 4.2): put(ding(1568), t, .55, .3)
    put(ding(1175), 3.1, .5, .4)
    for t in (.9, 2.1, 4.3): put(whoosh(.3, .35), t, .45, -.4)
    put(pop(700, 240, .05), 5.4, .7, -.3); put(chime((1760, 2637), .3, .9), 5.5, .35)
peak = np.abs(out).max(); out = out / peak * 0.84
fade = int(SR * .3); out[-fade:] *= np.linspace(1, 0, fade)[:, None]
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print('ok', sys.argv[1])
