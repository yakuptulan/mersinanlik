// "Mersin'de yarın okullar tatil mi?" sayfası
import { SITE, ILCELER } from '../config.js';
import { htmlKacis as h } from '../lib/text.js';
import { sayfa, saat } from './layout.js';
import { yanKutular } from './sayfalar.js';
import { gunKararlari } from '../lib/uyarilar.js';

const gunStr = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: SITE.timezone });
const gunAdi = (g) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: SITE.timezone });
const ilceAd = (s) => ILCELER.find((i) => i.slug === s)?.ad || s;

function cevap(kararlar, gun, ad) {
  const k = gunKararlari(kararlar, gun);
  if (!k.length) return null;
  const tum = k.some((x) => x.kapsam === 'tum');
  const ilceler = [...new Set(k.flatMap((x) => x.ilceler))];
  const ilk = k[0];
  return `<div class="okul-cevap evet">
<span class="okul-etiket">${ad} · ${h(gunAdi(gun))}</span>
<strong>Evet, ${tum ? "Mersin'de okullar tatil" : `${ilceler.map(ilceAd).join(', ')} ilçelerinde okullar tatil`}.</strong>
${ilk.not ? `<p>${h(ilk.not)}</p>` : ''}
<p class="okul-kaynak">${ilk.kurum ? `${h(ilk.kurum)} kararı · ` : ''}<a href="${h(ilk.link)}">${h(ilk.baslik)}</a></p>
</div>`;
}

export function okulSayfasi({ okul, servis, simdi }) {
  const kararlar = okul?.kararlar || [];
  const bugun = gunStr(simdi);
  const yarin = gunStr(simdi + 864e5);
  const yarinCevap = cevap(kararlar, yarin, 'Yarın');
  const bugunCevap = cevap(kararlar, bugun, 'Bugün');
  const yh = servis?.hava?.yenisehir?.gunler?.[1];
  const hayir = `<div class="okul-cevap hayir">
<span class="okul-etiket">Yarın · ${h(gunAdi(yarin))}</span>
<strong>Şu an için açıklanmış bir tatil kararı yok.</strong>
<p>Olumsuz hava ya da olağanüstü durumlarda tatil kararını Mersin Valiliği genellikle akşam saatlerinde duyurur. Bu sayfa yarım saatte bir kendiliğinden güncellenir; karar açıklanırsa burada ve sitenin en üstünde görünür.</p>
</div>`;
  const gecmis = kararlar
    .filter((k) => k.gunler.some((g) => g < bugun))
    .slice(0, 10)
    .map((k) => `<li><a href="${h(k.link)}">${h(k.baslik)}</a><small>${k.gunler.map((g) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })).join(', ')}</small></li>`)
    .join('');
  const yarinMetni = yarinCevap ? 'Evet, tatil kararı açıklandı.' : 'Şu an için açıklanmış bir tatil kararı yok.';
  return sayfa({
    baslik: `Mersin'de yarın okullar tatil mi? (${new Date(`${yarin}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: SITE.timezone })})`,
    aciklama: `${gunAdi(yarin)} Mersin'de okullar tatil mi? ${yarinMetni} Valilik kararları ve ilçe ilçe tatil durumu.`,
    yol: '/okullar-tatil-mi/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: "Mersin'de yarın okullar tatil mi?", acceptedAnswer: { '@type': 'Answer', text: `${gunAdi(yarin)}: ${yarinMetni}` } }],
    },
    ust: `<div class="su-an-bas"><div><h1>Mersin'de yarın okullar tatil mi?</h1><p style="margin-top:8px">Son kontrol: ${saat(new Date(simdi).toISOString())} · yarım saatte bir güncellenir</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana">
${yarinCevap || hayir}
${bugunCevap || ''}
${yh ? `<p class="giris-metni">Yarın Mersin'de hava: en yüksek ${yh.max}°, en düşük ${yh.min}°, ${h(yh.durum.toLocaleLowerCase('tr-TR'))}. <a href="/hava-durumu/">Hava durumu →</a></p>` : ''}
<p class="giris-metni">Ara tatil, yarıyıl ve yaz tatili tarihleri için <a href="/tatil-takvimi/">tatil takvimine</a> bakabilirsiniz.</p>
<div class="bolum-bas" style="margin-top:30px"><h2>İlçe ilçe okul tatili</h2></div><p class="giris-metni">${ILCELER.map((i) => `<a href="/okullar-tatil-mi/mersin/${i.slug}/">${h(i.ad)}</a>`).join(' · ')}</p>
${gecmis ? `<div class="bolum-bas" style="margin-top:30px"><h2>Geçmiş tatil kararları</h2></div><ul class="arsiv-liste">${gecmis}</ul>` : ''}
</div>${yanKutular(servis)}</main>`,
  });
}

// "Mut'ta okullar tatil mi?" — her ilçe için tek kalıcı sayfa. Günlük tatil haberleri Google'a bu sayfayı asıl sayfa diye gösterir.
const bulunmaEki = (ad) => {
  const son = ad.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü]/g, '');
  const unlu = [...son].reverse().find((c) => 'aeıioöuü'.includes(c)) || 'e';
  const kalin = 'aıou'.includes(unlu);
  const sert = 'fstkçşhp'.includes(son.at(-1));
  return `${ad}'${sert ? 't' : 'd'}${kalin ? 'a' : 'e'}`;
};

