// Facebook sayfası ve Instagram hesabına otomatik paylaşım (Meta Graph API, resmî yol).
// Anahtar: GitHub'da META_TOKEN (Mersin Anlık işletme portföyündeki "mersinanlik-paylasim" sistem kullanıcısının süresiz jetonu).
//
// Kullanım:
//   node src/sosyal.js --kontrol   → jetonun gördüğü sayfa ve Instagram hesabını yazar (paylaşım yapmaz)
//   node src/sosyal.js --hazirla   → (site üretildikten sonra, yayından önce) sıradaki haberleri seçer, Instagram kartını dist/sosyal/ içine çizer
//   node src/sosyal.js --paylas    → (yayından sonra) seçilen haberleri Facebook'a (link) ve Instagram'a (kart) gönderir
//
// Kurallar: sadece Mersin haberleri, riskli/onaylı olmayan ve siyaset haberleri yok; gece paylaşım yok;
// günlük üst sınır ve iki paylaşım arası bekleme süresi var. Yeni hesapları korumak için başlangıç tarihleri ileri alınmış.
import fs from 'node:fs';
import path from 'node:path';
import { SITE, GUNDEM, KATEGORILER, ILCELER } from './config.js';
import { haberYolu, kapakAdresi } from './templates/parcalar.js';
import { aktifSuKesintileri, mansetleriSec } from './templates/sayfalar.js';
import { premiumHazirMi, premiumUret, premiumYolu } from './lib/gorsel-uret.js';
import { jsonYaz } from './lib/gemini.js';
import { onemPuani, bultenMi } from './lib/onem.js';
import { baslikHazirMi } from './lib/baslik.js';

const API = 'https://graph.facebook.com/v23.0';
const TOKEN = process.env.META_TOKEN;
const DURUM_DOSYASI = 'data/sosyal.json';
const KART_KLASORU = 'dist/sosyal';

export const AYAR = {
  // 23 Ara 2026: Facebook'ta günde en fazla 4 gönderi (sabah kartı + Reels + 2 haber)
  facebook: { baslangic: '2026-11-23T09:00:00+03:00', gunluk: 2, araDakika: 300 },
  // 23 Ara 2026: Instagram'da günde en fazla 3 haber ve yalnızca merak puanı 7+ olanlar
  instagram: { baslangic: '2026-11-23T09:00:00+03:00', gunluk: 3, enAzPuan: 7, araDakika: 180 },
  sessizBas: 23, // 23:00 – 08:00 arası paylaşım yok
  sessizBit: 8,
  enEskiSaat: 6, // bundan eski haber paylaşılmaz
  haricKategori: new Set(['siyaset']),
  tasarim: 'e', // tek tasarım denemesinde kullanılan varsayılan: a | b | c | d
  sabah: { bas: 8 * 60 + 30, bit: 11 * 60 }, // 'Mersin'de bugün' kartı: 08.30–11.00 arası, günde bir kez (eczane nöbeti 08.00'de değişir)
  // Kaliteli (ücretli Gemini) görsel kotası: günde en fazla 17; manşet yükseltmesi bunun en fazla 6'sı
  premium: { gunluk: 20, manset: 6, mansetIlk: 5, proGunluk: 7 },
  denenenTasarimlar: ['e'], // Instagram'da sırayla denenir; karşılaştırma için her gönderiye yazılır
};

const ILCE_AD = Object.fromEntries(ILCELER.map((i) => [i.slug, i.ad]));
const KAT = Object.fromEntries([...KATEGORILER, GUNDEM].map((k) => [k.slug, k]));

function trSaat(t = Date.now()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }).format(t));
}
function trGun(t = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(t);
}

function durumOku() {
  try {
    return JSON.parse(fs.readFileSync(DURUM_DOSYASI, 'utf8'));
  } catch {
    return { facebook: [], instagram: [], kuyruk: {} };
  }
}
function durumYaz(d) {
  for (const p of ['facebook', 'instagram']) d[p] = (d[p] || []).filter((x) => Date.now() - Date.parse(x.zaman) < 30 * 864e5);
  fs.writeFileSync(DURUM_DOSYASI, JSON.stringify(d, null, 1));
}

async function graph(yol, { method = 'GET', govde = null, token = TOKEN } = {}) {
  const url = new URL(API + yol);
  let istek = { method };
  if (method === 'GET') url.searchParams.set('access_token', token);
  else {
    const f = new URLSearchParams({ ...govde, access_token: token });
    istek = { method, body: f, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } };
  }
  const r = await fetch(url, istek);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error ? `${j.error.message} (kod ${j.error.code}${j.error.error_subcode ? '/' + j.error.error_subcode : ''})` : `HTTP ${r.status}`);
  return j;
}

async function hesaplar() {
  const sayfalar = await graph('/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}');
  const sayfa = (sayfalar.data || []).find((s) => /mersin anl[ıi]k/i.test(s.name)) || sayfalar.data?.[0];
  if (!sayfa) throw new Error('Jeton hiçbir Facebook sayfası görmüyor');
  return { sayfa, ig: sayfa.instagram_business_account || null };
}

// --- "AI içeriği" etiketi (23 Ara 2026) ---
// Meta, gerçekçi yapay zekâ görseli etiketsizse gönderiyi önerilerden çıkarıyor.
// Kapak yapay zekâ üretimi mi (kurum/stok/yer fotoğrafı ve çizim kapak sayılmaz)
function yzKapakMi(h) {
  const k = kapakAdresi(h);
  return !k.kurum && !k.kapak && /\/uretilen\//.test(k.src) && (!h.gorselKaynak || h.gorselKaynak === 'yz');
}
// Instagram kartında dikey üretilmiş görsel varsa o kullanılır, o da yapay zekâ üretimidir
const yzKartMi = (h) => fs.existsSync(path.join('public/uretilen/dikey', `${h.id}.webp`)) || yzKapakMi(h);

// Instagram konteyneri: etiketle oluşturur; Meta etiketi kabul etmezse yayın kaçmasın diye etiketsiz dener
// Meta görseli henüz çekemediyse (9004) konteyner hiç oluşmaz, yani kopya riski yoktur: 30 sn arayla 3 kez daha dener
async function konteynerAc(ig, govde) {
  for (let i = 0; ; i++) {
    try { return await graph(`/${ig.id}/media`, { method: 'POST', govde }); } catch (e) {
      if (i >= 3 || !/kod 9004/.test(e.message)) throw e;
      console.log('Instagram görseli çekemedi (9004), 30 sn sonra yeniden denenecek');
      await new Promise((r) => setTimeout(r, 30000));
    }
  }
}
async function igKonteyner(ig, govde, yz) {
  if (!yz) return konteynerAc(ig, govde);
  try { return await konteynerAc(ig, { ...govde, is_ai_generated: 'true' }); } catch (e) {
    if (!/is_ai_generated|param/i.test(e.message)) throw e;
    console.log('Instagram AI etiketi kabul edilmedi, etiketsiz deneniyor:', e.message);
    return konteynerAc(ig, govde);
  }
}

// Instagram hikâyesi: konteyner hazır olunca bir kez yayınlanır (dene: yayınlamadan yalnızca hazırlanır)
async function igHikaye(ig, url, { dene = false } = {}) {
  const kap = await konteynerAc(ig, { media_type: 'STORIES', image_url: url });
  let durum = '';
  for (let i = 0; i < 15 && durum !== 'FINISHED'; i++) {
    durum = (await graph(`/${kap.id}?fields=status_code`)).status_code;
    if (durum === 'ERROR') throw new Error('Instagram hikâye görselini işleyemedi');
    if (durum !== 'FINISHED') await new Promise((r) => setTimeout(r, 3000));
  }
  if (dene) return durum;
  return (await graph(`/${ig.id}/media_publish`, { method: 'POST', govde: { creation_id: kap.id } })).id;
}

