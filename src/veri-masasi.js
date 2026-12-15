// Veri Masası: kendi biriktirdiğimiz verilerden düzenli, özgün veri haberleri üretir (data/veri.json → /veri/).
// - Haftalık su kesintisi raporu: her pazartesi, bir önceki hafta (pzt–paz) için.
// - Aylık akaryakıt raporu: her ayın 1'inde, biriken günlük Mersin fiyatlarından (en az 20 günlük veri varsa).
// - Aylık deprem raporu: her ayın 1'inde, Mersin ve 100 km çevresindeki depremlerden.
// Rakamları kod hesaplar; yapay zekâ yalnızca bu rakamlarla metin yazar (yeni sayı ekleyemez, kontrol edilir).
// Kullanım: node src/veri-masasi.js [--simdi]  (--simdi: gün koşulunu beklemeden eksik raporları yazar)
import fs from 'node:fs';
import { jsonYaz } from './lib/gemini.js';
import { ILCELER } from './config.js';
import { mesafeKm } from './lib/uyarilar.js';

const TZ = 'Europe/Istanbul';
const SIMDI = new Date();
const ZORLA = process.argv.includes('--simdi');
const oku = (f, v) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return v; } };
const yazDosya = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
const gunTR = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });
const ilceAd = (s) => ILCELER.find((i) => i.slug === s)?.ad || s;
const sayiTR = (n, b = 0) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: b, minimumFractionDigits: b });
const MERKEZ = { lat: 36.8, lon: 34.63 };

const VERI = 'data/veri.json';
const veri = oku(VERI, { yazilar: [] });
const varMi = (slug) => veri.yazilar.some((y) => y.slug === slug);

// ---------- günlük birikim: akaryakıt ve deprem geçmişi ----------
const servis = oku('data/servisler.json', {});
const AKG = 'data/akaryakit-gecmis.json';
const akg = oku(AKG, { gunler: {} });
const bugun = gunTR(SIMDI);
const ilceler = Object.values(servis.akaryakit?.ilceler || {});
if (ilceler.length) {
  const ort = (k) => ilceler.map((x) => x[k]).filter((v) => v > 0).reduce((a, b, _, arr) => a + b / arr.length, 0);
  akg.gunler[bugun] = { benzin: +ort('benzin').toFixed(2), motorin: +ort('motorin').toFixed(2), lpg: +ort('lpg').toFixed(2) };
  const kes = gunTR(SIMDI.getTime() - 400 * 864e5);
  for (const g of Object.keys(akg.gunler)) if (g < kes) delete akg.gunler[g];
  yazDosya(AKG, akg);
}
const DEG = 'data/deprem-gecmis.json';
const deg = oku(DEG, { liste: [] });
const gorulen = new Set(deg.liste.map((d) => d.t + d.yer));
for (const d of servis.deprem || []) {
  if (!d?.lat || mesafeKm(MERKEZ, { lat: d.lat, lon: d.lon }) > 100) continue;
  const k = { t: d.tarih, yer: d.yer, b: d.buyukluk, d: d.derinlik, lat: d.lat, lon: d.lon, il: d.il };
  if (!gorulen.has(k.t + k.yer)) { deg.liste.push(k); gorulen.add(k.t + k.yer); }
}
deg.liste = deg.liste.filter((d) => SIMDI - Date.parse(d.t) < 400 * 864e5).sort((a, b) => a.t.localeCompare(b.t));
yazDosya(DEG, deg);

// ---------- metin yazımı ----------
const TALIMAT = `Sen Mersin Anlık adlı yerel haber sitesinin Veri Masası editörüsün. Sana bir veri raporunun hesaplanmış rakamları JSON olarak veriliyor.
Bu rakamlardan sade, bilgilendirici, tarafsız bir Türkçe veri haberi yaz.
Kurallar:
- YALNIZCA verilen rakamları kullan. Yeni sayı, yüzde, tarih, yer adı, neden veya yorum uydurma. Rakamları değiştirme, yuvarlama yapma.
- Sebep tahmini yürütme (ör. "altyapı yetersiz" deme). Abartılı sıfat kullanma.
- Sayıları Türkçe yaz (ör. 1.250, 76,77 TL).
- 4 bölüm, her biri 50-110 kelime. İlk bölüm en önemli bulguyla başlasın.
Yalnızca şu JSON'u döndür:
{"baslik": "en çok 80 karakter, haber başlığı", "spot": "1-2 cümle", "aciklama": "meta açıklama, en çok 155 karakter", "bolumler": [{"baslik": "...", "metin": "..."}], "sss": [{"soru": "...", "cevap": "..."}]}`;

