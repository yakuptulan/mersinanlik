// Tek bir haberin Facebook ve Instagram gönderisini siler (elle tetiklenir).
// Kullanım: HABER_ID=102v4s2 node scripts/gonderi-sil.js
import fs from 'node:fs';

const API = 'https://graph.facebook.com/v23.0';
const TOKEN = process.env.META_TOKEN;
const ID = process.env.HABER_ID;
if (!TOKEN || !ID) throw new Error('META_TOKEN ve HABER_ID gerekli');

async function graph(yol, method = 'GET', token = TOKEN) {
  const url = new URL(API + yol);
  url.searchParams.set('access_token', token);
  const r = await fetch(url, { method });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error ? `${j.error.message} (kod ${j.error.code})` : `HTTP ${r.status}`);
  return j;
}

const durum = JSON.parse(fs.readFileSync('data/sosyal.json', 'utf8'));
const sayfalar = await graph('/me/accounts?fields=id,name,access_token');
const sayfa = (sayfalar.data || []).find((s) => /mersin anl[ıi]k/i.test(s.name)) || sayfalar.data?.[0];
let hata = 0;
for (const p of ['facebook', 'instagram']) {
  for (const k of (durum[p] || []).filter((x) => x.id === ID)) {
    try {
      await graph(`/${k.gonderi}`, 'DELETE', p === 'facebook' ? sayfa.access_token : TOKEN);
      console.log(`✓ ${p} gönderisi silindi: ${k.gonderi}`);
    } catch (e) {
      hata++;
      console.log(`✗ ${p} ${k.gonderi}: ${e.message}`);
    }
  }
}
if (hata) process.exitCode = 1;
