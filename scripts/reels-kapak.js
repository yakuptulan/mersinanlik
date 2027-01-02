// Reels kapağı: videodaki çizim sahnesi + üstte seri etiketi, dev başlık, vurgulu alt başlık.
// Videonun kendi dili (lacivert + narenciye turuncusu, League Gothic). Önemli her şey 3:4 alanda (y 240-1680).
// Kullanım: node scripts/reels-kapak.js ayar.json
//   {foto, etiket, baslik, alt1, alt2, vurgu (alt satırlarda turuncu yazılacak kelimeler), cikti}
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const p = JSON.parse(process.argv[2].endsWith('.json') ? fs.readFileSync(process.argv[2], 'utf8') : process.argv[2]);
const W = 1080, H = 1920, CX = W / 2, AC = '#5FD8F0';
const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tr = (s) => s.toLocaleUpperCase('tr-TR');
const vurgulu = (s) => s.split(' ').map((k) => (p.vurgu || []).some((v) => k.toLocaleLowerCase('tr-TR').startsWith(v.toLocaleLowerCase('tr-TR')))
  ? `<tspan fill="${AC}">${kacis(k)}</tspan>` : kacis(k)).join(' ');
const foto = fs.readFileSync(p.foto).toString('base64');
const logo = fs.readFileSync('assets/logo-seffaf.png').toString('base64');
const mime = p.foto.endsWith('.png') ? 'png' : 'jpeg';
const bas = tr(p.baslik);
const boy = Math.min(250, Math.floor(960 / (bas.length * 0.43)));
const etiketG = Math.round(tr(p.etiket).length * 15.5 + 60);
const yBas = 498 + boy * 0.82;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="ust" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050C16" stop-opacity="0.96"/><stop offset="0.28" stop-color="#071426" stop-opacity="0.85"/><stop offset="0.45" stop-color="#0A1E33" stop-opacity="0"/></linearGradient>
<linearGradient id="alt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050C16" stop-opacity="0"/><stop offset="1" stop-color="#050C16" stop-opacity="0.85"/></linearGradient>
<filter id="gol"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000" flood-opacity="0.55"/></filter>
<filter id="isil"><feDropShadow dx="0" dy="0" stdDeviation="16" flood-color="${AC}" flood-opacity="0.35"/></filter>
</defs>
<image href="data:image/${mime};base64,${foto}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>
<rect width="${W}" height="${H}" fill="url(#ust)"/>
<rect x="${CX - etiketG / 2}" y="420" width="${etiketG}" height="50" rx="25" fill="${AC}"/>
<text x="${CX}" y="454" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="23" fill="#061020" letter-spacing="1.5">${kacis(tr(p.etiket))}</text>
<g filter="url(#isil)"><text x="${CX}" y="${yBas}" text-anchor="middle" font-family="League Gothic" font-size="${boy}" fill="#F2F6FA" filter="url(#gol)">${kacis(bas)}</text></g>
<g filter="url(#gol)">
<text x="${CX}" y="${yBas + 82}" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="44" fill="#FFFFFF">${vurgulu(p.alt1)}</text>
${p.alt2 ? `<text x="${CX}" y="${yBas + 140}" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="44" fill="#FFFFFF">${vurgulu(p.alt2)}</text>` : ''}
</g>
<rect y="${H - 520}" width="${W}" height="520" fill="url(#alt)"/>
<image href="data:image/png;base64,${logo}" x="${CX - 120}" y="${p.logoY || 1370}" width="240" height="160"/>
</svg>`;
const png = new Resvg(svg, { font: { fontFiles: ['assets/fonts/Poppins-Bold.ttf', 'assets/fonts/Poppins-Medium.ttf', 'assets/fonts/LeagueGothic.ttf'], loadSystemFonts: false, defaultFontFamily: 'Poppins' }, fitTo: { mode: 'width', value: W } }).render().asPng();
const sharp = (await import('sharp').catch(() => null))?.default;
if (sharp && p.cikti.endsWith('.jpg')) await sharp(png).jpeg({ quality: 90 }).toFile(p.cikti); else fs.writeFileSync(p.cikti, png);
console.log('kapak:', p.cikti);
