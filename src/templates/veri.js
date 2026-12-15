// Mersin Anlık veri haberleri: /veri/ ve /veri/<slug>/
// Kendi derlediğimiz veriden (TÜİK, kesinti geçmişi, akaryakıt, deprem) üretilen özgün haberler.
import { htmlKacis as h } from '../lib/text.js';
import { sayfa } from './layout.js';
import { yanKutular } from './sayfalar.js';
import { paylasCubugu } from './parcalar.js';
import { SITE } from '../config.js';

export const veriYolu = (slug) => `/veri/${slug}/`;
const TUR = { nufus: 'Nüfus', kesinti: 'Su kesintileri', akaryakit: 'Akaryakıt', deprem: 'Deprem', ekonomi: 'Ekonomi' };
const tarihTR = (t) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });
const gorselSrc = (y) => (y.gorsel?.dosya ? `/veri/${y.gorsel.dosya}` : null);

export function veriKarti(y) {
  const g = gorselSrc(y);
  return `<a class="bilgi-kart" href="${veriYolu(y.slug)}" style="--kat:#0797B9">
<span class="bilgi-gorsel">${g ? `<img src="${h(g)}" alt="" loading="lazy" width="1600" height="900">` : ''}<span class="bilgi-tur">${h(TUR[y.tur] || 'Veri')}</span></span>
<span class="bilgi-ic"><b>${h(y.baslik)}</b><small>${tarihTR(y.tarih)}</small></span>
</a>`;
}

function tablo(t) {
  if (!t?.satirlar?.length) return '';
  return `<div class="veri-tablo-kap"><table class="veri-tablo"><thead><tr>${t.basliklar.map((b) => `<th>${h(b)}</th>`).join('')}</tr></thead><tbody>${t.satirlar.map((r) => `<tr>${r.map((c) => `<td>${h(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function veriSayfasi({ yazi: y, yazilar, servis }) {
  const yol = veriYolu(y.slug);
  const g = gorselSrc(y);
  const diger = yazilar.filter((x) => x.slug !== y.slug).slice(0, 4);
  const kelime = y.bolumler.map((b) => b.metin).join(' ').split(/\s+/).length;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: y.baslik.slice(0, 110),
      description: y.aciklama,
      datePublished: y.tarih,
      dateModified: y.guncelleme || y.tarih,
      mainEntityOfPage: SITE.url + yol,
      image: [g ? SITE.url + g : `${SITE.url}/paylasim.jpg`],
      author: { '@type': 'Organization', name: 'Mersin Anlık Veri Masası', url: SITE.url + '/hakkimizda/' },
      publisher: { '@type': 'NewsMediaOrganization', name: SITE.name, logo: { '@type': 'ImageObject', url: `${SITE.url}/logo-kare.png` } },
    },
    ...(y.sss?.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: y.sss.map((s) => ({ '@type': 'Question', name: s.soru, acceptedAnswer: { '@type': 'Answer', text: s.cevap } })) }] : []),
  ];
  return sayfa({
    baslik: y.baslik,
    aciklama: y.aciklama,
    yol,
    aktif: '/veri/',
    jsonLd,
    gorsel: g ? SITE.url + g : null,
    tur: 'article',
    ust: `<div class="su-an-bas haber-bas"><div><div class="cipler"><a class="cip" href="/veri/">Veri haberi</a><span class="cip">${h(TUR[y.tur] || 'Veri')}</span></div><h1>${h(y.baslik)}</h1><p class="haber-meta">Mersin Anlık Veri Masası · ${tarihTR(y.tarih)} · ${Math.max(1, Math.round(kelime / 200))} dk okuma</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana">
<article class="haber-yazi bilgi-yazi veri-yazi" style="--kat:#0797B9">
${g ? `<figure class="haber-gorsel"><img src="${h(g)}" alt="${h(y.baslik)}" width="1600" height="900">${y.gorsel.aciklama ? `<figcaption>${h(y.gorsel.aciklama)}</figcaption>` : ''}</figure>` : ''}
${y.spot ? `<p class="haber-spot">${h(y.spot)}</p>` : ''}
${y.bolumler.slice(0, 1).map((b) => `<h2>${h(b.baslik)}</h2><p>${h(b.metin)}</p>`).join('\n')}
${tablo(y.tablo)}
${y.bolumler.slice(1).map((b) => `<h2>${h(b.baslik)}</h2><p>${h(b.metin)}</p>`).join('\n')}
${y.sss?.length ? `<section class="bilgi-sss"><h2>Sık sorulanlar</h2>${y.sss.map((s) => `<details><summary>${h(s.soru)}</summary><p>${h(s.cevap)}</p></details>`).join('')}</section>` : ''}
<div class="haber-kaynak"><p>${h(y.kaynakNotu || '')} Bu haber ${h(SITE.name)} Veri Masası tarafından hazırlanmıştır. Bir hata görürseniz <a href="/iletisim/">bize yazın</a>.</p></div>
${paylasCubugu(SITE.url + yol, y.baslik)}
</article>
${diger.length ? `<div class="bolum-bas"><h2>Diğer veri haberleri</h2><a class="bolum-link" href="/veri/">Tümü →</a></div><div class="izgara">${diger.map(veriKarti).join('')}</div>` : ''}
</div>${yanKutular(servis)}</main>`,
  });
}

export function veriListeSayfasi({ yazilar, servis }) {
  return sayfa({
    baslik: 'Mersin veri haberleri – rakamlarla Mersin',
    aciklama: 'Nüfus, su kesintileri, akaryakıt fiyatları ve depremler: Mersin Anlık Veri Masası\'nın açık verilerden hazırladığı özgün haberler.',
    yol: '/veri/',
    aktif: '/veri/',
    ust: `<div class="su-an-bas"><div><h1>Rakamlarla Mersin</h1><p style="margin-top:8px">Mersin Anlık Veri Masası · açık verilerden özgün haberler</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana"><div class="izgara">${yazilar.map(veriKarti).join('')}</div></div>${yanKutular(servis)}</main>`,
  });
}
