# ASR'siz zorlamalı hizalama: ses hece çekirdekleri <-> metin heceleri (DP), noktalama = duraklama beklentisi.
# Kullanım: python3 hizala2.py ses metin.txt cikti.json
import sys, json, re, subprocess, numpy as np
from scipy.signal import find_peaks, savgol_filter
from hizala import hece

SESLI = set('aeıioöuüâîûAEIİOÖUÜÂÎÛ')


def cekirdekler(yol, sr=16000):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', yol, '-ac', '1', '-ar', str(sr), '-af', 'highpass=f=300,lowpass=f=2500', '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.int16).astype(np.float32)
    win = sr // 100; n = len(x) // win
    e = np.sqrt((x[:n * win].reshape(n, win) ** 2).mean(1) + 1e-9); d = 20 * np.log10(e / 32768)
    ds = savgol_filter(d, 7, 2)
    pk, _ = find_peaks(ds, prominence=3, distance=7, height=np.percentile(ds, 35))
    return pk * 0.01, ds, n * 0.01


def main(ses, metin, cikti):
    pk, ds, T = cekirdekler(ses)
    kel = open(metin, encoding='utf8').read().split()
    sy = []  # (kelime idx, noktalama sonrası mı, kelimenin ilk hecesi mi)
    for k, w in enumerate(kel):
        h = hece(w)
        once = k > 0 and re.search(r'[.,?!:;]$', kel[k - 1]) is not None
        for j in range(h):
            sy.append((k, once and j == 0, j == 0))
    S, P = len(sy), len(pk)
    gap = np.diff(np.concatenate([[pk[0] - 0.3], pk]))  # her çekirdekten önceki boşluk
    INF = 1e9
    dp = np.full((S + 1, P + 1), INF); bk = np.zeros((S + 1, P + 1), int)
    dp[0][0] = 0
    for i in range(S + 1):
        for j in range(P + 1):
            c0 = dp[i][j]
            if c0 >= INF:
                continue
            if i < S and j < P:  # eşleş
                g = gap[j]; c = 0
                if sy[i][1]:
                    c += max(0, 0.3 - g) * 20
                elif g > 0.35:
                    c += (g - 0.32) * 10 * (0.6 if sy[i][2] else 1.5)
                if c0 + c < dp[i + 1][j + 1]:
                    dp[i + 1][j + 1] = c0 + c; bk[i + 1][j + 1] = 0
            if i < S and c0 + 1.1 < dp[i + 1][j]:  # metin hecesi sese düşmedi
                dp[i + 1][j] = c0 + 1.1; bk[i + 1][j] = 1
            if j < P and c0 + 1.0 < dp[i][j + 1]:  # fazla çekirdek
                dp[i][j + 1] = c0 + 1.0; bk[i][j + 1] = 2
    i, j = S, P; es = [None] * S
    while i > 0 or j > 0:
        b = bk[i][j]
        if b == 0:
            es[i - 1] = pk[j - 1]; i -= 1; j -= 1
        elif b == 1:
            i -= 1
        else:
            j -= 1
    # eşleşmeyen heceleri komşulardan doldur
    idx = [k for k in range(S) if es[k] is not None]
    for k in range(S):
        if es[k] is None:
            a = max([x for x in idx if x < k], default=None); b = min([x for x in idx if x > k], default=None)
            if a is None: es[k] = es[b] - 0.15 * (b - k)
            elif b is None: es[k] = es[a] + 0.15 * (k - a)
            else: es[k] = es[a] + (es[b] - es[a]) * (k - a) / (b - a)
    out = []
    for k, w in enumerate(kel):
        hs = [es[s] for s in range(S) if sy[s][0] == k]
        out.append({'w': w, 's': round(max(0, hs[0] - 0.09), 3), 'e': round(hs[-1] + 0.12, 3)})
    # öbek başlarını en yakın durak sonuna oturt
    from hizala import zarf, duraklar
    ps = duraklar(zarf(ses))
    for k in range(1, len(out)):
        if re.search(r'[.,?!:;]$', kel[k - 1]):
            aday = [p for p in ps if -0.7 <= p[1] - out[k]['s'] <= 0.25]
            if aday:
                p = min(aday, key=lambda p: abs(p[1] - out[k]['s']))
                out[k]['s'] = round(p[1] - 0.02, 3)
                out[k - 1]['e'] = round(min(out[k - 1]['e'], p[0] + 0.05), 3)
                if out[k - 1]['s'] > out[k - 1]['e'] - 0.1: out[k - 1]['s'] = round(out[k - 1]['e'] - 0.25, 3)
    json.dump({'sure': round(T, 3), 'kelimeler': out}, open(cikti, 'w'), ensure_ascii=False)
    print('hece', S, 'çekirdek', P, 'maliyet', round(dp[S][P], 1))


if __name__ == '__main__':
    main(*sys.argv[1:4])
