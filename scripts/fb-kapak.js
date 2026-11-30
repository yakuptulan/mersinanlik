// Yayındaki bir Facebook Reels/videosunun kapağını değiştirir: node scripts/fb-kapak.js <video_id> <kapak_dosyasi>
import fs from 'node:fs';
const [vid, dosya] = process.argv.slice(2);
const T = process.env.META_TOKEN, V = 'https://graph.facebook.com/v23.0';
const s = await (await fetch(`${V}/me/accounts?fields=id,name,access_token&access_token=${T}`)).json();
const pt = s.data[0].access_token;
const info = await (await fetch(`${V}/${vid}?fields=id,permalink_url,thumbnails{uri,is_preferred}&access_token=${pt}`)).json();
console.log('Video:', JSON.stringify(info).slice(0, 400));
const fd = new FormData();
fd.set('access_token', pt); fd.set('is_preferred', 'true');
fd.set('source', new Blob([fs.readFileSync(dosya)], { type: 'image/jpeg' }), 'kapak.jpg');
const r = await (await fetch(`${V}/${vid}/thumbnails`, { method: 'POST', body: fd })).json();
console.log('Sonuç:', JSON.stringify(r));
if (r.error) process.exitCode = 1;