// Facebook: etiket yayından sonra gönderiye eklenir (v27); hata olursa gönderi etkilenmez, yalnızca kayda yazılır
async function fbEtiketle(sayfa, gonderi) {
  try {
    const r = await fetch(`https://graph.facebook.com/v27.0/${gonderi}`, { method: 'POST', body: new URLSearchParams({ is_ai_generated: 'true', access_token: sayfa.access_token }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
    console.log('Facebook AI etiketi eklendi:', gonderi);
    return true;
  } catch (e) { console.log('Facebook AI etiketi eklenemedi:', e.message); return false; }
}

function haberler() {
  const veri = JSON.parse(fs.readFileSync('data/haberler.json', 'utf8'));
  return veri.hikayeler || [];
}

function uygun(h) {
  if (h.durum !== 'yayinda' || h.genel) return false;
  if ((h.riskNedenleri || []).length && !h.onaylandi) return false;
  if (AYAR.haricKategori.has(h.kategori)) return false;
  if (!h.baslik || h.baslik.length < 20 || !baslikHazirMi(h)) return false; // yarım/sorunlu başlık paylaşılmaz
  if (baskaIlHaberi(h)) return false;
  const yas = Date.now() - Date.parse(h.ilkGorulme);
  return yas >= 0 && yas < AYAR.enEskiSaat * 36e5;
}

// Önem: konu ağırlığı + kaynak sayısı (bkz. lib/onem.js) + tazelik
function puan(h) {
  const yasSaat = (Date.now() - Date.parse(h.ilkGorulme)) / 36e5;
  return onemPuani(h) - yasSaat;
}

// Başka bir ilin haberi (ör. "Ankara'da yarın okullar tatil mi") Mersin hesabında paylaşılmaz
const ILLER = JSON.parse(fs.readFileSync(new URL('./iller.json', import.meta.url), 'utf8'));
const IL_ADLARI = (Array.isArray(ILLER) ? ILLER : Object.values(ILLER)).map((i) => (typeof i === 'string' ? i : i.ad || i.il || '')).filter((a) => a && a !== 'Mersin');
function baskaIlHaberi(h) {
  if (/mersin|içel/i.test(h.baslik) || (h.ilceler || []).length) return false;
  return IL_ADLARI.some((ad) => new RegExp(`(^|[\\s"'“])${ad}(['’]|\\s|$)`, 'u').test(h.baslik));
}

function siraGeldi(platform, d, simdi = Date.now()) {
  const a = AYAR[platform];
  if (simdi < Date.parse(a.baslangic)) return `başlangıç tarihi bekleniyor (${a.baslangic.slice(0, 10)})`;
  const saat = trSaat(simdi);
  if (saat >= AYAR.sessizBas || saat < AYAR.sessizBit) return 'gece saatleri';
  const gecmis = d[platform] || [];
  const bugun = gecmis.filter((x) => trGun(Date.parse(x.zaman)) === trGun(simdi)).length;
  const sinir = a.gunluk;
  if (bugun >= sinir) return `günlük sınır doldu (${bugun})`;
  const son = gecmis.at(-1);
  if (son && simdi - Date.parse(son.zaman) < a.araDakika * 6e4) return 'iki paylaşım arası bekleme';
  // Son denemede hata alındıysa bekle: hata verse de gönderi bazen yayına giriyor, hemen tekrar denemek kopya üretir
  const hata = d.hata?.[platform];
  if (hata && simdi - Date.parse(hata.zaman) < (/limit|2207051|kod 4\b/i.test(hata.mesaj) ? 6 : 2) * 36e5) return 'hata sonrası bekleme';
  return null;
}

const LISTE_ICERIK = /kesinti|nöbetçi eczane|altın fiyat|akaryakıt fiyat|benzin|motorin|hava durumu|namaz vakit|döviz|dolar kuru/i;

// Aynı olayı anlatan iki ayrı haber (farklı siteler, farklı başlık) iki kez paylaşılmasın
const kelimeler = (h) => new Set(`${h.baslik} ${h.ozet || ''}`.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));
export function benzerMi(a, b) {
  const x = kelimeler(a), y = kelimeler(b);
  let ortak = 0;
  for (const w of x) if (y.has(w)) ortak++;
  return ortak / Math.max(1, Math.min(x.size, y.size)) >= 0.5;
}

function aday(platform, d, haric = new Set()) {
  const paylasilan = new Set((d[platform] || []).map((x) => x.id));
  const tum = haberler();
  const sonPaylasilan = (d[platform] || []).filter((x) => Date.now() - Date.parse(x.zaman) < 24 * 36e5).map((x) => tum.find((h) => h.id === x.id)).filter(Boolean);
  // Instagram'da sadece gerçek haber: kesinti, eczane, fiyat gibi liste içerikleri sabah kartında zaten var
  // Hava uyarısı (ör. "yarın kuvvetli yağmur") en fazla 2 günde bir; her gün aynı kart sıkıyor
  const sonHava = (d[platform] || []).some((x) => Date.now() - Date.parse(x.zaman) < 48 * 36e5 && /yağmur|yağış|fırtına|kar yağ|don |sağanak|hava/i.test(tum.find((h) => h.id === x.id)?.baslik || x.baslik || ''));
  const liste = tum.filter((h) => uygun(h) && icerikVar(h) && !paylasilan.has(h.id) && !(sonHava && h.kategori === 'hava') && !haric.has(h.id) && !sonPaylasilan.some((p) => benzerMi(h, p))
    && !(platform === 'instagram' && LISTE_ICERIK.test(h.baslik)));
  const skor = igSkorOku();
  const igPuan = (h) => puan(h) + ((skor[h.id]?.s ?? 6) - 6) * 3;
  if (platform === 'instagram') {
    // Instagram'da görsel şart; belediye bülteni paylaşılmaz (az ama gerçek haber, bülten yığınından iyidir).
    // Yapay zekânın "durdurup okutur mu" puanı enAzPuan altındaysa ya da puan yoksa paylaşılmaz (23 Ara 2026)
    // Suç, ölüm, kaza haberleri Instagram'da ikinci planda: yalnızca yapay zekâ "çok büyük olay" dediyse (16 Ara 2026)
    return igListe(liste).filter((h) => (skor[h.id]?.s ?? 0) >= AYAR.instagram.enAzPuan && (!karanlikMi(h) || skor[h.id]?.buyuk === true)).sort((a, b) => igPuan(b) - igPuan(a))[0] || null;
  }
  // Facebook'ta günde 2 haber: önce merak puanı yüksek, liste/bülten olmayan haberler; yoksa en önemli haber
  const iyi = liste.filter((h) => (skor[h.id]?.s ?? 0) >= 6 && !LISTE_ICERIK.test(h.baslik) && !bultenMi(h));
  return (iyi.length ? iyi.sort((a, b) => igPuan(b) - igPuan(a)) : liste.sort((a, b) => puan(b) - puan(a)))[0] || null;
}

// Suç, ölüm, kaza, şiddet haberi mi? (Instagram'da ancak çok büyük olaysa paylaşılır)
const KARANLIK = /öldü|ölü |ölüm|ölen|hayatını kaybet|can verdi|cansız|ceset|cinayet|öldürül|intihar|bıçak|silahlı|kurşun|vuruldu|yaralan|kaza|çarpış|devril|yangın|alev|boğul|gözaltı|tutuklan|operasyon|uyuşturucu|kokain|esrar|suç örgüt|şüpheli|gasp|hırsız|dolandırıc|kavga|darp|tecavüz|istismar|taciz|cenaze|feci|kahreden|acı haber|vefat/i;
export const karanlikMi = (h) => ['asayis', 'kaza'].includes(h.kategori) || KARANLIK.test(`${h.baslik} ${h.ozet || ''}`);

// Sadece başlığı olan, özeti/metni yazılmamış haber paylaşılmaz (ne olduğu anlatılamıyor)
const icerikVar = (h) => String(h.ozet || '').trim().length >= 60;
const igListe = (liste) => liste.filter((h) => !bultenMi(h)).filter((h) => { const k = kapakAdresi(h); return k?.src && !k.cizim; });

// Instagram adaylarına yapay zekâ "merak/dikkat" puanı (1–10). Sonuçlar data/ig-skor.json'da saklanır,
// aynı haber tekrar puanlanmaz. Yapay zekâ çalışmazsa puansız haberler eskisi gibi seçilir.
const IG_SKOR = 'data/ig-skor.json';
function igSkorOku() { try { return JSON.parse(fs.readFileSync(IG_SKOR, 'utf8')); } catch { return {}; } }
async function igPuanla(d) {
  const skor = igSkorOku();
  for (const [id, v] of Object.entries(skor)) if (Date.now() - Date.parse(v.z) > 3 * 864e5) delete skor[id];
  const paylasilan = new Set((d.instagram || []).map((x) => x.id));
  const liste = igListe(haberler().filter((h) => uygun(h) && icerikVar(h) && !paylasilan.has(h.id) && !LISTE_ICERIK.test(h.baslik)))
    .filter((h) => !skor[h.id]).sort((a, b) => puan(b) - puan(a)).slice(0, 12);
  if (!liste.length) return;
  const talimat = `Sen Mersin'de yerel bir haber hesabının (Instagram, takipçiler Mersinliler) sosyal medya editörüsün.
Her haber için 1-10 arası "s" puanı ver: Instagram'da akışı kaydıran bir Mersinli bu haberde DURUP okur mu, merak eder mi, birine gönderir mi?
Yüksek puan (8-10): şaşırtıcı, merak uyandıran, güzel/olumlu, insanların günlük hayatını doğrudan etkileyen (fiyat, ulaşım, okul), ilginç olay, "bunu duydun mu?" dedirten, rekor/ilk/en.
Suç, ölüm, kaza, yangın, şiddet, operasyon, gözaltı haberleri en fazla 4 puan alır; hesap bunları paylaşmak istemiyor.
Ayrıca "buyuk" alanı: yalnızca Mersin'i derinden sarsan, herkesin konuştuğu ÇOK BÜYÜK bir olaysa true (ör. büyük deprem, çok sayıda ölümlü felaket, yerleşimi tehdit eden büyük orman yangını, şehri durduran olay). Sıradan kaza, operasyon, tek kişilik ölüm, asayiş haberi her zaman false.
Orta (5-7): sıradan ama Mersinliyi ilgilendiren olay.
Düşük (1-4): kurum açıklaması, tören, ziyaret, toplantı, proje tanıtımı, kuru istatistik, Mersin dışı, kimsenin paylaşmayacağı haber.
Yalnızca JSON dizisi döndür: [{"i": sıra numarası, "s": puan, "buyuk": true|false}]`;
  const icerik = liste.map((h, i) => `${i}. ${h.baslik}${h.ozet ? ' — ' + String(h.ozet).slice(0, 160) : ''}`).join('\n');
  try {
    const cevap = await jsonYaz(talimat, icerik, { sicaklik: 0.2 });
    for (const { i, s, buyuk } of Array.isArray(cevap) ? cevap : []) if (liste[i] && Number.isFinite(+s)) skor[liste[i].id] = { s: karanlikMi(liste[i]) && buyuk !== true ? Math.min(+s, 4) : +s, ...(buyuk === true ? { buyuk: true } : {}), z: new Date().toISOString(), b: liste[i].baslik.slice(0, 80) };
    fs.writeFileSync(IG_SKOR, JSON.stringify(skor, null, 1));
    console.log('Instagram merak puanları:', liste.map((h) => `${skor[h.id]?.s ?? '?'} ${h.baslik.slice(0, 50)}`).join(' | '));
  } catch (e) {
    console.log('Instagram merak puanı alınamadı:', e.message.slice(0, 120));
  }
}

function etiketler(h) {
  const e = ['#Mersin', '#MersinHaber'];
  for (const i of (h.ilceler || []).slice(0, 2)) if (ILCE_AD[i]) e.push('#' + ILCE_AD[i].replace(/\s/g, ''));
  return e.join(' ');
}

function kisalt(s, n) {
  if (!s || s.length <= n) return s || '';
  const k = s.slice(0, n);
  const nokta = k.lastIndexOf('. ');
  return (nokta > n * 0.5 ? k.slice(0, nokta + 1) : k.replace(/\s+\S*$/, '') + '…');
}

// Paylaşım gövdesi: AI'nin yazdığı haber metninin ilk paragrafları (yoksa özet); cümle sonunda kesilir
function govde(h, n) {
  const metin = String(h.metin || '').trim();
  if (metin.length > (h.ozet || '').length + 80) {
    const paragraflar = metin.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let out = '';
    for (const p of paragraflar) {
      if ((out + '\n\n' + p).length > n) break;
      out = out ? `${out}\n\n${p}` : p;
    }
    return out || kisalt(paragraflar[0], n);
  }
  // Kısa haber (tam yazı yok): ayrıntılı açıklama paragrafı, yoksa özet
  if (String(h.detay || '').length > 40) return kisalt(`${h.ozet ? `${h.ozet}\n\n` : ''}${h.detay}`, n);
  return kisalt(h.ozet, n);
}
const temizBaslik = (b) => String(b || '').replace(/(\s+#[\p{L}\p{N}_]+)+\s*$/u, '').trim();

export function facebookMetni(h) {
  return `${temizBaslik(h.baslik)}\n\n${govde(h, 700)}\n\n${etiketler(h)}`;
}
export function instagramMetni(h) {
  return `${temizBaslik(h.baslik)}\n\n${govde(h, 1100)}\n\n📲 Haberin tamamı ve Mersin'deki son gelişmeler için profildeki bağlantıya dokunun: mersinanlik.com\n\n${etiketler(h)} #SonDakika #MersinAnlık`;
}

// ---------- Instagram kartı (1080x1350) ----------
const W = 1080;
const H = 1350;
const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Poppins'in gerçek harf genişlikleri (font dosyasından çıkarıldı). Tahmini ölçü "m" gibi
// geniş harflerde yanılıp başlığı kartın dışına taşırıyordu (25 Aralık 2026).
const HARF = JSON.parse(fs.readFileSync(new URL('./lib/poppins-genislik.json', import.meta.url), 'utf8'));
export function genislik(metin, boyut, agirlik = 700) {
  const tablo = HARF[agirlik] || HARF[700];
  let w = 0;
  for (const c of String(metin)) w += tablo[c] ?? 1; // bilinmeyen karakter: geniş say, taşmasın
  return w * boyut;
}

export function satirlara(metin, boyut, enFazla, agirlik = 700) {
  const kelimeler = String(metin).trim().split(/\s+/);
  const satirlar = [];
  let s = '';
  for (const k of kelimeler) {
    const dene = s ? s + ' ' + k : k;
    if (genislik(dene, boyut, agirlik) > enFazla && s) {
      satirlar.push(s);
      s = k;
    } else s = dene;
  }
  if (s) satirlar.push(s);
  return satirlar;
}

export async function kartCiz(h, cikti, tasarim = AYAR.tasarim) {
  h = { ...h, baslik: temizBaslik(h.baslik) };
  const sharp = (await import('sharp')).default;
  const { Resvg } = await import('@resvg/resvg-js');
  const kapak = kapakAdresi(h);
  const dikey = path.join('public/uretilen/dikey', `${h.id}.webp`);
  const yerel = fs.existsSync(dikey) ? dikey : path.join('public', kapak.src);
  const foto = await sharp(yerel).resize(W, 820, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90 }).toBuffer();
  const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
  const kat = KAT[h.kategori] || GUNDEM;
  const ilce = (h.ilceler || []).map((i) => ILCE_AD[i]).filter(Boolean)[0] || 'Mersin';

  let boyut = 64;
  let satir = satirlara(h.baslik, boyut, W - 128);
  while (satir.length > 4 && boyut > 44) {
    boyut -= 4;
    satir = satirlara(h.baslik, boyut, W - 128);
  }
  if (satir.length > 5) satir = [...satir.slice(0, 4), satir.slice(4).join(' ')].slice(0, 5);
  const satirYuk = Math.round(boyut * 1.2);
  const sonSatir = 890; // başlığın son satırı lacivert alanda biter
  const ilkSatir = sonSatir - (satir.length - 1) * satirYuk;
  const yapayZeka = yzKapakMi(h);
  const tarih = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(Date.parse(h.ilkGorulme));
  const katAd = kat.ad.toLocaleUpperCase('tr-TR');
  const ozetSatir = ozetSatirlari(h.ozet, 31, W - 150, 3);
  const ozetBas = sonSatir + 150;
  const gorselBit = 820;

  const ortak = { h, kat, katAd, ilce, tarih, yapayZeka, logo, yerel, sharp };
  const svg = tasarim !== 'a' ? await alternatifSvg(tasarim, ortak) : `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#0A1530" stop-opacity="0"/>
<stop offset="0.45" stop-color="#0A1530" stop-opacity="0.55"/>
<stop offset="0.8" stop-color="#0A1530" stop-opacity="0.92"/>
<stop offset="1" stop-color="#0A1530" stop-opacity="1"/>
</linearGradient>
<linearGradient id="ust" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#0A1530" stop-opacity="0.7"/>
<stop offset="1" stop-color="#0A1530" stop-opacity="0"/>
</linearGradient>
<filter id="golge" x="-5%" y="-30%" width="110%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="#0A1530"/>
<image href="data:image/jpeg;base64,${foto.toString('base64')}" x="0" y="0" width="${W}" height="${gorselBit}" preserveAspectRatio="xMidYMid slice"/>
<rect x="0" y="0" width="${W}" height="210" fill="url(#ust)"/>
<rect x="0" y="${ilkSatir - 260}" width="${W}" height="${gorselBit - ilkSatir + 261}" fill="url(#g)"/>
<image href="data:image/png;base64,${logo}" x="${W - 56 - 195}" y="40" width="195" height="130"/>
${yapayZeka ? `<text x="64" y="72" font-family="Poppins" font-weight="500" font-size="22" fill="#FFFFFF" fill-opacity="0.75">Temsili görsel</text>` : ''}
<rect x="64" y="${ilkSatir - boyut - 62}" rx="10" ry="10" width="${Math.round(genislik(katAd, 25) + 40)}" height="46" fill="${kat.renk}"/>
<text x="84" y="${ilkSatir - boyut - 30}" font-family="Poppins" font-weight="700" font-size="25" fill="#fff" letter-spacing="1">${kacis(katAd)}</text>
<g filter="url(#golge)" opacity="0.8">${satir.map((s, i) => `<text x="64" y="${ilkSatir + i * satirYuk + 3}" font-family="Poppins" font-weight="700" font-size="${boyut}" fill="#000">${kacis(s)}</text>`).join('')}</g>
${satir.map((s, i) => `<text x="64" y="${ilkSatir + i * satirYuk}" font-family="Poppins" font-weight="700" font-size="${boyut}" fill="#fff">${kacis(s)}</text>`).join('\n')}
<rect x="64" y="${sonSatir + 40}" width="88" height="6" rx="3" fill="#22D3EE"/>
<text x="172" y="${sonSatir + 50}" font-family="Poppins" font-weight="500" font-size="27" fill="#8FA3C8">${kacis(ilce)} · ${kacis(tarih)}</text>
${ozetSatir.map((s, i) => `<text x="64" y="${ozetBas + i * 46}" font-family="Poppins" font-weight="500" font-size="31" fill="#D5DEEE">${kacis(s)}</text>`).join('\n')}
<rect x="0" y="${H - 116}" width="${W}" height="116" fill="#0E1D40"/>
<rect x="0" y="${H - 116}" width="${W}" height="3" fill="#22D3EE" fill-opacity="0.6"/>
<text x="64" y="${H - 46}" font-family="Poppins" font-weight="700" font-size="36" fill="#22D3EE">mersinanlik.com</text>
<text x="${W - 64}" y="${H - 48}" text-anchor="end" font-family="Poppins" font-weight="500" font-size="25" fill="#B6C4E0">Haberin tamamı profildeki bağlantıda</text>
</svg>`;
  const png = new Resvg(svg, {
    font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf'], loadSystemFonts: true, defaultFontFamily: 'Poppins' },
    fitTo: { mode: 'width', value: W },
  })
    .render()
    .asPng();
  await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toFile(cikti);
  return cikti;
}


// Özeti en fazla n satıra böler; sığmazsa son satırı "…" ile kapatır
function ozetSatirlari(metin, boyut, genis, n) {
  if (!String(metin || '').trim()) return [];
  // "Op. Dr.", "Prof." gibi kısaltmaların noktası cümle sonu değildir
  const ilkCumle = (metin || '').split(/(?<!(?:^|[\s(])(?:Op|Dr|Prof|Doç|Uzm|Av|Öğr|Gör|Üyesi|Yrd|Dt|Ecz|Müh|Sn|St|No|Mah|Cad|Sok|Sk|Blv|Alb|Yzb|Gen|vb|vs|[A-ZÇĞİÖŞÜ])\.)(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ"“])/)[0];
  const tum = satirlara(ilkCumle, boyut, genis, 500);
  if (tum.length <= n) return tum;
  const kes = tum.slice(0, n);
  let son = kes[n - 1];
  while (genislik(son + '…', boyut, 500) > genis && son.includes(' ')) son = son.replace(/\s+\S*$/, '');
  kes[n - 1] = son.replace(/[,;:]$/, '') + '…';
  return kes;
}

// ---------- Alternatif kart tasarımları ----------
export function baslikYerlestir(metin, enBuyuk, enKucuk, genis, enFazlaSatir) {
  let boyut = enBuyuk;
  let satir = satirlara(metin, boyut, genis);
  const sigmiyor = () => satir.length > enFazlaSatir || satir.some((x) => genislik(x, boyut) > genis);
  // Önce enKucuk'e kadar küçült; yine sığmazsa satırları birleştirip taşırmak yerine biraz daha küçült
  while (sigmiyor() && boyut > Math.min(enKucuk, 24)) {
    boyut -= boyut > enKucuk ? 4 : 2;
    satir = satirlara(metin, boyut, genis);
  }
  return { boyut, satir, yuk: Math.round(boyut * 1.18) };
}
const yazi = (x, y, s, boyut, renk, agirlik = 700, ek = '') => `<text x="${x}" y="${y}" font-family="Poppins" font-weight="${agirlik}" font-size="${boyut}" fill="${renk}" ${ek}>${kacis(s)}</text>`;

async function alternatifSvg(tasarim, { h, kat, katAd, ilce, tarih, yapayZeka, logo, yerel, sharp }) {
  const fotoAl = async (w, hh) => (await sharp(yerel).resize(w, hh, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90 }).toBuffer()).toString('base64');
  const bas = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  const temsili = (x, y, renk = '#FFFFFF', anchor = 'start') => (yapayZeka ? yazi(x, y, 'Temsili görsel', 21, renk, 500, `fill-opacity="0.75" text-anchor="${anchor}"`) : '');

  if (tasarim === 'b') {
    // Tam ekran fotoğraf, altta güçlü karartma, "son dakika" tarzı bant
    const foto = await fotoAl(W, H);
    const ilceU = ilce.toLocaleUpperCase('tr-TR');
    const { boyut, satir, yuk } = baslikYerlestir(h.baslik, 70, 48, W - 128, 4);
    const son = H - 190;
    const ilk = son - (satir.length - 1) * yuk;
    return `${bas}
<defs><linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050B1C" stop-opacity="0"/><stop offset="0.5" stop-color="#050B1C" stop-opacity="0.75"/><stop offset="1" stop-color="#050B1C" stop-opacity="0.97"/></linearGradient>
<linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050B1C" stop-opacity="0.65"/><stop offset="1" stop-color="#050B1C" stop-opacity="0"/></linearGradient>
<filter id="gl"><feGaussianBlur stdDeviation="5"/></filter></defs>
<image href="data:image/jpeg;base64,${foto}" x="0" y="0" width="${W}" height="${H}"/>
<rect width="${W}" height="220" fill="url(#u)"/>
<rect y="${ilk - 330}" width="${W}" height="${H - ilk + 330}" fill="url(#k)"/>
<image href="data:image/png;base64,${logo}" x="48" y="40" width="180" height="120"/>
${temsili(W - 52, 74, '#FFFFFF', 'end')}
<rect x="64" y="${ilk - boyut - 70}" width="${Math.round(genislik(ilceU, 24) + 36)}" height="46" fill="#E5484D"/>
${yazi(82, ilk - boyut - 38, ilceU, 24, '#fff', 700, 'letter-spacing="1.5"')}
<rect x="${Math.round(64 + genislik(ilceU, 24) + 36)}" y="${ilk - boyut - 70}" width="${Math.round(genislik(katAd, 24) + 36)}" height="46" fill="#ffffff"/>
${yazi(Math.round(64 + genislik(ilceU, 24) + 54), ilk - boyut - 38, katAd, 24, kat.renk, 700, 'letter-spacing="1"')}
<g filter="url(#gl)" opacity="0.7">${satir.map((s, i) => yazi(64, ilk + i * yuk + 3, s, boyut, '#000')).join('')}</g>
${satir.map((s, i) => yazi(64, ilk + i * yuk, s, boyut, '#fff')).join('\n')}
<rect x="64" y="${H - 132}" width="${W - 128}" height="2" fill="#FFFFFF" fill-opacity="0.25"/>
${yazi(64, H - 74, `${ilce} · ${tarih}`, 28, '#C9D4EA', 500)}
${yazi(W - 64, H - 74, 'mersinanlik.com', 30, '#22D3EE', 700, 'text-anchor="end"')}
</svg>`;
  }

  if (tasarim === 'e') {
    // Tam ekran fotoğraf, solda dikey beyaz şerit (marka + ilçe), altta lacivert-mor geçiş,
    // kalın başlık + okunur özet, sağ altta "haberin tamamı" yönlendirmesi
    const foto = await fotoAl(W, H);
    const sol = 128;
    const genis = W - sol - 60;
    const { boyut, satir, yuk } = baslikYerlestir(h.baslik, 58, 42, genis, 4);
    const ozet = ozetSatirlari(h.ozet, 33, genis, 4);
    const ozetYuk = 46;
    const altSinir = H - 122; // tarih/yönlendirme satırı H-56'da; arada en az ~60 px boşluk
    const ozetBas = altSinir - (ozet.length - 1) * ozetYuk;
    const baslikSon = ozet.length ? ozetBas - 70 : altSinir - 14;
    const baslikIlk = baslikSon - (satir.length - 1) * yuk;
    const kickerY = baslikIlk - boyut + 10; // geçişin başladığı yer (ilçe ve kategori zaten soldaki şeritte)
    const serit = (t) => `<text transform="translate(78 ${H - 60}) rotate(-90)" font-family="Poppins" font-weight="700" font-size="21" fill="#0A1530" letter-spacing="2">${kacis(t)}</text>`;
    const ilceSerit = `<text transform="translate(78 ${H - 60 - genislik('MERSİN ANLIK', 21) - 2 * 13 - 70}) rotate(-90)" font-family="Poppins" font-weight="700" font-size="21" fill="#0EA5C6" letter-spacing="2">${kacis(ilce.toLocaleUpperCase('tr-TR'))}</text>`;
    return `${bas}
<defs>
<linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#06203A" stop-opacity="0"/><stop offset="0.3" stop-color="#0A2A4A" stop-opacity="0.78"/><stop offset="0.65" stop-color="#0B3354" stop-opacity="0.95"/><stop offset="1" stop-color="#0C3A5C" stop-opacity="0.99"/></linearGradient>
<radialGradient id="isik" cx="0.92" cy="0.95" r="0.75"><stop offset="0" stop-color="#6FE3F0" stop-opacity="0.55"/><stop offset="0.45" stop-color="#2FA9C8" stop-opacity="0.22"/><stop offset="1" stop-color="#2FA9C8" stop-opacity="0"/></radialGradient>
<linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1530" stop-opacity="0.55"/><stop offset="1" stop-color="#0A1530" stop-opacity="0"/></linearGradient>
<filter id="gl"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<image href="data:image/jpeg;base64,${foto}" x="0" y="0" width="${W}" height="${H}"/>
<rect width="${W}" height="200" fill="url(#u)"/>
<rect y="${kickerY - 360}" width="${W}" height="${H - kickerY + 360}" fill="url(#k)"/>
<rect y="${kickerY - 200}" width="${W}" height="${H - kickerY + 200}" fill="url(#isik)"/>
<rect x="36" y="40" width="60" height="${H - 80}" rx="30" fill="#FFFFFF" fill-opacity="0.96"/>
<circle cx="66" cy="78" r="18" fill="#22D3EE"/>
<rect x="64" y="112" width="4" height="70" rx="2" fill="#0A1530" fill-opacity="0.25"/>
${ilceSerit}
<circle cx="70" cy="${H - 60 - genislik('MERSİN ANLIK', 21) - 2 * 13 - 40}" r="5" fill="#0A1530" fill-opacity="0.35"/>
${serit('MERSİN ANLIK')}
<image href="data:image/png;base64,${logo}" x="${W - 52 - 180}" y="36" width="180" height="120"/>
${yapayZeka ? yazi(sol, 76, 'Temsili görsel', 21, '#FFFFFF', 500, 'fill-opacity="0.8"') : ''}
<g filter="url(#gl)" opacity="0.6">${satir.map((t, i) => yazi(sol, baslikIlk + i * yuk + 3, t, boyut, '#000')).join('')}</g>
${satir.map((t, i) => yazi(sol, baslikIlk + i * yuk, t, boyut, '#FFFFFF')).join('\n')}
${ozet.map((t, i) => yazi(sol, ozetBas + i * ozetYuk, t, 33, '#E3E9F6', 500)).join('\n')}
${yazi(W - 100, H - 56, 'HABERİN TAMAMI  mersinanlik.com', 21, '#FFFFFF', 700, 'text-anchor="end" letter-spacing="1" fill-opacity="0.85"')}
<path d="M${W - 88} ${H - 63.5}h26m-9 -8l9 8l-9 8" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
${yazi(sol, H - 56, tarih, 21, '#AEBBD9', 500)}
</svg>`;
  }

  if (tasarim === 'c') {
    // Lacivert zemin, yuvarlak köşeli çerçeveli fotoğraf, editoryal düzen
    const fw = W - 96;
    const { boyut, satir, yuk } = baslikYerlestir(h.baslik, 60, 44, W - 170, 4);
    // Başlık ve 2 satır özet her zaman sığsın: fotoğraf yüksekliği başlığa göre ayarlanır
    const fh = Math.min(640, H - 168 - 56 - boyut - (satir.length - 1) * yuk - 64 - 84 - 140);
    const foto = await fotoAl(fw, fh);
    const ilk = 168 + fh + 56 + boyut;
    const ozet = ozetSatirlari(h.ozet, 29, W - 150, 2);
    const ozetY = ilk + (satir.length - 1) * yuk + 64;
    return `${bas}
<defs><clipPath id="c"><rect x="48" y="168" width="${fw}" height="${fh}" rx="28" ry="28"/></clipPath>
<radialGradient id="p" cx="0.85" cy="0.05" r="0.9"><stop offset="0" stop-color="#173B7A"/><stop offset="1" stop-color="#0A1530"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#p)"/>
<image href="data:image/png;base64,${logo}" x="44" y="28" width="168" height="112"/>
<rect x="${W - 48 - Math.round(genislik(katAd, 24) + 40)}" y="62" rx="23" ry="23" width="${Math.round(genislik(katAd, 24) + 40)}" height="46" fill="${kat.renk}"/>
${yazi(W - 48 - Math.round(genislik(katAd, 24) + 40) / 2, 94, katAd, 24, '#fff', 700, 'text-anchor="middle" letter-spacing="1"')}
<image href="data:image/jpeg;base64,${foto}" x="48" y="168" width="${fw}" height="${fh}" clip-path="url(#c)"/>
<rect x="48" y="168" width="${fw}" height="${fh}" rx="28" ry="28" fill="none" stroke="#22D3EE" stroke-opacity="0.35" stroke-width="2"/>
${temsili(76, 168 + fh - 28)}
${satir.map((s, i) => yazi(64, ilk + i * yuk, s, boyut, '#fff')).join('\n')}
${ozet.map((s, i) => yazi(64, ozetY + i * 42, s, 29, '#AFC0E0', 500)).join('\n')}
<rect x="64" y="${H - 104}" width="56" height="6" rx="3" fill="#22D3EE"/>
${yazi(136, H - 94, `${ilce} · ${tarih}`, 26, '#8FA3C8', 500)}
${yazi(W - 64, H - 92, 'mersinanlik.com', 30, '#22D3EE', 700, 'text-anchor="end"')}
</svg>`;
  }

  // d: açık renkli gazete manşeti tarzı (akışta koyu kartlar arasında öne çıkar)
  const fh = 720;
  const foto = await fotoAl(W, fh);
  const { boyut, satir, yuk } = baslikYerlestir(h.baslik, 62, 44, W - 190, 4);
  const ilk = fh + 70 + boyut;
  const ozet = ozetSatirlari(h.ozet, 29, W - 160, 2);
  const ozetY = ilk + (satir.length - 1) * yuk + 62;
  return `${bas}
<rect width="${W}" height="${H}" fill="#F7F9FC"/>
<image href="data:image/jpeg;base64,${foto}" x="0" y="0" width="${W}" height="${fh}"/>
${temsili(W - 40, fh - 26, '#FFFFFF', 'end')}
<rect x="64" y="${fh - 30}" rx="8" ry="8" width="${Math.round(genislik(katAd, 25) + 44)}" height="60" fill="${kat.renk}"/>
${yazi(86, fh + 10, katAd, 25, '#fff', 700, 'letter-spacing="1"')}
<rect x="64" y="${ilk - boyut + 6}" width="8" height="${(satir.length - 1) * yuk + boyut}" rx="4" fill="${kat.renk}"/>
${satir.map((s, i) => yazi(92, ilk + i * yuk, s, boyut, '#0A1530')).join('\n')}
${ozet.map((s, i) => yazi(64, ozetY + i * 42, s, 29, '#4A5874', 500)).join('\n')}
<rect y="${H - 128}" width="${W}" height="128" fill="#0A1530"/>
<image href="data:image/png;base64,${logo}" x="40" y="${H - 120}" width="168" height="112"/>
${yazi(W - 64, H - 74, 'mersinanlik.com', 32, '#22D3EE', 700, 'text-anchor="end"')}
${yazi(W - 64, H - 36, `${ilce} · ${tarih}`, 24, '#8FA3C8', 500, 'text-anchor="end"')}
</svg>`;
}


// ---------- Sabah kartı: "Mersin'de bugün" ----------
function trDakika(t = Date.now()) {
  const [s, d] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false }).format(t).split(':').map(Number);
  return s * 60 + d;
}
const tl = (n, k = 0) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k });

export function sabahVerisi(simdi = Date.now()) {
  const servis = JSON.parse(fs.readFileSync('data/servisler.json', 'utf8'));
  const bugun = trGun(simdi);
  const [y, a, g] = bugun.split('-');
  const eczBugun = (servis.eczane?.liste || []).filter((e) => String(e.saat || '').startsWith(`${g}.${a}.${y}`));
  const eczIlce = new Set(eczBugun.map((e) => e.ilce));
  const hv = servis.hava?.yenisehir || servis.hava?.akdeniz;
  const gunler = (hv?.gunler || []).filter((x) => x.tarih >= bugun);
  const hg = gunler.find((x) => x.tarih === bugun);
  const nm = (servis.namaz?.bolgeler?.['9737'] || []).find((x) => x.tarih === bugun);
  const su = aktifSuKesintileri(servis, simdi);
  const suYer = [...new Set(su.flatMap((k) => k.ilceler.map((i) => i.ad)))];
  const pk = servis.piyasa?.kalemler || {};
  const yakit = servis.akaryakit?.ilceler?.merkez || servis.akaryakit?.ilceler?.yenisehir || null;
  const lpg = servis.akaryakit?.ilceler?.yenisehir?.lpg || servis.akaryakit?.ilceler?.akdeniz?.lpg;
  // İş ilanları: açık ilan, kişilik alım ve son 24 saatte eklenen
  let is = null;
  try {
    const iv = JSON.parse(fs.readFileSync('data/is-ilanlari.json', 'utf8'));
    const acik = Object.values(iv.ilanlar || {}).filter((i) => !i.sonBasvuru || i.sonBasvuru >= bugun);
    if (acik.length) is = { acik: acik.length, kisi: acik.reduce((t, i) => t + (Number(i.acik) || 1), 0), yeni: acik.filter((i) => simdi - Date.parse(i.ilkGorulme) < 864e5).length };
  } catch {}
  const gunAd = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'long' }).format(simdi);
  const kisaGunAdi = (t) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'short' }).format(Date.parse(`${t}T12:00:00+03:00`));
  // Bugün öne çıkanlar: etkinlik, Mersin takımlarının maçı, depremler, günün en çok kaynakta geçen haberi
  const one = [];
  for (const e of (servis.etkinlik?.liste || []).filter((e) => e.tarih === bugun).slice(0, 2)) one.push({ tur: 'Etkinlik', renk: '#D6409F', metin: `${e.saat ? e.saat.replace(':', '.') + ' · ' : ''}${e.baslik.replace(/^Mersin Büyükşehir Belediyesi\s*/i, '').replace(/[!'’]?\s*(de|da)? buluşalım!?$/i, '')}` });
  for (const m of Object.values(servis.spor?.ligler || {}).flatMap((l) => l.maclar || []).filter((m) => m.mersin && m.tarih === bugun).slice(0, 2)) one.push({ tur: 'Maç', renk: '#2B9A66', metin: `${(m.saat || '').replace(':', '.')} · ${m.ev} – ${m.dep}` });
  for (const d of (servis.deprem || []).filter((d) => d.il === 'Mersin' && d.buyukluk >= 3 && simdi - Date.parse(d.tarih) < 864e5).slice(0, 1)) one.push({ tur: 'Deprem', renk: '#9333EA', metin: `${d.yer}'da ${String(d.buyukluk).replace('.', ',')} büyüklüğünde deprem` });
  const mansetler = haberler().filter((h) => !h.genel && h.durum === 'yayinda' && !(h.riskNedenleri || []).length && !AYAR.haricKategori.has(h.kategori) && !karanlikMi(h) && simdi - Date.parse(h.ilkGorulme) < 18 * 36e5).sort((x, z) => (z.kaynaklar?.length || 1) - (x.kaynaklar?.length || 1)).slice(0, 10);
  for (const m of mansetler) one.push({ tur: 'Gündem', renk: '#E5484D', metin: m.baslik });
  return {
    bugun, gunAd, hicri: nm?.hicri || '', eczane: eczBugun.length, eczIlce: eczIlce.size,
    hava: hg ? { min: hg.min, max: hg.max, durum: hg.durum } : null,
    tahmin: gunler.filter((x) => x.tarih > bugun).slice(0, 3).map((x) => ({ gun: kisaGunAdi(x.tarih), min: x.min, max: x.max, durum: x.durum })),
    // Kaydırmalı kapak için 5 günlük (bugün dahil)
    tahmin5: gunler.filter((x) => x.tarih >= bugun).slice(0, 5).map((x) => ({ gun: x.tarih === bugun ? 'Bugün' : kisaGunAdi(x.tarih), min: x.min, max: x.max, durum: x.durum })),
    namaz: nm || null, su, suYer, gram: pk.gram, ceyrek: pk.ceyrek, usd: pk.usd, eur: pk.eur, is,
    yakit: yakit ? { benzin: yakit.benzin, motorin: yakit.motorin, lpg: yakit.lpg || lpg } : null,
    one,
  };
}

