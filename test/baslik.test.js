import test from 'node:test';
import assert from 'node:assert/strict';
import { baslikSorunu, temizKaynakBasligi, cocukAdiGizle, yeniBaslikGecerliMi } from '../src/lib/baslik.js';
import { detayCoz } from '../src/lib/kurum.js';
import { hikayeyeEkle } from '../src/lib/store.js';

test('meta başlığı kesme işaretinde kesilmez', () => {
  const k = { ad: 'DHA' };
  assert.equal(detayCoz(`<meta property="og:title" content="Toroslar'da yılbaşı pazarı açılıyor">`, 'https://a.b/c', k).baslik, "Toroslar'da yılbaşı pazarı açılıyor");
  assert.equal(detayCoz(`<meta content='Mersin "en" iyi haberleri burada' property='og:title'>`, 'https://a.b/c', k).baslik, 'Mersin "en" iyi haberleri burada');
  assert.equal(detayCoz(`<meta content="Tarsus'ta kar yağdı bugün" property="og:title">`, 'https://a.b/c', k).baslik, "Tarsus'ta kar yağdı bugün");
});
test('sorunlu başlıklar bulunur, düzgünler geçer', () => {
  const h = (baslik, ...k) => ({ baslik, kaynaklar: (k.length ? k : [baslik]).map((b) => ({ baslik: b })) });
  assert.equal(baslikSorunu(h('Toroslar')), 'kısa');
  assert.equal(baslikSorunu(h('Evde eğitimin iki güçlü kahramanı: 10 yaşındaki', 'Evde eğitimin iki güçlü kahramanı: 10 yaşındaki Buse ve Funda öğretmen')), 'yarım');
  assert.equal(baslikSorunu(h('İl millî eğitim müdürü muhammed özdemirci okulları gezdi')), 'küçük harf');
  assert.equal(baslikSorunu(h('Elektrikli sobadan çıkan yangın yaşlı adamın ölümüne neden oldu')), null);
  assert.equal(baslikSorunu(h('Mersin Limanı müdürü olarak yeni isim atandı')), null);
});
test('spot yapışmış başlık yerine temiz kaynak başlığı seçilir', () => {
  assert.equal(temizKaynakBasligi({ baslik: 'Üniversiteyi kazandı, 71 yaşında hayallerinin peşinde 71 yaşındaki öğrenci', kaynaklar: [{ baslik: 'x' }, { baslik: 'Üniversiteyi kazandı, 71 yaşında hayallerinin peşinde' }] }), 'Üniversiteyi kazandı, 71 yaşında hayallerinin peşinde');
});
test('hasta/mağdur çocuğun adı gizlenir, başarı haberinde kalır', () => {
  const a = { baslik: 'Buse ve öğretmeni', ozet: 'Hidrosefali hastası 10 yaşındaki Buse Ürs okula döndü. Buse\'nin öğretmeni sevindi.', kaynaklar: [] };
  cocukAdiGizle(a);
  assert.doesNotMatch(a.baslik + a.ozet, /Buse|Ürs/);
  const b = { baslik: 'Şampiyon', ozet: '14 yaşındaki Ali Veli yüzmede birinci oldu.', kaynaklar: [] };
  assert.equal(cocukAdiGizle(b), false);
  const c = { baslik: 'Kaza', ozet: 'Kazada 71 yaşındaki Hasan Kaya öldü. 12 yaşındaki Mersin Üniversitesi binası.', kaynaklar: [] };
  assert.equal(cocukAdiGizle(c), false);
});
test('kısa başlık ilgisiz habere yapışmaz', () => {
  const veri = { hikayeler: [] };
  const k = (id) => ({ id, ad: id, kapsam: 'yerel' });
  const hb = (baslik, link) => ({ baslik, link, ilceler: [], riskNedenleri: [], kategori: 'gundem' });
  hikayeyeEkle(veri, hb('Mezitli Belediyesi', 'a'), k('x'));
  hikayeyeEkle(veri, hb('Mezitli Belediyesinde istifa ve tartışma', 'b'), k('y'));
  assert.equal(veri.hikayeler.length, 2);
  hikayeyeEkle(veri, hb('Mezitli Belediyesinde istifa ve büyük tartışma', 'c'), k('z'));
  assert.equal(veri.hikayeler.length, 2);
});
test('yeni başlık denetimi', () => {
  assert.equal(yeniBaslikGecerliMi('Toroslar'), false);
  assert.equal(yeniBaslikGecerliMi("Toroslar'da yılbaşı pazarı 18 Aralık'ta açılıyor"), true);
});
