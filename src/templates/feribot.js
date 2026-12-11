// "Taşucu Girne feribot saatleri" kalıcı sayfası: Akgünler Denizcilik sefer takvimi + yolculuk bilgileri
import { SITE } from '../config.js';
import { htmlKacis as h } from '../lib/text.js';
import { sayfa, saat } from './layout.js';
import { yanKutular } from './sayfalar.js';

export const FERIBOT_YOL = '/tasucu-girne-feribot/';
const AKGUNLER_BILET = 'https://www.akgunlerbilet.com/';
const TZ = SITE.timezone;
const gunStr = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: TZ });
const gunUzun = (g) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: TZ });
const gunKisa = (g) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: TZ });
const turAd = (s) => (s.tur === 'hizli' ? 'Hızlı deniz otobüsü' : 'Araçlı feribot');
const ayYil = (t) => new Date(t).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: TZ });

export function feribotSayfasi({ veri, servis, simdi }) {
  const bugun = gunStr(simdi);
  const anSaat = new Date(simdi).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
  const seferler = (veri?.seferler || []).filter((s) => s.tarih > bugun || (s.tarih === bugun && s.saat >= anSaat));
  const siradaki = (yon) => seferler.find((s) => s.yon === yon);
  const bugunVar = (yon) => (veri?.seferler || []).filter((s) => s.tarih === bugun && s.yon === yon);
  const gunler = [...new Set(seferler.map((s) => s.tarih))].slice(0, 21);
  const hucre = (g, yon) => seferler.filter((s) => s.tarih === g && s.yon === yon).map((s) => `<b>${s.saat}</b> <span class="feribot-tur ${s.tur}">${turAd(s)}</span>`).join('<br>') || '<span class="sessiz">sefer yok</span>';
  const tablo = gunler.length
    ? `<div class="tablo-kap"><table class="feribot-tablo"><thead><tr><th>Tarih</th><th>Taşucu → Girne</th><th>Girne → Taşucu</th></tr></thead><tbody>${gunler.map((g) => `<tr${g === bugun ? ' class="bugun"' : ''}><td>${h(gunKisa(g))}</td><td>${hucre(g, 'tasucu-girne')}</td><td>${hucre(g, 'girne-tasucu')}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="bos">Sefer takvimi şu an alınamadı. Güncel seferler için <a href="${AKGUNLER_BILET}" rel="noopener" target="_blank">Akgünler Denizcilik'in bilet sayfasına</a> bakabilirsiniz.</div>`;
  const kart = (yon, baslik) => {
    const s = siradaki(yon);
    return `<div class="okul-cevap ${s ? 'evet' : 'hayir'}"><span class="okul-etiket">${baslik}</span><strong>${s ? `${h(gunUzun(s.tarih))}, saat ${s.saat}` : 'Takvimde yakın tarihli sefer görünmüyor'}</strong>${s ? `<p>${turAd(s)} · ${h(s.gemi)}${s.tur === 'hizli' ? ' · yaklaşık 2,5 saat' : ' · yaklaşık 5–6 saat'}</p>` : ''}</div>`;
  };
  const bT = bugunVar('tasucu-girne'), bG = bugunVar('girne-tasucu');
  const bugunCevap = bT.length ? `Evet. Bugün Taşucu'dan Girne'ye ${bT.map((s) => `${s.saat} (${turAd(s).toLocaleLowerCase('tr-TR')})`).join(', ')} seferi var.` : `Akgünler takviminde bugün Taşucu'dan Girne'ye sefer görünmüyor.${siradaki('tasucu-girne') ? ` Sıradaki sefer ${gunUzun(siradaki('tasucu-girne').tarih)} saat ${siradaki('tasucu-girne').saat}.` : ''}`;
  const sss = [
    { soru: 'Bugün Taşucu\'dan Girne\'ye feribot var mı?', cevap: bugunCevap },
    { soru: 'Taşucu Girne feribotu kaç saat sürer?', cevap: 'Hızlı deniz otobüsüyle yaklaşık 2,5 saat, araçlı feribotla (Ro-Pax) yaklaşık 5–6 saat sürer. Süre deniz durumuna göre değişebilir.' },
    { soru: 'Kıbrıs\'a (KKTC) kimlikle gidilir mi?', cevap: 'Evet. Türkiye Cumhuriyeti vatandaşları yeni tip çipli kimlik kartı ya da pasaportla geçebilir. Eski tip nüfus cüzdanı geçerli değildir; çocuklar dahil her yolcunun fotoğraflı çipli kimliği veya pasaportu olmalıdır.' },
    { soru: 'Aracımla Girne\'ye geçebilir miyim?', cevap: 'Evet, araçlı geçiş feribot (Ro-Pax) seferleriyle yapılır. Türkiye\'deki trafik sigortası KKTC\'de geçerli olmadığı için limanda KKTC sigortası yaptırmanız gerekir. Ödenmemiş trafik, köprü ya da otoyol cezaları gümrük çıkışını engelleyebilir.' },
    { soru: 'Taşucu Girne feribot bileti nereden alınır?', cevap: 'Biletler Akgünler Denizcilik\'in resmî bilet sitesinden ve acentelerden alınır. Fiyat gemiye ve tarihe göre değişir; araç ücreti ayrıca ödenir.' },
  ];
  const son = veri?.guncelleme ? saat(veri.guncelleme) : null;
  return sayfa({
    baslik: `Taşucu Girne feribot saatleri (${ayYil(simdi)}) – güncel sefer takvimi`,
    aciklama: `Taşucu–Girne ve Girne–Taşucu feribot seferleri: tarih tarih kalkış saatleri, hızlı deniz otobüsü ve araçlı feribot, süre, kimlik ve araçla geçiş bilgileri.`,
    yol: FERIBOT_YOL,
    aktif: '/ulasim/',
    jsonLd: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: sss.map((x) => ({ '@type': 'Question', name: x.soru, acceptedAnswer: { '@type': 'Answer', text: x.cevap } })) },
    ust: `<div class="su-an-bas"><div><h1>Taşucu–Girne feribot saatleri</h1><p style="margin-top:8px">${son ? `Sefer takvimi son kontrol: ${son} · ` : ''}Kaynak: Akgünler Denizcilik</p></div></div>`,
    icerik: `<main class="kap govde"><div class="ana">
${kart('tasucu-girne', 'Taşucu\'dan Girne\'ye sıradaki sefer')}
${kart('girne-tasucu', 'Girne\'den Taşucu\'ya sıradaki sefer')}
<div class="bolum-bas" style="margin-top:26px"><h2>Önümüzdeki seferler</h2></div>
${tablo}
<p class="not">Saatler Akgünler Denizcilik'in yayımladığı <a href="${h(veri?.kaynak || AKGUNLER_BILET)}" rel="noopener nofollow" target="_blank">sefer takviminden</a> alınır ve birkaç saatte bir güncellenir. Seferler hava ve deniz koşulları nedeniyle iptal edilebilir ya da saat değişebilir; yola çıkmadan önce firmadan teyit edin.</p>
<div class="bolum-bas" style="margin-top:30px"><h2>Bilmeniz gerekenler</h2></div>
${sss.slice(1).map((x) => `<h3 class="sss-soru">${h(x.soru)}</h3><p class="giris-metni">${h(x.cevap)}</p>`).join('\n')}
<p class="giris-metni">Liman Silifke'nin Taşucu beldesinde. Yolculuktan önce <a href="/hava-durumu/silifke/">Silifke hava durumuna</a> bakabilir, <a href="/ulasim/">Mersin ulaşım sayfasından</a> Çukurova Havalimanı uçuşlarını görebilirsiniz.</p>
</div>${yanKutular(servis)}</main>`,
  });
}
