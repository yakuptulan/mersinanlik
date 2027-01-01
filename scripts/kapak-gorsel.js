// Reels kapakları için 9:16 arka plan görseli üretir (Vertex, gemini-3-pro-image). Sonuçlar kapak-gorsel/ klasörüne.
// Kullanım: node scripts/kapak-gorsel.js istek.json   [{ad, istem}]
import fs from 'node:fs';
import { butceVar, harcamaYaz, FIYAT } from '../src/lib/harcama.js';

const TOKEN = process.env.VERTEX_TOKEN;
const istekler = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
fs.mkdirSync('kapak-gorsel', { recursive: true });
const URL = (m) => `https://aiplatform.googleapis.com/v1/projects/mersinanlik/locations/global/publishers/google/models/${m}:generateContent`;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
for (const { ad, istem, giris } of istekler) {
  // giris: düzenlenecek fotoğraf (depo yolu ya da bu çalışmada üretilen '@ad')
  const parcalar = [{ text: istem }];
  if (giris) {
    const yol = giris.startsWith('@') ? `kapak-gorsel/${giris.slice(1)}.png` : giris;
    if (!fs.existsSync(yol)) { console.log('Giriş yok', ad, yol); continue; }
    parcalar.unshift({ inlineData: { mimeType: yol.endsWith('.webp') ? 'image/webp' : yol.endsWith('.jpg') ? 'image/jpeg' : 'image/png', data: fs.readFileSync(yol).toString('base64') } });
  }
  await bekle(8000); // dakika kotasına takılmamak için aralık
  if (!butceVar(FIYAT.proGorsel, { gunlukHaric: true })) { console.log('Bütçe yok, durdu.'); break; }
  for (const model of ['gemini-3-pro-image', 'gemini-3-pro-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image']) {
    try {
      const r = await fetch(URL(model), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify({ contents: [{ role: 'user', parts: parcalar }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '9:16', ...(model.includes('pro') ? { imageSize: '2K' } : {}) } } }) });
      const j = await r.json();
      const p = j?.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data);
      if (!p) throw new Error(JSON.stringify(j).slice(0, 200));
      fs.writeFileSync(`kapak-gorsel/${ad}.png`, Buffer.from(p.inlineData.data, 'base64'));
      harcamaYaz('kapak-gorsel', model.includes('pro') ? FIYAT.proGorsel : FIYAT.gorsel);
      console.log('Tamam:', ad, model); break;
    } catch (e) { console.log('Hata', ad, model, e.message); if (e.message.includes('429')) await bekle(30000); }
  }
}
