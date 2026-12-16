// Mersin Anlık zamanlayıcısı (Cloudflare Worker, ücretsiz cron).
// Her 30 dakikada bir GitHub'daki "Haberleri güncelle ve yayınla" iş akışını başlatır.
// Her gün 19.21'de (TR) ayrıca yalnızca Reels paylaşan hızlı iş akışını başlatır; video 19.30'dan önce çıkar.
// GitHub'ın kendi zamanlayıcısı güvenilmez/gecikmeli çalıştığı için bu yol kullanılıyor.

const URL_DISPATCH = (dosya) => `https://api.github.com/repos/yakuptulan/mersinanlik/actions/workflows/${dosya}/dispatches`;
const REELS_CRON = '21 16 * * *';

async function tetikle(env, dosya) {
  const res = await fetch(URL_DISPATCH(dosya), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'mersinanlik-zamanlayici',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${await res.text()}`);
}

// GitHub tetiklemeyi reddederse (ör. anahtarın süresi doldu) Telegram'dan haber ver.
// Bildirim yağmuru olmasın: güncelleme hatası yalnızca saat başlarında, Reels hatası her zaman bildirilir.
async function telegram(env, metin) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return;
  await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TG_CHAT, text: metin }),
  }).catch(() => {});
}

// Anahtarın son kullanma tarihi (16 Ara 2026'da yenilendi). Bir hafta önceden her sabah hatırlatır.
const ANAHTAR_BITIS = Date.parse('2027-12-15T00:00:00Z');

export default {
  async scheduled(event, env, ctx) {
    const reels = event.cron === REELS_CRON;
    ctx.waitUntil((async () => {
      try {
        await tetikle(env, reels ? 'reels-yayin.yml' : 'guncelle.yml');
      } catch (e) {
        const dk = new Date(event.scheduledTime).getUTCMinutes();
        if (reels || dk < 30) await telegram(env, `⚠️ Mersin Anlık zamanlayıcısı GitHub'ı tetikleyemedi (${reels ? 'Reels' : 'güncelleme'}).\n${String(e.message).slice(0, 300)}\nBüyük ihtimalle GH_DISPATCH_TOKEN anahtarının süresi doldu.`);
      }
      const kalan = (ANAHTAR_BITIS - event.scheduledTime) / 864e5;
      const t = new Date(event.scheduledTime);
      if (kalan < 8 && kalan > -1 && t.getUTCHours() === 6 && t.getUTCMinutes() < 30) {
        await telegram(env, `🔑 Mersin Anlık zamanlayıcı anahtarının süresi ${Math.max(0, Math.ceil(kalan))} gün içinde doluyor. GitHub'da "mersinanlik-zamanlayici" anahtarını yenile.`);
      }
    })());
  },
};
