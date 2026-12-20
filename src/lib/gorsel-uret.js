// Habere özel temsili görseli yapay zekâ ile üretir.
// Öncelik: Cloudflare Workers AI (FLUX.1 schnell, günlük ücretsiz kota), yoksa Gemini.
// Görseller public/uretilen/<haber-id>.webp olarak saklanır ve sitede
// "Temsili · Yapay zekâ" etiketiyle gösterilir. Haber silinince görseli de silinir.
//
// Ortam değişkenleri: GEMINI_API_KEY, GEMINI_GORSEL_MODEL (varsayılan: gemini-2.5-flash-image)
// Maliyet kontrolü: config.js → AYAR.gunlukGorselLimiti

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ILCELER } from '../config.js';
import { jsonYaz } from './gemini.js';
import { yerFotosu } from '../fotolar.js';
import { FIYAT, butceVar, harcamaYaz } from './harcama.js';

const MODEL = process.env.GEMINI_GORSEL_MODEL || 'gemini-2.5-flash-image';
export const URETILEN_KLASOR = path.resolve('public/uretilen');

const KURALLAR = `Create ONE single realistic photograph (a plain photo only — NOT a news article, web page, newspaper, screenshot, poster, collage or layout) illustrating the topic described below.
Rules (must follow):
- Setting: Mersin, a Mediterranean coastal city in southern Turkey (palm trees, sea, Taurus mountains, Turkish street signs without readable text) unless the headline is clearly about somewhere else.
- Show the TOPIC of the news, not a specific real event. Realistic editorial photo style, natural light, horizontal 16:9 composition, no borders.
- Do NOT depict any real, identifiable person (no politicians, officials, celebrities, athletes). People only as anonymous figures: from behind, at a distance, or out of focus.
- NO text, letters, numbers, logos, watermarks, captions, headlines, titles or brand names anywhere in the image. The photo fills the whole frame edge to edge, no white areas, no panels.
- NO blood, injuries, dead bodies, weapons being used, violence or fear. For accidents, crime or disasters show a calm, symbolic scene instead (e.g. emergency vehicle lights at a distance, police tape on an empty street, an ambulance parked outside a hospital).
- NO children in any sensitive or negative context.
- Nothing political or partisan: no party flags, symbols or rallies with banners.
- NO football/sports team jerseys, kits, scarves or club-coloured striped shirts (they look like a real, possibly wrong club). For sports news show neutral things instead: an empty stadium, a pitch, a plain white ball, a goal net, anonymous players far away in plain single-colour training bibs.`;

// Birden fazla hesap kullanılabilir: GEMINI_API_KEY ve GEMINI_API_KEY_2.
// İlkinin kotası/kredisi bitince ikincisine geçilir.
const ANAHTARLAR = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2].filter(Boolean);
let sira = 0;

const CF_HESAP = process.env.CLOUDFLARE_ACCOUNT_ID;
const CF_ANAHTAR = process.env.CLOUDFLARE_API_TOKEN;
const CF_HAZIR = Boolean(CF_HESAP && CF_ANAHTAR) && process.env.GORSEL_SAGLAYICI !== 'gemini';

export function gorselUretimHazirMi() {
  return premiumHazirMi() || CF_HAZIR || ANAHTARLAR.length > 0;
}

