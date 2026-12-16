# Mersin Anlık minimal Reels şablonu (b23 tarzı) — HyperFrames projesi üretir.
# Kullanım: python3 gen.py senaryo.py  (senaryo modülü SAHNELER, KATEGORI, SONRAKI, VURGU, SLUG tanımlar)
import json, re, sys, os, shutil, importlib.util, html

W, H = 1080, 1920
ACC = '#4FD8E8'


def yukle(yol):
    spec = importlib.util.spec_from_file_location('sen', yol)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def temiz(w):
    return re.sub(r'[.,?!:;"“”]', '', w).lower()


class Zaman:
    def __init__(self, kelimeler):
        self.k = kelimeler

    def bul(self, ifade, kac=1, sonra=0.0):
        """ifade: bir veya birkaç kelime; kac. eşleşmenin başlangıç zamanı"""
        hedef = [temiz(x) for x in ifade.split()]
        n = 0
        for i in range(len(self.k)):
            if self.k[i]['s'] < sonra:
                continue
            if all(i + j < len(self.k) and temiz(self.k[i + j]['w']).startswith(hedef[j]) for j in range(len(hedef))):
                n += 1
                if n == kac:
                    return self.k[i]['s']
        raise KeyError(ifade)


def obekler(kel, son_t):
    """altyazı öbekleri: noktalama veya ~38 karakterde kes, en fazla 2 satır"""
    gr, cur, uz = [], [], 0
    for i, w in enumerate(kel):
        cur.append(i); uz += len(w['w']) + 1
        kes = re.search(r'[.?!:]$', w['w']) or (re.search(r',$', w['w']) and uz > 14) or uz > 34
        if kes:
            gr.append(cur); cur, uz = [], 0
    if cur:
        gr.append(cur)
    out = []
    for g_i, g in enumerate(gr):
        s = kel[g[0]]['s'] - 0.06
        e_son = kel[g[-1]]['e'] + 0.45
        nxt = kel[gr[g_i + 1][0]]['s'] - 0.08 if g_i + 1 < len(gr) else son_t
        out.append((g, s, min(e_son, nxt) if g_i + 1 < len(gr) else min(e_son + 0.3, son_t)))
    return out


