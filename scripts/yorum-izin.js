// Salt okunur: Meta anahtarının yorum okuma/yanıtlama izni var mı, bakar.
const API = 'https://graph.facebook.com/v23.0', TOKEN = process.env.META_TOKEN;
const g = async (yol, t = TOKEN) => { const u = new URL(API + yol); u.searchParams.set('access_token', t); return (await fetch(u)).json(); };
const p = await g('/me/permissions');
console.log('IZIN', (p.data || []).map((x) => `${x.permission}:${x.status}`).join(' ') || p.error?.message);
const s = await g('/me/accounts?fields=id,name,access_token,instagram_business_account{id}');
const sayfa = s.data.find((x) => /mersin anl[ıi]k/i.test(x.name)) || s.data[0];
const y = await g('/17876644293647637/comments?fields=id,parent_id,replies{id}', sayfa.access_token);
console.log('YORUM', y.error ? y.error.message : `${y.data.length} yorum okunabildi, üst bilgisi: ${JSON.stringify(y.data.map((x) => [!!x.parent_id, x.replies?.data?.length || 0]))}`);
