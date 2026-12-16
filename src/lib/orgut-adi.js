// Soyadından türeyen suç örgütü adlarını ("'Tizeller' suç örgütü") metinden çıkarır.
// Aynı soyadını taşıyan, olayla ilgisi olmayan kişileri korumak için (16 Ara 2026 şikâyeti).
const TIRNAK = `'"‘’“”`;
const TIRNAKLI = `[${TIRNAK}][^${TIRNAK}\\s]{2,30}(?:\\s[^${TIRNAK}\\s]{2,30})?[${TIRNAK}]`;
const BUYUK = '[A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:ler|lar|giller|gil)';
const ARA = '(?:\\s+(?:olarak\\s+bilinen|adıyla\\s+bilinen|isimli|adlı|diye\\s+bilinen))?';
const SILAHLI = '(?:[Ss]ilahlı\\s+|SİLAHLI\\s+)?';
// Tırnaklı ad: ardından herhangi bir örgüt/çete kelimesi; tırnaksız büyük harfli -ler/-lar: ardından mutlaka "suç örgütü" ya da "çete"
const DESEN1 = new RegExp(`\\s*${TIRNAKLI}${ARA}\\s+(?=${SILAHLI}(?:[Ss]uç\\s+|SUÇ\\s+)?(?:[Öö]rgüt|ÖRGÜT|[Çç]ete|ÇETE))`, 'gu');
const GENEL = '(?!(?:Ekipler|Polisler|Jandarmalar|Askerler|Şüpheliler|Yetkililer|Vatandaşlar|Gençler|Çocuklar|Kadınlar|Erkekler|Esnaflar|Üyeler|Kişiler|Zanlılar|Sanıklar|Tutuklular|Firariler|Mahalleliler|Komşular|Aileler)\\b)';
// Cümle başında değil (önünde bir kelime var): "Ekipler suç örgütüne..." gibi cümleler bozulmasın
const DESEN2 = new RegExp(`(?<=[^\\s.!?:]) +${GENEL}${BUYUK}${ARA}\\s+(?=${SILAHLI}(?:(?:[Ss]uç|SUÇ)\\s+(?:[Öö]rgüt|ÖRGÜT)|[Çç]ete|ÇETE))`, 'gu');

export function orgutAdiTemizle(metin) {
  if (!metin || typeof metin !== 'string') return metin;
  const t = metin.replace(DESEN1, ' ').replace(DESEN2, ' ').replace(/ {2,}/g, ' ').replace(/^ /, '');
  return t === metin ? t : t.replace(/^[a-zçğıöşü]/u, (b) => b.toLocaleUpperCase('tr-TR'));
}

export function hikayeTemizle(h) {
  for (const a of ['baslik', 'ozet', 'metin', 'detay']) if (h[a]) h[a] = orgutAdiTemizle(h[a]);
  for (const k of h.kaynaklar || []) if (k.baslik) k.baslik = orgutAdiTemizle(k.baslik);
}
