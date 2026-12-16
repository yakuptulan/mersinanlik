import sys; sys.path.insert(0, '/home/claude/v')
from ogeler import *

SLUG = 'mersin-en-kalabalik-mahalleler'
KATEGORI = 'RAKAMLARLA MERSİN'
SONRAKI = 'Soli Pompeiopolis'
SLOGAN_KAC = 1
VURGU = ['kalabalık', 'Akdeniz', 'otuz', 'dokuz', 'Çiftlikköy.', 'Merkez', 'Yeni', 'Menderes.', 'dördü', 'Şevketsümer,', 'Güneş,', 'Yalınayak,', 'Kırklarsırtı', 'Çağdaşkent', 'Gülnar,', 'Bozyazı,', 'Aydıncık', 'Çamlıyayla']


def uc_cfg(z):
    zirve = z.bul('zirvede')
    akd = z.bul('Akdeniz Mahallesi')
    cif = z.bul('Çiftlikköy')
    mer = z.bul('Merkez')
    yen = z.bul('Yeni Mahalle')
    men = z.bul('Menderes')
    sonra = z.bul('Sonra')
    kol = [
        {'sira': 1, 't': akd}, {'sira': 2, 't': cif}, {'sira': 3, 't': mer}, {'sira': 4, 't': yen}, {'sira': 5, 't': men},
        {'sira': 6, 't': z.bul('Şevketsümer')}, {'sira': 7, 't': z.bul('Güneş')}, {'sira': 8, 't': z.bul('Yalınayak')},
        {'sira': 9, 't': z.bul('Kırklarsırtı')}, {'sira': 10, 't': z.bul('Çağdaşkent')},
    ]
    son = z.bul('En şaşırtıcısı')
    for k in kol:
        k['sondur'] = son
    GENIS = {'hx': -1000, 'hz': -6000, 'uz': 68000, 'egim': 40, 'yon': -35}
    kam = [
        dict(GENIS, t=0, kayma=0.25),
        {'t': zirve - 0.8, 'hx': -16393, 'hz': 7238, 'uz': 20000, 'egim': 35, 'yon': 15, 'gec': 3.0, 'kayma': 0.35},
        {'t': z.bul('Dördüncü') - 0.3, 'hx': -14981, 'hz': 9066, 'uz': 11000, 'egim': 35, 'yon': -20, 'gec': 2.0, 'kayma': 0.35},
        {'t': sonra - 0.5, 'hx': -5540, 'hz': -175, 'uz': 11000, 'egim': 35, 'yon': 25, 'gec': 2.4, 'kayma': 0.35},
        dict(GENIS, t=z.bul('Senin') - 0.3, gec=2.6, kayma=0.25),
    ]
    return {'kam': kam, 'kolon': kol}


def sahneler(z):
    s = []
    s.append({'t': 0, 'seffaf': True, 'ogeler': [baslik(0.2, "Mersin'in en", 'kalabalık mahallesi', top=430)]})
    s.append({'t': z.bul('TÜİK'), 'seffaf': True, 'ogeler': [kaynak(z.bul('TÜİK') + 0.2, 'TÜİK · ADNKS 2025', 400)]})
    s.append({'t': z.bul('İkinci'), 'seffaf': True, 'ogeler': []})
    s.append({'t': z.bul('Kırklarsırtı'), 'seffaf': True, 'ogeler': [cip(z.bul('Kırklarsırtı') + 0.1, 'KIRKLARSIRTI · TARSUS · 19.942', 1290)]})
    s.append({'t': z.bul('Çağdaşkent'), 'seffaf': True, 'ogeler': []})
    t = z.bul('En şaşırtıcısı')
    s.append({'t': t, 'ogeler': [
        cubuk(z.bul('Akdeniz Mahallesi', kac=2), 'Akdeniz Mahallesi', '39.468', 1.0, 470, mersin=True),
        cubuk(z.bul('Gülnar'), 'Gülnar ilçesi', '32.785', 32785 / 39468, 600),
        cubuk(z.bul('Bozyazı'), 'Bozyazı ilçesi', '26.832', 26832 / 39468, 730),
        cubuk(z.bul('Aydıncık'), 'Aydıncık ilçesi', '11.271', 11271 / 39468, 860),
        cubuk(z.bul('Çamlıyayla'), 'Çamlıyayla ilçesi', '8.383', 8383 / 39468, 990),
    ]})
    s.append({'t': z.bul('Senin'), 'seffaf': True, 'ogeler': [cip(z.bul('Senin') + 0.4, 'YORUMLARA YAZ', 430)]})
    return s
