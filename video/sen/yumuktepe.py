import sys; sys.path.insert(0, '/home/claude/v')
from ogeler import *

SLUG = 'yumuktepe'
KATEGORI = 'TARİH'
SONRAKI = "Tarsus'taki gizemli kazı"
SLOGAN_KAC = 1
VURGU = ['dokuz', 'Yumuktepe', 'Höyüğü', 'yirmi', 'yedi', 'binli', 'Hitit', 'altı', 'beş', 'bakırın', 'yaşlı']

TEPE = ('<path class="cz" d="M120 1560 C 300 1560, 360 1330, 540 1320 C 720 1330, 780 1560, 960 1560" fill="none" stroke="#4FD8E8" stroke-width="4"/>'
        '<line class="cz" x1="80" y1="1560" x2="1000" y2="1560" stroke="rgba(255,255,255,.35)" stroke-width="2"/>')
KATMAN = ''.join(
    f'<path class="cz" d="M{190+k*28} {1540-k*38} C {330+k*10} {1540-k*38}, {420} {1540-k*40-8}, 540 {1540-k*40-8} C {660} {1540-k*40-8}, {750-k*10} {1540-k*38}, {890-k*28} {1540-k*38}" fill="none" stroke="rgba(79,216,232,{0.25+k*0.12:.2f})" stroke-width="2"/>'
    for k in range(5))
OLCU = ('<line class="cz" x1="1000" y1="1560" x2="1000" y2="1320" stroke="#F1F5F8" stroke-width="2"/>'
        '<line class="cz" x1="985" y1="1320" x2="1015" y2="1320" stroke="#F1F5F8" stroke-width="2"/>'
        '<text class="gz" x="985" y="1300" fill="#F1F5F8" font-size="34" font-weight="600" text-anchor="end" font-family="SG">20 m</text>')


def zaman_cizgisi(t, top=760):
    i = 'zc'
    h = (f'<div id="{i}" style="position:absolute;left:150px;right:150px;top:{top}px;height:4px;background:rgba(255,255,255,.15);border-radius:2px">'
         f'<div id="{i}d" style="position:absolute;left:0;top:0;height:4px;width:100%;background:#4FD8E8;transform-origin:0 50%;box-shadow:0 0 12px rgba(79,216,232,.7)"></div></div>'
         f'<div id="{i}a" style="position:absolute;left:110px;top:{top+28}px;font-size:30px;font-weight:600">MÖ 7.000</div>'
         f'<div id="{i}b" style="position:absolute;right:110px;top:{top+28}px;font-size:30px;font-weight:600;color:#4FD8E8">ORTA ÇAĞ</div>')
    j = (f'tl.from("#{i},#{i}a",{{opacity:0,duration:0.4}},{t:.2f});tl.from("#{i}d",{{scaleX:0,duration:1.6,ease:"power2.inOut"}},{t+0.2:.2f});'
         f'tl.from("#{i}b",{{opacity:0,x:20,duration:0.4}},{t+1.5:.2f});')
    return (h, j)


def sahneler(z):
    s = []
    s.append({'t': 0, 'foto': 'yumuktepe.png', 'ogeler': [
        baslik(0.15, "Mersin'in ortasında", '9.000 yıllık şehir', top=430),
        cip(z.bul('Toroslar'), 'YUMUKTEPE HÖYÜĞÜ · TOROSLAR', 700)]})
    t = z.bul('Dışarıdan')
    s.append({'t': t, 'ogeler': [
        svg(t + 0.1, TEPE, sure=1.4),
        svg(z.bul('yirmi'), OLCU, sure=0.7),
        dev(z.bul('yirmi'), 20, top=470, ek=' m', sure=0.8),
        svg(z.bul('üst'), KATMAN, sure=0.9, gecikme=0.22),
        etiket(z.bul('üst'), 'ÜST ÜSTE YERLEŞİMLER', 760)]})
    t = z.bul('İlk yerleşim')
    s.append({'t': t, 'ogeler': [
        dev(t + 0.1, 7000, top=430, on='MÖ ', boyut=190),
        etiket(t + 0.4, 'İLK YERLEŞİM', 660),
        zaman_cizgisi(z.bul('insanlar'), top=1430)]})
    t = z.bul('Kazılarda')
    s.append({'t': t, 'foto': 'yumuktepe-sur.png', 'ogeler': [
        baslik(t + 0.1, 'Hitit', 'surları', top=440),
        dev(z.bul('altı bin'), 6500, top=1340, boyut=170, sure=0.9),
        etiket(z.bul('altı bin') + 0.3, 'YILLIK SARAY İZLERİ', 1530)]})
    t = z.bul('Kazı ekibine')
    s.append({'t': t, 'foto': 'yumuktepe-bakir.png', 'ogeler': [
        baslik(z.bul('erimiş'), 'En eski erimiş', 'bakır örneklerinden', top=440),
        kaynak(z.bul('erimiş') + 0.5, 'KAYNAK · YUMUKTEPE KAZI EKİBİ', 680)]})
    t = z.bul('Yani')
    s.append({'t': t, 'ogeler': [baslik(t + 0.1, 'Mersin, sandığımızdan', 'çok daha yaşlı.', top=560)]})
    return s
