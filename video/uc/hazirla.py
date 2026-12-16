# Mersin mahalle 3D sahnesi için veri hazırlar (OSM + Microsoft Building Footprints, ODbL)
import gzip, json, math, random, numpy as np
import shapely
from shapely.geometry import Polygon, LineString, MultiLineString, box, Point
from shapely.ops import linemerge, split, polygonize, unary_union
import mapbox_earcut as earcut

LON0, LAT0 = 34.69, 36.84
KX = math.cos(math.radians(LAT0)) * 111320
KZ = 110540


def P(lon, lat):
    return ((lon - LON0) * KX, -(lat - LAT0) * KZ)


osm = json.load(gzip.open('osm.json.gz'))['elements']
BB = (34.455, 36.700, 34.960, 36.975)
bx0, bz0 = P(BB[0], BB[3]); bx1, bz1 = P(BB[2], BB[1])
print('kutu', bx0, bz0, bx1, bz1)

# ---- binalar
rects = []
with gzip.open('ms.geojsonl.gz', 'rt') as f:
    for line in f:
        g = json.loads(line)['geometry']['coordinates'][0]
        rects.append([P(x, y) for x, y in g])
polys = np.array([Polygon(r) for r in rects], dtype=object)
alan = shapely.area(polys)
polys = polys[alan > 40]
env = shapely.oriented_envelope(polys)
rnd = np.random.default_rng(7)
pos = []
for e in env:
    c = np.array(e.exterior.coords)[:4]
    if len(c) < 4:
        continue
    h = float(rnd.choice([6, 9, 12, 15, 18, 21, 24, 30], p=[.08, .14, .2, .2, .16, .1, .08, .04]))
    for (x, z) in c:
        pos += [x, 0, z]
    for (x, z) in c:
        pos += [x, h, z]
pos = np.array(pos, np.float32)
np.clip(pos, -32000, 32000, out=pos)
pos.round().astype(np.int16).tofile('bina.bin')
print('bina', len(pos) // 24)

# ---- yollar
ana, ara = [], []
for e in osm:
    t = e.get('tags', {})
    hw = t.get('highway')
    if e['type'] != 'way' or not hw or 'geometry' not in e:
        continue
    pts = [P(p['lon'], p['lat']) for p in e['geometry']]
    hedef = ana if hw in ('motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link') else ara if hw in ('tertiary', 'residential', 'unclassified', 'living_street', 'secondary_link', 'tertiary_link') else None
    if hedef is None:
        continue
    for a, b in zip(pts, pts[1:]):
        hedef += [a[0], 0, a[1], b[0], 0, b[1]]
np.array(ana, np.float32).tofile('yol_ana.bin'); np.array(ara, np.float32).tofile('yol_ara.bin')
print('yol', len(ana) // 6, len(ara) // 6)

# ---- kara / deniz
kiyi = []
for e in osm:
    if e['type'] == 'way' and e.get('tags', {}).get('natural') == 'coastline' and 'geometry' in e:
        kiyi.append(LineString([P(p['lon'], p['lat']) for p in e['geometry']]))
m = linemerge(MultiLineString(kiyi))
parcalar = list(m.geoms) if hasattr(m, 'geoms') else [m]
parcalar.sort(key=lambda l: -l.length)
L = parcalar[0]
c = list(L.coords)
def uzat(a, b, k=40000):
    dx, dz = b[0] - a[0], b[1] - a[1]; n = math.hypot(dx, dz)
    return (b[0] + dx / n * k, b[1] + dz / n * k)
c = [uzat(c[1], c[0])] + c + [uzat(c[-2], c[-1])]
cerceve = box(bx0 - 3000, bz0 - 3000, bx1 + 3000, bz1 + 3000)
pp = split(cerceve, LineString(c))
ic = Point(P(34.60, 36.90))
kara = [g for g in pp.geoms if g.contains(ic)][0]
# küçük ada/kıyı parçalarını da ekle
for l in parcalar[1:]:
    if l.is_ring and Polygon(l).area > 2000:
        kara = kara.union(Polygon(l))


def ucgen(poly):
    out_v, out_i = [], []
    geoms = poly.geoms if hasattr(poly, 'geoms') else [poly]
    for g in geoms:
        g = g.simplify(8)
        rings = [np.array(g.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in g.interiors]
        verts = np.concatenate(rings)
        ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
        idx = earcut.triangulate_float64(verts, ends)
        base = len(out_v)
        out_v += verts.tolist(); out_i += (idx + base).tolist()
    return out_v, out_i


kv, ki = ucgen(kara)
json.dump({'v': [round(x, 1) for p in kv for x in p], 'i': ki}, open('kara.json', 'w'))
print('kara', len(kv), len(ki) // 3)

# ---- mahalleler
HEDEF = [
    (14404497, 'Akdeniz', 'Mezitli', 39468), (14404494, 'Çiftlikköy', 'Yenişehir', 34095),
    (14404495, 'Merkez', 'Mezitli', 33244), (14404493, 'Yeni Mahalle', 'Mezitli', 26183),
    (14404496, 'Menderes', 'Mezitli', 24833), (14329681, 'Şevketsümer', 'Akdeniz', 23547),
    (14329680, 'Güneş', 'Akdeniz', 20928), (None, 'Yalınayak', 'Toroslar', 20135),
    (6563946, 'Kırklarsırtı', 'Tarsus', 19942), (14356549, 'Çağdaşkent', 'Toroslar', 19806)]
rel = {e['id']: e for e in osm if e['type'] == 'relation'}
mah = []
for sira, (rid, ad, ilce, nf) in enumerate(HEDEF, 1):
    if rid:
        e = rel[rid]
        ls = [LineString([P(p['lon'], p['lat']) for p in m['geometry']]) for m in e['members'] if m['type'] == 'way' and 'geometry' in m]
        pg = unary_union(list(polygonize(unary_union(ls))))
        mv, mi = ucgen(pg)
        merkez = pg.representative_point()
        sinir = []
        for g in (pg.geoms if hasattr(pg, 'geoms') else [pg]):
            sinir.append([round(x, 1) for p in g.exterior.simplify(5).coords for x in p])
    else:  # Yalınayak: OSM'de sınır yok, yer noktası
        merkez = Point(P(34.638267, 36.8492951)); mv, mi, sinir = [], [], []
    mah.append({'sira': sira, 'ad': ad, 'ilce': ilce, 'nufus': nf, 'x': round(merkez.x, 1), 'z': round(merkez.y, 1),
                'v': [round(x, 1) for p in mv for x in p], 'i': mi, 'sinir': sinir})
    print(sira, ad, round(merkez.x), round(merkez.y), len(mi) // 3)
json.dump(mah, open('mahalle.json', 'w'), ensure_ascii=False)
