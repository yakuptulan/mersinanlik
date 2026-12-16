# Sessiz render + seslendirme + müzik + ses efektleri -> _yuksek.mp4
# Kullanım: python3 sablon_mix.py video.mp4 ses.mp3 muzik.mp3 sesler.json cikti.mp4 [muzik_baslangic]
import sys, json, subprocess, glob

v, ses, muzik, sj, out = sys.argv[1:6]
mbas = float(sys.argv[6]) if len(sys.argv) > 6 else 0.0
SFX = glob.glob('/root/.claude/skills/synced/*/sound-effects/sfx')[0]
d = json.load(open(sj))
_r = subprocess.run(['ffmpeg', '-ss', str(mbas), '-t', '60', '-i', muzik, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
import re as _re
_I = float(_re.findall(r'I:\s+(-?[0-9.]+) LUFS', _r)[-1])
MGAIN = round(-37 - _I, 1)  # müzik yatağı ~ -37 LUFS (16 Ara: 2 kez kısıldı)
SURE = d['sure']
# tür -> (dosya, dB, kırpma bitişi)
TUR = {
    'gecis': ('whoosh/whoosh_digital.flac', -22, None, 0.18),
    'pop': ('pop/pop_7.flac', -20, None, 0),
    'pluck': ('ui/soft_round_pluck_variations.flac', -19, (6.45, 7.4), 0),
    'sayi': ('click/soft_click.flac', -18, None, 0),
    'kagit': ('paper/paper_flip.flac', -18, None, 0),
    'outro': ('whoosh/lens_flare_transition.flac', -18, None, 0.29),
}
girdi = ['-i', v, '-i', ses, '-stream_loop', '-1', '-i', muzik]
fz = [
    '[1:a]aresample=48000,loudnorm=I=-15:TP=-1.5:LRA=9,apad[vo]',
    f'[2:a]aresample=48000,atrim=start={mbas},asetpts=PTS-STARTPTS,volume={MGAIN}dB,afade=t=in:d=0.6,afade=t=out:st={SURE - 1.6:.2f}:d=1.6[mu]',
]
etiket = ['[vo]', '[mu]']
son = -1.0
n = 3
for c in d['sesler']:
    if c['t'] - son < 0.35 and c['tur'] not in ('outro',):
        continue  # çok sık olmasın
    dosya, db, kirp, tepe = TUR[c['tur']]
    girdi += ['-i', f'{SFX}/{dosya}']
    gec = max(0, int((c['t'] - tepe) * 1000))
    k = f'atrim=start={kirp[0]}:end={kirp[1]},asetpts=PTS-STARTPTS,afade=t=out:st={kirp[1]-kirp[0]-0.05:.2f}:d=0.05,' if kirp else ''
    fz.append(f'[{n}:a]aresample=48000,{k}volume={db}dB,adelay={gec}:all=1[s{n}]')
    etiket.append(f'[s{n}]'); n += 1; son = c['t']
fz.append(f'{"".join(etiket)}amix=inputs={len(etiket)}:normalize=0:duration=first,atrim=end={SURE},alimiter=limit=0.79:level=0[mix]')
cmd = ['ffmpeg', '-v', 'error', '-y'] + girdi + ['-filter_complex', ';'.join(fz), '-map', '0:v', '-map', '[mix]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', str(SURE), out]
subprocess.run(cmd, check=True)
print('tamam', out, n - 3, 'efekt')