// ---- Cloudflare Workers AI ----
async function cfCalistir(model, girdi) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_HESAP}/ai/run/${model}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_ANAHTAR}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(girdi),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`Cloudflare AI HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).result;
}

const SAHNE_TALIMATI = `You write prompts for an image generator for a Turkish local news website in Mersin, Turkey.
Given a Turkish news headline, describe ONE calm, realistic photo scene (max 45 words, English) that illustrates the TOPIC.
Rules: no real or identifiable people (people only small, from behind or far away); no text, signs, logos or flags; no blood, weapons, violence, injured people or bodies — for accidents/crime use symbolic scenes (emergency lights at a distance, an empty street with police tape, an ambulance parked); no children in negative contexts; nothing political (no party symbols, rallies); no sports team jerseys, kits, scarves or club-coloured striped shirts — for sports use a stadium, pitch, ball or goal net.
The main subject must clearly show the news topic (e.g. the service, the building type, the vehicles, the activity). Local Mersin details (palm trees, sea, Taurus mountains, citrus orchards) only as background and only when natural — do not default to sea promenades or sunsets. Prefer ordinary daytime light.
Reply with the scene description only.`;

async function cfUret(hikaye) {
  // Sahne tarifini ücretsiz Gemini yazar (Cloudflare kotası sadece görsele harcansın)
  let sahne = hikaye.baslik;
  try {
    const j = await jsonYaz(`${SAHNE_TALIMATI}\nReturn JSON only: {"sahne": "..."}`, `Headline: "${hikaye.baslik}"\nCategory: ${hikaye.kategori}\nPlace: ${ilceMetni(hikaye)}${hikaye.ozet ? `\nSummary (Turkish): ${hikaye.ozet}` : ''}`, { sicaklik: 0.4, sadeceGemini: true });
    if (j?.sahne) sahne = String(j.sahne).trim();
  } catch {}
  const prompt = `${sahne}. Realistic editorial news photograph, natural daylight, wide shot, sharp focus, no text, no letters, no watermark.`;
  const sonuc = await cfCalistir('@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 6 });
  if (!sonuc?.image) throw new Error('Görsel dönmedi');
  return { veri: Buffer.from(sonuc.image, 'base64'), prompt };
}

function ilceMetni(hikaye) {
  const adlar = hikaye.ilceler.map((s) => ILCELER.find((i) => i.slug === s)?.ad).filter(Boolean);
  return adlar.length ? `Mersin, ${adlar.join(', ')} district` : hikaye.genel ? 'Turkey' : 'Mersin';
}

export const ucretsizHazirMi = () => CF_HAZIR;

export async function gorselUret(hikaye, { ucretsiz = false } = {}) {
  hikaye.gorselKaynak = 'yz';
  // Öncelik: kaliteli model (Vertex AI, Google deneme kredisinden). Hata verirse ücretsiz yola düşer.
  // ucretsiz: günlük kaliteli kota dolduysa doğrudan ücretsiz Cloudflare modeli
  if (premiumHazirMi() && !(ucretsiz && CF_HAZIR)) {
    try {
      await premiumUret(hikaye, '16:9');
      return hikaye.gorsel;
    } catch (e) {
      console.warn(`! Kaliteli görsel olmadı, ücretsiz yola geçiliyor: ${String(e.message).slice(0, 120)}`);
      if (!CF_HAZIR && !ANAHTARLAR.length) throw e;
    }
  }
  if (CF_HAZIR) {
    const { veri, prompt } = await cfUret(hikaye);
    const sorun = await gorselDenetle(veri);
    if (sorun) throw new Error(`Görsel denetimden geçmedi: ${sorun}`);
    return kaydet(hikaye, veri, prompt);
  }
  for (;;) {
    try {
      return await tekDeneme(hikaye, ANAHTARLAR[sira]);
    } catch (e) {
      // Kota/kredi bitti ve başka anahtar varsa onunla dene
      if (/HTTP (403|429)/.test(e.message) && sira < ANAHTARLAR.length - 1) {
        sira++;
        continue;
      }
      throw e;
    }
  }
}

async function tekDeneme(hikaye, anahtar) {
  const metin = `${KURALLAR}\n\nHeadline (Turkish): "${hikaye.baslik}"\nTopic category: ${hikaye.kategori}\nLocation: ${ilceMetni(hikaye)}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': anahtar },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: metin }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9' } },
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`Gemini görsel HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const parca = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!parca) throw new Error(`Görsel dönmedi (${json?.candidates?.[0]?.finishReason || json?.promptFeedback?.blockReason || 'bilinmiyor'})`);
  return kaydet(hikaye, Buffer.from(parca.inlineData.data, 'base64'));
}

// Kurumun kendi haber fotoğrafını indirip saklar
export async function kurumFotosuIndir(hikaye, url, kaynakAd) {
  const res = await fetch(url, { headers: { 'User-Agent': 'MersinAnlikBot/1.0 (+https://mersinanlik.com)' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Foto HTTP ${res.status}`);
  const dosya = await kaydet(hikaye, Buffer.from(await res.arrayBuffer()));
  hikaye.gorselKaynak = kaynakAd;
  return dosya;
}

