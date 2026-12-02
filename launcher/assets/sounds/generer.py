# Synthèse de 5 prouts différents (aucun échantillon externe) -> WAV 16 bits mono 22,05 kHz
import sys, wave
import numpy as np

SR = 22050
OUT = sys.argv[1]
rng = np.random.default_rng(42)


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def prout(dur, f_start, f_end, jitter=0.08, flutter_hz=18, flutter_depth=0.5, noise=0.15,
          cutoff=900, sputter=0.0, puffs=0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Hauteur : glissement + marche aléatoire (le côté « irrégulier » qui fait tout)
    walk = np.cumsum(rng.normal(0, 1, n))
    walk = lowpass(walk - walk.mean(), 25)
    walk /= (np.abs(walk).max() or 1)
    f = np.geomspace(f_start, f_end, n) * (1 + jitter * walk)
    phase = np.cumsum(f) / SR
    # Impulsions asymétriques (claquement des « lèvres »), puis souffle filtré
    frac = phase % 1.0
    pulse = np.exp(-frac * 9) - 0.15
    air = rng.normal(0, 1, n) * noise
    sig = lowpass(pulse + air, cutoff)
    sig = lowpass(sig, cutoff * 1.6)
    # Enveloppe : attaque rapide, battement, fin qui retombe
    env = np.minimum(1, t / 0.015) * np.minimum(1, (dur - t) / 0.08).clip(0)
    flutter = 1 - flutter_depth * (0.5 + 0.5 * np.sin(2 * np.pi * flutter_hz * t + rng.uniform(0, 6)))
    env = env * flutter
    if sputter:  # coupures aléatoires (version « mouillée »)
        gate = lowpass((rng.random(n) > sputter).astype(float), 40)
        env = env * gate
    sig = sig * env
    # Petites relances à la fin
    for k in range(puffs):
        pd = 0.07 + 0.03 * k
        p = prout(pd, f_end * (1.1 + 0.15 * k), f_end, jitter=0.05, flutter_depth=0.2, noise=noise, cutoff=cutoff)
        gap = np.zeros(int(0.06 * SR))
        sig = np.concatenate([sig, gap, p * (0.7 - 0.15 * k)])
    return sig


def save(name, sig):
    sig = sig - sig.mean()
    sig = sig / np.abs(sig).max() * 0.45  # volume raisonnable (≈ -7 dB) : agaçant, pas douloureux
    fade = int(0.01 * SR)
    sig[-fade:] *= np.linspace(1, 0, fade)
    data = (sig * 32767).astype('<i2').tobytes()
    with wave.open(f'{OUT}/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data)
    print(name, f'{len(sig) / SR:.2f} s')


save('prout1', prout(0.60, 95, 70))                                             # le classique
save('prout2', prout(0.30, 190, 280, jitter=0.05, noise=0.05, cutoff=1400))      # petit couinement
save('prout3', prout(1.00, 75, 56, jitter=0.15, flutter_hz=11, cutoff=750))      # grondement
save('prout4', prout(0.70, 105, 90, sputter=0.35, noise=0.3, flutter_hz=24))     # le mouillé
save('prout5', prout(0.65, 160, 62, flutter_hz=15, puffs=3))                     # la descente tragique


# ---------- Notifications fantômes (gage « Notif fantôme ») ----------
# Petits « bloop » à deux notes, façon notification de messagerie (synthétisés, aucun son existant copié)
def notif(notes, length=0.11, gap=0.02):
    out = []
    for f in notes:
        n = int(length * SR)
        t = np.arange(n) / SR
        tone = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * f * 2 * t)
        env = np.exp(-t * 28) * np.minimum(1, t / 0.004)
        out.append(tone * env)
        out.append(np.zeros(int(gap * SR)))
    return np.concatenate(out)


save('notif1', notif([880, 1318]))         # bloop montant
save('notif2', notif([1046, 784], 0.09))   # bloop descendant