// Metinde, verilen rakamlarda olmayan 3+ basamaklı sayı var mı? (uydurma sayı denetimi)
function sayiDenetimi(r, olgular) {
  const izinli = new Set();
  const ekle = (v) => { if (typeof v === 'number') { izinli.add(String(Math.round(v))); izinli.add(sayiTR(v)); izinli.add(sayiTR(v, 2)); izinli.add(String(v).replace('.', ',')); } else if (typeof v === 'string') (v.match(/\d[\d.,]*/g) || []).forEach((x) => izinli.add(x.replace(/[.,]$/, ''))); else if (v && typeof v === 'object') Object.values(v).forEach(ekle); };
  ekle(olgular);
  const metin = [r.baslik, r.spot, ...(r.bolumler || []).map((b) => b.metin), ...(r.sss || []).map((s) => s.cevap)].join(' ');
  const supheli = (metin.match(/\d[\d.,]*\d/g) || []).map((x) => x.replace(/[.,]$/, '')).filter((x) => x.replace(/\D/g, '').length >= 3 && !izinli.has(x) && !/^20\d\d$/.test(x));
  return supheli;
}

async function raporYaz({ slug, tur, olgular, tablo, kaynakNotu, tarih }) {
  if (varMi(slug)) return;
  for (let deneme = 0; deneme < 2; deneme++) {
    const r = await jsonYaz(TALIMAT, JSON.stringify(olgular, null, 1), { sicaklik: 0.3 });
    const kelime = (r?.bolumler || []).map((b) => b.metin).join(' ').split(/\s+/).length;
    const supheli = r ? sayiDenetimi(r, olgular) : ['yanıt yok'];
    if (!r?.baslik || kelime < 180 || supheli.length) { console.log(`Veri Masası: ${slug} reddedildi (kelime ${kelime}, şüpheli sayılar: ${supheli.join(' ')})`); continue; }
    veri.yazilar.push({ slug, tur, baslik: r.baslik, spot: r.spot, aciklama: r.aciklama, bolumler: r.bolumler, sss: r.sss || [], tablo, kaynakNotu, tarih: tarih || SIMDI.toISOString(), otomatik: true });
    yazDosya(VERI, veri);
    console.log(`Veri Masası: yazıldı → ${slug} (${kelime} kelime)`);
    return;
  }
}