async function kaydet(hikaye, veri, prompt = '') {
  fs.mkdirSync(URETILEN_KLASOR, { recursive: true });
  const dosya = `${hikaye.id}.webp`;
  await sharp(veri).resize({ width: 1200, height: 675, fit: 'cover' }).webp({ quality: 74 }).toFile(path.join(URETILEN_KLASOR, dosya));
  if (prompt) hikaye.gorselPrompt = prompt.slice(0, 400);
  return dosya;
}

// Hangi haberlere görsel üretilsin: yayındaki, Mersin haberi, son 12 saat;
// önce çok kaynaklı (önemli) olanlar, sonra en yeniler.
// Ücretsiz kota günde ~40 görsele yetiyor: öncelik birden çok sitenin yazdığı ya da kendi yazımız olan haberler
export function gorselAdaylari(hikayeler, simdi = Date.now()) {
  return hikayeler
    .filter((h) => h.durum === 'yayinda' && !h.gorsel && !h.gorselHatasi && !yerFotosu(h))
    .filter((h) => simdi - new Date(h.ilkGorulme).getTime() < 8 * 36e5)
    // Kaliteli model açıkken: bütün Mersin haberleri + birden çok kaynağın yazdığı Türkiye haberleri.
    // Ücretsiz kotada sadece önemli Mersin haberleri.
    .filter((h) => {
      const kaynak = new Set(h.kaynaklar.map((k) => k.ad)).size;
      if (h.genel) return premiumHazirMi() && kaynak >= 2;
      return premiumHazirMi() || kaynak >= 2 || h.metin || h.trend;
    })
    .sort((a, b) => Number(Boolean(a.genel)) - Number(Boolean(b.genel)) || b.kaynaklar.length - a.kaynaklar.length || new Date(b.ilkGorulme) - new Date(a.ilkGorulme));
}

// Artık hiçbir habere ait olmayan görselleri siler (7 günü dolan haberler)
export function sahipsizleriSil(hikayeler) {
  if (!fs.existsSync(URETILEN_KLASOR)) return 0;
  const kullanilan = new Set(hikayeler.map((h) => h.gorsel).filter(Boolean));
  let n = 0;
  for (const f of fs.readdirSync(URETILEN_KLASOR)) {
    if (f.endsWith('.webp') && !kullanilan.has(f)) {
      fs.unlinkSync(path.join(URETILEN_KLASOR, f));
      n++;
    }
  }
  const dikey = path.join(URETILEN_KLASOR, 'dikey');
  if (fs.existsSync(dikey)) {
    const idler = new Set(hikayeler.map((h) => h.id));
    for (const f of fs.readdirSync(dikey)) if (f.endsWith('.webp') && !idler.has(f.replace('.webp', ''))) { fs.unlinkSync(path.join(dikey, f)); n++; }
  }
  return n;
}

// ---------- Kaliteli (ücretli) görsel: Gemini ----------
// Sadece sosyal medyada paylaşılacak ve manşete çıkan haberlerde kullanılır (günlük kota src/sosyal.js'te).
// Anahtar: GEMINI_GORSEL_KEY (faturalandırması açık ayrı proje). Model: GEMINI_PREMIUM_MODEL.
// Öncelik Vertex AI (VERTEX_TOKEN: GitHub'ın anahtarsız Google girişi; Google Cloud deneme kredisi buraya harcanabiliyor),
// yoksa AI Studio anahtarı (GEMINI_GORSEL_KEY).
const PREMIUM_ANAHTAR = process.env.GEMINI_GORSEL_KEY;
const VERTEX_TOKEN = process.env.VERTEX_TOKEN;
const VERTEX_PROJE = process.env.VERTEX_PROJE || 'mersinanlik';
const PREMIUM_MODEL = process.env.GEMINI_PREMIUM_MODEL || 'gemini-2.5-flash-image';
// Sosyal medya paylaşımları için en iyi görsel model (daha pahalı)
const PRO_MODEL = process.env.GEMINI_PRO_GORSEL_MODEL || 'gemini-3-pro-image';
export const DIKEY_KLASOR = path.join(URETILEN_KLASOR, 'dikey');
export const premiumHazirMi = () => Boolean(VERTEX_TOKEN || PREMIUM_ANAHTAR);
export const premiumYolu = () => (VERTEX_TOKEN ? 'vertex' : PREMIUM_ANAHTAR ? 'ai-studio' : null);

