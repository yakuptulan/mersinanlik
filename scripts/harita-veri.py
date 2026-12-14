# 3D harita videoları için açık veri indirir: OpenStreetMap (Overpass) + Microsoft Building Footprints.
# Kullanım: python3 scripts/harita-veri.py GUNEY BATI KUZEY DOGU cikti_klasoru
# Lisans: OSM © OpenStreetMap katkıcıları (ODbL); Microsoft Building Footprints (ODbL). Videoda kaynak satırı zorunlu.
import sys, json, gzip, io, csv, math, os, urllib.request, urllib.parse

s, w, n, e = map(float, sys.argv[1:5]); out = sys.argv[5]
os.makedirs(out, exist_ok=True)
UA = {'User-Agent': 'mersinanlik.com harita (iletisim: mersinanlik.com)'}

def get(url, data=None):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()

# 1) OpenStreetMap
q = f"""[out:json][timeout:600];
(
  way["building"]({s},{w},{n},{e});
  relation["building"]({s},{w},{n},{e});
  way["highway"]["highway"!~"footway|path|steps|cycleway|track|service|corridor|bridleway"]({s},{w},{n},{e});
  way["leisure"~"park|garden|pitch|playground|stadium"]({s},{w},{n},{e});
  way["landuse"~"grass|recreation_ground|forest|orchard|farmland|meadow"]({s},{w},{n},{e});
  way["natural"~"beach|coastline|water|wood|scrub|sand"]({s},{w},{n},{e});
  way["waterway"]({s},{w},{n},{e});
  way["man_made"~"pier|breakwater|groyne"]({s},{w},{n},{e});
  way["amenity"="parking"]({s},{w},{n},{e});
  node["natural"="tree"]({s},{w},{n},{e});
  node["place"~"neighbourhood|quarter|suburb|village|town"]({s},{w},{n},{e});
  relation["boundary"="administrative"]["admin_level"~"^(6|7|8|9|10)$"]({s},{w},{n},{e});
);
out geom tags;"""
import time
veri = None
for deneme in range(4):
    for ep in ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']:
        try:
            v = get(ep, urllib.parse.urlencode({'data': q}).encode())
            json.loads(v); veri = v; break
        except Exception as ex:
            print('Overpass hata', ep, str(ex)[:120])
    if veri: break
    time.sleep(30)
if not veri: sys.exit('Overpass verisi alınamadı')
gzip.open(f'{out}/osm.json.gz', 'wb').write(veri)
print('OSM öğe:', len(json.loads(veri)['elements']))

# 2) Microsoft Building Footprints (zoom 9 quadkey dosyaları)
def quadkey(lat, lon, z=9):
    x = (lon + 180) / 360
    sl = math.sin(math.radians(lat)); y = 0.5 - math.log((1 + sl) / (1 - sl)) / (4 * math.pi)
    tx, ty = int(x * 2**z), int(y * 2**z); qk = ''
    for i in range(z, 0, -1):
        d = 0; m = 1 << (i - 1)
        if tx & m: d += 1
        if ty & m: d += 2
        qk += str(d)
    return qk
qks = {quadkey(a, b) for a in (s, n) for b in (w, e)}
links = get('https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv').decode()
satir = [r for r in csv.DictReader(io.StringIO(links)) if r['QuadKey'] in qks]
print('MS dosyaları:', [(r['Location'], r['QuadKey']) for r in satir])
say = 0
with gzip.open(f'{out}/ms.geojsonl.gz', 'wt') as f:
    for r in satir:
        for line in gzip.decompress(get(r['Url'])).decode().splitlines():
            o = json.loads(line)
            c = o['geometry']['coordinates'][0]
            lo = sum(p[0] for p in c) / len(c); la = sum(p[1] for p in c) / len(c)
            if s <= la <= n and w <= lo <= e:
                f.write(json.dumps(o) + '\n'); say += 1
print('MS bina:', say)
