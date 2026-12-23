// Reels kuyruğu: data/reels-kuyruk.json içindeki zamanı gelmiş videoları Instagram ve Facebook'ta Reels olarak paylaşır.
// Video ve kapak siteye (public/reels) yüklenir, Meta oradan çeker. Her paylaşımdan hemen sonra durum dosyaya yazılır.
import fs from 'node:fs';

const API = 'https://graph.facebook.com/v23.0';
const TOKEN = process.env.META_TOKEN;
const SITE = 'https://mersinanlik.com';
const DOSYA = 'data/reels-kuyruk.json';
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

async function graph(yol, { method = 'GET', govde = null, token = TOKEN } = {}) {
  const url = new URL(API + yol);
  let istek = { method };
  if (method === 'GET') url.searchParams.set('access_token', token);
  else istek = { method, body: new URLSearchParams({ ...govde, access_token: token }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } };
  const r = await fetch(url, istek);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error ? `${j.error.message} (kod ${j.error.code})` : `HTTP ${r.status}`);
  return j;
}

async function erisilebilir(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok; } catch { return false; }
}

async function instagram(ig, x) {
  // Seslendirme ve görseller yapay zekâ ile üretildiği için "AI içeriği" etiketi varsayılan açık; kuyrukta "ai": false ile kapatılır.
  const govde = { media_type: 'REELS', video_url: SITE + x.video, caption: x.aciklama, share_to_feed: 'true', ...(x.kapak ? { cover_url: SITE + x.kapak } : {}) };
  let kap;
  if (x.ai === false) kap = await graph(`/${ig.id}/media`, { method: 'POST', govde });
  else {
    try { kap = await graph(`/${ig.id}/media`, { method: 'POST', govde: { ...govde, is_ai_generated: 'true' } }); }
    catch (e) {
      if (!/is_ai_generated|param/i.test(e.message)) throw e;
      console.log('Reels: AI etiketi kabul edilmedi, etiketsiz deneniyor:', e.message);   // etiket yüzünden yayın kaçmasın
      kap = await graph(`/${ig.id}/media`, { method: 'POST', govde });
    }
  }
  for (let i = 0; i < 60; i++) {           // en fazla 5 dakika işlenmesini bekle
    const s = await graph(`/${kap.id}?fields=status_code,status`);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR') throw new Error('Instagram videoyu işleyemedi: ' + (s.status || ''));
    await bekle(5000);
  }
  const r = await graph(`/${ig.id}/media_publish`, { method: 'POST', govde: { creation_id: kap.id } });
  return r.id;
}

async function facebook(sayfa, x) {
  const bas = await graph(`/${sayfa.id}/video_reels`, { method: 'POST', govde: { upload_phase: 'start' }, token: sayfa.access_token });
  const up = await fetch(`https://rupload.facebook.com/video-upload/v23.0/${bas.video_id}`, {
    method: 'POST', headers: { Authorization: `OAuth ${sayfa.access_token}`, file_url: SITE + x.video } });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok || !uj.success) throw new Error('Facebook yükleme: ' + JSON.stringify(uj).slice(0, 200));
  const bitir = (ek) => graph(`/${sayfa.id}/video_reels`, { method: 'POST', token: sayfa.access_token, govde: {
    upload_phase: 'finish', video_id: bas.video_id, video_state: 'PUBLISHED', description: x.aciklama, ...ek } });
  if (x.ai === false) await bitir({});
  else {
    try { await bitir({ is_ai_generated: 'true' }); }
    catch (e) {
      if (!/is_ai_generated|param/i.test(e.message)) throw e;
      console.log('Reels: Facebook AI etiketi kabul edilmedi, etiketsiz deneniyor:', e.message);
      await bitir({});
    }
  }
  return bas.video_id;
}

const DENE = process.argv.includes('--dene');

async function dene(ig, x) {   // yayınlamadan: Instagram konteyneri oluştur, işlenmesini bekle
  const kap = await graph(`/${ig.id}/media`, { method: 'POST', govde: { media_type: 'REELS', video_url: SITE + x.video, caption: 'deneme', share_to_feed: 'false', is_ai_generated: 'true' } });
  for (let i = 0; i < 60; i++) {
    const s = await graph(`/${kap.id}?fields=status_code,status`);
    console.log('Deneme durum:', s.status_code, s.status || '');
    if (s.status_code === 'FINISHED' || s.status_code === 'ERROR') return s.status_code;
    await bekle(5000);
  }
}

async function main() {
  if (!TOKEN) return console.log('Reels: META_TOKEN yok, atlandı.');
  if (DENE) {
    const kuyruk = JSON.parse(fs.readFileSync(DOSYA, 'utf8'));
    const sayfalar = await graph('/me/accounts?fields=id,name,access_token,instagram_business_account{id,username},tasks');
    const sayfa = sayfalar.data?.[0];
    console.log('Sayfa:', sayfa?.name, 'görevler:', (sayfa?.tasks || []).join(','), 'IG:', sayfa?.instagram_business_account?.username);
    try { const izin = await graph('/me/permissions'); console.log('İzinler:', izin.data.filter((x) => x.status === 'granted').map((x) => x.permission).join(',')); } catch (e) { console.log('İzin okunamadı:', e.message); }
    console.log('Video erişilebilir:', await erisilebilir(SITE + kuyruk[0].video));
    console.log('Sonuç:', await dene(sayfa.instagram_business_account, kuyruk[0]));
    return;
  }
  // 16.15–16.40 UTC arası Reels'i hızlı iş akışı (reels-yayin.yml) paylaşır; ana güncelleme aynı anda paylaşıp çift gönderi yapmasın.
  const dk = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  if (process.argv.includes('--ana') && dk >= 16 * 60 + 15 && dk <= 16 * 60 + 40) return console.log('Reels: bu saatte hızlı iş akışı paylaşıyor, atlandı.');
  const kuyruk = JSON.parse(fs.readFileSync(DOSYA, 'utf8'));
  const simdi = Date.now();
  const sirada = kuyruk.filter((x) => Date.parse(x.zaman) <= simdi && x.platformlar.some((p) => !x.durum?.[p]));
  if (!sirada.length) return console.log('Reels: zamanı gelen yok.');
  const sayfalar = await graph('/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}');
  const sayfa = sayfalar.data?.[0]; const ig = sayfa?.instagram_business_account;
  for (const x of sirada) {
    if (!(await erisilebilir(SITE + x.video))) { console.log('Reels: video henüz sitede yok:', x.video); continue; }
    x.durum ||= {};
    for (const p of x.platformlar) {
      if (x.durum[p]) continue;
      try {
        const id = p === 'instagram' ? await instagram(ig, x) : await facebook(sayfa, x);
        x.durum[p] = { id, zaman: new Date().toISOString() };
        console.log(`Reels ${p} paylaşıldı:`, x.id, id);
        if (p === 'instagram') {
          try { x.durum[p].ai = (await graph(`/${id}?fields=is_ai_generated`)).is_ai_generated === true; console.log('AI etiketi:', x.durum[p].ai); }
          catch (e) { console.log('AI etiketi okunamadı:', e.message); }
        }
      } catch (e) {
        x.durum[p + '_hata'] = { mesaj: e.message, zaman: new Date().toISOString() };
        console.log(`Reels ${p} paylaşılamadı:`, e.message);
      }
      fs.writeFileSync(DOSYA, JSON.stringify(kuyruk, null, 1));
    }
  }
}
main().catch((e) => { console.log('Reels hata:', e.message); });