def uret(senaryo_yol, kelime_json, cikis_dir, gorsel_dir):
    S = yukle(senaryo_yol)
    d = json.load(open(kelime_json, encoding='utf8'))
    kel = d['kelimeler']
    T = d['sure']
    z = Zaman(kel)
    outro_t = z.bul("Mersin'i Mersin Anlık'tan", kac=S.SLOGAN_KAC) - 0.15
    SURE = round(T + 2.4, 2)  # outro 2 sn daha ekranda
    os.makedirs(cikis_dir, exist_ok=True)
    os.makedirs(f'{cikis_dir}/img', exist_ok=True)
    for f in ['fonts/SpaceGrotesk.ttf']:
        os.makedirs(f'{cikis_dir}/fonts', exist_ok=True)
        shutil.copy(f'/home/claude/v/{f}', f'{cikis_dir}/{f}')
    shutil.copy('/home/claude/v/tpl/node_modules/gsap/dist/gsap.min.js', f'{cikis_dir}/gsap.min.js')
    shutil.copy('/home/claude/mersinanlik/assets/logo-seffaf.png', f'{cikis_dir}/img/logo.png')

    katman, js, gecis = [], [], []
    uc = getattr(S, 'uc_cfg', None)
    if uc:
        cfg = uc(z)
        os.makedirs(f'{cikis_dir}/uc', exist_ok=True)
        for f in ['kara.json', 'mahalle.json', 'bina.bin', 'yol_ana.bin', 'yol_ara.bin']:
            shutil.copy(f'/home/claude/m3d/{f}', f'{cikis_dir}/uc/{f}')
        shutil.copy('/home/claude/m3d/uc.js', f'{cikis_dir}/uc.js')
        shutil.copy('/home/claude/m3d/node_modules/three/build/three.module.min.js', f'{cikis_dir}/three.module.min.js')
        katman.append('<canvas id="uc" width="1080" height="1920" style="position:absolute;left:0;top:0;width:1080px;height:1920px"></canvas><div id="etiketler"></div>'
                      f'<script>window.UC_CFG={json.dumps(cfg)};</script><script type="module" src="uc.js"></script>')
    # ---- sahneler
    sah = S.sahneler(z)
    sah.sort(key=lambda x: x['t'])
    for i, s in enumerate(sah):
        bas = max(0, s['t'])
        bit = sah[i + 1]['t'] if i + 1 < len(sah) else outro_t
        sid = f's{i}'
        icerik = ''
        if s.get('foto'):
            src = s['foto']
            shutil.copy(f'{gorsel_dir}/{src}', f'{cikis_dir}/img/{src}')
            icerik += f'<div class="foto" id="{sid}f" style="background-image:url(img/{src})"></div><div class="perde"></div>'
            js.append(f'tl.fromTo("#{sid}f",{{scale:1.04}},{{scale:1.13,duration:{bit - bas + 0.6:.2f},ease:"none"}},{bas:.2f});')
        elif s.get('kart'):
            src = s['kart']; b = src.replace('.jpg', '-bulanik.jpg')
            for f in (src, b):
                shutil.copy(f'{gorsel_dir}/{f}', f'{cikis_dir}/img/{f}')
            ust = s.get('kart_ust', 540)
            icerik += (f'<div class="zemin"></div><div class="foto" style="background-image:url(img/{b});opacity:.45;mix-blend-mode:luminosity"></div>'
                       f'<div class="kartfoto" id="{sid}k" style="top:{ust}px"><img src="img/{src}"></div>')
            js.append(f'tl.fromTo("#{sid}k img",{{scale:1.0}},{{scale:1.06,duration:{bit - bas + 0.6:.2f},ease:"none"}},{bas:.2f});')
            js.append(f'tl.from("#{sid}k",{{y:40,opacity:0,duration:0.6,ease:"power3.out"}},{bas:.2f});')
        elif not s.get('seffaf'):
            icerik += '<div class="zemin"></div>'
        gler = ''
        for el_html, el_js in s.get('ogeler', []):
            if el_html.startswith('<g '):
                gler += el_html
            else:
                icerik += el_html
            js.append(el_js)
        if gler:
            icerik += f'<svg class="ciz" viewBox="0 0 1080 1920">{gler}</svg>'
        katman.append(f'<section class="sahne" id="{sid}">{icerik}</section>')
        js.append(f'tl.set("#alt",{{y:{(s.get("kart_ust", 540) - 300) if s.get("kart") else 0}}},{bas:.2f});')
        if bas > 0:
            gecis.append(bas)
        giris = 0 if bas == 0 else 0.35
        if bas > 0:
            js.append(f'tl.fromTo("#{sid}",{{opacity:0}},{{opacity:1,duration:{giris},ease:"power2.out"}},{bas:.2f});')
        else:
            js.append(f'tl.set("#{sid}",{{opacity:1}},0);')
        js.append(f'tl.to("#{sid}",{{opacity:0,duration:0.35,ease:"power2.in"}},{bit:.2f});')

    # ---- altyazı
    alt = []
    vurgu = set(temiz(v) for v in S.VURGU)
    for gi, (g, s, e) in enumerate(obekler([k for k in kel if k['s'] < outro_t], outro_t)):
        spans = []
        for i in g:
            w = kel[i]['w']
            cls = 'k v' if temiz(w) in vurgu else 'k'
            spans.append(f'<span class="{cls}" id="w{i}">{html.escape(w)}</span>')
            if 'v' in cls:
                gol = 'drop-shadow(0 2px 4px rgba(0,0,0,.95)) drop-shadow(0 4px 16px rgba(0,0,0,.8))'
                js.append(f'tl.fromTo("#w{i}",{{opacity:0,y:14,filter:"blur(6px) {gol}"}},{{opacity:1,y:0,filter:"blur(0px) {gol}",duration:0.22,ease:"power2.out"}},{kel[i]["s"] - 0.03:.2f});')
            else:
                js.append(f'tl.fromTo("#w{i}",{{opacity:0,y:14,filter:"blur(6px)"}},{{opacity:1,y:0,filter:"blur(0px)",duration:0.22,ease:"power2.out"}},{kel[i]["s"] - 0.03:.2f});')
            if 'v' in cls:
                js.append(f'tl.fromTo("#w{i}",{{backgroundPosition:"180% 0"}},{{backgroundPosition:"-80% 0",duration:0.9,ease:"power1.inOut"}},{kel[i]["s"] + 0.1:.2f});')
        alt.append(f'<div class="obek" id="og{gi}">{" ".join(spans)}</div>')
        js.append(f'tl.set("#og{gi}",{{opacity:1}},{s:.2f});tl.to("#og{gi}",{{opacity:0,duration:0.15}},{e:.2f});')

    # ---- outro
    o = outro_t
    outro = f'''<section id="outro"><div class="o-kucuk">SIRADAKİ BÖLÜM</div><div class="o-baslik">{html.escape(S.SONRAKI)}</div><div class="o-cizgi"></div>
<img class="o-logo" src="img/logo.png"><div class="o-slogan">Mersin'i<br><span class="ac">Mersin Anlık'tan</span> öğren.</div><div class="o-site">MERSINANLIK.COM</div></section>'''
    js.append(f'tl.fromTo("#outro",{{opacity:0}},{{opacity:1,duration:0.4}},{o:.2f});')
    js.append(f'tl.from("#outro .o-kucuk,#outro .o-baslik,#outro .o-cizgi",{{opacity:0,y:20,stagger:0.08,duration:0.45,ease:"power3.out"}},{o + 0.1:.2f});')
    js.append(f'tl.from("#outro .o-logo",{{opacity:0,scale:0.9,duration:0.55,ease:"power3.out"}},{o + 0.3:.2f});')
    js.append(f'tl.from("#outro .o-slogan,#outro .o-site",{{opacity:0,y:16,stagger:0.12,duration:0.45,ease:"power3.out"}},{o + 0.5:.2f});')
    js.append(f'tl.to("#ust",{{opacity:0,duration:0.3}},{o:.2f});')
    # üst etiket + ilerleme
    js.append(f'tl.fromTo("#ilerle",{{scaleX:0}},{{scaleX:1,duration:{o:.2f},ease:"none"}},0);')

    sayfa = SABLON.replace('%%SURE%%', str(SURE)).replace('%%KATMAN%%', '\n'.join(katman)) \
        .replace('%%ALT%%', '\n'.join(alt)).replace('%%OUTRO%%', outro).replace('%%KAT%%', html.escape(S.KATEGORI)) \
        .replace('%%JS%%', '\n'.join(js))
    open(f'{cikis_dir}/index.html', 'w', encoding='utf8').write(sayfa)
    import ogeler
    sesler = [{'t': round(t, 3), 'tur': 'gecis'} for t in gecis] + [{'t': round(t, 3), 'tur': k} for t, k in ogeler.SES] + [{'t': round(o, 3), 'tur': 'outro'}]
    json.dump({'sure': SURE, 'ses_sonu': T, 'sesler': sorted(sesler, key=lambda x: x['t'])}, open(f'{cikis_dir}/sesler.json', 'w'))
    json.dump({'name': S.SLUG}, open(f'{cikis_dir}/meta.json', 'w'))
    shutil.copy('/home/claude/v/tpl/hyperframes.json', f'{cikis_dir}/hyperframes.json')
    return SURE, o


