// Mersin mahalle 3D sahnesi — HyperFrames hf-seek protokolü. Her şey e.detail.time'ın fonksiyonu.
import * as THREE from './three.module.min.js';

const CFG = window.UC_CFG; // {kam:[{t,hx,hz,uz,egim,yon}], kolon:[{sira,t}], bit}
const W = 1080, H = 1920;
const canvas = document.getElementById('uc');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x050c15);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x08141f, 9000, 52000);
const camera = new THREE.PerspectiveCamera(34, W / H, 50, 120000);

const AC = new THREE.Color('#4FD8E8');
scene.add(new THREE.HemisphereLight(0x9fc8e8, 0x0a1622, 1.15));
const gunes = new THREE.DirectionalLight(0xdcefff, 1.4);
gunes.position.set(-6000, 9000, 4000); scene.add(gunes);

async function al(y) { const r = await fetch(y); return r; }

async function kur() {
  // deniz
  const deniz = new THREE.Mesh(new THREE.PlaneGeometry(200000, 200000), new THREE.MeshBasicMaterial({ color: 0x061321 }));
  deniz.rotation.x = -Math.PI / 2; deniz.position.y = -2; scene.add(deniz);
  // kara
  const k = await (await al('uc/kara.json')).json();
  const kv = new Float32Array(k.v.length / 2 * 3);
  for (let i = 0; i < k.v.length / 2; i++) { kv[i * 3] = k.v[i * 2]; kv[i * 3 + 1] = 0; kv[i * 3 + 2] = k.v[i * 2 + 1]; }
  const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.BufferAttribute(kv, 3)); kg.setIndex(k.i);
  scene.add(new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: 0x0f2232, side: THREE.DoubleSide })));
  // yollar
  for (const [f, renk] of [['uc/yol_ara.bin', 0x1d3a52], ['uc/yol_ana.bin', 0x3b6a8c]]) {
    const a = new Float32Array(await (await al(f)).arrayBuffer());
    for (let i = 1; i < a.length; i += 3) a[i] = f.includes('ana') ? 3 : 1.5;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: renk })));
  }
  // binalar: her bina 8 köşe (alt 4, üst 4)
  const b16 = new Int16Array(await (await al('uc/bina.bin')).arrayBuffer());
  const n = b16.length / 24;
  const pos = new Float32Array(b16.length); for (let i = 0; i < b16.length; i++) pos[i] = b16[i];
  const idx = new Uint32Array(n * 30);
  const yuz = [4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  for (let b = 0; b < n; b++) for (let j = 0; j < 30; j++) idx[b * 30 + j] = b * 8 + yuz[j];
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setIndex(new THREE.BufferAttribute(idx, 1));
  scene.add(new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: 0x5c7a96, flatShading: true, side: THREE.DoubleSide })));
  // mahalleler
  const mah = await (await al('uc/mahalle.json')).json();
  const kolonlar = [];
  const etiketKap = document.getElementById('etiketler');
  for (const m of mah) {
    if (m.i.length) {
      const v = new Float32Array(m.v.length / 2 * 3);
      for (let i = 0; i < m.v.length / 2; i++) { v[i * 3] = m.v[i * 2]; v[i * 3 + 1] = 6; v[i * 3 + 2] = m.v[i * 2 + 1]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(m.i);
      const dol = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      scene.add(dol); m.dol = dol;
      m.cizgi = [];
      for (const s of m.sinir) {
        const p = []; for (let i = 0; i < s.length; i += 2) p.push(new THREE.Vector3(s[i], 10, s[i + 1]));
        const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: AC, transparent: true, opacity: 0 }));
        scene.add(l); m.cizgi.push(l);
      }
    }
    const h = m.nufus / 39468 * 1250;
    const kg2 = new THREE.BoxGeometry(280, 1, 280); kg2.translate(0, 0.5, 0);
    const kol = new THREE.Mesh(kg2, new THREE.MeshLambertMaterial({ color: AC, emissive: AC, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 }));
    kol.position.set(m.x, 0, m.z); kol.scale.y = 0.001; scene.add(kol);
    m.kol = kol; m.h = h;
    const el = document.createElement('div'); el.className = 'et';
    el.innerHTML = `<div class="et-ad">${m.ad}</div><div class="et-ilce">${m.ilce.toLocaleUpperCase('tr-TR')}</div><div class="et-n">${m.nufus.toLocaleString('tr-TR')}</div>`;
    etiketKap.appendChild(el); m.el = el;
    kolonlar.push(m);
  }
  window.__mah = kolonlar;
  await renderer.compileAsync(scene, camera);
  renderAt(0);
  const px = new Uint8Array(4); const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
}

const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
const lerp = (a, b, u) => a + (b - a) * u;

function kamera(t) {
  const K = CFG.kam;
  let i = 0; while (i + 1 < K.length && K[i + 1].t <= t) i++;
  const a = K[i], b = K[Math.min(i + 1, K.length - 1)];
  // a'ya geçiş: a.t ile a.t+a.gec arasında önceki kareden a'ya; sonra yavaş sürüklenme
  const onceki = K[Math.max(i - 1, 0)];
  const u = i === 0 ? 1 : ease((t - a.t) / (a.gec || 2.2));
  const s = {};
  for (const k of ['hx', 'hz', 'uz', 'egim', 'yon']) s[k] = lerp(onceki[k], a[k], u);
  const kay = (t - a.t) * (a.kayma || 0.6); // derece/sn, yavaş yörünge
  const yon = THREE.MathUtils.degToRad(s.yon + kay), eg = THREE.MathUtils.degToRad(s.egim);
  camera.position.set(s.hx + Math.sin(yon) * Math.cos(eg) * s.uz, Math.sin(eg) * s.uz, s.hz + Math.cos(yon) * Math.cos(eg) * s.uz);
  camera.lookAt(s.hx, 0, s.hz);
  scene.fog.near = s.uz * 0.55; scene.fog.far = s.uz * 2.4; camera.far = s.uz * 3; camera.near = Math.max(30, s.uz / 400); camera.updateProjectionMatrix();
  camera.setViewOffset(W, H, 0, 200, W, H); // hedef karede yukarıda kalsın (altyazıya yer)
  camera.updateMatrixWorld();
}

const v3 = new THREE.Vector3();
function renderAt(t) {
  kamera(t);
  const mah = window.__mah || [];
  for (const m of mah) {
    const c = CFG.kolon.find((k) => k.sira === m.sira);
    const u = c ? ease((t - c.t) / 1.2) : 0;
    m.kol.scale.y = Math.max(0.001, m.h * u);
    if (m.dol) { m.dol.material.opacity = 0.14 * u; m.cizgi.forEach((l) => (l.material.opacity = 0.9 * u)); }
    // etiket
    v3.set(m.x, m.h * u + 120, m.z).project(camera);
    const sx = (v3.x * 0.5 + 0.5) * W, sy = (-v3.y * 0.5 + 0.5) * H;
    const gor = c && t >= c.t + 0.2 && v3.z < 1 && sx > 40 && sx < W - 40 && sy > 470 && sy < 1050;
    const kucuk = false;
    m.el.style.opacity = gor ? Math.min(1, (t - c.t - 0.2) / 0.4) * (c.sondur && t > c.sondur ? Math.max(0, 1 - (t - c.sondur) / 0.4) : 1) : 0;
    m.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%) scale(${kucuk ? 0.72 : 1})`;
  }
  renderer.render(scene, camera);
}

window.__hf = window.__hf || {}; window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady.uc = kur();
window.addEventListener('hf-seek', (e) => { if (window.__mah) renderAt(e.detail.time); });
