import sys; sys.path.insert(0, '/home/claude/v')
from ogeler import *

SLUG = 'tarsus-gizemli-kazi'
KATEGORI = 'GİZEMLER'
SONRAKI = 'Mersin yaşanabilirlikte kaçıncı?'
SLOGAN_KAC = 1
VURGU = ['gizli', 'Dakyanus\'un', 'hazinesi', 'İncil\'i', 'kandil', 'kiremidi', 'amfora', 'MİT', 'konuşuluyor']

# toprakla dolan çukur: kesit çizimi
CUKUR = ('<path class="cz" d="M120 1420 L380 1420 L380 1640 L700 1640 L700 1420 L960 1420" fill="none" stroke="#F1F5F8" stroke-width="3"/>')


def dolgu(t, top=1420):
    i = 'dolgu'
    h = (f'<div id="{i}" style="position:absolute;left:383px;width:314px;top:{top}px;height:217px;'
         f'background:repeating-linear-gradient(135deg,rgba(79,216,232,.55) 0 6px,rgba(79,216,232,.12) 6px 18px);transform-origin:50% 100%"></div>')
    return (h, f'tl.from("#{i}",{{scaleY:0,duration:1.4,ease:"power2.inOut"}},{t:.2f});')


def sahneler(z):
    s = []
    s.append({'t': 0, 'foto': 'tarsus-kazi.png', 'ogeler': [
        baslik(0.15, "Tarsus'ta", 'gizli kazı', top=430)]})
    t = z.bul('Kazı iki')
    s.append({'t': t, 'ogeler': [
        dev(t + 0.1, '2016', top=440, sayac=False),
        etiket(t + 0.5, '82 EVLER MAHALLESİ · TARSUS', 720),
        kaynak(t + 0.9, '13 KASIM 2016 – 3 KASIM 2017', 790)]})
    t = z.bul('Alan mavi')
    s.append({'t': t, 'foto': 'tarsus-cukur.png', 'ogeler': [
        cip(z.bul('mavi'), 'MAVİ BRANDA', 440),
        cip(z.bul('özel'), 'ÖZEL HAREKÂT', 560),
        cip(z.bul('MİT'), 'MİT GÖZETİMİ', 680)]})
    t = z.bul('Kimine göre Dakyanus')
    s.append({'t': t, 'ogeler': [
        kart(t + 0.1, 'İDDİA', "Dakyanus'un hazinesi", 430),
        kart(z.bul('kimine', kac=2), 'İDDİA', "Aziz Pavlus'un kayıp İncil'i", 680)]})
    t = z.bul('İki bin on yedide')
    s.append({'t': t, 'ogeler': [
        dev(t + 0.1, '2017', top=440, sayac=False),
        etiket(t + 0.5, 'KAZI BİTTİ', 720),
        svg(t + 0.2, CUKUR, sure=1.0),
        dolgu(z.bul('çukurlar'))]})
    t = z.bul('Peki')
    s.append({'t': t, 'foto': 'tarsus-buluntu.png', 'ogeler': [
        baslik(t + 0.1, 'Ne çıktı?', top=420),
        madde(z.bul('kandil'), 'Kandil parçaları', 1330),
        madde(z.bul('çatı'), 'Çatı kiremidi', 1420),
        madde(z.bul('amfora'), 'Amfora parçaları', 1510),
        kaynak(z.bul('kandil') + 0.3, 'KAYNAK · KÜLTÜR VE TURİZM BAKANLIĞI, CİMER YANITI', 1630)]})
    t = z.bul('Resmi')
    s.append({'t': t, 'foto': 'tarsus-kazi.png', 'ogeler': [
        baslik(t + 0.1, 'Resmi cevap belli.', 'Ama ev hâlâ konuşuluyor.', top=430)]})
    return s