export function sabahMetni(v, platform) {
  const sat = [
    `☀️ Mersin'de bugün · ${v.gunAd}`,
    '',
    v.hava ? `🌤 Hava: ${v.hava.durum}, ${v.hava.min}° / ${v.hava.max}°${v.tahmin[0] ? ` · Yarın ${v.tahmin[0].min}°/${v.tahmin[0].max}° ${v.tahmin[0].durum.toLocaleLowerCase('tr-TR')}` : ''}` : null,
    v.eczane ? `💊 Nöbetçi eczane: ${v.eczIlce} ilçede ${v.eczane} eczane nöbette` : null,
    v.su.length ? `💧 Su kesintisi: ${v.suYer.join(', ')}` : '💧 Su kesintisi: Duyurulmuş kesinti yok',
    v.yakit ? `⛽ Benzin ${tl(v.yakit.benzin, 2)} TL · Motorin ${tl(v.yakit.motorin, 2)} TL${v.yakit.lpg ? ` · LPG ${tl(v.yakit.lpg, 2)} TL` : ''}` : null,
    v.gram ? `💰 Gram altın ${tl(v.gram.satis)} TL${v.ceyrek ? ` · Çeyrek ${tl(v.ceyrek.satis)} TL` : ''}` : null,
    v.is ? `💼 İş ilanları: ${v.is.acik} açık ilan, ${v.is.kisi} kişilik alım${v.is.yeni && v.is.yeni < v.is.acik ? ` (${v.is.yeni} yeni)` : ''}${platform === 'facebook' ? ` → ${SITE.url}/is-ilanlari/` : ''}` : null,
    v.namaz ? `🕌 İmsak ${v.namaz.imsak} · Öğle ${v.namaz.ogle} · Akşam ${v.namaz.aksam}` : null,
    ...(v.one.length ? ['', '📌 Bugün öne çıkanlar:', ...v.one.slice(0, 5).map((o) => `• ${o.metin}`)] : []),
    '',
    platform === 'facebook' ? `Nöbetçi eczane adresleri, kesinti saatleri ve tüm haberler: ${SITE.url}/` : '📲 Nöbetçi eczane adresleri, kesinti saatleri ve tüm haberler profildeki bağlantıda: mersinanlik.com',
    '',
    '#Mersin #NöbetçiEczane #MersinHavaDurumu #MersinAnlık',
  ];
  return sat.filter((x) => x !== null).join('\n');
}

