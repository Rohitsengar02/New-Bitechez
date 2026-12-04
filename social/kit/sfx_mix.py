"""Synthesised SFX bed for the BiteChez logo animation (no samples, no third-party audio).
python3 kit/sfx_mix.py out.wav  -> 7.0 s stereo 48 kHz. Cue sheet below: one line per sound."""
import sys, wave, numpy as np
SR, DUR = 48000, 7.0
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

# ---- cue sheet (time s, sound, gain, pan) ----
put(click(), 0.15, .5)
put(sweep(300, 900, .7, .12), 0.15, 1)
put(pop(), 0.95, .9)
put(whoosh(), 1.25, .7, -.3)
put(pop(700, 220, .05), 1.40, .8)
put(sweep(2500, 5000, .45, .05), 1.70, 1, .3)
put(click(3000), 1.75, .45)
for i, t in enumerate((1.85, 2.02, 2.19)): put(click(1800 + i * 300), t, .4, .2)
put(whoosh(.3, .3), 2.25, .7, .3)
for i, t in enumerate((2.45, 2.57, 2.69)): put(sweep(600, 1400, .35, .08), t, 1, (i - 1) * .5)
for i, t in enumerate((2.95, 3.07, 3.19)): put(pop(600 + i * 120, 200, .05), t, .75, (i - 1) * .5)
put(whoosh(.3, .2), 3.45, .7, -.3)
put(printer(.6), 3.6, .7)
put(chime((1760, 2637), .25, .8), 4.25, .45)
put(whoosh(.45, .35), 4.2, .9)
put(impact(), 4.6, 1.0)
put(whoosh(.4, .4), 4.9, .35, .4)
put(click(2200), 5.4, .3); put(click(2600), 5.7, .3)

peak = np.abs(out).max(); out = out / peak * 0.84  # ~ -1.5 dBFS
fade = int(SR * .25); out[-fade:] *= np.linspace(1, 0, fade)[:, None]
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print('ok', sys.argv[1])
