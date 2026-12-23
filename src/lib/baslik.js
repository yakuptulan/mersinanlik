// Başlık denetimi: yarım kalmış, tek kelimelik, aşırı uzun ya da isimleri küçük harfe dönmüş başlıkları bulur.
// Ayrıca hasta/mağdur çocukların adını gizler (23 Ara 2026).
import { kelimeler, kucuk } from './text.js';

const COCUK_YAS = '(?:\\d|1[0-7])';
const AD = '\\p{Lu}[\\p{Ll}]+';
const COCUK_BASLIK = new RegExp(`(?<!\\d)${COCUK_YAS} yaşındaki ${AD}`, 'u');
// "il millî eğitim müdürü muhammed özdemirci", "sayın hüseyin karameşe"
const KUCUK_ISIM = /(müdürü|başkanı|kaymakamı|valimiz|sayın|dekanlığına|prof\. dr\.|dr\.) (?:sayın )?[a-zçğıöşü]{3,} [a-zçğıöşü]{3,}/iu;

// Başlık olduğu gibi kullanılamaz mı? Nedenini döndürür (yoksa null).
export function baslikSorunu(h) {
  const b = String(h?.baslik || '').trim();
  if (b.split(/\s+/).length <= 2) return 'kısa';
  if (b.length > 110) return 'uzun';
  const ham = String(h.kaynaklar?.[0]?.baslik || '');
  if (ham.length > b.length + 5 && ham.startsWith(b) && !/[.!?…]$/.test(b) && /^\s+\p{L}/u.test(ham.slice(b.length)) && !(h.kaynaklar || []).slice(1).some((k) => k.baslik === b)) return 'yarım';
  if (COCUK_BASLIK.test(b)) return 'çocuk adı';
  if (h.baslikBuyuk || kucukIsimVar(b)) return 'küçük harf';
  return null;
}
function kucukIsimVar(b) {
  const m = b.match(KUCUK_ISIM);
  // Yalnızca eşleşen iki kelimenin ikisi de küçük harfle başlıyorsa
  if (!m) return false;
  const son = m[0].trim().split(/\s+/).slice(-2);
  return son.every((w) => w[0] === kucuk(w[0])) && /muhammed|sayın|valimiz|prof\. dr\./iu.test(b);
}
// Denetimden geçmemiş sorunlu başlık sosyal medyada paylaşılmaz
export const baslikHazirMi = (h) => h.baslikDenetim === h.baslik || !baslikSorunu(h);

// Uzun başlığa spot yapışmışsa: aynı haberi yazan başka kaynağın temiz ve kısa başlığını kullan
export function temizKaynakBasligi(h) {
  const ham = String(h.baslik || '');
  const uygun = (h.kaynaklar || []).map((k) => k.baslik).filter((b) => b && b.length >= 25 && b.length <= 100 && b.length < ham.length - 5 && ham.startsWith(b) && /^\s+[\p{Lu}\d"“]/u.test(ham.slice(b.length)));
  return uygun.sort((a, b) => b.length - a.length)[0] || null;
}

const HASSAS = /hastası|hastalığı|kanser|tedavi|engelli (?:çocuk|öğrenci|kız|oğl)|otizm|sendrom|hidrosefali|nakil|mağdur|yaralan|öldü|ölen|ölüm|ölü |hayatını kaybet|yaşamını yitir|istismar|taciz|tecavüz|darp|bıçak|vurul|silah|gözaltı|tutuk|şüpheli|kaza|boğul|intihar/i;
// 18 yaş altı kişinin adı + soyadı: "10 yaşındaki Buse Ürs", "Buse Ürs (10)"
const DESENLER = [
  new RegExp(`(?<!\\d)${COCUK_YAS} yaşındaki (${AD}) (${AD})`, 'gu'),
  new RegExp(`(${AD}) (${AD}) \\(${COCUK_YAS}\\)`, 'gu'),
];
// "12 yaşındaki Mersin Amatör…" gibi yer/kurum adları kişi sanılmasın
const YER_KURUM = /^(Mersin|Türk|Türkiye|Tarsus|Toroslar|Akdeniz|Yenişehir|Mezitli|Erdemli|Silifke|Anamur|Mut|Gülnar|Bozyazı|Aydıncık|Çamlıyayla|Adana|Ankara|İstanbul|Üniversite|Belediye|Spor|Kulüb|Lise|Okul|Mahalle|Suriye|Milli|Millî|Amatör)/u;
// Hastalık, kaza ya da suç haberinde çocuğun adını baş harfe çevirir (başlık, özet, metin, detay).
export function cocukAdiGizle(h) {
  const alanlar = ['baslik', 'ozet', 'metin', 'detay'];
  const hepsi = [...alanlar.map((a) => h[a] || ''), ...(h.kaynaklar || []).map((k) => k.baslik || '')].join('\n');
  if (!HASSAS.test(hepsi) || /şehit/i.test(h.baslik || '')) return false; // anma günlerinde adlar kalır
  const adlar = new Map();
  for (const d of DESENLER) for (const m of hepsi.matchAll(d)) if (HASSAS.test(hepsi.slice(Math.max(0, m.index - 200), m.index + 260)) && (d !== DESENLER[1] || /yaşında/.test(hepsi)) && !YER_KURUM.test(m[1]) && !YER_KURUM.test(m[2])) adlar.set(`${m[1]} ${m[2]}`, [m[1], m[2]]);
  let degisti = false;
  for (const [tam, [ad, soyad]] of adlar) {
    const bas = `${ad[0]}.${soyad[0]}.`;
    for (const a of alanlar) {
      if (!h[a]) continue;
      const y = h[a].replaceAll(tam, bas).replace(new RegExp(`(?<![\\p{L}.])${ad}(?![\\p{L}])`, 'gu'), bas);
      if (y !== h[a]) { h[a] = y; degisti = true; }
    }
  }
  return degisti;
}

export const BASLIK_TALIMAT = `Sen Mersin'de yayın yapan yerel bir haber sitesinin editörüsün. Sana numaralı haberlerin sorunlu başlığı, kaynaklardaki ham başlıkları ve özeti veriliyor.
Her biri için doğru, eksiksiz ve okunaklı bir haber başlığı yaz.
Kurallar:
- 35-90 karakter; tek, tamamlanmış bir cümle ya da haber başlığı. Yarım kalmasın.
- Yalnızca verilen bilgileri kullan, yeni bilgi ekleme, abartma, tıklama tuzağı yapma.
- Kişi, kurum ve yer adlarını Türkçe yazım kurallarına göre büyük harfle başlat; diğer kelimeler küçük harfle (yalnızca cümlenin ilk harfi büyük).
- Haberin geçtiği ilçeyi ya da "Mersin"i başlıkta geçir (özette varsa).
- 18 yaşından küçük kişilerin adını yazma ("10 yaşındaki öğrenci" gibi yaz). Suç, kaza ve ölüm haberlerinde kimsenin adını yazma.
Yalnızca JSON döndür: [{"no": 1, "baslik": "..."}]`;

export function yeniBaslikGecerliMi(b) {
  const s = String(b || '').trim();
  return s.length >= 20 && s.length <= 105 && s.split(/\s+/).length >= 3 && !COCUK_BASLIK.test(s) && kelimeler(s).size >= 3;
}
