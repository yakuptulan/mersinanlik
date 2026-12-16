# Metni bilinen seslendirmeye kelime zamanı verir (ASR'siz): duraklar + hece sayısı ile hizalama.
# Kullanım: python3 hizala.py ses.wav metin.txt cikti.json
import sys, json, re, subprocess, numpy as np

SESLI = set('aeıioöuüâîûAEIİOÖUÜÂÎÛ')


def hece(w):
    n = sum(1 for c in w if c in SESLI)
    return max(n, 1)


def zarf(yol, sr=16000):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', yol, '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.int16).astype(np.float32)
    win = sr // 100
    n = len(x) // win
    e = np.sqrt((x[:n * win].reshape(n, win) ** 2).mean(1) + 1e-9)
    db = 20 * np.log10(e / 32768)
    return db


def duraklar(db, esik=None, enaz=0.12):
    if esik is None:
        konusma = db[db > -60]
        esik = max(np.percentile(konusma, 15) - 6, -45) if len(konusma) else -40
    sus = db < esik
    out = []
    i, n = 0, len(db)
    while i < n:
        if sus[i]:
            j = i
            while j < n and sus[j]:
                j += 1
            if (j - i) * 0.01 >= enaz:
                out.append((i * 0.01, j * 0.01))
            i = j
        else:
            i += 1
    return out


def main(ses, metin, cikti):
    db = zarf(ses)
    T = len(db) * 0.01
    ps = duraklar(db)
    bas = ps[0][1] if ps and ps[0][0] < 0.05 else 0.0
    son = ps[-1][0] if ps and ps[-1][1] > T - 0.05 else T
    ic = [p for p in ps if p[0] > bas and p[1] < son]
    txt = open(metin, encoding='utf8').read().strip()
    kelimeler = txt.split()
    # öbekler: noktalama ile biten kelimede kes
    obek, cur = [], []
    for k, w in enumerate(kelimeler):
        cur.append(k)
        if re.search(r'[.,?!:;]$', w):
            obek.append(cur); cur = []
    if cur:
        obek.append(cur)
    hs = [sum(hece(kelimeler[k]) for k in o) for o in obek]
    P = len(obek)
    konusma = son - bas - sum(b - a for a, b in ic)
    oran = konusma / sum(hs)
    # DP: obek sınırlarını sıralı duraklara ata
    M = len(ic)
    INF = 1e18
    # sinir noktaları: 0=bas, ic duraklar 1..M, M+1=son
    noktalar = [(bas, bas)] + ic + [(son, son)]
    dp = np.full((P + 1, M + 2), INF)
    geri = np.zeros((P + 1, M + 2), int)
    dp[0][0] = 0
    for p in range(1, P + 1):
        for j in range(1, M + 2):
            if p == P and j != M + 1:
                continue
            if p < P and j == M + 1:
                continue
            for i in range(0, j):
                if dp[p - 1][i] >= INF:
                    continue
                a = noktalar[i][1]; b = noktalar[j][0]
                atlanan = sum(noktalar[k][1] - noktalar[k][0] for k in range(i + 1, j))
                konus = b - a - atlanan
                beklenen = hs[p - 1] * oran
                c = (np.log(max(konus, 0.05) / beklenen)) ** 2 * 4
                c += sum(max(0, (noktalar[k][1] - noktalar[k][0]) - 0.25) * 6 for k in range(i + 1, j))
                pd = noktalar[j][1] - noktalar[j][0]
                c -= min(pd, 0.6) * 1.5 if p < P else 0
                if dp[p - 1][i] + c < dp[p][j]:
                    dp[p][j] = dp[p - 1][i] + c; geri[p][j] = i
    yol = [M + 1]
    for p in range(P, 0, -1):
        yol.append(geri[p][yol[-1]])
    yol = yol[::-1]
    sonuc = []
    for p in range(P):
        a = noktalar[yol[p]][1]; b = noktalar[yol[p + 1]][0]
        araduraklar = [noktalar[k] for k in range(yol[p] + 1, yol[p + 1])]
        # konuşma aralıkları
        araliklar, t = [], a
        for (x, y) in araduraklar:
            araliklar.append((t, x)); t = y
        araliklar.append((t, b))
        top = sum(y - x for x, y in araliklar)
        ks = obek[p]
        agir = [hece(kelimeler[k]) for k in ks]
        cum = np.cumsum([0] + agir) / sum(agir) * top

        def harita(u):
            for x, y in araliklar:
                if u <= y - x + 1e-9:
                    return x + u
                u -= (y - x)
            return araliklar[-1][1]
        for n, k in enumerate(ks):
            sonuc.append({'w': kelimeler[k], 's': round(harita(cum[n]), 3), 'e': round(harita(cum[n + 1]), 3)})
    json.dump({'sure': round(T, 3), 'kelimeler': sonuc}, open(cikti, 'w'), ensure_ascii=False, indent=0)
    print('öbek', P, 'durak', M, 'süre', round(T, 2))


if __name__ == '__main__':
    main(*sys.argv[1:4])