// Basit hava ikonları (SVG şekilleri)
function havaIkonu(durum = '', x, y, r = 1) {
  const d = durum.toLocaleLowerCase('tr-TR');
  const gunes = (cx, cy, rr) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="#FDB833"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const t = (a * Math.PI) / 180; return `<line x1="${cx + Math.cos(t) * rr * 1.35}" y1="${cy + Math.sin(t) * rr * 1.35}" x2="${cx + Math.cos(t) * rr * 1.75}" y2="${cy + Math.sin(t) * rr * 1.75}" stroke="#FDB833" stroke-width="${3 * r}" stroke-linecap="round"/>`; }).join('')}`;
  const bulut = (cx, cy, s, renk = '#E6EDF8') => `<g fill="${renk}"><ellipse cx="${cx}" cy="${cy}" rx="${26 * s}" ry="${16 * s}"/><circle cx="${cx - 12 * s}" cy="${cy - 10 * s}" r="${13 * s}"/><circle cx="${cx + 8 * s}" cy="${cy - 16 * s}" r="${17 * s}"/></g>`;
  if (/sağanak|yağmur|yağış|sağnak/.test(d)) return `${bulut(x, y - 6 * r, r, '#C9D4EA')}${[-12, 0, 12].map((o) => `<line x1="${x + o * r}" y1="${y + 14 * r}" x2="${x + (o - 5) * r}" y2="${y + 28 * r}" stroke="#5AB0FF" stroke-width="${3.5 * r}" stroke-linecap="round"/>`).join('')}`;
  if (/kar/.test(d)) return `${bulut(x, y - 6 * r, r)}${[-12, 0, 12].map((o) => `<circle cx="${x + o * r}" cy="${y + 20 * r}" r="${3.5 * r}" fill="#fff"/>`).join('')}`;
  if (/açık|güneş/.test(d)) return gunes(x, y, 16 * r);
  if (/parçalı|az bulutlu/.test(d)) return `${gunes(x + 10 * r, y - 10 * r, 12 * r)}${bulut(x - 4 * r, y + 6 * r, 0.9 * r)}`;
  return bulut(x, y, r);
}

export async function sabahKartiCiz(v, cikti) {
  const sharp = (await import('sharp')).default;
  const { Resvg } = await import('@resvg/resvg-js');
  const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
  let arka = '';
  try {
    const f = await sharp('assets/kapak-mersin.jpg').resize(W, 470, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
    arka = `<image href="data:image/jpeg;base64,${f.toString('base64')}" x="0" y="0" width="${W}" height="470"/>`;
  } catch {}
  const KW = 314, KH = 184, KG = 19;
  const kutu = (i, renk, baslik, satirlar) => {
    const x = 48 + (i % 3) * (KW + KG);
    const y = 452 + Math.floor(i / 3) * (KH + KG);
    return `<rect x="${x}" y="${y}" width="${KW}" height="${KH}" rx="22" fill="#12244D"/>
<rect x="${x}" y="${y}" width="${KW}" height="6" rx="3" fill="${renk}"/>
${yazi(x + 24, y + 46, baslik, 20, renk, 700, 'letter-spacing="1.2"')}
${satirlar.map((s, k) => yazi(x + 24, y + 92 + k * (s.b > 30 ? 46 : 36), s.t, s.b, s.r || '#FFFFFF', s.w || 700)).join('\n')}`;
  };
  const sat = (etiket, deger) => ({ t: `${etiket} ${deger}`, b: 27 });
  const kutular = [
    ['#12A594', 'NÖBETÇİ ECZANE', v.eczane ? [{ t: `${v.eczane} eczane`, b: 40 }, { t: `${v.eczIlce} ilçede nöbette`, b: 22, r: '#9FB2D6', w: 500 }] : [{ t: 'Liste sitede', b: 30 }]],
    ['#3E8EDE', 'SU KESİNTİSİ', v.su.length ? [{ t: `${v.su.length} kesinti`, b: 40 }, { t: v.suYer.length > 2 ? `${v.suYer.slice(0, 2).join(', ')} +${v.suYer.length - 2} ilçe` : v.suYer.join(', '), b: 22, r: '#9FB2D6', w: 500 }] : [{ t: 'Yok', b: 40 }, { t: 'Duyurulmuş kesinti yok', b: 22, r: '#9FB2D6', w: 500 }]],
    ['#EF5F00', 'AKARYAKIT', v.yakit ? [sat('Benzin', tl(v.yakit.benzin, 2)), sat('Motorin', tl(v.yakit.motorin, 2)), ...(v.yakit.lpg ? [{ t: `LPG ${tl(v.yakit.lpg, 2)} TL/lt`, b: 22, r: '#9FB2D6', w: 500 }] : [])] : [{ t: '-', b: 40 }]],
    ['#C98A00', 'ALTIN', [sat('Gram', `${tl(v.gram?.satis || 0)} TL`), sat('Çeyrek', `${tl(v.ceyrek?.satis || 0)} TL`)]],
    v.is
      ? ['#30A46C', 'İŞ İLANLARI', [{ t: `${v.is.acik} açık ilan`, b: 36 }, { t: v.is.yeni && v.is.yeni < v.is.acik ? `${v.is.yeni} yeni · ${v.is.kisi} kişilik alım` : `${v.is.kisi} kişilik alım`, b: 22, r: '#9FB2D6', w: 500 }]]
      : ['#0797B9', 'DÖVİZ', [sat('Dolar', `${tl(v.usd?.satis || 0, 2)} TL`), sat('Euro', `${tl(v.eur?.satis || 0, 2)} TL`)]],
    ['#8E4EC6', 'NAMAZ VAKİTLERİ', v.namaz ? [sat('İmsak', v.namaz.imsak), sat('Öğle', v.namaz.ogle), { t: `Akşam ${v.namaz.aksam}`, b: 27 }] : [{ t: '-', b: 40 }]],
  ];
  // Namaz ve akaryakıt 3 satır: satır aralığını sıkılaştır
  const kutuSvg = kutular.map(([renk, bas, satirlar], i) => {
    if (satirlar.length === 3) {
      const x = 48 + (i % 3) * (KW + KG);
      const y = 452 + Math.floor(i / 3) * (KH + KG);
      return `<rect x="${x}" y="${y}" width="${KW}" height="${KH}" rx="22" fill="#12244D"/>
<rect x="${x}" y="${y}" width="${KW}" height="6" rx="3" fill="${renk}"/>
${yazi(x + 24, y + 46, bas, 20, renk, 700, 'letter-spacing="1.2"')}
${satirlar.map((s, k) => yazi(x + 24, y + 88 + k * 38, s.t, s.b, s.r || '#FFFFFF', s.w || 700)).join('\n')}`;
    }
    return kutu(i, renk, bas, satirlar);
  }).join('\n');
  const oneY = 452 + 2 * (KH + KG) + 6;
  const oneH = H - 116 - 26 - oneY;
  const tahminSvg = v.tahmin.map((t, i) => {
    const x = 640 + i * 132;
    return `<rect x="${x}" y="236" width="118" height="176" rx="20" fill="#0A1530" fill-opacity="0.55" stroke="#FFFFFF" stroke-opacity="0.12"/>
${yazi(x + 59, 272, t.gun.replace('.', ''), 24, '#C9D4EA', 700, 'text-anchor="middle"')}
${havaIkonu(t.durum, x + 59, 322, 0.95)}
${yazi(x + 59, 392, `${t.max}° / ${t.min}°`, 22, '#FFFFFF', 700, 'text-anchor="middle"')}`;
  }).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1530" stop-opacity="0.45"/><stop offset="0.65" stop-color="#0A1530" stop-opacity="0.8"/><stop offset="1" stop-color="#0A1530"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#0A1530"/>
${arka}
<rect width="${W}" height="471" fill="url(#k)"/>
<image href="data:image/png;base64,${logo}" x="${W - 52 - 165}" y="34" width="165" height="110"/>
${yazi(56, 92, "MERSİN'DE BUGÜN", 26, '#22D3EE', 700, 'letter-spacing="3"')}
${yazi(56, 156, v.gunAd, 50, '#FFFFFF', 700)}
${v.hicri ? yazi(56, 196, v.hicri, 22, '#9FB2D6', 500) : ''}
${v.hava ? `${havaIkonu(v.hava.durum, 110, 318, 1.9)}
${yazi(186, 352, `${v.hava.max}°`, 112, '#FFFFFF', 700)}
${yazi(190, 400, `${v.hava.durum} · en düşük ${v.hava.min}°`, 24, '#C9D4EA', 500)}` : ''}
${tahminSvg}
${kutuSvg}
<rect x="48" y="${oneY}" width="${W - 96}" height="${oneH}" rx="22" fill="#0E1D40" stroke="#22D3EE" stroke-opacity="0.3" stroke-width="2"/>
${yazi(76, oneY + 48, 'BUGÜN ÖNE ÇIKANLAR', 20, '#22D3EE', 700, 'letter-spacing="1.5"')}
${oneCiz(v.one, oneY, oneH)}
<rect x="0" y="${H - 116}" width="${W}" height="116" fill="#0E1D40"/>
<rect x="0" y="${H - 116}" width="${W}" height="3" fill="#22D3EE" fill-opacity="0.6"/>
${yazi(56, H - 46, 'mersinanlik.com', 36, '#22D3EE', 700)}
${yazi(W - 56, H - 48, 'Eczane adresleri ve ayrıntılar sitede', 24, '#B6C4E0', 500, 'text-anchor="end"')}
</svg>`;
  const png = new Resvg(svg, { font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf'], loadSystemFonts: true, defaultFontFamily: 'Poppins' }, fitTo: { mode: 'width', value: W } }).render().asPng();
  await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toFile(cikti);
  return cikti;
}


// "Bugün öne çıkanlar": hiçbir başlık kesilmez; iki satıra sığmayan atlanır, kutuya sığdığı kadar eklenir
function oneCiz(liste, oneY, oneH) {
  const BOY = 25, SATIR = 34, ARA = 18;
  let y = oneY + 98;
  const son = oneY + oneH - 22;
  const parcalar = [];
  const kullanilan = { Gündem: 0 };
  const hepsi = liste.length ? liste : [{ tur: 'Site', renk: '#22D3EE', metin: "Mersin'in son dakika haberleri mersinanlik.com'da" }];
  for (const o of hepsi) {
    const etiket = o.tur.toLocaleUpperCase('tr-TR');
    const ew = Math.round(genislik(etiket, 17) + 22);
    const genis = W - 96 - 56 - ew - 16;
    const satirlar = satirlara(o.metin, BOY, genis);
    if (satirlar.length > 2) continue; // kesmek yerine atla
    const yuk = satirlar.length * SATIR;
    if (y + yuk - SATIR > son) continue;
    if (o.tur === 'Gündem' && kullanilan.Gündem >= 3) continue;
    if (o.tur === 'Gündem') kullanilan.Gündem++;
    parcalar.push(`<rect x="76" y="${y - 25}" width="${ew}" height="32" rx="8" fill="${o.renk}"/>
${yazi(87, y - 3, etiket, 17, '#FFFFFF', 700, 'letter-spacing="0.8"')}
${satirlar.map((t, i) => yazi(76 + ew + 16, y - 1 + i * SATIR, t, BOY, '#FFFFFF', 500)).join('\\n')}`);
    y += yuk + ARA;
  }
  return parcalar.join('\\n');
}

function kisaltGenislik(metin, boyut, genis) {
  if (genislik(metin, boyut) <= genis) return metin;
  let m = metin;
  while (m.length > 4 && genislik(m + '…', boyut) > genis) m = m.slice(0, -1);
  return m.replace(/\s+\S*$/, '').replace(/[,;:\-–·]$/, '').trim() + '…';
}

// ---------- Sabah kartı: kaydırmalı (carousel) sürüm, 5 sayfa (16 Ara 2026 deneme) ----------
const baslikDuzelt = (t) => String(t || '').toLocaleLowerCase('tr-TR').replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('tr-TR'));
function mahalleAdi(adres = '') {
  const m = String(adres).match(/^(.*?)\s*(MAH\.?|MAHALLESİ|MH\.?)(?=\s|$|\d|\.)/i);
  return m ? `${baslikDuzelt(m[1].replace(/[.,]+$/, '').trim())} Mah.` : '';
}
function oncekiGun(gecmis, bugun) {
  const g = Object.keys(gecmis || {}).filter((x) => x < bugun).sort();
  return g.length ? gecmis[g.at(-1)] : null;
}
function degisimOku(simdiki, onceki) {
  if (!Number.isFinite(simdiki) || !Number.isFinite(onceki) || !onceki) return null;
  const f = simdiki - onceki;
  if (Math.abs(f) / onceki < 0.0005) return { yon: 0, f };
  return { yon: f > 0 ? 1 : -1, f };
}