// ---------- haftalık su kesintisi raporu ----------
async function kesintiHaftalik() {
  const gun = new Date(SIMDI.toLocaleString('en-US', { timeZone: TZ }));
  if (!ZORLA && !(gun.getDay() === 1 && gun.getHours() >= 9)) return;
  // önceki haftanın pazartesisi (İstanbul)
  const pzt = new Date(gun); pzt.setHours(0, 0, 0, 0); pzt.setDate(pzt.getDate() - ((pzt.getDay() + 6) % 7) - 7);
  const paz = new Date(pzt); paz.setDate(pzt.getDate() + 6);
  const bas = gunTR(pzt.getTime() + 12 * 36e5), son = gunTR(paz.getTime() + 12 * 36e5);
  const slug = `mersin-su-kesintileri-${bas}`;
  if (varMi(slug)) return;
  const kayit = (oku('data/kesinti-gecmis.json', { kayitlar: [] }).kayitlar || []).filter((k) => { const g = gunTR(k.baslangic); return g >= bas && g <= son; });
  if (kayit.length < 3) return console.log('Veri Masası: kesinti verisi yetersiz', kayit.length);
  const once = (oku('data/kesinti-gecmis.json', { kayitlar: [] }).kayitlar || []).filter((k) => { const g = gunTR(k.baslangic); return g >= gunTR(pzt.getTime() - 7 * 864e5 + 12 * 36e5) && g < bas; });
  const saat = (k) => Math.max(0, (Date.parse(k.bitis) - Date.parse(k.baslangic)) / 36e5);
  const ilceS = {}, mahS = {};
  for (const k of kayit) for (const i of k.ilceler || []) {
    ilceS[i.ilce] ||= { sayi: 0, saat: 0 }; ilceS[i.ilce].sayi++; ilceS[i.ilce].saat += saat(k);
    for (const m of i.mahalleler || []) { const a = `${m} (${ilceAd(i.ilce)})`; mahS[a] = (mahS[a] || 0) + 1; }
  }
  const ilceSira = Object.entries(ilceS).sort((a, b) => b[1].sayi - a[1].sayi);
  const enUzun = [...kayit].sort((a, b) => saat(b) - saat(a))[0];
  const ariza = kayit.filter((k) => /arıza/i.test(k.aciklama)).length;
  const olgular = {
    rapor: 'Mersin haftalık su kesintisi raporu (MESKİ duyurularından derlenmiştir)',
    donem: `${new Date(bas).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} – ${new Date(son).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    toplamKesinti: kayit.length,
    oncekiHaftaKesinti: once.length,
    arizaKaynakli: ariza,
    toplamSaat: Math.round(kayit.reduce((a, k) => a + saat(k), 0)),
    etkilenenIlceSayisi: ilceSira.length,
    ilceler: ilceSira.map(([s, v]) => ({ ilce: ilceAd(s), kesinti: v.sayi, toplamSaat: Math.round(v.saat) })),
    enCokKesintiOlanMahalleler: Object.entries(mahS).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => ({ mahalle: m, kesinti: n })),
    enUzunKesinti: { ilce: ilceAd(enUzun.ilceler?.[0]?.ilce), mahalleler: (enUzun.ilceler?.[0]?.mahalleler || []).slice(0, 4).join(', '), saat: Math.round(saat(enUzun)) },
  };
  await raporYaz({
    slug, tur: 'kesinti', olgular,
    tablo: { basliklar: ['İlçe', 'Kesinti', 'Toplam süre (saat)'], satirlar: olgular.ilceler.map((x) => [x.ilce, String(x.kesinti), String(x.toplamSaat)]) },
    kaynakNotu: `Veriler MESKİ'nin ${olgular.donem} arasında yayımladığı su kesintisi duyurularından Mersin Anlık tarafından derlenmiştir. Süreler, duyurulardaki planlanan başlangıç ve bitiş saatlerine göre hesaplanmıştır.`,
  });
}