export function okulIlceSayfasi({ ilce, okul, servis, simdi }) {
  const tum = (okul?.kararlar || []).filter((k) => k.kapsam === 'tum' || k.ilceler?.includes(ilce.slug));
  // Aynı karar bazen birkaç kez kaydedilmiş: gün + kurum bazında tekilleştir
  const gorulen = new Set();
  const kararlar = tum.filter((k) => { const a = `${k.gunler.join()}|${k.kurum || ''}`; return !gorulen.has(a) && gorulen.add(a); });
  const bugun = gunStr(simdi);
  const yarin = gunStr(simdi + 864e5);
  const bul = bulunmaEki(ilce.ad);
  const kartYap = (gun, ad) => {
    const k = gunKararlari(kararlar, gun)[0];
    if (k) return `<div class="okul-cevap evet"><span class="okul-etiket">${ad} · ${h(gunAdi(gun))}</span><strong>Evet, ${h(bul)} okullar tatil.</strong>${k.not ? `<p>${h(k.not)}</p>` : ''}<p class="okul-kaynak">${k.kurum ? `${h(k.kurum)} kararı · ` : ''}<a href="${h(k.link)}">${h(k.baslik)}</a></p></div>`;
    const hs = [0, 6].includes(new Date(`${gun}T12:00:00+03:00`).getDay());
    return `<div class="okul-cevap hayir"><span class="okul-etiket">${ad} · ${h(gunAdi(gun))}</span><strong>${hs ? 'Hafta sonu, okullarda eğitim yok.' : 'Açıklanmış bir tatil kararı yok; okullar açık.'}</strong>${hs ? '' : `<p>${h(ilce.ad)} için tatil kararını Mersin Valiliği (tüm il) ya da ${h(ilce.ad)} Kaymakamlığı (yalnızca ilçe) açıklar. Karar genellikle akşam saatlerinde duyurulur; bu sayfa yarım saatte bir güncellenir.</p>`}</div>`;
  };
  const yarinVar = gunKararlari(kararlar, yarin).length > 0;
  const bugunVar = gunKararlari(kararlar, bugun).length > 0;
  const gecmis = kararlar.filter((k) => k.gunler.at(-1) < bugun).slice(0, 12)
    .map((k) => `<li><a href="${h(k.link)}">${h(k.baslik)}</a><small>${k.gunler.map((g) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })).join(', ')}${k.kurum ? ` · ${h(k.kurum)}` : ''}</small></li>`).join('');
  const hv = servis?.hava?.[ilce.slug]?.gunler?.[1];
  const tarihKisa = new Date(`${yarin}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: SITE.timezone });
  const yarinMetni = yarinVar ? 'Evet, tatil kararı açıklandı.' : 'Şu an açıklanmış bir tatil kararı yok.';
  const bugunMetni = bugunVar ? 'Evet, bugün okullar tatil.' : 'Hayır, bugün için tatil kararı yok.';
  const digerleri = ILCELER.filter((i) => i.slug !== ilce.slug).map((i) => `<a href="/okullar-tatil-mi/mersin/${i.slug}/">${h(i.ad)}</a>`).join(' · ');
  return sayfa({
    baslik: `${bul} okullar tatil mi? Yarın (${tarihKisa}) ve bugün son durum`,
    aciklama: `${bul} yarın okullar tatil mi? ${yarinMetni} ${ilce.ad} kaymakamlığı ve Mersin Valiliği kararları, geçmiş tatil günleri ve hava durumu.`,
    yol: `/okullar-tatil-mi/mersin/${ilce.slug}/`,
    aktif: '/okullar-tatil-mi/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        { '@type': 'Question', name: `${bul} yarın okullar tatil mi?`, acceptedAnswer: { '@type': 'Answer', text: `${gunAdi(yarin)}: ${yarinMetni}` } },
        { '@type': 'Question', name: `${bul} bugün okullar tatil mi?`, acceptedAnswer: { '@type': 'Answer', text: `${gunAdi(bugun)}: ${bugunMetni}` } },
        { '@type': 'Question', name: `${ilce.ad} okul tatili kararını kim verir?`, acceptedAnswer: { '@type': 'Answer', text: `Tüm Mersin için Mersin Valiliği, yalnızca ${ilce.ad} için ${ilce.ad} Kaymakamlığı karar verir. Kararlar genellikle bir gün önce akşam saatlerinde duyurulur.` } },
      ],
    },
    ust: `<div class="su-an-bas"><div><h1>${h(bul)} okullar tatil mi?</h1><p style="margin-top:8px">Son kontrol: ${saat(new Date(simdi).toISOString())} · yarım saatte bir güncellenir</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana">
${kartYap(yarin, 'Yarın')}
${kartYap(bugun, 'Bugün')}
${hv ? `<p class="giris-metni">Yarın ${h(ilce.ad)} hava durumu: en yüksek ${hv.max}°, en düşük ${hv.min}°, ${h(String(hv.durum).toLocaleLowerCase('tr-TR'))}. <a href="/hava-durumu/${ilce.slug}/">${h(ilce.ad)} hava durumu →</a></p>` : ''}
<p class="giris-metni">Tüm Mersin'in durumu için <a href="/okullar-tatil-mi/">Mersin'de okullar tatil mi?</a> sayfasına, ara tatil ve yarıyıl tarihleri için <a href="/tatil-takvimi/">tatil takvimine</a> bakabilirsiniz.</p>
${gecmis ? `<div class="bolum-bas" style="margin-top:30px"><h2>${h(ilce.ad)} için geçmiş tatil kararları</h2></div><ul class="arsiv-liste">${gecmis}</ul>` : ''}
<div class="bolum-bas" style="margin-top:30px"><h2>Diğer ilçeler</h2></div><p class="giris-metni">${digerleri}</p>
</div>${yanKutular(servis)}</main>`,
  });
}