async function premiumIste(metin, oran, model = PREMIUM_MODEL) {
  const vertex = Boolean(VERTEX_TOKEN);
  const url = vertex
    ? `https://aiplatform.googleapis.com/v1/projects/${VERTEX_PROJE}/locations/global/publishers/google/models/${model}:generateContent`
    : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(vertex ? { Authorization: `Bearer ${VERTEX_TOKEN}` } : { 'x-goog-api-key': PREMIUM_ANAHTAR }) },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: metin }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: oran } } }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`Gemini görsel HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const parca = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!parca) throw new Error(`Görsel dönmedi (${json?.candidates?.[0]?.finishReason || json?.promptFeedback?.blockReason || 'bilinmiyor'})`);
  return Buffer.from(parca.inlineData.data, 'base64');
}

// oran: '16:9' (site ve Facebook) ya da '4:5' (Instagram kartı)
export async function premiumUret(hikaye, oran = '16:9', { pro = false } = {}) {
  const fiyat = pro ? FIYAT.proGorsel : FIYAT.gorsel;
  if (VERTEX_TOKEN && !butceVar(fiyat)) throw new Error('Günlük/toplam kredi tavanı doldu');
  let sahne = '';
  try {
    const j = await jsonYaz(`${SAHNE_TALIMATI}\nReturn JSON only: {"sahne": "..."}`, `Headline: "${hikaye.baslik}"\nCategory: ${hikaye.kategori}\nPlace: ${ilceMetni(hikaye)}${hikaye.ozet ? `\nSummary (Turkish): ${hikaye.ozet}` : ''}`, { sicaklik: 0.4, sadeceGemini: true });
    if (j?.sahne) sahne = String(j.sahne).trim();
  } catch {}
  const kurallar = oran === '16:9' ? KURALLAR : KURALLAR.replace('horizontal 16:9 composition', 'vertical 4:5 composition with the main subject in the upper two thirds');
  // Başlık metni görsel modeline verilmez: model onu sayfa/başlık olarak resme yazabiliyor (14 Ara 2026 Yenişehir yangını)
  const konu = sahne ? `Scene to show: ${sahne}` : `Topic (Turkish headline, for meaning only — never write it in the image): "${hikaye.baslik}"`;
  const metin = `${kurallar}\n\n${konu}\nTopic category: ${hikaye.kategori}\nLocation: ${ilceMetni(hikaye)}\nQuality: high-end professional photography, sharp detail, true-to-life colors, natural composition. Output only the photograph itself.`;
  let veri;
  for (let deneme = 1; deneme <= 2; deneme++) {
    veri = null;
    ({ veri, pro } = await premiumModelle(metin, oran, pro, fiyat));
    const sorun = await gorselDenetle(veri, { kati: oran !== '16:9' });
    if (!sorun) break;
    console.log(`Görsel denetimi reddetti (${deneme}. deneme, ${hikaye.id}): ${sorun}`);
    if (deneme === 2) throw new Error(`Görsel denetimden geçmedi: ${sorun}`);
  }
  return premiumKaydet(hikaye, veri, oran, pro, sahne);
}

async function premiumModelle(metin, oran, pro, fiyat) {
  let veri;
  if (pro && VERTEX_TOKEN) {
    try {
      veri = await premiumIste(metin, oran, PRO_MODEL);
      harcamaYaz('proGorsel', fiyat);
    } catch (e) {
      // En iyi model deneme hesabına kapalı olabiliyor (403): normal kaliteli modele düş
      if (!/HTTP 403/.test(e.message)) throw e;
      console.log('En iyi görsel model kapalı (deneme hesabı), normal kaliteli model kullanılıyor');
      pro = false;
    }
  }
  if (!veri) {
    veri = await premiumIste(metin, oran, PREMIUM_MODEL);
    if (VERTEX_TOKEN) harcamaYaz('gorsel', FIYAT.gorsel);
  }
  return { veri, pro };
}

// Görselde okunur/uydurma yazı, haber sayfası düzeni, kolaj, beyaz panel ya da bozuk insan var mı?
// Gemini metin modeli resme bakar; sorun varsa kısa açıklama döner, yoksa null. Denetim çalışmazsa (ağ/kota) görsel geçer.
const DENETIM_MODEL = process.env.GEMINI_DENETIM_MODEL || 'gemini-3.5-flash';
const DENETIM_SORU = `Look carefully at this image, including its edges and top area. Answer JSON only with these fields:
{"yazi": "every piece of readable or garbled text/letters you can see, copied as written, or empty string",
 "buyuk_yazi": true if any text line is large or prominent (a headline, title, caption, paragraph, label overlay) rather than a tiny distant shop sign,
 "sayfa": true if the image looks like a web page, article, newspaper, screenshot, poster, document or has white/blank panels, bands or borders,
 "kolaj": true if it contains more than one picture, a split layout or an inset photo,
 "bozuk": true if people, faces, hands or vehicles are clearly deformed,
 "siddet": true if blood, injured or dead people, weapons in use, party flags or political rally symbols are visible (a national flag on a public building is fine),
 "forma": true if a sports team jersey, football kit, club scarf or a shirt with team-like coloured stripes is visible}`;
export async function gorselDenetle(veri, { ham = false, kati = false } = {}) {
  if (!VERTEX_TOKEN && !PREMIUM_ANAHTAR) return null;
  for (let tekrar = 0; tekrar < 2; tekrar++) {
    const s = await denetimTek(veri, ham);
    if (s !== CALISMADI) return s;
    await new Promise((r) => setTimeout(r, 4000));
  }
  return kati ? 'denetim yapılamadı' : null;
}
const CALISMADI = Symbol('calismadi');
async function denetimTek(veri, ham) {
  try {
    const jpg = await sharp(veri).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    const vertex = Boolean(VERTEX_TOKEN);
    const url = vertex
      ? `https://aiplatform.googleapis.com/v1/projects/${VERTEX_PROJE}/locations/global/publishers/google/models/${DENETIM_MODEL}:generateContent`
      : `https://generativelanguage.googleapis.com/v1beta/models/${DENETIM_MODEL}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(vertex ? { Authorization: `Bearer ${VERTEX_TOKEN}` } : { 'x-goog-api-key': PREMIUM_ANAHTAR }) },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: jpg.toString('base64') } }, { text: DENETIM_SORU }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) { console.log(`Görsel denetimi çalışmadı: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`); return CALISMADI; }
    const j = await res.json();
    const yazi = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (VERTEX_TOKEN) harcamaYaz('metin', 0.002);
    const c = JSON.parse(yazi.replace(/^```(json)?|```$/g, '').trim());
    if (ham) console.log('  denetim:', JSON.stringify(c).slice(0, 300));
    const kelime = String(c.yazi || '').split(/\s+/).filter((w) => w.length > 1).length;
    const sorunlar = [];
    if (c.buyuk_yazi || kelime >= 10) sorunlar.push(`görselde yazı var: "${String(c.yazi).slice(0, 60)}"`);
    if (c.sayfa) sorunlar.push('sayfa/düzen görünümü');
    if (c.kolaj) sorunlar.push('kolaj ya da birden çok resim');
    if (c.bozuk) sorunlar.push('bozuk insan/araç');
    if (c.siddet) sorunlar.push('şiddet/siyasi öge');
    if (c.forma) sorunlar.push('takım forması/atkısı');
    return sorunlar.length ? sorunlar.join(', ') : null;
  } catch (e) {
    console.log(`Görsel denetimi çalışmadı: ${e.message}`);
    return CALISMADI;
  }
}

async function premiumKaydet(hikaye, veri, oran, pro, sahne) {
  if (oran === '16:9') {
    fs.mkdirSync(URETILEN_KLASOR, { recursive: true });
    const dosya = `${hikaye.id}.webp`;
    await sharp(veri).resize({ width: 1200, height: 675, fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(URETILEN_KLASOR, dosya));
    hikaye.gorsel = dosya;
    hikaye.gorselKaynak = 'yz';
    hikaye.gorselKalite = pro ? 'pro' : 'premium';
    if (sahne) hikaye.gorselPrompt = sahne.slice(0, 400);
    return path.join(URETILEN_KLASOR, dosya);
  }
  fs.mkdirSync(DIKEY_KLASOR, { recursive: true });
  const yol = path.join(DIKEY_KLASOR, `${hikaye.id}.webp`);
  await sharp(veri).resize({ width: 1080, height: 1350, fit: 'cover' }).webp({ quality: 84 }).toFile(yol);
  hikaye.dikeyGorsel = true;
  if (pro) hikaye.dikeyKalite = 'pro';
  return yol;
}
