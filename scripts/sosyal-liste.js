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
  const m = await g(`/${ig.id}/media?fields=timestamp,caption,media_type,permalink&limit=40`, sayfa.access_token);
  console.log('=== INSTAGRAM ===');
  for (const p of m.data) console.log(JSON.stringify({ t: p.timestamp, tip: p.media_type, c: (p.caption || '').slice(0, 90).replace(/\n/g, ' '), u: p.permalink }));
}
