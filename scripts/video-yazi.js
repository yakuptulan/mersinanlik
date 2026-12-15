// Reels videoları için sitede özgün yazı üretir (data/video.json). Kaynak: kendi seslendirme metnimiz (+ varsa rehber sayfamızın metni).
// Kullanım: GEMINI_API_KEY=... node scripts/video-yazi.js
import fs from 'node:fs';
import { jsonYaz } from '../src/lib/gemini.js';

const kaynak = JSON.parse(fs.readFileSync('data/video-kaynak.json', 'utf8'));
const DOSYA = 'data/video.json';
const mevcut = fs.existsSync(DOSYA) ? JSON.parse(fs.readFileSync(DOSYA, 'utf8')) : { videolar: [] };
const yazildi = new Set(mevcut.videolar.map((v) => v.id));

const TALIMAT = `Sen Mersin Anlık adlı yerel haber sitesinin editörüsün. Sana sitemizin kendi ürettiği kısa bir videonun seslendirme dökümü (otomatik yazıya çevrildiği için bazı kelimeler yanlış duyulmuş olabilir) ve varsa konuyla ilgili kendi rehber metnimiz veriliyor.
Görevin, bu videoya eşlik edecek özgün, okunaklı bir Türkçe yazı hazırlamak.
Kurallar:
- Yalnızca verilen dökümdeki ve rehber metnindeki bilgileri kullan. Hiçbir tarih, sayı, isim, ölçü uydurma; emin olmadığın bilgiyi yazma.
- Dökümdeki yanlış duyulmuş kelimeleri bağlamdan düzelt (ör. "Mersim" → "Mersin", "çob" → "çoban").
- Akıcı, sade, merak uyandıran ama abartısız bir dil. "Siz" hitabı kullanma, üçüncü şahıs anlatım.
- Bölümlerin toplamı en az 400, en çok 700 kelime olsun; 4-5 ara başlıklı bölüm. Rehber metni varsa videodaki konuyu onunla genişlet (konum, tarihçe, ziyaret bilgisi). Rehber metni yoksa dökümdeki her bilgiyi ayrı ayrı açıkla, bağlamını anlat; yine de bilgi uydurma.
- "metin" alanına videonun seslendirmesini düzeltilmiş, noktalaması yapılmış haliyle yaz (kelime ekleme/çıkarma yapmadan, sadece yanlış duyulanları düzelt).
Yalnızca şu JSON'u döndür:
{"baslik": "SEO uyumlu, merak uyandıran başlık (en çok 70 karakter)", "spot": "1-2 cümlelik giriş", "aciklama": "meta açıklama, en çok 155 karakter", "bolumler": [{"baslik": "...", "metin": "..."}], "sss": [{"soru": "...", "cevap": "..."}], "metin": "düzeltilmiş seslendirme metni"}`;

let n = 0;
for (const k of kaynak) {
  if (yazildi.has(k.id)) continue;
  const icerik = `Video kimliği: ${k.id}\nInstagram açıklaması: ${k.aciklama}\n\nSESLENDİRME DÖKÜMÜ:\n${k.transkript}\n\n${k.kaynakMetin ? `REHBER METNİMİZ:\n${k.kaynakMetin}` : '(Rehber metni yok; yalnızca dökümü kullan.)'}`;
  try {
    const r = await jsonYaz(TALIMAT, icerik, { sicaklik: 0.4 });
    const kelime = (r.bolumler || []).map((b) => b.metin).join(' ').split(/\s+/).length;
    if (!r.baslik || !r.bolumler?.length || kelime < (k.kaynakMetin ? 300 : 180)) { console.log('Yetersiz yazı, atlandı:', k.id, kelime); continue; }
    mevcut.videolar.push({ id: k.id, ilgili: k.ilgili, ...r, tarih: new Date().toISOString() });
    n++;
    console.log('Yazıldı:', k.id, kelime, 'kelime —', r.baslik);
    fs.writeFileSync(DOSYA, JSON.stringify(mevcut, null, 1));
  } catch (e) {
    console.log('Hata:', k.id, e.message);
  }
}
console.log('Yeni yazı:', n);
