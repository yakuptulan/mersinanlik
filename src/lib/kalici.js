import ILLER81 from '../iller.json' with { type: 'json' };
// Her gün tekrarlayan haberlerin (okul tatili, nöbetçi eczane, su kesintisi, altın, akaryakıt)
// kalıcı karşılık sayfası. Bu haberler Google'a "asıl sayfa burası" (canonical) diye kalıcı sayfayı gösterir,
// site haritasına girmez; böylece aynı konunun onlarca günlük sayfası birbirinin gücünü bölmez.
export function kaliciYol(x) {
  if (!x || x.genel) return null;
  const b = x.baslik || '';
  const kaynak = x.kaynaklar?.[0]?.ad || '';
  const tek = x.ilceler?.length === 1 ? x.ilceler[0] : null;
  if (/okul(lar)?\b.{0,25}tatil|eğitime (bir gün )?ara ver/i.test(b) && !/ara tatil|yarıyıl|yaz tatili|sömestr/i.test(b)) {
    if (/\d+\s*(ilde|ilin)|illerde/i.test(b)) return '/kar-tatili/';
    // Başka bir ilin haberi (ör. "Van'da yarın okullar tatil mi?"): o ilin kalıcı okul sayfası
    const il = ILLER81.find((i) => i.slug !== 'mersin' && new RegExp(`^${i.ad}(['’]|\\s)`, 'i').test(b));
    if (il) return `/okullar-tatil-mi/${il.slug}/`;
    if (!x.ilceler?.length && !/mersin/i.test(b)) return '/kar-tatili/';
    return tek ? `/okullar-tatil-mi/mersin/${tek}/` : '/okullar-tatil-mi/';
  }
  if (kaynak === 'Mersin Eczacı Odası' && /nöbetçi eczane/i.test(b)) return '/nobetci-eczane/';
  if (kaynak === 'MESKİ' && /su kesintisi/i.test(b)) return tek ? `/kesintiler/${tek}/` : '/kesintiler/';
  if (kaynak === 'Truncgil Finans' && /altın fiyat/i.test(b)) return '/piyasalar/gram-altin/';
  if (kaynak === 'Opet pompa fiyatları') return '/akaryakit-fiyatlari/';
  return null;
}

// Kalıcı sayfaya giden kısa yönlendirme kutusunun metni
export function kaliciEtiket(yol) {
  if (yol.startsWith('/okullar-tatil-mi/') || yol === '/kar-tatili/') return 'Okulların bugünkü ve yarınki durumu her gün burada güncelleniyor';
  if (yol.startsWith('/nobetci-eczane/')) return 'Bugünün nöbetçi eczaneleri her gün burada güncelleniyor';
  if (yol.startsWith('/kesintiler/')) return 'Güncel su ve elektrik kesintileri her gün burada';
  if (yol.startsWith('/piyasalar/')) return 'Güncel altın fiyatları anlık olarak burada';
  if (yol.startsWith('/akaryakit-fiyatlari/')) return 'Güncel akaryakıt fiyatları her gün burada';
  return 'Güncel bilgi burada';
}