// ---------- aylık akaryakıt raporu ----------
async function akaryakitAylik() {
  const gun = new Date(SIMDI.toLocaleString('en-US', { timeZone: TZ }));
  if (!ZORLA && gun.getDate() !== 1) return;
  const onceki = new Date(gun.getFullYear(), gun.getMonth() - 1, 1);
  const ay = `${onceki.getFullYear()}-${String(onceki.getMonth() + 1).padStart(2, '0')}`;
  const slug = `mersin-akaryakit-fiyatlari-${ay}`;
  if (varMi(slug)) return;
  const gunler = Object.entries(akg.gunler).filter(([g]) => g.startsWith(ay)).sort();
  if (gunler.length < 20) return console.log('Veri Masası: akaryakıt geçmişi yetersiz', gunler.length);
  const [ilkG, ilk] = gunler[0], [sonG, son] = gunler.at(-1);
  const fark = (k) => +(son[k] - ilk[k]).toFixed(2);
  const yuzde = (k) => +(((son[k] - ilk[k]) / ilk[k]) * 100).toFixed(1);
  const enYuksek = (k) => gunler.reduce((m, [g, v]) => (v[k] > m.v ? { g, v: v[k] } : m), { g: '', v: 0 });
  const ayAd = onceki.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const olgular = {
    rapor: `Mersin ${ayAd} akaryakıt fiyatları raporu (ilçe ortalaması, TL/litre)`,
    ilkGun: ilkG, sonGun: sonG,
    benzin: { ayBasi: ilk.benzin, aySonu: son.benzin, degisimTL: fark('benzin'), degisimYuzde: yuzde('benzin'), enYuksek: enYuksek('benzin') },
    motorin: { ayBasi: ilk.motorin, aySonu: son.motorin, degisimTL: fark('motorin'), degisimYuzde: yuzde('motorin'), enYuksek: enYuksek('motorin') },
    lpg: { ayBasi: ilk.lpg, aySonu: son.lpg, degisimTL: fark('lpg'), degisimYuzde: yuzde('lpg') },
    ornek50Litre: { benzinFarkiTL: +(fark('benzin') * 50).toFixed(2), motorinFarkiTL: +(fark('motorin') * 50).toFixed(2) },
  };
  await raporYaz({
    slug, tur: 'akaryakit', olgular,
    tablo: { basliklar: ['Yakıt', 'Ay başı (TL)', 'Ay sonu (TL)', 'Değişim'], satirlar: ['benzin', 'motorin', 'lpg'].map((k) => [k === 'lpg' ? 'LPG' : k[0].toUpperCase() + k.slice(1), sayiTR(olgular[k].ayBasi, 2), sayiTR(olgular[k].aySonu, 2), `${olgular[k].degisimTL > 0 ? '+' : ''}${sayiTR(olgular[k].degisimTL, 2)} TL`]) },
    kaynakNotu: 'Fiyatlar, Mersin ilçelerindeki pompa fiyatlarının günlük ortalamasıdır; Mersin Anlık tarafından her gün kaydedilmiştir.',
  });
}

// ---------- aylık deprem raporu ----------
async function depremAylik() {
  const gun = new Date(SIMDI.toLocaleString('en-US', { timeZone: TZ }));
  if (!ZORLA && gun.getDate() !== 1) return;
  const onceki = new Date(gun.getFullYear(), gun.getMonth() - 1, 1);
  const ay = `${onceki.getFullYear()}-${String(onceki.getMonth() + 1).padStart(2, '0')}`;
  const slug = `mersin-depremleri-${ay}`;
  if (varMi(slug)) return;
  const liste = deg.liste.filter((d) => gunTR(d.t).startsWith(ay));
  // Kayıt ayın tamamını kapsamıyorsa yazma (birikim yeni başladıysa)
  if (!deg.liste.length || gunTR(deg.liste[0].t) > `${ay}-03`) return console.log('Veri Masası: deprem geçmişi ayın başından beri yok');
  const enBuyuk = [...liste].sort((a, b) => b.b - a.b)[0];
  const ayAd = onceki.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const olgular = {
    rapor: `Mersin ve 100 km çevresi ${ayAd} deprem raporu (AFAD/Kandilli verileri)`,
    toplamDeprem: liste.length,
    buyukluk3VeUstu: liste.filter((d) => d.b >= 3).length,
    buyukluk4VeUstu: liste.filter((d) => d.b >= 4).length,
    mersinIlSinirlariIcinde: liste.filter((d) => d.il === 'Mersin').length,
    enBuyuk: enBuyuk ? { buyukluk: enBuyuk.b, yer: enBuyuk.yer, derinlikKm: enBuyuk.d, tarih: gunTR(enBuyuk.t) } : null,
  };
  await raporYaz({
    slug, tur: 'deprem', olgular,
    tablo: { basliklar: ['Tarih', 'Yer', 'Büyüklük'], satirlar: [...liste].sort((a, b) => b.b - a.b).slice(0, 10).map((d) => [new Date(d.t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: TZ }), d.yer, sayiTR(d.b, 1)]) },
    kaynakNotu: 'Deprem kayıtları AFAD ve Kandilli Rasathanesi verilerinden Mersin Anlık tarafından günlük olarak derlenmiştir; Mersin merkezine 100 km mesafedeki depremler dahil edilmiştir.',
  });
}

await kesintiHaftalik().catch((e) => console.log('Veri Masası kesinti hatası:', e.message));
await akaryakitAylik().catch((e) => console.log('Veri Masası akaryakıt hatası:', e.message));
await depremAylik().catch((e) => console.log('Veri Masası deprem hatası:', e.message));
