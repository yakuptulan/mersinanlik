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

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tetikle(env, event.cron === REELS_CRON ? 'reels-yayin.yml' : 'guncelle.yml'));
  },
};
