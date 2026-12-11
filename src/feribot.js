// Taşucu–Girne feribot sefer takvimi: Akgünler Denizcilik'in herkese açık sefer takvimi sayfasından okunur
// (robots.txt: Allow: /, crawl-delay 5). Sayfa bazen bot korumasıyla 403 veriyor; alınamazsa eski veri korunur.
import fs from 'node:fs';
import path from 'node:path';

const DOSYA = path.resolve('data/feribot.json');
const UA = 'MersinAnlikBot/1.0 (+https://mersinanlik.com/kaynaklarimiz/)';
const ADRESLER = [1, 4, 3, 2].map((m) => `https://www.akgunlerbilet.com/sefer-takvimi.php?mod=${m}`);
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const temiz = (s) => s.replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export function takvimiCoz(html) {
  const tablo = html.match(/<table[^>]*table_sefer_takvimi[\s\S]*?<\/table>/i)?.[0];
  if (!tablo) return [];
  const seferler = [];
  let tarih = null;
  for (const tr of tablo.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
    const hucreler = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (!hucreler.length) continue;
    let yonler = hucreler;
    const t = temiz(hucreler[0]).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (t) { tarih = `${t[3]}-${t[2]}-${t[1]}`; yonler = hucreler.slice(1); }
    if (!tarih || yonler.length < 2) continue;
    [['girne-tasucu', yonler[0]], ['tasucu-girne', yonler[1]]].forEach(([yon, hucre]) => {
      for (const m of hucre.matchAll(/(\d{1,2}:\d{2})\s*<br\s*\/?>\s*([^<]+)/gi)) {
        const gemiHam = temiz(m[2]);
        const gemi = gemiHam.replace(/\s*\(.*$/, '').trim();
        const hizli = /deniz otob|fast/i.test(gemiHam);
        seferler.push({ tarih, yon, saat: m[1].padStart(5, '0'), gemi, tur: hizli ? 'hizli' : 'feribot' });
      }
    });
  }
  return seferler;
}

async function main() {
  let eski = null;
  try { eski = JSON.parse(fs.readFileSync(DOSYA, 'utf8')); } catch {}
  // Takvim günde birkaç kez değişebilir ama sık sorgulamaya gerek yok: 3 saatte bir
  if (eski?.guncelleme && Date.now() - new Date(eski.guncelleme).getTime() < 3 * 36e5) return console.log('Feribot: güncel, atlandı.');
  for (const url of ADRESLER) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { console.log(`Feribot: ${url} → HTTP ${r.status}`); await bekle(5500); continue; }
      const seferler = takvimiCoz(await r.text());
      if (seferler.length < 3) { console.log(`Feribot: ${url} → tablo okunamadı`); await bekle(5500); continue; }
      fs.writeFileSync(DOSYA, JSON.stringify({ guncelleme: new Date().toISOString(), kaynak: 'https://www.akgunlerbilet.com/sefer-takvimi.php?mod=1', seferler }, null, 1));
      return console.log(`⛴️ Feribot: ${seferler.length} sefer (${seferler[0].tarih} → ${seferler.at(-1).tarih})`);
    } catch (e) {
      console.log(`Feribot: ${url} → ${e.message}`);
      await bekle(5500);
    }
  }
  console.log('Feribot: alınamadı, eski veri korunuyor.');
}

if (import.meta.url === `file://${process.argv[1]}`) main();
