import sys; sys.path.insert(0, '/home/claude/v')
from ogeler import *

SLUG = 'mersin-yasanabilirlik'
KATEGORI = 'ŞEHİR'
SONRAKI = 'Anemurium Antik Kenti'
SLOGAN_KAC = 1
VURGU = ['kaçıncı?', 'yirmi', 'ikinci.', 'sıfır', 'on', 'dört', 'elli', 'dokuzuncuydu.', 'üçüncü.', 'yükselen', 'Yorumlara']


def sahneler(z):
    s = []
    s.append({'t': 0, 'foto': 'mersin-yasanabilirlik.png', 'ogeler': [
        baslik(0.15, 'Mersin', 'kaçıncı?', top=430)]})
    t = z.bul("Forbes'un")
    s.append({'t': t, 'ogeler': [
        cip(z.bul('seksen'), '81 İL', 420),
        cip(z.bul('doksan'), '94 GÖSTERGE', 530),
        dev(z.bul('yirmi ikinci'), 22, top=680, ek='.', sure=0.7, boyut=230),
        etiket(z.bul('yirmi ikinci') + 0.3, 'FORBES SIRALAMASI', 930)]})
    t = z.bul('Adana')
    s.append({'t': t, 'ogeler': [
        cubuk(t + 0.1, '21. Adana', '50,23', 50.23 / 68.9, 560),
        cubuk(t + 0.4, '22. Mersin', '50,09', 50.09 / 68.9, 700, mersin=True),
        dev(z.bul('sıfır'), 0.14, top=820, ondalik=2, sure=0.6, boyut=150),
        etiket(z.bul('sıfır') + 0.3, 'PUAN FARK', 990),
        cubuk(z.bul('Zirvede'), '1. İstanbul', '68,9', 1.0, 420)]})
    t = z.bul("TÜİK'in")
    s.append({'t': t, 'ogeler': [
        dev(z.bul('elli'), 59, top=470, ek='.', sure=0.8, boyut=230),
        etiket(z.bul('elli') + 0.3, 'TÜİK İLLERDE YAŞAM ENDEKSİ', 720)]})
    t = z.bul('Ama iki bin')
    s.append({'t': t, 'foto': 'mersin-liman.png', 'ogeler': [
        etiket(t + 0.2, 'YÜKSELEN POTANSİYEL ENDEKSİ · 2026', 420),
        madde(z.bul('Kocaeli'), 'Kocaeli', 520),
        madde(z.bul('Tekirdağ'), 'Tekirdağ', 610),
        madde(z.bul('üçüncü'), 'Mersin', 700, vurgu=True),
        kaynak(z.bul('üçüncü') + 0.3, 'KAYNAK · KAMU TEKNOLOJİ PLATFORMU', 800)]})
    t = z.bul('Yani')
    s.append({'t': t, 'foto': 'mersin-yasanabilirlik.png', 'ogeler': [
        baslik(t + 0.1, 'Orta sıralarda,', 'ama yükselişte.', top=430),
        cip(z.bul('Yorumlara'), 'YORUMLARA YAZ', 700)]})
    return s
