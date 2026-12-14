// Yapay zekâ yazarını kısa bir haberle dener (özet, metin, detay); siteye yazmaz.
import { topluOzetle } from '../src/lib/gemini.js';
const kisa = "Kibariye yeni yılda Mersin'de\nArabesk müziğin sevilen ismi Kibariye, yeni yılın ikinci gününde Mersin'de hayranlarıyla buluşacak. Üç gece sürecek yılbaşı konserlerinin açılışını 31 Aralık'ta Çelik yapacak. 1 Ocak'ta ise genç şarkıcı Zerda Aksu sahne alacak. Konser serisinin finalini 2 Ocak'ta Kibariye yapacak.";
const sonuc = await topluOzetle([kisa]);
console.log('SONUÇ:', JSON.stringify(sonuc, null, 1));