export async function sabahCarouselCiz(v, klasor) {
  const sharp = (await import('sharp')).default;
  const { Resvg } = await import('@resvg/resvg-js');
  fs.mkdirSync(klasor, { recursive: true });
  const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
  const servis = JSON.parse(fs.readFileSync('data/servisler.json', 'utf8'));
  const CY = '#22D3EE', ZEMIN = '#0A1530', KART = '#12244D', GRI = '#9FB2D6';
  const SAYFA = 5;
  const kisaTarih = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(Date.parse(`${v.bugun}T12:00:00+03:00`)).toLocaleUpperCase('tr-TR');
  const noktalar = (i) => Array.from({ length: SAYFA }, (_, k) => `<rect x="${W / 2 - SAYFA * 14 + k * 28 + (k > i ? 20 : 0)}" y="${H - 66}" width="${k === i ? 36 : 14}" height="14" rx="7" fill="${k === i ? CY : '#FFFFFF'}" fill-opacity="${k === i ? 1 : 0.28}"/>`).join('');
  const ust = (baslik, alt) => `${yazi(56, 92, `MERSİN'DE BUGÜN · ${kisaTarih}`, 22, CY, 700, 'letter-spacing="2.5"')}
<image href="data:image/png;base64,${logo}" x="${W - 52 - 132}" y="40" width="132" height="88"/>
${yazi(56, 168, baslik, 58, '#FFFFFF', 700)}
${alt ? yazi(58, 214, alt, 24, GRI, 500) : ''}`;
  const alt = (i, sag = 'mersinanlik.com') => `${noktalar(i)}${yazi(56, H - 52, sag, 24, CY, 700)}${i < SAYFA - 1 ? `${yazi(W - 92, H - 52, 'Kaydır', 24, '#FFFFFF', 700, 'text-anchor="end"')}<path d="M${W - 82} ${H - 60} h18 m-7 -7 l7 7 l-7 7" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`;
  const svgAc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><radialGradient id="o1"><stop offset="0" stop-color="#22D3EE" stop-opacity="0.22"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient><radialGradient id="o2"><stop offset="0" stop-color="#7C5CFF" stop-opacity="0.2"/><stop offset="1" stop-color="#7C5CFF" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="#081127"/><circle cx="${W + 40}" cy="80" r="560" fill="url(#o1)"/><circle cx="-60" cy="${H - 60}" r="620" fill="url(#o2)"/>`;
  const ciz = async (svg, ad) => {
    const png = new Resvg(svg, { font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf'], loadSystemFonts: true, defaultFontFamily: 'Poppins' }, fitTo: { mode: 'width', value: W } }).render().asPng();
    const yol = path.join(klasor, ad);
    await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toFile(yol);
    return yol;
  };
  const cikti = [];

  // 1) Kapak: büyük hava durumu + içindekiler
  {
    let arka = '';
    try { arka = `<image href="data:image/jpeg;base64,${(await sharp('assets/kapak-mersin.jpg').resize(W, H, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer()).toString('base64')}" x="0" y="0" width="${W}" height="${H}"/>`; } catch {}
    const ic = [
      ['#12A594', 'Nöbetçi eczaneler', v.eczane ? `${v.eczane} eczane · ${v.eczIlce} ilçe` : 'Liste sitede'],
      ['#3E8EDE', 'Kesintiler', v.su.length ? `${v.su.length} su kesintisi` : 'Duyurulmuş kesinti yok'],
      ['#EF5F00', 'Akaryakıt, altın, döviz', 'Dünden bugüne değişim'],
      ['#E5484D', 'Günün haberleri', 've bugünün etkinlikleri'],
    ];
    const tahmin = v.tahmin.map((t, i) => {
      const x = 56 + i * 140;
      return `${yazi(x + 50, 560, t.gun.replace('.', ''), 24, '#C9D4EA', 700, 'text-anchor="middle"')}${havaIkonu(t.durum, x + 50, 608, 0.9)}${yazi(x + 50, 672, `${t.max}° / ${t.min}°`, 23, '#FFFFFF', 700, 'text-anchor="middle"')}`;
    }).join('');
    cikti.push(await ciz(`${svgAc}${arka}
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ZEMIN}" stop-opacity="0.55"/><stop offset="0.45" stop-color="${ZEMIN}" stop-opacity="0.82"/><stop offset="1" stop-color="${ZEMIN}" stop-opacity="0.97"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<image href="data:image/png;base64,${logo}" x="${W - 52 - 165}" y="40" width="165" height="110"/>
${yazi(56, 100, "MERSİN'DE BUGÜN", 30, CY, 700, 'letter-spacing="3"')}
${yazi(56, 176, v.gunAd, 62, '#FFFFFF', 700)}
${v.hicri ? yazi(58, 222, v.hicri, 24, GRI, 500) : ''}
${v.hava ? `${havaIkonu(v.hava.durum, 130, 380, 2.6)}${yazi(240, 440, `${v.hava.max}°`, 170, '#FFFFFF', 700)}${yazi(246, 496, `${v.hava.durum} · en düşük ${v.hava.min}°`, 28, '#C9D4EA', 500)}` : ''}
${tahmin}
<rect x="56" y="742" width="${W - 112}" height="2" fill="#FFFFFF" fill-opacity="0.15"/>
${yazi(56, 800, 'BU SABAH NELER VAR?', 22, CY, 700, 'letter-spacing="2"')}
${ic.map(([r, b, a], k) => { const y = 872 + k * 104; return `<rect x="56" y="${y - 38}" width="8" height="74" rx="4" fill="${r}"/>${yazi(88, y, b, 38, '#FFFFFF', 700)}${yazi(88, y + 34, a, 24, GRI, 500)}`; }).join('')}
${alt(0)}</svg>`, '1-kapak.jpg'));
  }

  // 2) Nöbetçi eczaneler, ilçe ilçe (iki sütun)
  {
    const ecz = (servis.eczane?.liste || []).filter((e) => String(e.saat || '').startsWith(v.bugun.split('-').reverse().join('.')));
    const gruplar = [];
    for (const e of ecz) { let g = gruplar.find((x) => x.ilce === e.ilce); if (!g) gruplar.push((g = { ilce: e.ilce, ad: ILCE_AD[e.ilce] || baslikDuzelt(e.bolge), liste: [] })); g.liste.push(e); }
    gruplar.sort((a, b) => b.liste.length - a.liste.length || a.ad.localeCompare(b.ad, 'tr'));
    let BAS = 46, SAT = 62, BOSLUK = 18, OLCEK = 1;
    const yuk = (g) => BAS + g.liste.length * SAT + BOSLUK;
    const yer = H - 150 - 290;
    const toplam = gruplar.reduce((t, g) => t + yuk(g), 0);
    const sol = [], sag = [];
    let ys = 0;
    for (const g of gruplar) { if (ys + yuk(g) / 2 <= toplam / 2) { sol.push(g); ys += yuk(g); } else sag.push(g); }
    const enUzun = Math.max(sol.reduce((t, g) => t + yuk(g), 0), sag.reduce((t, g) => t + yuk(g), 0));
    if (enUzun > yer) { OLCEK = yer / enUzun; BAS *= OLCEK; SAT *= OLCEK; BOSLUK *= OLCEK; }
    const fA = Math.round(25 * Math.max(OLCEK, 0.8)), fM = Math.round(19 * Math.max(OLCEK, 0.84)), fB = Math.round(22 * Math.max(OLCEK, 0.85));
    const SUTUN = (W - 112 - 32) / 2;
    const kolon = (liste, x) => {
      let y = 300;
      return liste.map((g) => {
        let out = `${yazi(x, y, g.ad.toLocaleUpperCase('tr-TR'), fB, '#3DD6B5', 700, 'letter-spacing="1.5"')}`;
        y += BAS - 6;
        for (const e of g.liste) {
          const ad = kisaltGenislik(baslikDuzelt(e.ad).replace(/\s+Eczanesi$/i, ' Ecz.'), fA, SUTUN - 10);
          out += `${yazi(x, y, ad, fA, '#FFFFFF', 700)}${yazi(x, y + Math.round(SAT * 0.44), kisaltGenislik(mahalleAdi(e.adres) || baslikDuzelt(e.adres), fM, SUTUN - 10), fM, GRI, 500)}`;
          y += SAT;
        }
        y += BOSLUK;
        return out;
      }).join('');
    };
    const saat = (ecz[0]?.saat || '').match(/(\d\d)\.(\d\d)\.\d{4} (\d\d:\d\d) \/ (\d\d)\.(\d\d)\.\d{4} (\d\d:\d\d)/);
    const ay = (m) => ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'][+m - 1];
    const aralik = saat ? `${+saat[1]} ${ay(saat[2])} ${saat[3].replace(':', '.')} – ${+saat[4]} ${ay(saat[5])} ${saat[6].replace(':', '.')}` : '';
    cikti.push(await ciz(`${svgAc}${ust('Nöbetçi eczaneler', aralik)}
<rect x="40" y="252" width="${SUTUN + 32}" height="${H - 252 - 120}" rx="28" fill="#FFFFFF" fill-opacity="0.05" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1.5"/><rect x="${40 + SUTUN + 48}" y="252" width="${SUTUN + 32}" height="${H - 252 - 120}" rx="28" fill="#FFFFFF" fill-opacity="0.05" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1.5"/>
${kolon(sol, 66)}${kolon(sag, 40 + SUTUN + 48 + 26)}
${alt(1, 'Adresler: mersinanlik.com')}</svg>`, '2-eczane.jpg'));
  }

  // 3) Kesintiler (modern: cam kartlar, mahalle çipleri, göreli bitiş saati)
  {
    const yarin = trGun(Date.parse(`${v.bugun}T12:00:00+03:00`) + 864e5);
    const bitisYaz = (t) => {
      const g = trGun(Date.parse(t));
      const sa = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(Date.parse(t)).replace(':', '.');
      if (g === v.bugun) return `Bugün ${sa}`;
      if (g === yarin) return `Yarın ${sa}`;
      return `${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(Date.parse(t))} ${sa}`;
    };
    const damla = (x, y, r, renk) => `<path d="M${x} ${y - r * 1.35} C${x + r * 0.9} ${y - r * 0.2} ${x + r} ${y + r * 0.2} ${x + r} ${y + r * 0.35} A${r} ${r} 0 1 1 ${x - r} ${y + r * 0.35} C${x - r} ${y + r * 0.2} ${x - r * 0.9} ${y - r * 0.2} ${x} ${y - r * 1.35}Z" fill="${renk}"/>`;
    const saatIkon = (x, y, renk) => `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="${renk}" stroke-width="3"/><path d="M${x} ${y - 7} V${y} L${x + 6} ${y + 4}" stroke="${renk}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const IC = W - 112 - 72;
    const kartlar = v.su.slice(0, 4).map((k) => {
      const ilce = k.ilceler.map((i) => i.ad).join(' · ');
      const mah = [...new Set(k.ilceler.flatMap((i) => i.mahalleler || []))];
      // Mahalle çiplerini satırlara diz
      const cipler = [];
      let cx = 0, satir = 0;
      for (const m of mah.slice(0, 8)) {
        const w = Math.round(genislik(m, 24) + 40);
        if (cx + w > IC && cx > 0) { satir++; cx = 0; }
        cipler.push({ m, x: cx, satir, w });
        cx += w + 12;
      }
      const cipSatir = mah.length ? satir + 1 : 0;
      const h0 = 166 + cipSatir * 58 + (cipSatir ? 14 : 0) + 30 + 44;
      return { k, ilce, cipler, cipSatir, h0 };
    });
    const toplamH = kartlar.reduce((t, c) => t + c.h0 + 26, -26);
    let y = v.su.length ? Math.max(290, Math.round(290 + (H - 160 - 290 - toplamH - 150) / 2)) : 0;
    const kartSvg = kartlar.map(({ k, ilce, cipler, cipSatir, h0 }) => {
      const x = 56;
      let out = `<rect x="${x}" y="${y}" width="${W - 112}" height="${h0}" rx="32" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1.5"/>
<rect x="${x + 36}" y="${y + 36}" width="196" height="44" rx="22" fill="#3E8EDE" fill-opacity="0.2"/>${damla(x + 64, y + 58, 9, '#5AB0FF')}${yazi(x + 84, y + 66, 'SU KESİNTİSİ', 19, '#8CC8FF', 700, 'letter-spacing="1.5"')}
${yazi(x + 36, y + 136, ilce, 44, '#FFFFFF', 700)}`;
      const cy0 = y + 136 + 30;
      for (const c of cipler) {
        const cy = cy0 + c.satir * 58;
        out += `<rect x="${x + 36 + c.x}" y="${cy}" width="${c.w}" height="46" rx="23" fill="#FFFFFF" fill-opacity="0.09"/>${yazi(x + 36 + c.x + 20, cy + 31, c.m, 24, '#E3EAF7', 500)}`;
      }
      const by = cy0 + cipSatir * 58 + (cipSatir ? 14 : 0) + 30;
      out += `${saatIkon(x + 50, by - 8, '#FDB833')}${yazi(x + 76, by, k.bitis ? `Tahmini bitiş: ${bitisYaz(k.bitis)}` : 'Bitiş saati duyurulmadı', 26, '#FDB833', 700)}`;
      y += h0 + 26;
      return out;
    }).join('');
    const ipucu = v.su.length ? `<rect x="56" y="${H - 160 - 120}" width="${W - 112}" height="96" rx="28" fill="#22D3EE" fill-opacity="0.08" stroke="#22D3EE" stroke-opacity="0.25" stroke-width="1.5"/>${yazi(W / 2, H - 160 - 62, 'Mahallene göre tüm kesintiler: mersinanlik.com/kesintiler', 24, '#BFEFF7', 500, 'text-anchor="middle"')}` : '';
    const bos = `<circle cx="${W / 2}" cy="620" r="120" fill="#3DD6B5" fill-opacity="0.12"/><circle cx="${W / 2}" cy="620" r="84" fill="#3DD6B5" fill-opacity="0.18"/><path d="M${W / 2 - 36} 622 l24 24 l48 -52" stroke="#3DD6B5" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${yazi(W / 2, 830, 'Bugün duyurulmuş kesinti yok', 42, '#FFFFFF', 700, 'text-anchor="middle"')}${yazi(W / 2, 882, 'Yeni duyuru gelirse sitede anında yayınlanır', 26, GRI, 500, 'text-anchor="middle"')}`;
    const sayi = v.su.length ? `${v.su.length} aktif su kesintisi · MESKİ` : '';
    cikti.push(await ciz(`${svgAc}${ust('Kesintiler', sayi)}${v.su.length ? kartSvg + ipucu : bos}${alt(2)}</svg>`, '3-kesinti.jpg'));
  }

  // 4) Fiyatlar: dünden bugüne
  {
    let pg = {}, ag = {};
    try { pg = JSON.parse(fs.readFileSync('data/piyasa-gecmis.json', 'utf8')).gunler || {}; } catch {}
    try { ag = JSON.parse(fs.readFileSync('data/akaryakit-gecmis.json', 'utf8')).gunler || {}; } catch {}
    const po = oncekiGun(pg, v.bugun) || {}, ao = oncekiGun(ag, v.bugun) || {};
    const satirlar = [
      ['AKARYAKIT', '#EF5F00'],
      ['Benzin', v.yakit?.benzin, ao.benzin, 2, 'TL/lt'],
      ['Motorin', v.yakit?.motorin, ao.motorin, 2, 'TL/lt'],
      ['LPG', v.yakit?.lpg, ao.lpg, 2, 'TL/lt'],
      ['ALTIN', '#C98A00'],
      ['Gram altın', v.gram?.satis, po.GRA, 0, 'TL'],
      ['Çeyrek altın', v.ceyrek?.satis, po.CEYREKALTIN, 0, 'TL'],
      ['DÖVİZ', '#0797B9'],
      ['Dolar', v.usd?.satis, po.USD, 2, 'TL'],
      ['Euro', v.eur?.satis, po.EUR, 2, 'TL'],
    ];
    let y = 300;
    const out = satirlar.map((r) => {
      if (r.length === 2) { y += y > 300 ? 22 : 0; const o = `${yazi(56, y + 10, r[0], 22, r[1], 700, 'letter-spacing="2"')}`; y += 30; return o; }
      const [ad, d, o, k, birim] = r;
      if (!Number.isFinite(d)) return '';
      const dg = degisimOku(d, o);
      const ok = !dg ? '' : dg.yon === 0 ? yazi(W - 84, y + 49, '—', 26, GRI, 500, 'text-anchor="end"') : (() => { const renk = dg.yon > 0 ? '#FF6B6B' : '#3DD6B5'; const metin = tl(Math.abs(dg.f), k); const tx = W - 84 - genislik(metin, 24) - 14; const uc = dg.yon > 0 ? `${tx - 9},${y + 46} ${tx + 9},${y + 46} ${tx},${y + 30}` : `${tx - 9},${y + 30} ${tx + 9},${y + 30} ${tx},${y + 46}`; return `<polygon points="${uc}" fill="${renk}"/>${yazi(W - 84, y + 48, metin, 24, renk, 700, 'text-anchor="end"')}`; })();
      const s = `<rect x="56" y="${y}" width="${W - 112}" height="76" rx="24" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1.5"/>${yazi(84, y + 49, ad, 30, '#FFFFFF', 500)}${yazi(W - 250, y + 50, `${tl(d, k)} ${birim}`, 34, '#FFFFFF', 700, 'text-anchor="end"')}${ok}`;
      y += 88;
      return s;
    }).join('');
    cikti.push(await ciz(`${svgAc}${ust('Fiyatlar', 'Dünden bugüne değişim')}${out}${alt(3)}</svg>`, '4-fiyat.jpg'));
  }

  // 5) Günün haberleri (görselli) + etkinlik + namaz/iş
  {
    const skor = igSkorOku();
    const adaylar = haberler().filter((h) => !h.genel && h.durum === 'yayinda' && !(h.riskNedenleri || []).length && !AYAR.haricKategori.has(h.kategori) && !karanlikMi(h) && !bultenMi(h) && Date.now() - Date.parse(h.ilkGorulme) < 24 * 36e5 && kapakAdresi(h)?.src && !kapakAdresi(h).cizim)
      .sort((a, b) => ((skor[b.id]?.s ?? 5) * 2 + (b.kaynaklar?.length || 1)) - ((skor[a.id]?.s ?? 5) * 2 + (a.kaynaklar?.length || 1)));
    const sec = [];
    for (const h of adaylar) { if (sec.length >= 3) break; if (!sec.some((x) => benzerMi(x, h))) sec.push(h); }
    let y = 270, parca = '';
    for (const h of sec) {
      let foto = '';
      try {
        const k = kapakAdresi(h);
        const dosya = path.join('public', k.src);
        foto = `<clipPath id="c${h.id}"><rect x="56" y="${y}" width="230" height="200" rx="20"/></clipPath><image clip-path="url(#c${h.id})" href="data:image/jpeg;base64,${(await sharp(dosya).resize(230, 200, { fit: 'cover', position: 'attention' }).jpeg({ quality: 85 }).toBuffer()).toString('base64')}" x="56" y="${y}" width="230" height="200"/>`;
      } catch {}
      const kat = KAT[h.kategori] || GUNDEM;
      const sat = satirlara(temizBaslik(h.baslik), 29, W - 112 - 230 - 30).slice(0, 4);
      if (sat.length === 4) sat[3] = kisaltGenislik(sat[3] + ' …', 29, W - 112 - 260);
      parca += `${foto}${yazi(312, y + 32, kat.ad.toLocaleUpperCase('tr-TR'), 19, kat.renk === '#3E4C6E' ? CY : kat.renk, 700, 'letter-spacing="1.5"')}${sat.map((t, i) => yazi(312, y + 76 + i * 38, t, 29, '#FFFFFF', 700)).join('')}`;
      y += 228;
    }
    const etk = (servis.etkinlik?.liste || []).filter((e) => e.tarih === v.bugun).slice(0, 1)[0];
    const etkMetin = etk ? `${etk.saat ? etk.saat.replace(':', '.') + ' · ' : ''}${etk.baslik.replace(/^Mersin Büyükşehir Belediyesi\s*/i, '').replace(/[!'’]?\s*(de|da)?\s*buluşalım!?\.?$/i, '').replace(/\s*söyleşimizde$/i, ' söyleşisi')}` : '';
    const by = Math.max(y + 6, 960);
    const bilgi = [v.namaz ? `İmsak ${v.namaz.imsak} · Akşam ${v.namaz.aksam}` : '', v.is ? `${v.is.acik} açık iş ilanı` : ''].filter(Boolean).join('   ·   ');
    cikti.push(await ciz(`${svgAc}${ust('Günün haberleri', '')}${parca}
${etk ? `<rect x="56" y="${by}" width="${W - 112}" height="118" rx="28" fill="#D6409F" fill-opacity="0.12" stroke="#D6409F" stroke-opacity="0.35" stroke-width="1.5"/>${yazi(88, by + 42, 'BU AKŞAM', 20, '#F08BD0', 700, 'letter-spacing="2"')}${satirlara(etkMetin, 27, W - 112 - 64).slice(0, 2).map((t, i) => yazi(88, by + 80 + i * 32, t, 27, '#FFFFFF', 700)).join('')}` : ''}
${yazi(W / 2, H - 120, bilgi, 22, GRI, 500, 'text-anchor="middle"')}
${alt(4, 'Hepsi mersinanlik.com’da')}</svg>`, '5-haber.jpg'));
  }
  return cikti;
}

