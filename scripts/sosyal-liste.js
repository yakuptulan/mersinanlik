// Salt okunur: Facebook sayfasının ve Instagram hesabının son gönderilerini listeler (tekrar kontrolü için).
const API = 'https://graph.facebook.com/v23.0';
const TOKEN = process.env.META_TOKEN;
async function g(yol, token = TOKEN) {
  const u = new URL(API + yol); u.searchParams.set('access_token', token);
  const r = await fetch(u); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j;
}
const s = await g('/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}');
const sayfa = s.data.find((x) => /mersin anl[ıi]k/i.test(x.name)) || s.data[0];
const fb = await g(`/${sayfa.id}/posts?fields=created_time,message,permalink_url,status_type,attachments{url,type}&limit=60`, sayfa.access_token);
console.log('=== FACEBOOK ===');
for (const p of fb.data) console.log(JSON.stringify({ t: p.created_time, tip: p.status_type, m: (p.message || '').slice(0, 90).replace(/\n/g, ' '), link: p.attachments?.data?.[0]?.url || '' }));
const ig = sayfa.instagram_business_account;
if (ig) {
  const m = await g(`/${ig.id}/media?fields=id,timestamp,caption,media_type,permalink,like_count,comments_count&limit=60`, sayfa.access_token);
  console.log('=== INSTAGRAM ===');
  for (const p of m.data) {
    let erisim = null;
    if (p.media_type === 'IMAGE') { try { const i = await g(`/${p.id}/insights?metric=reach,views`, sayfa.access_token); erisim = Object.fromEntries((i.data || []).map((x) => [x.name, x.values?.[0]?.value ?? x.total_value?.value])); } catch {} }
    console.log(JSON.stringify({ t: p.timestamp, tip: p.media_type, b: p.like_count, y: p.comments_count, e: erisim, c: (p.caption || '').slice(0, 70).replace(/\n/g, ' ') }));
  }
}
