// Yapay zekâ görsellerini toplu denetler (uydurma yazı, sayfa düzeni, kolaj, bozuk insan).
// Dikey (Instagram) görsellerden reddedilenler silinir (kart 16:9 görsele düşer); site görsellerinden reddedilenler sadece raporlanır.
// Kullanım: VERTEX_TOKEN=... node scripts/gorsel-denetim.js [gün=4]
import fs from 'node:fs';
import path from 'node:path';
import { gorselDenetle, DIKEY_KLASOR, URETILEN_KLASOR } from '../src/lib/gorsel-uret.js';

const gun = Number(process.argv[2] || 4);
const veri = JSON.parse(fs.readFileSync('data/haberler.json', 'utf8'));
const tum = veri.hikayeler || [];
const sinir = Date.now() - gun * 864e5;
const rapor = [];
for (const f of fs.readdirSync(DIKEY_KLASOR).filter((f) => f.endsWith('.webp'))) {
  const id = f.replace('.webp', '');
  const sorun = await gorselDenetle(fs.readFileSync(path.join(DIKEY_KLASOR, f)), { ham: true });
  const h = tum.find((x) => x.id === id);
  rapor.push(`${sorun ? 'RED ' : 'ok  '} dikey ${id} ${h?.baslik || ''}${sorun ? ` → ${sorun}` : ''}`);
  if (sorun) {
    fs.unlinkSync(path.join(DIKEY_KLASOR, f));
  }
}
for (const h of tum.filter((x) => x.gorselKaynak === 'yz' && x.gorsel && Date.parse(x.ilkGorulme) > sinir)) {
  const yol = path.join(URETILEN_KLASOR, h.gorsel);
  if (!fs.existsSync(yol)) continue;
  const sorun = await gorselDenetle(fs.readFileSync(yol), { ham: true });
  rapor.push(`${sorun ? 'RED ' : 'ok  '} site  ${h.id} ${h.baslik}${sorun ? ` → ${sorun}` : ''}`);
}
fs.writeFileSync('gorsel-denetim.txt', rapor.join('\n') + '\n');
console.log(rapor.join('\n'));
console.log(`Toplam ${rapor.length}, red ${rapor.filter((r) => r.startsWith('RED')).length}`);