// ---------- Sabah carousel: Apple tarzı (açık zemin, iOS widget kartları) — deneme ----------
export async function sabahAppleCiz(v, klasor, { koyu = false, harman = false } = {}) {
  if (harman) koyu = true;
  const sharp = (await import('sharp')).default;
  const { Resvg } = await import('@resvg/resvg-js');
  fs.mkdirSync(klasor, { recursive: true });
  const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
  const servis = JSON.parse(fs.readFileSync('data/servisler.json', 'utf8'));
  // iOS açık / koyu mod renkleri
  const P = koyu
    ? { zemin: '#000000', kart: '#1C1C1E', yazi: '#FFFFFF', gri: '#8E8E93', acik: '#2C2C2E', mavi: '#0A84FF', cizgi: '#38383A', ok: '#48484A', nokta: '#48484A', yesil: '#30D158', kirmizi: '#FF453A', turuncu: '#FF9F0A', mor: '#BF5AF2', notr: '#636366', golge: 0 }
    : { zemin: '#F5F5F7', kart: '#FFFFFF', yazi: '#1D1D1F', gri: '#6E6E73', acik: '#F2F2F7', mavi: '#0071E3', cizgi: '#E5E5EA', ok: '#C7C7CC', nokta: '#C7C7CC', yesil: '#34C759', kirmizi: '#FF3B30', turuncu: '#FF9500', mor: '#AF52DE', notr: '#8E8E93', golge: 0.07 };
  // Harman: Apple düzeni + lacivert zemin, ışık geçişleri, cam kartlar, turkuaz vurgu
  if (harman) Object.assign(P, { zemin: '#081127', kart: '#FFFFFF', kartOp: 0.065, kenar: 0.12, yazi: '#FFFFFF', gri: '#9FB2D6', acik: '#FFFFFF', acikOp: 0.1, mavi: '#22D3EE', cizgi: '#FFFFFF', cizgiOp: 0.1, ok: '#5B6B8C', nokta: '#3A4A6B', notr: '#4A5A7A' });
  const SIYAH = P.yazi, GRI = P.gri, ACIK = P.acik, MAVI = P.mavi, CIZGI = P.cizgi;
  let SAYFA = 5;
  const t = (x, y, s, boyut, renk, agirlik = 600, ek = '', aile = 'Inter') => `<text x="${x}" y="${y}" font-family="${aile}" font-weight="${agirlik}" font-size="${boyut}" fill="${renk}" ${ek}>${kacis(s)}</text>`;
  const td = (x, y, s, boyut, renk, agirlik = 700, ek = '') => t(x, y, s, boyut, renk, agirlik, ek, 'Inter Display');
  const kart = (x, y, w, h, r = 40, dolgu = P.kart) => harman
    ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${dolgu}" fill-opacity="${P.kartOp}" stroke="#FFFFFF" stroke-opacity="${P.kenar}" stroke-width="1.5"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${dolgu}" filter="url(#gl)"/>`;
  const kisaTarih = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(Date.parse(`${v.bugun}T12:00:00+03:00`));
  const svgAc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><filter id="gl" x="-10%" y="-10%" width="120%" height="135%"><feDropShadow dx="0" dy="10" stdDeviation="20" flood-color="#000000" flood-opacity="${P.golge}"/></filter><radialGradient id="o1"><stop offset="0" stop-color="#22D3EE" stop-opacity="0.22"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient><radialGradient id="o2"><stop offset="0" stop-color="#7C5CFF" stop-opacity="0.2"/><stop offset="1" stop-color="#7C5CFF" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="${P.zemin}"/>${harman ? `<circle cx="${W + 40}" cy="80" r="560" fill="url(#o1)"/><circle cx="-60" cy="${H - 60}" r="620" fill="url(#o2)"/>` : ''}`;
  // Logo sağ üstte değil, altta: Instagram kaydırmalı gönderide sağ üste "1/5" sayacını koyuyor (17 Ara 2026)
  const rozet = '';
  const altLogo = koyu
    ? `<image href="data:image/png;base64,${logo}" x="50" y="${H - 96}" width="84" height="56"/>`
    : `<rect x="56" y="${H - 98}" width="64" height="64" rx="16" fill="#0A1530"/><image href="data:image/png;base64,${logo}" x="60" y="${H - 84}" width="56" height="37"/>`;
  const ust = (baslik, alt) => `${rozet}${t(58, 92, `Mersin'de Bugün · ${kisaTarih}`, 26, GRI, 600)}${td(54, 172, baslik, 76, SIYAH, 700, 'letter-spacing="-2"')}${alt ? t(58, 222, alt, 27, GRI, 500) : ''}`;
  const noktalar = (i) => Array.from({ length: SAYFA }, (_, k) => `<circle cx="${W / 2 - (SAYFA - 1) * 13 + k * 26}" cy="${H - 62}" r="7" fill="${k === i ? SIYAH : P.nokta}"/>`).join('');
  const alt = (i) => `${noktalar(i)}${altLogo}${t(koyu ? 146 : 134, H - 54, 'mersinanlik.com', 25, GRI, 600)}${i < SAYFA - 1 ? `${t(W - 86, H - 54, 'Kaydır', 25, MAVI, 600, 'text-anchor="end"')}<path d="M${W - 76} ${H - 72} l9 9 l-9 9" stroke="${MAVI}" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`;
  const ciz = async (svg, ad) => {
    const fontlar = ['Inter-Regular', 'Inter-Medium', 'Inter-SemiBold', 'Inter-Bold', 'InterDisplay-Regular', 'InterDisplay-SemiBold', 'InterDisplay-Bold'].map((f) => `assets/fonts/${f}.ttf`);
    const png = new Resvg(svg, { font: { fontFiles: fontlar, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } }).render().asPng();
    const yol = path.join(klasor, ad);
    await sharp(png).jpeg({ quality: 92, mozjpeg: true }).toFile(yol);
    return yol;
  };
  // iOS ayarlar simgesi gibi renkli kare ikonlar
  const ikon = (x, y, renk, tur) => {
    const c = `<rect x="${x}" y="${y}" width="64" height="64" rx="16" fill="${renk}"/>`;
    const cx = x + 32, cy = y + 32;
    if (tur === 'arti') return `${c}<path d="M${cx} ${cy - 16} V${cy + 16} M${cx - 16} ${cy} H${cx + 16}" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`;
    if (tur === 'damla') return `${c}<path d="M${cx} ${cy - 19} C${cx + 11} ${cy - 4} ${cx + 13} ${cy + 1} ${cx + 13} ${cy + 6} A13 13 0 1 1 ${cx - 13} ${cy + 6} C${cx - 13} ${cy + 1} ${cx - 11} ${cy - 4} ${cx} ${cy - 19}Z" fill="#fff"/>`;
    if (tur === 'grafik') return `${c}<path d="M${cx - 17} ${cy + 12} L${cx - 5} ${cy} L${cx + 3} ${cy + 7} L${cx + 17} ${cy - 11}" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return `${c}<path d="M${cx - 15} ${cy - 11} H${cx + 15} M${cx - 15} ${cy} H${cx + 15} M${cx - 15} ${cy + 11} H${cx + 5}" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`;
  };
  const cikti = [];

  // 2) Nöbetçi eczaneler: iOS gruplu liste, iki sütun. Çok eczane varsa (yazı küçülecekse) iki sayfaya bölünür.
  {
    const ecz = (servis.eczane?.liste || []).filter((e) => String(e.saat || '').startsWith(v.bugun.split('-').reverse().join('.')));
    const gruplar = [];
    for (const e of ecz) { let g = gruplar.find((x) => x.ilce === e.ilce); if (!g) gruplar.push((g = { ilce: e.ilce, ad: ILCE_AD[e.ilce] || baslikDuzelt(e.bolge), liste: [] })); g.liste.push(e); }
    gruplar.sort((a, b) => b.liste.length - a.liste.length || a.ad.localeCompare(b.ad, 'tr'));
    const yer = H - 150 - 300;
    const ham = (g) => 44 + g.liste.length * 62 + 20;
    const ikiSutun = (liste) => {
      const toplam = liste.reduce((a, g) => a + ham(g), 0);
      const sol = [], sag = []; let ys = 0;
      for (const g of liste) { if (ys + ham(g) / 2 <= toplam / 2) { sol.push(g); ys += ham(g); } else sag.push(g); }
      return { sol, sag, enUzun: Math.max(sol.reduce((a, g) => a + ham(g), 0), sag.reduce((a, g) => a + ham(g), 0)) };
    };
    let sayfalar = [gruplar];
    if (ikiSutun(gruplar).enUzun * 0.86 > yer && gruplar.length > 1) {
      // İki sayfaya böl (ilçe bütünlüğü korunur)
      const toplam = gruplar.reduce((a, g) => a + ham(g), 0);
      const s1 = [], s2 = []; let ys = 0;
      for (const g of gruplar) { if (ys + ham(g) / 2 <= toplam / 2) { s1.push(g); ys += ham(g); } else s2.push(g); }
      sayfalar = [s1, s2];
      SAYFA = 6;
    }
    var eczSayfaSayisi = sayfalar.length;
    var eczCiz = async (baslangicIndeksi) => {
      for (let si = 0; si < sayfalar.length; si++) {
        const { sol, sag, enUzun } = ikiSutun(sayfalar[si]);
        // Sığmıyorsa küçült; az eczane varsa (bölünmüş sayfa) okunurluk için biraz büyüt
        const O = Math.min(yer / enUzun, 1.2);
        const BAS = 44 * O, SAT = 62 * O, BOSLUK = 20 * O;
        const fA = Math.round(26 * Math.max(O, 0.82)), fM = Math.round(20 * Math.max(O, 0.86)), fB = Math.round(20 * Math.max(O, 0.9));
        const panelH = Math.min(H - 262 - 124, Math.round(enUzun * O + 70));
        const SW = (W - 112 - 24) / 2;
        const kolon = (liste, x) => {
          let y = 300 + BAS * 0.6;
          return liste.map((g) => {
            let out = t(x, y, g.ad.toLocaleUpperCase('tr-TR'), fB, GRI, 600, 'letter-spacing="1"');
            y += BAS - 4;
            g.liste.forEach((e) => {
              const ad = kisaltGenislik(baslikDuzelt(e.ad), fA, SW - 56);
              out += `${t(x, y, ad, fA, SIYAH, 600)}${t(x, y + Math.round(SAT * 0.42), kisaltGenislik(mahalleAdi(e.adres) || baslikDuzelt(e.adres), fM, SW - 56), fM, GRI, 500)}`;
              y += SAT;
            });
            y += BOSLUK;
            return out;
          }).join('');
        };
        const saat = (ecz[0]?.saat || '').match(/(\d\d)\.(\d\d)\.\d{4} (\d\d:\d\d) \/ (\d\d)\.(\d\d)\.\d{4} (\d\d:\d\d)/);
        const aralik = saat ? `Bu akşam ${saat[3].replace(':', '.')} – yarın sabah ${saat[6].replace(':', '.')}` : '';
        const baslik = sayfalar.length > 1 ? `Nöbetçi eczaneler ${si + 1}/${sayfalar.length}` : 'Nöbetçi eczaneler';
        cikti.push(await ciz(`${svgAc}${ust(baslik, aralik)}
${kart(56, 262, SW, panelH, 40)}${kart(56 + SW + 24, 262, SW, panelH, 40)}
${kolon(sol, 56 + 30)}${kolon(sag, 56 + SW + 24 + 30)}
${alt(baslangicIndeksi + si)}</svg>`, `2-eczane${sayfalar.length > 1 ? '-' + (si + 1) : ''}.jpg`));
      }
    };
  }

  // 1) Kapak: hava durumu widget'ı + "Bu sabah" listesi
  {
    const hw = W - 112;
    const gunlerT = v.tahmin5?.length ? v.tahmin5 : v.tahmin;
    const tahmin = gunlerT.map((x, i) => {
      const cx = 56 + 84 + i * ((hw - 168) / Math.max(gunlerT.length - 1, 1));
      return `${t(cx, 640, x.gun.replace('.', ''), 25, '#FFFFFF', 600, 'text-anchor="middle" fill-opacity="0.85"')}${havaIkonu(x.durum, cx, 690, 0.85)}${t(cx, 752, `${x.max}° ${x.min}°`, 25, '#FFFFFF', 600, 'text-anchor="middle"')}`;
    }).join('');
    const satirlar = [
      [P.yesil, 'arti', 'Nöbetçi eczaneler', v.eczane ? `${v.eczane} eczane, ${v.eczIlce} ilçe` : 'Liste sitede'],
      [P.mavi, 'damla', 'Kesintiler', v.su.length ? `${v.su.length} su kesintisi` : 'Duyurulmuş kesinti yok'],
      [P.turuncu, 'grafik', 'Fiyatlar', 'Akaryakıt, altın, döviz'],
      [P.kirmizi, 'liste', 'Günün haberleri', 've bu akşamın etkinliği'],
    ];
    const ly = 818, RH = 98;
    const kapak = (hikaye) => `<defs><linearGradient id="hv" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${harman ? '#1C7FD6' : koyu ? '#2B6FD8' : '#3D8BFF'}"/><stop offset="1" stop-color="${harman ? '#123A8F' : koyu ? '#0E3C9A' : '#1A5BD6'}"/></linearGradient></defs>
${rozet}
${t(58, 92, 'Mersin\'de Bugün', 26, GRI, 600)}
${td(54, 172, v.gunAd, 70, SIYAH, 700, 'letter-spacing="-2"')}
<rect x="56" y="230" width="${hw}" height="560" rx="44" fill="url(#hv)" filter="url(#gl)"/>
${t(100, 304, 'Mersin', 34, '#FFFFFF', 600)}
${v.hava ? `${t(96, 470, `${v.hava.max}°`, 190, '#FFFFFF', 400, 'letter-spacing="-6"', 'Inter Display')}${havaIkonu(v.hava.durum, W - 190, 380, 2.4)}${t(100, 528, `${v.hava.durum}`, 30, '#FFFFFF', 600)}${t(100, 568, `En yüksek ${v.hava.max}°  ·  En düşük ${v.hava.min}°`, 26, '#FFFFFF', 500, 'fill-opacity="0.85"')}` : ''}
<rect x="96" y="600" width="${hw - 80}" height="1.5" fill="#FFFFFF" fill-opacity="0.3"/>
${tahmin}
${kart(56, ly, hw, RH * 4 + 20, 40)}
${satirlar.map(([r, ik, b, a], k) => { const y = ly + 10 + k * RH; return `${ikon(84, y + 20, r, ik)}${t(172, y + 50, b, 32, SIYAH, 600)}${t(172, y + 84, a, 24, GRI, 500)}<path d="M${W - 92} ${y + 42} l10 10 l-10 10" stroke="${P.ok}" stroke-width="${hikaye ? 0 : 4}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${k < 3 ? `<rect x="172" y="${y + RH - 1}" width="${hw - 140}" height="1.5" fill="${CIZGI}" fill-opacity="${P.cizgiOp ?? 1}"/>` : ''}`; }).join('')}`;
    cikti.push(await ciz(`${svgAc}\n${kapak(false)}\n${alt(0)}</svg>`, '1-kapak.jpg'));
    // Instagram hikâyesi (9:16): aynı kapak, üstte ve altta Instagram arayüzüne boşluk, "Kaydır" ve noktalar yok
    if (harman) {
      const HH = 1920;
      const zemin = svgAc.replace(`height="${H}" viewBox="0 0 ${W} ${H}"`, `height="${HH}" viewBox="0 0 ${W} ${HH}"`).replace(`<rect width="${W}" height="${H}"`, `<rect width="${W}" height="${HH}"`).replace(`cy="${H - 60}"`, `cy="${HH - 160}"`);
      await ciz(`${zemin}<g transform="translate(0,205)">${kapak(true)}</g>${t(W / 2, 1500, 'Eczaneler, kesintiler ve fiyatların listesi bugünkü gönderimizde', 30, SIYAH, 600, 'text-anchor="middle"')}<image href="data:image/png;base64,${logo}" x="${W / 2 - 66}" y="1528" width="132" height="88"/></svg>`, 'hikaye.jpg');
      v.hikaye = 'hikaye.jpg';
    }
  }

  await eczCiz(1);

  // 3) Kesintiler
  {
    const yarin = trGun(Date.parse(`${v.bugun}T12:00:00+03:00`) + 864e5);
    const bitisYaz = (z) => {
      const g = trGun(Date.parse(z));
      const sa = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(Date.parse(z)).replace(':', '.');
      return g === v.bugun ? `Bugün ${sa}` : g === yarin ? `Yarın ${sa}` : `${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(Date.parse(z))} ${sa}`;
    };
    const IC = W - 112 - 80;
    const kartlar = v.su.slice(0, 4).map((k) => {
      const mah = [...new Set(k.ilceler.flatMap((i) => i.mahalleler || []))];
      const cip = []; let cx = 0, sat = 0;
      for (const m of mah.slice(0, 8)) { const w = Math.round(genislik(m, 24) * 0.92 + 40); if (cx + w > IC && cx > 0) { sat++; cx = 0; } cip.push({ m, x: cx, sat, w }); cx += w + 12; }
      const cs = mah.length ? sat + 1 : 0;
      return { k, ilce: k.ilceler.map((i) => i.ad).join(' · '), cip, cs, h0: 168 + cs * 60 + (cs ? 12 : 0) + 74 };
    });
    const ALAN_UST = 296, ALAN_ALT = H - 130;
    const tamTop = kartlar.reduce((a, c) => a + c.h0 + 28, -28);
    const sikiH = (c) => 34 + 50 + (c.cs ? 18 + c.cs * 58 : 0) + 24;
    const siki = tamTop > ALAN_ALT - ALAN_UST;
    // Sığmayanları sona bırak, "+N kesinti daha" satırı ekle
    let goster = kartlar, fazla = v.su.length - kartlar.length;
    const yuks = (c) => (siki ? sikiH(c) : c.h0);
    while (goster.length > 1 && goster.reduce((a, c) => a + yuks(c) + 24, -24) + (fazla > 0 ? 70 : 0) > ALAN_ALT - ALAN_UST) { goster = goster.slice(0, -1); fazla++; }
    const top = goster.reduce((a, c) => a + yuks(c) + (siki ? 24 : 28), siki ? -24 : -28) + (fazla > 0 ? 70 : 0);
    let y = Math.max(ALAN_UST, Math.round(ALAN_UST + (ALAN_ALT - ALAN_UST - top) / 2) - 20);
    const saatIk = (x, yy) => `<circle cx="${x}" cy="${yy}" r="13" fill="none" stroke="${P.turuncu}" stroke-width="3"/><path d="M${x} ${yy - 7} V${yy} L${x + 6} ${yy + 4}" stroke="${P.turuncu}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const ks = goster.map((c) => {
      const { k, ilce, cip, cs, h0 } = c;
      let o;
      if (siki) {
        const h = sikiH(c);
        const bit = k.bitis ? bitisYaz(k.bitis) : 'Bitiş belirsiz';
        o = `${kart(56, y, W - 112, h, 36)}${td(96, y + 34 + 40, kisaltGenislik(ilce, 44, W - 112 - 80 - genislik(bit, 25) - 60), 44, SIYAH, 700, 'letter-spacing="-1"')}${t(W - 96, y + 34 + 36, bit, 25, P.turuncu, 600, 'text-anchor="end"')}${saatIk(W - 96 - genislik(bit, 25) * 0.95 - 22, y + 34 + 27)}`;
        const c0 = y + 34 + 50 + 18;
        for (const ci of cip) o += `<rect x="${96 + ci.x}" y="${c0 + ci.sat * 58}" width="${ci.w}" height="46" rx="23" fill="${ACIK}" fill-opacity="${P.acikOp ?? 1}"/>${t(96 + ci.x + 20, c0 + ci.sat * 58 + 31, ci.m, 24, SIYAH, 500)}`;
        y += h + 24;
        return o;
      }
      o = `${kart(56, y, W - 112, h0, 40)}<rect x="96" y="${y + 40}" width="180" height="44" rx="22" fill="${P.mavi}" fill-opacity="${koyu ? 0.22 : 0.12}"/>${t(186, y + 70, 'Su kesintisi', 22, P.mavi, 600, 'text-anchor="middle"')}${td(96, y + 146, ilce, 50, SIYAH, 700, 'letter-spacing="-1"')}`;
      const c0 = y + 176;
      for (const ci of cip) o += `<rect x="${96 + ci.x}" y="${c0 + ci.sat * 60}" width="${ci.w}" height="48" rx="24" fill="${ACIK}" fill-opacity="${P.acikOp ?? 1}"/>${t(96 + ci.x + 20, c0 + ci.sat * 60 + 32, ci.m, 24, SIYAH, 500)}`;
      const by = c0 + cs * 60 + (cs ? 12 : 0) + 34;
      o += `${saatIk(110, by - 9)}${t(136, by, k.bitis ? `Tahmini bitiş: ${bitisYaz(k.bitis)}` : 'Bitiş saati duyurulmadı', 27, P.turuncu, 600)}`;
      y += h0 + 28;
      return o;
    }).join('') + (fazla > 0 ? t(W / 2, y + 36, `+${fazla} kesinti daha · mersinanlik.com/kesintiler`, 26, P.mavi, 600, 'text-anchor="middle"') : '');
    const bos = `<circle cx="${W / 2}" cy="640" r="100" fill="${P.yesil}"/><path d="M${W / 2 - 40} 642 l26 26 l54 -58" stroke="#fff" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${td(W / 2, 830, 'Kesinti yok', 64, SIYAH, 700, 'text-anchor="middle" letter-spacing="-1.5"')}${t(W / 2, 880, 'Bugün için duyurulmuş su kesintisi bulunmuyor.', 27, GRI, 500, 'text-anchor="middle"')}`;
    cikti.push(await ciz(`${svgAc}${ust('Kesintiler', v.su.length ? `${v.su.length} aktif su kesintisi · MESKİ` : '')}${v.su.length ? ks : bos}${alt(1 + eczSayfaSayisi)}</svg>`, '3-kesinti.jpg'));
  }

  // 4) Fiyatlar: Borsa uygulaması gibi renkli değişim etiketleri
  {
    let pg = {}, ag = {};
    try { pg = JSON.parse(fs.readFileSync('data/piyasa-gecmis.json', 'utf8')).gunler || {}; } catch {}
    try { ag = JSON.parse(fs.readFileSync('data/akaryakit-gecmis.json', 'utf8')).gunler || {}; } catch {}
    const po = oncekiGun(pg, v.bugun) || {}, ao = oncekiGun(ag, v.bugun) || {};
    const gruplar = [
      ['Akaryakıt', [['Benzin', v.yakit?.benzin, ao.benzin, 2, 'TL'], ['Motorin', v.yakit?.motorin, ao.motorin, 2, 'TL'], ['LPG', v.yakit?.lpg, ao.lpg, 2, 'TL']]],
      ['Altın', [['Gram altın', v.gram?.satis, po.GRA, 0, 'TL'], ['Çeyrek altın', v.ceyrek?.satis, po.CEYREKALTIN, 0, 'TL']]],
      ['Döviz', [['Dolar', v.usd?.satis, po.USD, 2, 'TL'], ['Euro', v.eur?.satis, po.EUR, 2, 'TL']]],
    ];
    let y = 270, out = '';
    const RH = 92;
    for (const [ad, satirlar] of gruplar) {
      const ok = satirlar.filter((r) => Number.isFinite(r[1]));
      if (!ok.length) continue;
      out += t(84, y + 20, ad.toLocaleUpperCase('tr-TR'), 21, GRI, 600, 'letter-spacing="1"');
      y += 38;
      out += kart(56, y, W - 112, ok.length * RH, 36);
      ok.forEach(([isim, d, o, k], i) => {
        const yy = y + i * RH;
        const dg = degisimOku(d, o);
        const renk = !dg || dg.yon === 0 ? P.notr : dg.yon > 0 ? P.kirmizi : P.yesil;
        const etiket = !dg ? '—' : dg.yon === 0 ? '0,00' : `${dg.yon > 0 ? '+' : '−'}${tl(Math.abs(dg.f), k)}`;
        const ew = 150;
        out += `${t(96, yy + 58, isim, 32, SIYAH, 600)}${t(W - 96 - ew - 24, yy + 58, `${tl(d, k)} TL`, 32, SIYAH, 600, 'text-anchor="end"')}<rect x="${W - 96 - ew}" y="${yy + 22}" width="${ew}" height="50" rx="12" fill="${renk}"/>${t(W - 96 - ew / 2, yy + 56, etiket, 26, '#FFFFFF', 600, 'text-anchor="middle"')}${i < ok.length - 1 ? `<rect x="96" y="${yy + RH - 1}" width="${W - 192}" height="1.5" fill="${CIZGI}" fill-opacity="${P.cizgiOp ?? 1}"/>` : ''}`;
      });
      y += ok.length * RH + 34;
    }
    cikti.push(await ciz(`${svgAc}${ust('Fiyatlar', 'Dünkü fiyata göre değişim')}${out}${alt(2 + eczSayfaSayisi)}</svg>`, '4-fiyat.jpg'));
  }

  // 5) Günün haberleri: Apple News benzeri kartlar
  {
    const skor = igSkorOku();
    const adaylar = haberler().filter((h) => !h.genel && h.durum === 'yayinda' && !(h.riskNedenleri || []).length && !AYAR.haricKategori.has(h.kategori) && !karanlikMi(h) && !bultenMi(h) && Date.now() - Date.parse(h.ilkGorulme) < 24 * 36e5 && kapakAdresi(h)?.src && !kapakAdresi(h).cizim)
      .sort((a, b) => ((skor[b.id]?.s ?? 5) * 2 + (b.kaynaklar?.length || 1)) - ((skor[a.id]?.s ?? 5) * 2 + (a.kaynaklar?.length || 1)));
    const sec = [];
    for (const h of adaylar) { if (sec.length >= 3) break; if (!sec.some((x) => benzerMi(x, h))) sec.push(h); }
    v.yzGorsel = sec.some(yzKapakMi); // haber sayfasındaki küçük görseller
    let y = 268, out = '';
    const KH = 236;
    for (const h of sec) {
      out += kart(56, y, W - 112, KH, 36);
      try {
        const dosya = path.join('public', kapakAdresi(h).src);
        out += `<clipPath id="a${h.id}"><rect x="76" y="${y + 20}" width="196" height="196" rx="24"/></clipPath><image clip-path="url(#a${h.id})" href="data:image/jpeg;base64,${(await sharp(dosya).resize(196, 196, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88 }).toBuffer()).toString('base64')}" x="76" y="${y + 20}" width="196" height="196"/>`;
      } catch {}
      const kat = KAT[h.kategori] || GUNDEM;
      const sat = satirlara(temizBaslik(h.baslik), 30, W - 112 - 260 - 30).slice(0, 4);
      out += `${t(300, y + 62, kat.ad, 22, kat.renk === '#3E4C6E' ? MAVI : kat.renk, 600)}${sat.map((s2, i) => t(300, y + 104 + i * 38, s2, 30, SIYAH, 600)).join('')}`;
      y += KH + 22;
    }
    const etk = (servis.etkinlik?.liste || []).filter((e) => e.tarih === v.bugun)[0];
    if (etk) {
      const m = `${etk.saat ? etk.saat.replace(':', '.') + ' · ' : ''}${etk.baslik.replace(/^Mersin Büyükşehir Belediyesi\s*/i, '').replace(/[!'’]?\s*(de|da)?\s*buluşalım!?\.?$/i, '')}`;
      const ss = satirlara(m, 28, W - 112 - 80).slice(0, 2);
      const eh = 82 + ss.length * 38;
      out += `${kart(56, y, W - 112, eh, 36)}${t(96, y + 52, 'Bu akşam', 22, P.mor, 600)}${ss.map((s2, i) => t(96, y + 96 + i * 38, s2, 28, SIYAH, 600)).join('')}`;
    }
    cikti.push(await ciz(`${svgAc}${ust('Günün haberleri', '')}${out}${alt(3 + eczSayfaSayisi)}</svg>`, '5-haber.jpg'));
  }
  return cikti;
}

