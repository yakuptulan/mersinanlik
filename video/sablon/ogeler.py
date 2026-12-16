# Sahne öğeleri: her fonksiyon (html, js) döner. t = görünme zamanı (sn).
import itertools, html as _h
_n = itertools.count()


def _id(p):
    return f'{p}{next(_n)}'


def baslik(t, s1, s2='', top=520):
    i = _id('b')
    ic = _h.escape(s1) + (f'<span class="ac">{_h.escape(s2)}</span>' if s2 else '')
    return (f'<div class="baslik" id="{i}" style="top:{top}px">{ic}</div>',
            f'tl.from("#{i}",{{opacity:0,y:40,filter:"blur(10px)",duration:0.6,ease:"power3.out"}},{t:.2f});')


def etiket(t, yazi, top):
    i = _id('e')
    return (f'<div class="etiket" id="{i}" style="top:{top}px">{_h.escape(yazi)}</div>',
            f'tl.from("#{i}",{{opacity:0,y:12,duration:0.6,ease:"power3.out"}},{t:.2f});')


def dev(t, son, top=470, on='', ek='', ondalik=0, sure=1.1, boyut=250, sayac=True):
    """büyük sayı; son=sayı. sayac=False ise doğrudan yazı"""
    i = _id('d')
    if not sayac:
        return (f'<div class="dev" id="{i}" style="top:{top}px;font-size:{boyut}px">{_h.escape(str(son))}</div>',
                f'tl.from("#{i}",{{opacity:0,scale:0.86,filter:"blur(12px)",duration:0.6,ease:"power3.out"}},{t:.2f});')
    js = (f'(function(){{const el=document.getElementById("{i}");const o={{v:0}};'
          f'const f=v=>"{on}"+v.toLocaleString("tr-TR",{{minimumFractionDigits:{ondalik},maximumFractionDigits:{ondalik}}})+"{ek}";'
          f'el.textContent=f(0);tl.fromTo("#{i}",{{opacity:0,scale:0.9}},{{opacity:1,scale:1,duration:0.45,ease:"power3.out"}},{t:.2f});'
          f'tl.to(o,{{v:{son},duration:{sure},ease:"power2.out",onUpdate:()=>el.textContent=f(o.v)}},{t:.2f});}})();')
    return (f'<div class="dev" id="{i}" style="top:{top}px;font-size:{boyut}px"></div>', js)


def cip(t, yazi, top):
    i = _id('c')
    return (f'<div class="cip" id="{i}" style="top:{top}px">{_h.escape(yazi)}</div>',
            f'tl.from("#{i}",{{opacity:0,scale:1.4,duration:0.4,ease:"back.out(1.6)"}},{t:.2f});')


def madde(t, yazi, top, vurgu=False):
    i = _id('m')
    st = ' style="top:%dpx%s"' % (top, ';color:#4FD8E8' if vurgu else '')
    return (f'<div class="madde" id="{i}"{st}><i></i>{_h.escape(yazi)}</div>',
            f'tl.from("#{i}",{{opacity:0,x:-40,duration:0.45,ease:"power3.out"}},{t:.2f});')


def kaynak(t, yazi, top=1010):
    i = _id('k')
    return (f'<div class="kaynak" id="{i}" style="top:{top}px">{_h.escape(yazi)}</div>',
            f'tl.from("#{i}",{{opacity:0,duration:0.5}},{t:.2f});')


def kart(t, ust, metin, top):
    i = _id('k')
    return (f'<div class="kart" id="{i}" style="top:{top}px"><div class="t">{_h.escape(ust)}</div><div class="m">{_h.escape(metin)}</div></div>',
            f'tl.from("#{i}",{{opacity:0,y:50,duration:0.55,ease:"power3.out"}},{t:.2f});')


def cubuk(t, ad, puan, oran, top, mersin=False):
    i = _id('u')
    return (f'<div class="cubuk{" m" if mersin else ""}" id="{i}" style="top:{top}px"><div class="ad">{_h.escape(ad)}</div><div class="p">{_h.escape(puan)}</div><div class="ray"></div><div class="dol" style="width:{oran*100:.1f}%"></div></div>',
            f'tl.from("#{i}",{{opacity:0,duration:0.3}},{t:.2f});tl.from("#{i} .dol",{{scaleX:0,duration:0.9,ease:"power3.out"}},{t:.2f});')


def svg(t, govde, sure=1.2, gecikme=0.12):
    """govde: path/line öğeleri (stroke'lu). Hepsi sırayla çizilir."""
    i = _id('sv')
    return (f'<g id="{i}">{govde}</g>',
            f'(function(){{document.querySelectorAll("#{i} .cz").forEach((p,k)=>{{const L=p.getTotalLength?p.getTotalLength():600;p.setAttribute("stroke-dasharray",L);p.setAttribute("stroke-dashoffset",L);tl.fromTo(p,{{attr:{{"stroke-dashoffset":L}}}},{{attr:{{"stroke-dashoffset":0}},immediateRender:false,duration:{sure},ease:"power2.inOut"}},{t:.2f}+k*{gecikme});}});'
            f'document.querySelectorAll("#{i} .gz").forEach((p,k)=>{{tl.fromTo(p,{{attr:{{opacity:0}}}},{{attr:{{opacity:1}},duration:0.5}},{t:.2f}+0.3+k*{gecikme});}});}})();')


def ham(t, html_, js_):
    return (html_, js_)
