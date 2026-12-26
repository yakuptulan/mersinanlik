// Salt okunur: kuyruktan paylaşılmış Reels'lerin Instagram ve Facebook istatistiklerini yazar.
import fs from 'node:fs';
const API = 'https://graph.facebook.com/v23.0';
const TOKEN = process.env.META_TOKEN;
async function g(yol, token = TOKEN) {
  const u = new URL(API + yol); u.searchParams.set('access_token', token);
  const j = await (await fetch(u)).json(); if (j.error) throw new Error(j.error.message); return j;
}
const s = await g('/me/accounts?fields=id,name,access_token');
const sayfa = s.data.find((x) => /mersin anl[ıi]k/i.test(x.name)) || s.data[0];
const raw = JSON.parse(fs.readFileSync('data/reels-kuyruk.json', 'utf8'));
const q = Array.isArray(raw) ? raw : raw.kuyruk;
for (const x of q) {
  const sat = { id: x.id, tarih: x.zaman.slice(0, 10) };
  const ig = x.durum?.instagram?.id;
  if (ig) {
    try { const m = await g(`/${ig}?fields=like_count,comments_count`); sat.ig_begeni = m.like_count; sat.ig_yorum = m.comments_count; } catch (e) { sat.ig_hata = e.message.slice(0, 60); }
    for (const met of ['views', 'reach', 'shares', 'saved', 'ig_reels_avg_watch_time']) {
      try { const r = await g(`/${ig}/insights?metric=${met}`); sat['ig_' + met] = r.data?.[0]?.values?.[0]?.value; } catch {}
    }
  }
  const fb = x.durum?.facebook?.id;
  if (fb) {
    try { const r = await g(`/${fb}/video_insights?metric=total_video_views,total_video_impressions_unique`, sayfa.access_token); for (const d of r.data || []) sat['fb_' + d.name] = d.values?.[0]?.value; } catch (e) { sat.fb_hata = e.message.slice(0, 60); }
  }
  console.log('REELS ' + JSON.stringify(sat));
}
try { const f = await g(`/${sayfa.id}?fields=followers_count,instagram_business_account{followers_count,username}`, sayfa.access_token); console.log('TAKIPCI ' + JSON.stringify({ fb: f.followers_count, ig: f.instagram_business_account?.followers_count })); } catch (e) { console.log('takipçi hata', e.message); }

// Günlük yeni takipçi ve erişim (son 14 gün): reklamın ve videoların etkisini tarih tarih görmek için
try {
  const hesap = (await g(`/${sayfa.id}?fields=instagram_business_account`, sayfa.access_token)).instagram_business_account.id;
  const bit = Math.floor(Date.now() / 1000), bas = bit - 14 * 86400;
  for (const met of ['follower_count', 'reach']) {
    try { const r = await g(`/${hesap}/insights?metric=${met}&period=day&since=${bas}&until=${bit}`); console.log(`GUNLUK ${met} ` + JSON.stringify((r.data?.[0]?.values || []).map((v) => [v.end_time.slice(0, 10), v.value]))); } catch (e) { console.log('GUNLUK', met, 'hata', e.message.slice(0, 120)); }
  }
} catch (e) { console.log('günlük hata', e.message); }