function sabahSirasi(platform, d, simdi = Date.now()) {
  if (simdi < Date.parse(AYAR[platform].baslangic)) return false;
  const dk = trDakika(simdi);
  if (dk < AYAR.sabah.bas || dk > AYAR.sabah.bit) return false;
  return (d.sabah || {})[platform] !== trGun(simdi);
}


// ---------- Kaliteli görsel yükseltmesi (site üretilmeden önce çalışır) ----------
const PREMIUM_DOSYA = 'data/gorsel-premium.json';
function kotaOku() {
  let k = {};
  try { k = JSON.parse(fs.readFileSync(PREMIUM_DOSYA, 'utf8')); } catch {}
  if (k.gun !== trGun()) k = { gun: trGun(), sayi: 0, manset: 0, toplam: k.toplam || 0, ay: k.ay || {} };
  return k;
}
function kotaYaz(k) { fs.writeFileSync(PREMIUM_DOSYA, JSON.stringify(k, null, 1)); }

// Gerçek fotoğrafı (kurum fotoğrafı, yer/stok fotoğrafı) olan haber yükseltilmez; zaten kaliteliyse de
function yukseltilmeli(h, pro = false) {
  if (h.gorselKalite === 'pro' || (!pro && h.gorselKalite === 'premium')) return false;
  const k = kapakAdresi(h);
  if (k.kurum) return false;
  if (/^\/foto\//.test(k.src)) return false;
  return true;
}

async function gorselYukselt() {
  if (!premiumHazirMi()) return console.log('Kaliteli görsel: Vertex girişi ya da GEMINI_GORSEL_KEY yok, atlandı.');
  console.log('Kaliteli görsel yolu:', premiumYolu());
  const veri = JSON.parse(fs.readFileSync('data/haberler.json', 'utf8'));
  const tum = veri.hikayeler || [];
  const d = durumOku();
  const k = kotaOku();
  const ay = trGun().slice(0, 7);
  let degisti = false;
  const harca = async (h, oran, neden, pro = false) => {
    if (k.sayi >= AYAR.premium.gunluk) return false;
    if (pro && (k.pro || 0) >= AYAR.premium.proGunluk) pro = false;
    try {
      await premiumUret(h, oran, { pro });
      if (pro) k.pro = (k.pro || 0) + 1;
      k.sayi++; k.toplam = (k.toplam || 0) + 1; k.ay[ay] = (k.ay[ay] || 0) + 1;
      degisti = true;
      console.log(`Kaliteli görsel (${neden}, ${oran}${pro ? ', en iyi model' : ''}): ${h.baslik}`);
      return true;
    } catch (e) {
      console.log(`Kaliteli görsel üretilemedi (${neden}): ${e.message}`);
      return false;
    }
  };
  const bul = (id) => tum.find((x) => x.id === id);
  // 1) Sırası gelen ya da yarım saat içinde gelecek sosyal medya paylaşımları
  const yakinda = (p) => !siraGeldi(p, d) || !siraGeldi(p, d, Date.now() + 35 * 60e3);
  if (yakinda('instagram')) await igPuanla(d);
  const secilen = new Set();
  for (const p of ['facebook', 'instagram']) {
    if (!yakinda(p)) continue;
    const a = aday(p, d);
    if (!a) continue;
    const h = bul(a.id);
    // Facebook: paylaşılacak görsel en iyi modelle (günlük sınır AYAR.premium.proGunluk)
    const proKaldi = (k.pro || 0) < AYAR.premium.proGunluk;
    if (p === 'facebook' && proKaldi && yukseltilmeli(h, true) && !secilen.has(h.id)) await harca(h, '16:9', p, true);
    else if (yukseltilmeli(h) && !secilen.has(h.id)) await harca(h, '16:9', p);
    secilen.add(h.id);
    // Instagram kartı: dikey görsel en iyi modelle
    const dikeyVar = h.dikeyGorsel || fs.existsSync(path.join('public/uretilen/dikey', `${h.id}.webp`));
    if (p === 'instagram' && (!dikeyVar || (h.dikeyKalite !== 'pro' && (k.pro || 0) < AYAR.premium.proGunluk))) {
      const kk = kapakAdresi(h);
      if (!kk.kurum && !/^\/foto\//.test(kk.src)) await harca(h, '4:5', 'instagram kartı', true);
    }
  }
  // 2) Ana sayfa manşetinin ilk sıraları (günde en fazla 6)
  const mersin = tum.filter((x) => x.durum === 'yayinda' && !x.genel);
  for (const h of mansetleriSec(mersin, Date.now()).slice(0, AYAR.premium.mansetIlk)) {
    if (k.manset >= AYAR.premium.manset) break;
    if (!yukseltilmeli(h)) continue;
    if (await harca(h, '16:9', 'manşet')) k.manset++;
  }
  if (degisti) fs.writeFileSync('data/haberler.json', JSON.stringify(veri, null, 1));
  kotaYaz(k);
  console.log(`Kaliteli görsel: bugün ${k.sayi}/${AYAR.premium.gunluk} (en iyi model ${k.pro || 0}/${AYAR.premium.proGunluk}), bu ay ${k.ay[ay] || 0}`);
}

// ---------- Modlar ----------
async function kontrol() {
  const ben = await graph('/me?fields=id,name');
  console.log('Jeton sahibi:', ben.name, `(${ben.id})`);
  const { sayfa, ig } = await hesaplar();
  console.log('Facebook sayfası:', sayfa.name, `(${sayfa.id})`);
  console.log('Instagram:', ig ? `@${ig.username} (${ig.id})` : 'BAĞLI DEĞİL');
  const d = durumOku();
  for (const p of ['facebook', 'instagram']) console.log(`${p}:`, siraGeldi(p, d) || 'sıra geldi', '| aday:', aday(p, d)?.baslik || '-');
}

async function hazirla() {
  const d = durumOku();
  d.kuyruk = {};
  // Sabah kartı: aynı çalışmada o platformda haber paylaşılmaz
  const sabahPlatform = ['facebook', 'instagram'].filter((p) => sabahSirasi(p, d));
  if (sabahPlatform.length) {
    const v = sabahVerisi();
    if (v.eczane) {
      fs.mkdirSync(KART_KLASORU, { recursive: true });
      await sabahKartiCiz(v, path.join(KART_KLASORU, `sabah-${v.bugun}.jpg`));
      d.kuyruk.sabah = { gun: v.bugun, platformlar: sabahPlatform };
      // 16 Ara 2026: sabah kartı 5 sayfalık kaydırmalı gönderi (harman tema); çizilemezse tek kart kullanılır
      try {
        const dosyalar = await sabahAppleCiz(v, path.join(KART_KLASORU, `sabah-${v.bugun}`), { harman: true });
        d.kuyruk.sabah.sayfalar = dosyalar.map((f) => path.basename(f));
        d.kuyruk.sabah.yz = !!v.yzGorsel;
        if (v.hikaye) d.kuyruk.sabah.hikaye = v.hikaye;
      } catch (e) {
        console.log('Sabah carousel çizilemedi, tek kart kullanılacak:', e.message);
      }
    }
  }
  const sabahta = (p) => d.kuyruk.sabah?.platformlar.includes(p);
  const fbNeden = sabahta('facebook') ? 'sabah kartı sırada' : siraGeldi('facebook', d);
  if (!fbNeden) {
    await igPuanla(d);
    const h = aday('facebook', d);
    if (h) d.kuyruk.facebook = h.id;
  }
  const igNeden = sabahta('instagram') ? 'sabah kartı sırada' : siraGeldi('instagram', d);
  if (!igNeden) {
    await igPuanla(d);
    const h = aday('instagram', d);
    if (h) {
      fs.mkdirSync(KART_KLASORU, { recursive: true });
      const liste = AYAR.denenenTasarimlar;
      const tasarim = liste[(d.instagram || []).length % liste.length];
      await kartCiz(h, path.join(KART_KLASORU, `${h.id}.jpg`), tasarim);
      d.kuyruk.instagram = h.id;
      d.kuyruk.tasarim = tasarim;
    }
  }
  console.log('Sosyal kuyruk:', JSON.stringify(d.kuyruk), '| FB:', fbNeden || 'hazır', '| IG:', igNeden || 'hazır');
  durumYaz(d);
}

// Instagram'daki son gönderileri kayıtla eşleştirir: hata dönüp yine de yayına girmiş gönderiler kayda geçer,
// böylece aynı haber ikinci kez paylaşılmaz.
const baslikAnahtar = (t) => (t || '').toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]/g, '').slice(0, 60);
async function igEsitle(d, ig, tum) {
  try {
    const m = await graph(`/${ig.id}/media?fields=id,caption,timestamp&limit=25`);
    const kayitli = new Set((d.instagram || []).map((x) => x.id));
    const kayitliGonderi = new Set((d.instagram || []).map((x) => x.gonderi));
    const haberler_ = Object.values(tum).filter((h) => h.baslik);
    let eklenen = 0;
    for (const g of (m.data || []).slice().reverse()) {
      if (kayitliGonderi.has(g.id) || Date.now() - Date.parse(g.timestamp) > 7 * 864e5) continue;
      const a = baslikAnahtar(g.caption);
      // En uzun eşleşen başlık; çok kısa başlıklar (ör. 'Mersin') yanlış eşleşmesin
      const h = haberler_.filter((x) => baslikAnahtar(x.baslik).length >= 15 && a.startsWith(baslikAnahtar(x.baslik)))
        .sort((x, y) => baslikAnahtar(y.baslik).length - baslikAnahtar(x.baslik).length)[0];
      if (!h || kayitli.has(h.id)) continue;
      (d.instagram ||= []).push({ id: h.id, zaman: new Date(Date.parse(g.timestamp)).toISOString(), gonderi: g.id, tasarim: AYAR.tasarim, sonradanKayit: true });
      kayitli.add(h.id); eklenen++;
    }
    d.instagram?.sort((x, y) => Date.parse(x.zaman) - Date.parse(y.zaman));
    if (eklenen) console.log(`Instagram: kayıtta olmayan ${eklenen} gönderi bulundu ve kayda eklendi`);
    return true;
  } catch (e) {
    console.log('Instagram eşitleme yapılamadı:', e.message);
    return false;
  }
}

