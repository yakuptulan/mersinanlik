// Haberin "okur için önemi": sosyal medya seçimi, Çok konuşulanlar ve son dakika bandı ortak kullanır.
// Belediye ve kurum bültenleri her yerel sitede kopyalandığı için kaynak sayıları yüksek çıkar;
// yalnız kaynak sayısına bakılırsa vitrin bültenle dolar. Gerçek olaylar (kaza, asayiş, ekonomi) öne alınır.
export const KATEGORI_AGIRLIK = { kaza: 5, asayis: 4, gundem: 3, ekonomi: 3, ulasim: 3, saglik: 2, tarim: 2, spor: 1, egitim: 0, kultur: 0, hava: 0, siyaset: -1, belediye: -6 };
export const BULTEN = /büyükşehir|belediye|başkan(ı)?\s|başkan vekili|hizmete açıldı|projesi kapsamında|devam ediyor|ziyaret etti|ziyaret|buluştu|bir araya geldi|hediye|sohbet|destek(i)?\s|kurs(u)?\b|tören|toplantı|kutlad|tebrik|ödül(ü|lerini)? (aldı|verdi)/i;
export const bultenMi = (h) => h.kategori !== 'kaza' && h.kategori !== 'asayis' && (h.kategori === 'belediye' || BULTEN.test(h.baslik || ''));
export const kaynakSayisi = (h) => new Set((h.kaynaklar || []).map((k) => k.ad)).size || 1;
// Saatten bağımsız önem puanı (tazelik ayrıca eklenir)
export function onemPuani(h) {
  let p = Math.min(kaynakSayisi(h), 6) * 2 + (KATEGORI_AGIRLIK[h.kategori] ?? 0);
  if (bultenMi(h)) p -= 6;
  if (h.trend) p += 3;
  return p;
}
