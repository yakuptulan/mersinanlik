// Kullanım: node scripts/sabah-stres-testi.mjs  → /tmp/st altında 0, 3, 6 kesintili ve bugünkü veriyle çizer
const m = await import('../src/sosyal.js');
const v = m.sabahVerisi();
const tpl = (ad, mah, bitis) => ({ ilceler: [{ ad, mahalleler: mah }], bitis });
const varyant = {
  bugun: v,
  k3: { ...v, su: [tpl('Çamlıyayla', ['Kale'], '2026-12-17T12:00:00+03:00'), tpl('Erdemli', ['Ayaş'], '2026-12-17T18:00:00+03:00'), tpl('Aydıncık', ['Yenikaş'], '2026-12-17T17:00:00+03:00')] },
  k6: { ...v, su: [tpl('Toroslar', ['Akbelen', 'Arpaçsakarlar', 'Değirmençay', 'Gözne'], '2026-12-17T16:00:00+03:00'), tpl('Erdemli', ['Ayaş', 'Kocahasanlı'], '2026-12-18T09:00:00+03:00'), tpl('Tarsus', ['Kırklarsırtı'], null), tpl('Silifke', ['Atakent'], '2026-12-17T12:00:00+03:00'), tpl('Mut', ['Kayabaşı'], '2026-12-17T15:00:00+03:00'), tpl('Anamur', ['İskele'], '2026-12-17T15:00:00+03:00')] },
  k0: { ...v, su: [] },
};
for (const [ad, vv] of Object.entries(varyant)) await m.sabahAppleCiz(vv, `/tmp/st/${ad}`, { harman: true });
console.log('ok');
