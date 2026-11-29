// Reels kapağı (sade): bulanık-karartılmış video karesi, ortada büyük oynat düğmesi, ortalı başlık, bölüm rozeti.
// Önemli her şey ortadaki 3:4 alanda (y 240-1680): profil ızgarasında kırpılınca da bütün görünür.
// Kullanım: node scripts/reels-kapak.js ayar.json  {foto, satir1, satir2, rozet, cikti}
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const p = JSON.parse(process.argv[2].endsWith('.json') ? fs.readFileSync(process.argv[2], 'utf8') : process.argv[2]);
const W = 1080, H = 1920, CX = W / 2;
const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ortaYazi = (y, s, boyut, renk, agirlik = 700, ek = '') => `<text x="${CX}" y="${y}" text-anchor="middle" font-family="Poppins" font-weight="${agirlik}" font-size="${boyut}" fill="${renk}" ${ek}>${kacis(s)}</text>`;
const foto = fs.readFileSync(p.foto).toString('base64');
const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
const s1 = p.satir1.toLocaleUpperCase('tr-TR'), s2 = p.satir2.toLocaleUpperCase('tr-TR');
const boy = Math.min(124, Math.floor(900 / (Math.max(s1.length, s2.length) * 0.66)));
const rozetG = Math.round(p.rozet.length * 19 + 90);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<filter id="bl" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="14"/></filter>
<radialGradient id="ort" cx="0.5" cy="0.45" r="0.7"><stop offset="0" stop-color="#0A2A4A" stop-opacity="0.35"/><stop offset="1" stop-color="#050B1C" stop-opacity="0.92"/></radialGradient>
<radialGradient id="isik" cx="0.5" cy="0.44" r="0.32"><stop offset="0" stop-color="#22D3EE" stop-opacity="0.35"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
<filter id="gol"><feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#000" flood-opacity="0.5"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="#050B1C"/>
<image href="data:image/jpeg;base64,${foto}" x="-40" y="-40" width="${W + 80}" height="${H + 80}" preserveAspectRatio="xMidYMid slice" filter="url(#bl)" opacity="0.85"/>
<rect width="${W}" height="${H}" fill="url(#ort)"/>
<rect width="${W}" height="${H}" fill="url(#isik)"/>
<image href="data:image/png;base64,${logo}" x="${CX - 105}" y="285" width="210" height="140"/>
<g filter="url(#gol)">
 <circle cx="${CX}" cy="830" r="112" fill="#FFFFFF" fill-opacity="0.95"/>
 <path d="M${CX - 30} 772 L${CX - 30} 888 L${CX + 62} 830 Z" fill="#0A1530"/>
</g>
<circle cx="${CX}" cy="830" r="140" fill="none" stroke="#22D3EE" stroke-opacity="0.55" stroke-width="4"/>
<g filter="url(#gol)">
${ortaYazi(1135, s1, boy, '#FFFFFF')}
${ortaYazi(1135 + boy * 1.12, s2, boy, '#22D3EE')}
</g>
<rect x="${CX - rozetG / 2}" y="${1135 + boy * 1.12 + 70}" width="${rozetG}" height="64" rx="32" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3"/>
${ortaYazi(1135 + boy * 1.12 + 113, p.rozet, 30, '#FFFFFF', 700, 'letter-spacing="3"')}
${ortaYazi(1630, 'mersinanlik.com', 28, '#9FB3D1', 500, 'letter-spacing="1"')}
</svg>`;
const png = new Resvg(svg, { font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf'], loadSystemFonts: false, defaultFontFamily: 'Poppins' }, fitTo: { mode: 'width', value: W } }).render().asPng();
const sharp = (await import('sharp').catch(() => null))?.default;
if (sharp && p.cikti.endsWith('.jpg')) await sharp(png).jpeg({ quality: 90 }).toFile(p.cikti); else fs.writeFileSync(p.cikti, png);
console.log('kapak:', p.cikti);