SABLON = r'''<!doctype html><html lang="tr"><head><meta charset="UTF-8"><meta name="viewport" content="width=1080, height=1920">
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:'SG';src:url('fonts/SpaceGrotesk.ttf');font-weight:300 700}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#07111B}
#root{position:relative;width:1080px;height:1920px;font-family:'SG',sans-serif;color:#F1F5F8;overflow:hidden}
.sahne{position:absolute;inset:0;opacity:0}
.zemin{position:absolute;inset:0;background:radial-gradient(ellipse 120% 80% at 50% 42%,#12283D 0%,#0A1826 55%,#060E17 100%)}
.foto{position:absolute;inset:0;background-size:cover;background-position:center;transform-origin:50% 60%}
.perde{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,14,23,.72) 0%,rgba(6,14,23,.25) 30%,rgba(6,14,23,.30) 60%,rgba(6,14,23,.55) 100%)}
#ust{position:absolute;top:262px;left:120px;right:120px;text-align:center;z-index:20}
#ust .e{font-size:21px;font-weight:700;letter-spacing:.32em;color:#fff;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85)}
#ust .e span{font-weight:400;color:#C9D6E0}
#ust .hat{position:relative;margin-top:22px;height:2px;background:rgba(255,255,255,.18)}
#ilerle{position:absolute;left:0;top:0;height:2px;width:100%;background:#4FD8E8;transform-origin:0 50%;box-shadow:0 0 10px rgba(79,216,232,.6)}
#alt{position:absolute;left:90px;right:90px;top:1090px;height:190px;z-index:15}
.obek{position:absolute;left:0;right:0;top:0;text-align:center;font-size:58px;font-weight:500;line-height:1.2;letter-spacing:-.01em;opacity:0;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.k{display:inline-block;opacity:0}
.v{color:#4FD8E8;background:linear-gradient(100deg,#4FD8E8 40%,#E9FDFF 50%,#4FD8E8 60%);background-size:250% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.95)) drop-shadow(0 4px 16px rgba(0,0,0,.8))}
.ac{color:#4FD8E8}
.kartfoto{position:absolute;left:40px;width:1000px;height:750px;border-radius:26px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.55);outline:1px solid rgba(255,255,255,.12)}
.kartfoto img{width:100%;height:100%;object-fit:cover;transform-origin:50% 50%}
#etiketler{position:absolute;inset:0;pointer-events:none}
.et{position:absolute;left:0;top:0;text-align:center;white-space:nowrap;opacity:0;text-shadow:0 2px 14px rgba(0,0,0,.6);transform-origin:50% 100%}
.et-ad{font-size:36px;font-weight:600;color:#fff}
.et-ilce{font-size:17px;font-weight:700;letter-spacing:.28em;color:#4FD8E8;margin-top:2px}
.et-n{font-size:30px;font-weight:500;color:#E6F3F7;margin-top:2px}
.baslik{position:absolute;left:80px;right:80px;text-align:center;font-weight:600;font-size:92px;line-height:1.04;letter-spacing:-.02em;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.baslik .ac{display:block}
.etiket{position:absolute;left:0;right:0;text-align:center;font-size:24px;font-weight:600;letter-spacing:.3em;color:#4FD8E8;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.dev{position:absolute;left:0;right:0;text-align:center;font-weight:600;font-size:250px;line-height:1;letter-spacing:-.04em;color:#F4F8FA;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.cip{position:absolute;left:50%;transform:translateX(-50%);padding:16px 30px;border:2px solid rgba(79,216,232,.85);border-radius:999px;font-size:30px;font-weight:600;letter-spacing:.14em;color:#EAF9FB;background:rgba(7,17,27,.55);white-space:nowrap}
.madde{position:absolute;left:0;right:0;text-align:center;font-size:54px;font-weight:500;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.madde i{display:inline-block;width:14px;height:14px;border-radius:50%;background:#4FD8E8;margin-right:22px;vertical-align:middle;box-shadow:0 0 12px rgba(79,216,232,.7)}
.kaynak{position:absolute;left:0;right:0;text-align:center;font-size:20px;letter-spacing:.24em;color:#C9D6E0;text-shadow:0 0 3px rgba(0,0,0,.9),0 2px 10px rgba(0,0,0,.85),0 6px 34px rgba(0,0,0,.75)}
.kart{position:absolute;left:120px;right:120px;padding:34px 40px;border-radius:26px;background:rgba(14,32,48,.78);border:1px solid rgba(79,216,232,.35);text-align:center}
.kart .t{font-size:22px;letter-spacing:.3em;color:#4FD8E8;font-weight:700}
.kart .m{margin-top:12px;font-size:50px;font-weight:600;line-height:1.1}
.cubuk{position:absolute;left:150px;right:150px;height:84px}
.cubuk .ad{position:absolute;left:0;top:-44px;font-size:30px;font-weight:600}
.cubuk .p{position:absolute;right:0;top:-44px;font-size:30px;font-weight:600;color:#9FB2C3}
.cubuk .ray{position:absolute;left:0;right:0;top:0;height:22px;border-radius:12px;background:rgba(255,255,255,.08)}
.cubuk .dol{position:absolute;left:0;top:0;height:22px;border-radius:12px;background:#9FB2C3;transform-origin:0 50%}
.cubuk.m .dol{background:#4FD8E8;box-shadow:0 0 16px rgba(79,216,232,.6)}
.cubuk.m .ad,.cubuk.m .p{color:#4FD8E8}
svg.ciz{position:absolute;left:0;top:0;width:1080px;height:1920px;overflow:visible}
#outro{position:absolute;inset:0;opacity:0;z-index:30;background:radial-gradient(ellipse 120% 80% at 50% 40%,#12283D 0%,#0A1826 55%,#060E17 100%);text-align:center}
.o-kucuk{position:absolute;top:330px;left:0;right:0;font-size:22px;letter-spacing:.34em;font-weight:700;color:#4FD8E8}
.o-baslik{position:absolute;top:372px;left:80px;right:80px;font-size:68px;font-weight:600;line-height:1.08}
.o-cizgi{position:absolute;top:500px;left:500px;width:80px;height:3px;background:#4FD8E8}
.o-logo{position:absolute;top:610px;left:225px;width:630px}
.o-slogan{position:absolute;top:1060px;left:0;right:0;font-size:62px;font-weight:600;line-height:1.18}
.o-site{position:absolute;top:1250px;left:0;right:0;font-size:22px;letter-spacing:.34em;color:#9FB2C3}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="%%SURE%%" data-width="1080" data-height="1920">
%%KATMAN%%
<div id="ust"><div class="e">MERSİN ANLIK <span>· %%KAT%%</span></div><div class="hat"><div id="ilerle"></div></div></div>
<div id="alt">%%ALT%%</div>
%%OUTRO%%
</div>
<script>
const tl=gsap.timeline({paused:true});
%%JS%%
window.__timelines=window.__timelines||{};window.__timelines["main"]=tl;tl.seek(0);
</script></body></html>'''

if __name__ == '__main__':
    print(uret(*sys.argv[1:5]))
