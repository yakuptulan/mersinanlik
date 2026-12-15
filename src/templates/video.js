// Mersin Anlık'ın kendi ürettiği Reels videoları: /video/ ve /video/<id>/
// Her video sayfasında video + seslendirme metni + videoya eşlik eden özgün yazı bulunur.
import { htmlKacis as h } from '../lib/text.js';
import { sayfa } from './layout.js';
import { yanKutular } from './sayfalar.js';
import { paylasCubugu } from './parcalar.js';
import { SITE } from '../config.js';

export const videoYolu = (id) => `/video/${id}/`;
const tarihTR = (t) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });

// Yayınlanmış (paylaşım zamanı gelmiş) ve yazısı hazır videolar, yeniden eskiye
export function yayindakiVideolar(videoVeri, kuyruk, simdi = Date.now()) {
  const q = new Map((kuyruk || []).map((r) => [r.id, r]));
  return (videoVeri?.videolar || [])
    .map((v) => ({ ...v, reel: q.get(v.id) }))
    .filter((v) => v.reel && Date.parse(v.reel.zaman) <= simdi)
    .sort((a, b) => Date.parse(b.reel.zaman) - Date.parse(a.reel.zaman));
}

function ilgiliLink(v) {
  if (!v.ilgili) return '';
  const [tur, ad] = v.ilgili.split(':');
  if (tur === 'gezi') return `/gezi/${ad}/`;
  return '';
}

export function videoKarti(v) {
  return `<a class="bilgi-kart video-kart" href="${videoYolu(v.id)}">
<span class="bilgi-gorsel video-gorsel"><img src="${h(v.reel.kapak)}" alt="" loading="lazy" width="1080" height="1920"><span class="video-oynat" aria-hidden="true">▶</span></span>
<span class="bilgi-ic"><b>${h(v.baslik)}</b><small>${tarihTR(v.reel.zaman)}</small></span>
</a>`;
}

const sure = (v) => Math.max(1, Math.round(v.bolumler.map((b) => b.metin).join(' ').split(/\s+/).length / 200));

export function videoSayfasi({ video: v, videolar, servis, bilgiLink }) {
  const yol = videoYolu(v.id);
  const diger = videolar.filter((x) => x.id !== v.id).slice(0, 4);
  const ilgili = ilgiliLink(v) || bilgiLink || '';
  const ig = v.reel.durum?.instagram?.id ? '' : '';
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: v.baslik,
      description: v.aciklama,
      thumbnailUrl: [SITE.url + v.reel.kapak],
      uploadDate: v.reel.zaman,
      contentUrl: SITE.url + v.reel.video,
      embedUrl: SITE.url + yol,
      inLanguage: 'tr',
      transcript: v.metin || undefined,
      publisher: { '@type': 'NewsMediaOrganization', name: SITE.name, logo: { '@type': 'ImageObject', url: `${SITE.url}/logo-kare.png` } },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: v.baslik.slice(0, 110),
      description: v.aciklama,
      datePublished: v.reel.zaman,
      dateModified: v.tarih || v.reel.zaman,
      mainEntityOfPage: SITE.url + yol,
      image: [SITE.url + v.reel.kapak],
      author: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/hakkimizda/' },
      publisher: { '@type': 'NewsMediaOrganization', name: SITE.name, logo: { '@type': 'ImageObject', url: `${SITE.url}/logo-kare.png` } },
    },
    ...(v.sss?.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: v.sss.map((s) => ({ '@type': 'Question', name: s.soru, acceptedAnswer: { '@type': 'Answer', text: s.cevap } })) }] : []),
  ];
  return sayfa({
    baslik: v.baslik,
    aciklama: v.aciklama,
    yol,
    aktif: '/video/',
    jsonLd,
    gorsel: SITE.url + v.reel.kapak,
    tur: 'article',
    ust: `<div class="su-an-bas haber-bas"><div><div class="cipler"><a class="cip" href="/video/">Mersin Anlık Video</a></div><h1>${h(v.baslik)}</h1><p class="haber-meta">${tarihTR(v.reel.zaman)} · ${sure(v)} dk okuma · video</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana">
<article class="haber-yazi bilgi-yazi video-yazi" style="--kat:#0797B9">
<figure class="video-kutu"><video controls playsinline preload="metadata" poster="${h(v.reel.kapak)}" width="1080" height="1920"><source src="${h(v.reel.video)}" type="video/mp4"></video><figcaption>Video: ${h(SITE.name)} · Instagram'da <a href="https://www.instagram.com/mersinanlikcom/" rel="noopener" target="_blank">@mersinanlikcom</a></figcaption></figure>
${v.spot ? `<p class="haber-spot">${h(v.spot)}</p>` : ''}
${v.bolumler.map((b) => `<h2>${h(b.baslik)}</h2><p>${h(b.metin)}</p>`).join('\n')}
${v.metin ? `<details class="video-metin"><summary>Videonun metni</summary><p>${h(v.metin)}</p></details>` : ''}
${v.sss?.length ? `<section class="bilgi-sss"><h2>Sık sorulanlar</h2>${v.sss.map((s) => `<details><summary>${h(s.soru)}</summary><p>${h(s.cevap)}</p></details>`).join('')}</section>` : ''}
${ilgili ? `<p class="video-ilgili"><a href="${h(ilgili)}">Gezi rehberimizde daha fazlası: nasıl gidilir, ne zaman gidilir, yakında neler var →</a></p>` : ''}
<div class="haber-kaynak"><p>Video ve yazı ${h(SITE.name)} tarafından hazırlanmıştır; yazı, videonun seslendirme metni ve rehberlerimizdeki bilgilerden yapay zekâ desteğiyle derlenmiştir. Bir hata görürseniz <a href="/iletisim/">bize yazın</a>.</p></div>
${paylasCubugu(SITE.url + yol, v.baslik)}
</article>
${diger.length ? `<div class="bolum-bas"><h2>Diğer videolar</h2><a class="bolum-link" href="/video/">Tümü →</a></div><div class="izgara video-izgara">${diger.map(videoKarti).join('')}</div>` : ''}
</div>${yanKutular(servis)}</main>`,
  });
}

export function videoListeSayfasi({ videolar, servis }) {
  return sayfa({
    baslik: 'Mersin Anlık Video – Mersin\'in hikâyeleri',
    aciklama: 'Mersin\'in tarihi, doğası, lezzetleri ve bilinmeyenleri: Mersin Anlık\'ın kısa belgesel videoları ve videolara eşlik eden yazılar.',
    yol: '/video/',
    aktif: '/video/',
    ust: `<div class="su-an-bas"><div><h1>Mersin Anlık Video</h1><p style="margin-top:8px">Mersin'in hikâyeleri, her akşam 19.30'da Instagram'da · ${videolar.length} video</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana"><div class="izgara video-izgara">${videolar.map(videoKarti).join('')}</div></div>${yanKutular(servis)}</main>`,
  });
}

// Gezi sayfasına gömülecek küçük video bloğu
export function videoGomme(v) {
  return `<section class="video-gomme"><h2>Videolu anlatım</h2><a class="video-gomme-ic" href="${videoYolu(v.id)}"><img src="${h(v.reel.kapak)}" alt="" loading="lazy" width="1080" height="1920"><span><b>${h(v.baslik)}</b><small>Mersin Anlık videosunu izleyin →</small></span></a></section>`;
}