async function paylas() {
  const d = durumOku();
  const kuyruk = d.kuyruk || {};
  if (!kuyruk.facebook && !kuyruk.instagram && !kuyruk.sabah) return console.log('Sosyal: paylaşılacak bir şey yok.');
  const tum = Object.fromEntries(haberler().map((h) => [h.id, h]));
  const { sayfa, ig } = await hesaplar();

  if (kuyruk.sabah) {
    // 14 Ara 2026: Meta geçici hata verdi (kod 1/2), gün "paylaşıldı" sayılıp atlandı. Artık:
    // görsel adresi yayında mı bakılır, hata olursa aynı çalışmada bir kez daha denenir, olmazsa
    // gün işaretlenmez ve sonraki çalışmada (sabah penceresi boyunca) yeniden denenir.
    const v = sabahVerisi();
    const gorsel = `${SITE.url}/sosyal/sabah-${kuyruk.sabah.gun}.jpg`;
    d.sabah ||= {};
    const sayfaUrl = (kuyruk.sabah.sayfalar || []).map((f) => `${SITE.url}/sosyal/sabah-${kuyruk.sabah.gun}/${f}`);
    const kontrol = (u) => fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(20000) }).then((r) => r.ok).catch(() => false);
    const yayinda = (await kontrol(gorsel)) && (await Promise.all(sayfaUrl.map(kontrol))).every(Boolean);
    if (!yayinda) console.log('Sabah kartı görseli henüz yayında değil, sonraki çalışmada denenecek:', gorsel);
    const ikiKez = async (is) => {
      try { return await is(); } catch (e) {
        console.log('Sabah kartı ilk deneme hatası, 20 sn sonra tekrar:', e.message);
        await new Promise((r) => setTimeout(r, 20000));
        return is();
      }
    };
    if (yayinda && kuyruk.sabah.platformlar.includes('facebook')) {
      try {
        if (sayfaUrl.length > 1) {
          // Albüm: fotoğraflar yayımlanmadan yüklenir, sonra tek gönderide birleştirilir
          await ikiKez(async () => {
            const idler = [];
            for (const u of sayfaUrl) idler.push((await graph(`/${sayfa.id}/photos`, { method: 'POST', govde: { url: u, published: 'false' }, token: sayfa.access_token })).id);
            const fg = await graph(`/${sayfa.id}/feed`, { method: 'POST', govde: { message: sabahMetni(v, 'facebook'), attached_media: JSON.stringify(idler.map((id) => ({ media_fbid: id }))) }, token: sayfa.access_token });
            if (kuyruk.sabah.yz) await fbEtiketle(sayfa, fg.id);
          });
        } else await ikiKez(() => graph(`/${sayfa.id}/photos`, { method: 'POST', govde: { url: gorsel, caption: sabahMetni(v, 'facebook') }, token: sayfa.access_token }));
        d.sabah.facebook = kuyruk.sabah.gun;
        console.log('Facebook sabah kartı paylaşıldı');
      } catch (e) {
        console.log('Facebook sabah kartı paylaşılamadı (sonra yeniden denenecek):', e.message);
      }
    }
    if (yayinda && kuyruk.sabah.platformlar.includes('instagram') && ig) {
      // Hata dönse de yayına girmiş olabilir: önce bugünkü kart hesapta var mı bak
      const zatenVar = async () => {
        try {
          const son = await graph(`/${ig.id}/media?fields=caption,timestamp&limit=6`);
          return (son.data || []).some((m) => /Mersin'de bugün/.test(m.caption || '') && Date.now() - Date.parse(m.timestamp) < 12 * 36e5);
        } catch { return false; }
      };
      if (await zatenVar()) {
        d.sabah.instagram = kuyruk.sabah.gun;
        console.log('Instagram sabah kartı zaten yayında');
      } else {
        try {
          await ikiKez(async () => {
            if (await zatenVar()) return;
            const bekle = async (id) => {
              for (let i = 0; i < 15; i++) {
                const st = await graph(`/${id}?fields=status_code`);
                if (st.status_code === 'FINISHED') return;
                if (st.status_code === 'ERROR') throw new Error('Instagram görseli işlenemedi');
                await new Promise((r) => setTimeout(r, 3000));
              }
            };
            let kap;
            if (sayfaUrl.length > 1) {
              const cocuklar = [];
              for (const u of sayfaUrl) {
                const c = await konteynerAc(ig, { image_url: u, is_carousel_item: 'true' });
                await bekle(c.id);
                cocuklar.push(c.id);
              }
              kap = await igKonteyner(ig, { media_type: 'CAROUSEL', children: cocuklar.join(','), caption: sabahMetni(v, 'instagram') }, kuyruk.sabah.yz);
            } else kap = await konteynerAc(ig, { image_url: gorsel, caption: sabahMetni(v, 'instagram') });
            for (let i = 0; i < 10; i++) {
              const st = await graph(`/${kap.id}?fields=status_code`);
              if (st.status_code === 'FINISHED') break;
              await new Promise((r) => setTimeout(r, 3000));
            }
            await graph(`/${ig.id}/media_publish`, { method: 'POST', govde: { creation_id: kap.id } });
          });
          d.sabah.instagram = kuyruk.sabah.gun;
          console.log('Instagram sabah kartı paylaşıldı');
          if (kuyruk.sabah.hikaye && d.sabah.hikaye !== kuyruk.sabah.gun) {
            try {
              await igHikaye(ig, `${SITE.url}/sosyal/sabah-${kuyruk.sabah.gun}/${kuyruk.sabah.hikaye}`);
              d.sabah.hikaye = kuyruk.sabah.gun;
              console.log('Instagram sabah hikâyesi paylaşıldı');
            } catch (e) { console.log('Instagram sabah hikâyesi paylaşılamadı:', e.message); }
          }
        } catch (e) {
          console.log('Instagram sabah kartı paylaşılamadı (sonra yeniden denenecek):', e.message);
          if (await zatenVar()) d.sabah.instagram = kuyruk.sabah.gun;
          (d.hata ||= {}).instagram = { zaman: new Date().toISOString(), mesaj: e.message.slice(0, 200) };
        }
      }
    }
  }

  if (kuyruk.facebook && tum[kuyruk.facebook]) {
    const h = tum[kuyruk.facebook];
    try {
      const r = await graph(`/${sayfa.id}/feed`, { method: 'POST', govde: { message: facebookMetni(h), link: SITE.url + haberYolu(h) }, token: sayfa.access_token });
      const kayit = { id: h.id, zaman: new Date().toISOString(), gonderi: r.id };
      (d.facebook ||= []).push(kayit);
      console.log('Facebook paylaşıldı:', h.baslik);
      if (yzKapakMi(h)) kayit.yz = await fbEtiketle(sayfa, r.id);
    } catch (e) {
      console.log('Facebook paylaşılamadı:', e.message);
    }
  }

  if (kuyruk.instagram && tum[kuyruk.instagram] && ig) {
    const h = tum[kuyruk.instagram];
    const gorsel = `${SITE.url}/sosyal/${h.id}.jpg`;
    const esit = await igEsitle(d, ig, tum);
    const neden = siraGeldi('instagram', d);
    if (!esit) {
      console.log('Instagram atlandı: eşitleme yapılamadı, kopya riski');
    } else if ((d.instagram || []).some((x) => x.id === h.id)) {
      console.log('Instagram atlandı: bu haber zaten paylaşılmış');
    } else if (neden) {
      console.log('Instagram atlandı:', neden);
    } else try {
      // Kart sitede görünmeden Meta'ya verilirse 9004 hatası dönüyor (23 Ara 2026): en fazla 2 dakika yayına girmesini bekle
      const yayinda = async () => { try { const r = await fetch(gorsel, { method: 'HEAD', signal: AbortSignal.timeout(20000) }); return r.ok && /^image\//.test(r.headers.get('content-type') || ''); } catch { return false; } };
      for (let i = 0; i < 12 && !(await yayinda()); i++) { console.log('Instagram kartı henüz sitede değil, bekleniyor'); await new Promise((r) => setTimeout(r, 10000)); }
      const kap = await igKonteyner(ig, { image_url: gorsel, caption: instagramMetni(h) }, yzKartMi(h));
      // Medya hazır olana kadar kısa bekleme
      for (let i = 0; i < 10; i++) {
        const s = await graph(`/${kap.id}?fields=status_code`);
        if (s.status_code === 'FINISHED') break;
        if (s.status_code === 'ERROR') throw new Error('Instagram görseli işleyemedi');
        await new Promise((r) => setTimeout(r, 3000));
      }
      const r = await graph(`/${ig.id}/media_publish`, { method: 'POST', govde: { creation_id: kap.id } });
      const kayit = { id: h.id, zaman: new Date().toISOString(), gonderi: r.id, tasarim: kuyruk.tasarim || AYAR.tasarim };
      (d.instagram ||= []).push(kayit);
      console.log('Instagram paylaşıldı:', h.baslik);
      if (yzKartMi(h)) {
        try { kayit.yz = (await graph(`/${r.id}?fields=is_ai_generated`)).is_ai_generated === true; console.log('Instagram AI etiketi:', kayit.yz); } catch (e) { console.log('Instagram AI etiketi okunamadı:', e.message); }
      }
      if (d.hata) delete d.hata.instagram;
    } catch (e) {
      console.log('Instagram paylaşılamadı:', e.message);
      (d.hata ||= {}).instagram = { zaman: new Date().toISOString(), mesaj: e.message.slice(0, 200) };
      await new Promise((r) => setTimeout(r, 8000));
      await igEsitle(d, ig, tum); // hata dönse de yayına girdiyse kayda geçsin
    }
  }
  d.kuyruk = {};
  durumYaz(d);
}

// A/B karşılaştırması: her tasarımın ortalama beğeni ve yorum sayısı
async function karsilastir() {
  const d = durumOku();
  const sonuc = {};
  for (const g of d.instagram || []) {
    if (!g.gonderi) continue;
    try {
      const m = await graph(`/${g.gonderi}?fields=like_count,comments_count`);
      const t = (sonuc[g.tasarim || '?'] ||= { gonderi: 0, begeni: 0, yorum: 0 });
      t.gonderi++;
      t.begeni += m.like_count || 0;
      t.yorum += m.comments_count || 0;
    } catch {}
  }
  for (const [t, v] of Object.entries(sonuc)) console.log(`Tasarım ${t.toUpperCase()}: ${v.gonderi} gönderi, ortalama ${(v.begeni / v.gonderi).toFixed(1)} beğeni, ${(v.yorum / v.gonderi).toFixed(1)} yorum`);
  return sonuc;
}

const mod = process.argv[2];
if (mod === '--sabah-kart') {
  const v = sabahVerisi();
  await sabahKartiCiz(v, process.argv[3] || 'sabah.jpg');
  console.log(sabahMetni(v, 'facebook'));
} else if (mod === '--sabah-carousel') {
  console.log(await sabahCarouselCiz(sabahVerisi(), process.argv[3] || 'sabah-carousel'));
} else if (mod === '--sabah-apple') {
  console.log(await sabahAppleCiz(sabahVerisi(), process.argv[3] || 'sabah-apple', { koyu: process.argv[4] === 'koyu', harman: process.argv[4] === 'harman' }));
} else if (mod === '--kart') {
  // Deneme: node src/sosyal.js --kart <haber-id|ilk> çıktı.jpg
  const id = process.argv[3];
  const h = id && id !== 'ilk' ? haberler().find((x) => x.id === id) : haberler().find((x) => !x.genel && kapakAdresi(x)?.src);
  await kartCiz(h, process.argv[4] || 'kart.jpg', process.argv[5] || AYAR.tasarim);
  console.log('Kart çizildi:', h.baslik);
} else if (mod === '--gorsel-dene') {
  // Tek görsel üretip kaydetmeden boyutunu yazar (bağlantı testi; 1 görsel ücreti)
  const h = haberler().find((x) => !x.genel && x.durum === 'yayinda');
  const kopya = { ...h, id: 'deneme-' + h.id };
  try {
    const yol = await premiumUret(kopya, '16:9');
    console.log('Kaliteli görsel denemesi BAŞARILI:', premiumYolu(), yol, fs.statSync(yol).size, 'bayt');
    fs.unlinkSync(yol);
  } catch (e) {
    console.log('Kaliteli görsel denemesi BAŞARISIZ:', premiumYolu(), e.message.slice(0, 300));
  }
} else if (mod === '--gorsel') {
  try { await gorselYukselt(); } catch (e) { console.log('Kaliteli görsel hata:', e.message); }
} else if (['--kontrol', '--hazirla', '--paylas', '--karsilastir', '--hikaye-dene'].includes(mod)) {
  if (!TOKEN) {
    console.log('Sosyal: META_TOKEN yok, atlandı.');
    process.exit(0);
  }
  try {
    if (mod === '--kontrol') await kontrol();
    if (mod === '--hazirla') await hazirla();
    if (mod === '--paylas') await paylas();
    if (mod === '--karsilastir') await karsilastir();
    if (mod === '--hikaye-dene') {
      const { ig } = await hesaplar();
      console.log('Hikâye denemesi (yayınlanmadı):', await igHikaye(ig, `${SITE.url}${process.argv[3]}`, { dene: true }));
    }
  } catch (e) {
    console.log('Sosyal hata:', e.message);
  }
}
