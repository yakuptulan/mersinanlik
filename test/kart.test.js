import test from 'node:test';
import assert from 'node:assert/strict';
import { Resvg } from '@resvg/resvg-js';
import { baslikYerlestir, genislik } from '../src/sosyal.js';

// Kartta yazı alanı: 1080 - 128 (sol) - 60 (sağ)
const GENIS = 892;
const olc = (t, boyut) => {
  const b = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200"><text x="10" y="120" font-family="Poppins" font-weight="700" font-size="${boyut}">${t}</text></svg>`, { font: { fontDirs: ['assets/fonts'], loadSystemFonts: false, defaultFontFamily: 'Poppins' } }).innerBBox();
  return b.x + b.width - 10;
};
const BASLIKLAR = [
  'Doğum yardımı miktarında yeni düzenleme',
  'MMMMMMMM MMMMMMMM MMMMMMMM wwwwwwww mmmmmmmm',
  'Mersin Büyükşehir Belediyesi Mezitli’de kamulaştırılamayanlar için bilgilendirme toplantısı düzenledi, mahalle muhtarları da katıldı',
];
test('kart başlığı hiçbir satırda yazı alanını aşmaz', () => {
  for (const b of BASLIKLAR) {
    const { boyut, satir } = baslikYerlestir(b, 58, 42, GENIS, 4);
    assert.ok(satir.length <= 4, b);
    for (const s of satir) assert.ok(olc(s, boyut) <= GENIS + 3, `${s} (${boyut})`);
  }
});
test('harf ölçüsü gerçek çizimle uyuşur', () => {
  for (const s of ['miktarında yeni', 'İŞÇİ ĞÜŞÖÇ', '1.500 TL’ye']) assert.ok(Math.abs(genislik(s, 58) - olc(s, 58)) < 12, s);
});
