# Reels şablonu (minimal, b23 tarzı) — HyperFrames

- `sablon/gen.py senaryo.py kelimeler.json cikis_dir gorsel_dir` → HyperFrames projesi üretir.
- `sablon/hizala.py ses.wav metin.txt kelimeler.json` → seslendirmeye kelime zamanı (ASR'siz, durak + hece hizalama).
- `sen/*.py` her videonun sahneleri; `metin/*.txt` seslendirme metinleri (seslendirmeyi Yakup üretir).
- Arka plan görselleri: `scripts/kapak-istek.json` + kapak-gorsel.yml → `kapak-gorsel` dalı.
- 3D mahalle sahnesi: `uc/hazirla.py` (harita-veri dalındaki OSM + Microsoft bina verisi) ve `uc/uc.js` (Three.js, hf-seek).
- Font: Space Grotesk (OFL), GSAP yerel kopya, logo `assets/logo-seffaf.png`.
