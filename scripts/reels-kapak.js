// Reels kapağı: 1080x1920, haber kartlarıyla (tasarım E) aynı dil. Önemli her şey ortadaki 3:4 alanda
// (y 240-1680) durur, böylece profil ızgarasında kırpılınca da bütün görünür.
// Kullanım: node scripts/reels-kapak.js '{"foto":"arka.jpg","seri":"MERSİN'İN 13 İLÇESİ","baslik":"...","alt":"...","rozet":"BÖLÜM 1","cikti":"public/reels/x-kapak.jpg"}'
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const p = JSON.parse(process.argv[2].endsWith('.json') ? fs.readFileSync(process.argv[2], 'utf8') : process.argv[2]);
const W = 1080, H = 1920, UST = 240, ALT = 1680;
const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const yazi = (x, y, s, boyut, renk, agirlik = 700, ek = '') => `<text x="${x}" y="${y}" font-family="Poppins" font-weight="${agirlik}" font-size="${boyut}" fill="${renk}" ${ek}>${kacis(s)}</text>`;
const genislik = (s, b) => [...String(s)].reduce((t, c) => t + (/[ .,'’·]/.test(c) ? 0.3 : /[MWÜĞŞÖÇ]/.test(c) ? 0.82 : /[İIıil]/.test(c) ? 0.3 : 0.62), 0) * b;
function satirlar(metin, boyut, genis) {
  const out = []; let s = '';
  for (const k of metin.split(' ')) { const d = s ? s + ' ' + k : k; if (genislik(d, boyut) > genis && s) { out.push(s); s = k; } else s = d; }
  if (s) out.push(s); return out;
}
const foto = fs.readFileSync(p.foto).toString('base64');
const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
const sol = 140, genis = W - sol - 70;
const B = satirlar(p.baslik.toLocaleUpperCase('tr-TR'), 92, genis);
const A = satirlar(p.alt, 38, genis);
const altY = ALT - 70;                       // alt çizgi
const altBas = altY - 70 - (A.length - 1) * 50;
const basSon = altBas - 78;
const basIlk = basSon - (B.length - 1) * 98;
const rozetY = basIlk - 92 - 30;
const rozetG = Math.round(genislik(p.rozet, 30) + 96);
const seritY = ALT - 30;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#06203A" stop-opacity="0"/><stop offset="0.3" stop-color="#0A2A4A" stop-opacity="0.8"/><stop offset="0.65" stop-color="#0B3354" stop-opacity="0.96"/><stop offset="1" stop-color="#0C3A5C" stop-opacity="1"/></linearGradient>
<radialGradient id="isik" cx="0.92" cy="0.78" r="0.7"><stop offset="0" stop-color="#6FE3F0" stop-opacity="0.5"/><stop offset="0.45" stop-color="#2FA9C8" stop-opacity="0.2"/><stop offset="1" stop-color="#2FA9C8" stop-opacity="0"/></radialGradient>
<linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1530" stop-opacity="0.85"/><stop offset="1" stop-color="#0A1530" stop-opacity="0"/></linearGradient>
<filter id="gl"><feGaussianBlur stdDeviation="6"/></filter>
</defs>
<image href="data:image/jpeg;base64,${foto}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>
<rect width="${W}" height="${UST + 260}" fill="url(#u)"/>
<rect y="${rozetY - 420}" width="${W}" height="${H - rozetY + 420}" fill="url(#k)"/>
<rect y="${rozetY - 200}" width="${W}" height="${H - rozetY + 200}" fill="url(#isik)"/>
<rect x="36" y="${UST + 20}" width="64" height="${ALT - UST - 40}" rx="32" fill="#FFFFFF" fill-opacity="0.96"/>
<circle cx="68" cy="${UST + 60}" r="18" fill="#22D3EE"/>
<rect x="66" y="${UST + 94}" width="4" height="70" rx="2" fill="#0A1530" fill-opacity="0.25"/>
<text transform="translate(80 ${seritY}) rotate(-90)" font-family="Poppins" font-weight="700" font-size="22" fill="#0A1530" letter-spacing="2">MERSİN ANLIK</text>
<circle cx="72" cy="${seritY - genislik('MERSİN ANLIK', 22) - 50}" r="5" fill="#0A1530" fill-opacity="0.35"/>
<text transform="translate(80 ${seritY - genislik('MERSİN ANLIK', 22) - 80}) rotate(-90)" font-family="Poppins" font-weight="700" font-size="22" fill="#0EA5C6" letter-spacing="2">${kacis(p.seri)}</text>
<image href="data:image/png;base64,${logo}" x="${W - 60 - 190}" y="${UST + 10}" width="190" height="127"/>
<rect x="${sol}" y="${rozetY}" width="${rozetG}" height="58" rx="29" fill="#22D3EE"/>
<path d="M${sol + 26} ${rozetY + 16} L${sol + 26} ${rozetY + 42} L${sol + 48} ${rozetY + 29} Z" fill="#0A1530"/>
${yazi(sol + 62, rozetY + 40, p.rozet, 30, '#0A1530', 700, 'letter-spacing="2"')}
<g filter="url(#gl)" opacity="0.6">${B.map((t, i) => yazi(sol, basIlk + i * 98 + 4, t, 92, '#000')).join('')}</g>
${B.map((t, i) => yazi(sol, basIlk + i * 98, t, 92, '#FFFFFF')).join('\n')}
${A.map((t, i) => yazi(sol, altBas + i * 50, t, 38, '#E3E9F6', 500)).join('\n')}
<rect x="${sol}" y="${altY}" width="${W - sol - 64}" height="2" fill="#FFFFFF" fill-opacity="0.25"/>
${yazi(sol, altY + 50, 'mersinanlik.com', 28, '#22D3EE', 700)}
${yazi(W - 100, altY + 50, 'İZLE', 26, '#FFFFFF', 700, 'text-anchor="end" letter-spacing="2" fill-opacity="0.9"')}
<path d="M${W - 88} ${altY + 32} L${W - 70} ${altY + 41} L${W - 88} ${altY + 50}" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
const png = new Resvg(svg, { font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf'], loadSystemFonts: false, defaultFontFamily: 'Poppins' }, fitTo: { mode: 'width', value: W } }).render().asPng();
const sharp = (await import('sharp').catch(() => null))?.default;
if (sharp && p.cikti.endsWith('.jpg')) await sharp(png).jpeg({ quality: 90 }).toFile(p.cikti); else fs.writeFileSync(p.cikti, png);
console.log('kapak:', p.cikti);
