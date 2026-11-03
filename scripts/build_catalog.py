#!/usr/bin/env python3
"""
KONTRA · сборка каталога CS2 и экономики кейсов.

  python scripts/build_catalog.py              # собрать из кэша (scripts/.cache), докачав недостающее
  python scripts/build_catalog.py --refresh    # заново скачать скины (ByMykel CSGO-API) и цены Skinport (RUB)
  python scripts/build_catalog.py --no-images  # не трогать картинки (быстро: только цены и кейсы)

Результат:
  server/seed/catalog.json   — скины (все варианты износа/StatTrak с ценами) + кейсы
  public/skins/*.webp        — картинки скинов 256×192
  public/cases/off/*.webp    — официальные кейсы CS2
  public/cases/x/*.webp      — обложки тематических кейсов (собираются из базовых ящиков и топ-скинов)

После пересборки просто перезапустите сервер (npm run dev / npm start): он сам заметит новый
catalog.json и обновит скины, цены и кейсы в PostgreSQL (ручные цены и скрытие кейсов из админки сохраняются).

Зависимости: Python 3.9+, Pillow, numpy, curl в PATH.
"""
import json, math, random, re, subprocess, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'scripts' / '.cache'
PUB = ROOT / 'public'
OUT = ROOT / 'server' / 'seed' / 'catalog.json'
ARGS = set(sys.argv[1:])

SRC = {
    'skins.json': 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json',
    'crates.json': 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/crates.json',
    'skinport_rub.json': 'https://api.skinport.com/v1/items?app_id=730&currency=RUB&tradable=0',
}


def fetch(name):
    p = CACHE / name
    if p.exists() and '--refresh' not in ARGS:
        return json.loads(p.read_text('utf-8'))
    CACHE.mkdir(parents=True, exist_ok=True)
    print('↓', name)
    subprocess.run(['curl', '-sSL', '--compressed', '-H', 'Accept-Encoding: br, gzip', '-o', str(p), SRC[name]], check=True)
    return json.loads(p.read_text('utf-8'))


# ------------------------------------------------------------------ скины и цены
WEAR_EN = {'Factory New': 'FN', 'Minimal Wear': 'MW', 'Field-Tested': 'FT', 'Well-Worn': 'WW', 'Battle-Scarred': 'BS'}
WEARS = ['FN', 'MW', 'FT', 'WW', 'BS', 'VN']  # VN — «ванильный» нож без износа
WEAR_RANGE = {'FN': (0, .07), 'MW': (.07, .15), 'FT': (.15, .38), 'WW': (.38, .45), 'BS': (.45, 1)}
RAR = {'rarity_common_weapon': 'consumer', 'rarity_uncommon_weapon': 'industrial', 'rarity_rare_weapon': 'milspec',
       'rarity_mythical_weapon': 'restricted', 'rarity_legendary_weapon': 'classified', 'rarity_ancient_weapon': 'covert',
       'rarity_ancient': 'gold', 'rarity_contraband_weapon': 'contraband'}
TIER = {'consumer': 0, 'industrial': 1, 'milspec': 2, 'restricted': 3, 'classified': 4, 'covert': 5, 'contraband': 6, 'gold': 7}
CAT = {'Knives': 'knife', 'Gloves': 'gloves', 'Rifles': 'rifle', 'Pistols': 'pistol', 'SMGs': 'smg', 'Heavy': 'heavy', 'Equipment': 'equip'}
SNIPERS = {'AWP', 'SSG 08', 'SCAR-20', 'G3SG1'}
PHASE_RU = {'Phase 1': 'Фаза 1', 'Phase 2': 'Фаза 2', 'Phase 3': 'Фаза 3', 'Phase 4': 'Фаза 4', 'Ruby': 'Ruby', 'Sapphire': 'Sapphire', 'Black Pearl': 'Black Pearl', 'Emerald': 'Emerald'}


def slugify(s):
    s = s.replace('★', '').replace('™', '')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()


def load_skins():
    raw = fetch('skins.json')
    sp = fetch('skinport_rub.json')
    price, liquid = {}, set()
    for x in sp:
        v = x.get('suggested_price') or x.get('min_price') or x.get('median_price')
        if v:
            k = (x['market_hash_name'], x.get('version'))
            price[k] = float(v)
            # «ликвидные» — есть живые лоты и медиана продаж: только такие идут в кейсы (без выбросов цены)
            if (x.get('quantity') or 0) >= 2 and x.get('median_price') and x.get('min_price') and float(v) < 3 * float(x['median_price']):
                liquid.add(k)
    skins, by_src = [], {}
    for s in raw:
        if s.get('category', {}).get('name') not in CAT:
            continue
        rid = s['rarity']['id']
        if rid not in RAR:
            continue
        cat = CAT[s['category']['name']]
        weapon = s['weapon']['name']
        if cat == 'rifle' and weapon in SNIPERS:
            cat = 'sniper'
        star = s['name'].startswith('★')
        rar = 'gold' if star else RAR[rid]
        full = s['name']
        vanilla = '|' not in full
        pname = 'Vanilla' if vanilla else full.split(' | ', 1)[1]
        phase = s.get('phase')
        sid = slugify(full + (' ' + phase if phase else '') + (' vanilla' if vanilla else ''))
        mn, mx = float(s.get('min_float') or 0), float(s.get('max_float') or 1)
        wears = ['VN'] if vanilla else [WEAR_EN[w['name']] for w in (s.get('wears') or []) if w['name'] in WEAR_EN]
        var, lq = [], set()
        for w in wears:
            if w != 'VN':
                a, b = WEAR_RANGE[w]
                if min(b, mx) - max(a, mn) <= 1e-6:
                    continue
            for st in ([False, True] if s.get('stattrak') else [False]):
                name = full
                if st:
                    name = full.replace('★ ', '★ StatTrak™ ', 1) if star else 'StatTrak™ ' + full
                if w != 'VN':
                    name += ' (%s)' % [k for k, v in WEAR_EN.items() if v == w][0]
                p = price.get((name, phase))
                if p:
                    var.append([WEARS.index(w), 1 if st else 0, round(p, 2)])
                    if (name, phase) in liquid:
                        lq.add((WEARS.index(w), 1 if st else 0))
        if not var:
            continue
        sk = {'i': sid, 'w': ('★ ' if star else '') + weapon, 'n': pname + (' · ' + PHASE_RU[phase] if phase else ''), 'r': rar, 'c': cat,
              'f': [round(mn, 3), round(mx, 3)], 'v': var, '_img': s.get('image'), '_src': s['id'], '_name': full, '_ph': phase,
              '_wid': s['weapon'].get('id'), '_lq': lq, '_col': [c.get('name') for c in (s.get('collections') or [])]}
        skins.append(sk)
        by_src[s['id']] = sk
    seen = {}
    for sk in skins:
        if sk['i'] in seen:
            seen[sk['i']] += 1
            sk['i'] += '-' + str(seen[sk['i']])
        else:
            seen[sk['i']] = 1
    print('скинов с ценами:', len(skins), 'вариантов:', sum(len(s['v']) for s in skins))
    return skins, by_src


# ------------------------------------------------------------------ картинки
def get(url, dest):
    if dest.exists() and dest.stat().st_size > 500:
        return True
    for _ in range(3):
        r = subprocess.run(['curl', '-sSL', '--max-time', '40', '-o', str(dest), url], capture_output=True)
        if r.returncode == 0 and dest.exists() and dest.stat().st_size > 500:
            return True
    return False


def hue_info(im):
    """Доминирующий цвет скина: hue-класс по насыщенным пикселям."""
    a = np.asarray(im.convert('RGBA').resize((96, 72)), dtype=np.float32) / 255
    rgb, al = a[..., :3], a[..., 3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    v = mx
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
    vis = al > .5
    if vis.sum() < 20:
        return 'noir', 0, 0, 0
    col = vis & (s > .32) & (v > .22)
    frac = float(col.sum() / vis.sum())
    sat = frac
    val = float(v[vis].mean())
    hist = np.zeros(36)
    np.add.at(hist, (h[col] / 10).astype(int) % 36, (s * v)[col] ** 2)
    sm = hist + np.roll(hist, 1) + np.roll(hist, -1)
    hue = int(sm.argmax() * 10 + 5)
    if frac < .12:
        cls = 'noir' if val < .5 else 'white'
    elif hue < 14 or hue >= 340:
        cls = 'red'
    elif hue < 40:
        cls = 'orange'
    elif hue < 66:
        cls = 'gold'
    elif hue < 165:
        cls = 'green'
    elif hue < 255:
        cls = 'blue'
    elif hue < 292:
        cls = 'purple'
    else:
        cls = 'pink'
    return cls, hue, round(sat, 3), round(val, 3)


def process_images(skins):
    raw_dir = CACHE / 'img'
    raw_dir.mkdir(parents=True, exist_ok=True)
    out_dir = PUB / 'skins'
    out_dir.mkdir(parents=True, exist_ok=True)

    def job(sk):
        src = raw_dir / (sk['i'] + '.png')
        if not (sk['_img'] and get(sk['_img'], src)):
            return sk['i'], None
        dst = out_dir / (sk['i'] + '.webp')
        try:
            im = Image.open(src).convert('RGBA')
            info = hue_info(im)
            if not dst.exists() or '--images' in ARGS:
                t = im.copy()
                t.thumbnail((256, 192), Image.LANCZOS)
                canvas = Image.new('RGBA', (256, 192), (0, 0, 0, 0))
                canvas.paste(t, ((256 - t.width) // 2, (192 - t.height) // 2))
                canvas.save(dst, 'WEBP', quality=76, method=6)
            return sk['i'], info
        except Exception as e:
            print('img err', sk['i'], e)
            return sk['i'], None

    with ThreadPoolExecutor(24) as ex:
        res = dict(ex.map(job, skins))
    keep, hues = set(), {}
    for sk in skins:
        info = res.get(sk['i'])
        if info:
            keep.add(sk['i'] + '.webp')
            hues[sk['i']] = info
    for f in out_dir.glob('*.webp'):
        if f.name not in keep:
            f.unlink()
    print('картинок:', len(keep))
    (CACHE / 'hues.json').write_text(json.dumps(hues))
    return apply_hues(skins, hues)


def apply_hues(skins, hues=None):
    if hues is None:
        hues = json.loads((CACHE / 'hues.json').read_text()) if (CACHE / 'hues.json').exists() else {}
    for sk in skins:
        if sk['i'] in hues:
            sk['h'] = hues[sk['i']][0]
            sk['_hue'] = hues[sk['i']]
    return [s for s in skins if (PUB / 'skins' / (s['i'] + '.webp')).exists()]


if __name__ == '__main__' and 'stage1' in ARGS:
    import collections
    sk, _ = load_skins()
    sk = process_images(sk)
    print(collections.Counter(s.get('h') for s in sk))


# ------------------------------------------------------------------ шансы (зеркало src/lib/chances.ts)
def plaw(prices, k):
    p0 = min(prices)
    ws = [(p / p0) ** -k for p in prices]
    t = sum(ws)
    return [w / t for w in ws]


def ev_of(prices, ch):
    return sum(p * c for p, c in zip(prices, ch))


def solve1(prices, target):
    lo, hi = -4.0, 16.0
    ch = plaw(prices, 1)
    for _ in range(80):
        k = (lo + hi) / 2
        ch = plaw(prices, k)
        if ev_of(prices, ch) > target:
            lo = k
        else:
            hi = k
    return ch


def solve(prices, target, cp=None, P=None):
    """Две группы: «окуп» (цена ≥ cp) получает суммарно P, «минус» — 1-P; внутри групп степенной закон."""
    if not cp or not P:
        return solve1(prices, target)
    W = [i for i, p in enumerate(prices) if p >= cp]
    L = [i for i, p in enumerate(prices) if p < cp]
    if not W or not L:
        return solve1(prices, target)
    pw = [prices[i] for i in W]
    pl = [prices[i] for i in L]

    def comb(chL, chW, PP):
        out = [0.0] * len(prices)
        for j, i in enumerate(L):
            out[i] = (1 - PP) * chL[j]
        for j, i in enumerate(W):
            out[i] = PP * chW[j]
        return out

    for kL in (1.1, 0.7, 1.5, 0.3, 2.0, 0.0, 3.0):
        chL = plaw(pl, kL)
        evL = ev_of(pl, chL)
        need = (target - (1 - P) * evL) / P
        if ev_of(pw, plaw(pw, 16)) <= need <= ev_of(pw, plaw(pw, 0)):
            lo, hi = 0.0, 16.0
            chW = plaw(pw, 1)
            for _ in range(80):
                k = (lo + hi) / 2
                chW = plaw(pw, k)
                if ev_of(pw, chW) > need:
                    lo = k
                else:
                    hi = k
            return comb(chL, chW, P)
    chL, chW = plaw(pl, 1.1), plaw(pw, 1.3)
    eL, eW = ev_of(pl, chL), ev_of(pw, chW)
    if eW > eL:
        PP = (target - eL) / (eW - eL)
        if 0.01 <= PP <= 0.97:
            return comb(chL, chW, PP)
    return solve1(prices, target)


# ------------------------------------------------------------------ варианты
def variants(skins):
    V = []
    for sk in skins:
        for w, st, p in sk['v']:
            V.append({'id': '%s.%s%s' % (sk['i'], WEARS[w], 's' if st else ''), 'base': sk['i'], 'price': p, 'tier': TIER[sk['r']], 'lq': (w, st) in sk['_lq'],
                      'r': sk['r'], 'c': sk['c'], 'w': sk['w'], 'n': sk['n'], 'h': sk.get('h'), 'st': bool(st), 'wear': WEARS[w], 'sk': sk})
    return V


BANDS = {
    'low': [(.3, .55, 3), (.55, .8, 3), (.8, .97, 2), (1.05, 1.5, 3), (1.5, 3, 2), (3, 8, 1), (8, 20, 1)],
    'mid': [(.1, .3, 3), (.3, .6, 3), (.6, .95, 2), (1.05, 2, 2), (2, 5, 2), (5, 15, 1), (15, 60, 1), (60, 300, 1)],
    'high': [(.04, .15, 4), (.15, .4, 3), (.4, .9, 2), (1.1, 3, 2), (3, 10, 2), (10, 50, 1), (50, 200, 1), (200, 1500, 1)],
    'fifty': [(.3, .55, 3), (.55, .8, 3), (1.05, 1.3, 3), (1.3, 1.8, 2), (1.8, 3, 1)],
}
PROFIT = {'low': .40, 'mid': .28, 'high': .16, 'fifty': .48}
SEAL_SHARE = 0.04
GOLD_EV = 28000


def pick_items(spec, V):
    rnd = random.Random(spec['id'])
    cp = spec['price']
    pool = [v for v in V if spec['pool'](v)]
    pool = [v for v in pool if v['lq']] or pool
    if spec.get('nost', True) and not spec.get('st'):
        pool = [v for v in pool if not v['st']] or pool
    all_high = all(v['tier'] >= 5 for v in pool)
    chosen, bases = [], set()
    for must in spec.get('must', []):
        cands = [v for v in pool if v['base'] == must]
        if not cands:
            print('  ! нет must', must, 'в', spec['id'])
            continue
        lo, hi = spec.get('must_band', (3, 1e9))
        good = [v for v in cands if lo * cp <= v['price'] <= hi * cp] or cands
        v = min(good, key=lambda v: abs(math.log(v['price'] / (cp * spec.get('must_m', 120)))))
        chosen.append(v)
        bases.add(v['base'])
    bands = spec.get('bands') or BANDS[spec['risk']]
    tiers = sorted({v['tier'] for v in pool})
    tmin, tmax = tiers[0], tiers[-1]
    nb = len(bands)
    basemin = {}
    for v in pool:
        if not v['st']:
            basemin[v['base']] = min(basemin.get(v['base'], 1e12), v['price'])
    for bi, (lo, hi, n) in enumerate(bands):
        have = sum(1 for v in chosen if lo * cp <= v['price'] < hi * cp)
        # редкость растёт вместе с ценой: у каждой ценовой полосы своя «целевая» редкость
        tt = tmin + (tmax - tmin) * (bi / max(1, nb - 1)) ** .85
        for widen in (1, 1.25, 1.6):
            a, b = lo / widen, hi * widen
            if hi <= 1:
                b = min(b, .97)
            if lo >= 1:
                a = max(a, 1.03)
            cands = [v for v in pool if a * cp <= v['price'] < b * cp and v['base'] not in bases]
            if hi <= 1 and not all_high:
                cands = [v for v in cands if v['tier'] < 5] or cands
            if len(cands) >= n - have:
                break
        for _ in range(max(0, n - have)):
            if not cands:
                break
            wts = []
            for v in cands:
                w = math.exp(-1.15 * abs(v['tier'] - tt))
                w *= 1.5 if v['wear'] in ('FN', 'MW', 'FT', 'VN') else 1
                ratio = v['price'] / max(.01, basemin.get(v['base'], v['price']))
                if ratio > 8 and v['tier'] < 5:
                    w *= 8 / ratio  # дорогой «ширпотреб» в редком износе выглядит странно — реже берём
                wts.append(w)
            v = rnd.choices(cands, wts)[0]
            chosen.append(v)
            bases.add(v['base'])
            cands = [x for x in cands if x['base'] != v['base']]
    chosen.sort(key=lambda v: -v['price'])
    return chosen


def stats_of(prices, ch, cp, p_seal=0.0, gold_ev=GOLD_EV):
    ev = ev_of(prices, ch) * (1 - p_seal) + p_seal * gold_ev
    prof = sum(c for p, c in zip(prices, ch) if p >= cp) * (1 - p_seal) + p_seal
    return ev, prof


def nice(x):
    if x < 20:
        return max(1, round(x))
    if x < 100:
        return int(round(x / 5) * 5 - 1)
    if x < 1000:
        return int(round(x / 10) * 10 - 1)
    return int(round(x / 100) * 100 - 10)


# ------------------------------------------------------------------ тематические кейсы
GUN = lambda v: v['c'] not in ('knife', 'gloves', 'equip')
ANY = lambda v: v['c'] != 'equip'
KNIFE = lambda v: v['c'] == 'knife'
GLOVE = lambda v: v['c'] == 'gloves'
STAR = lambda v: v['c'] in ('knife', 'gloves')
hue = lambda *hs: (lambda v: v['h'] in hs and v['c'] != 'equip')
weap = lambda *ws: (lambda v: v['w'] in ws)
POPULAR = {'AK-47 | Redline', 'AK-47 | Vulcan', 'AK-47 | Asiimov', 'AK-47 | Neon Rider', 'AK-47 | Bloodsport', 'AK-47 | The Empress', 'AK-47 | Fire Serpent',
           'AK-47 | Case Hardened', 'AK-47 | Slate', 'AK-47 | Phantom Disruptor', 'AWP | Asiimov', 'AWP | Hyper Beast', 'AWP | Neo-Noir', 'AWP | Wildfire',
           'AWP | Lightning Strike', 'AWP | Atheris', 'AWP | Chromatic Aberration', 'AWP | Fever Dream', 'AWP | Containment Breach', 'M4A4 | Neo-Noir',
           'M4A4 | Desolate Space', 'M4A4 | The Emperor', 'M4A4 | Asiimov', 'M4A1-S | Hyper Beast', 'M4A1-S | Printstream', 'M4A1-S | Player Two',
           'M4A1-S | Decimator', 'Desert Eagle | Printstream', 'Desert Eagle | Blaze', 'Desert Eagle | Code Red', 'USP-S | Kill Confirmed', 'USP-S | Neo-Noir',
           'USP-S | Cortex', 'USP-S | The Traitor', 'Glock-18 | Water Elemental', 'Glock-18 | Fade', 'Glock-18 | Vogue', 'P250 | Asiimov', 'MP9 | Starlight Protector',
           'P90 | Asiimov', 'Five-SeveN | Hyper Beast', 'MAC-10 | Neon Rider', 'UMP-45 | Primal Saber', 'Tec-9 | Fuel Injector', 'FAMAS | Roll Cage', 'Galil AR | Chatterbox',
           'SSG 08 | Dragonfire', 'MP7 | Bloodsport', 'Nova | Hyper Beast', 'XM1014 | Incinegator', 'AK-47 | Head Shot', 'M4A4 | Temukau', 'AWP | Duality'}
FUN = lambda v: v['sk']['_name'] in POPULAR or (v['w'] in ('AK-47', 'AWP', 'M4A4', 'M4A1-S', 'Desert Eagle', 'USP-S', 'Glock-18') and v['tier'] >= 3)

CUSTOM = [
    dict(id='daily', name='Ежедневный', price=0, ref=10, ev=9, cat='free', accent='#7EC8FF', desc='Бесплатный ящик раз в сутки. Нужен уровень 1 и привязанный Steam.', pool=GUN,
         bands=[(.1, .4, 5), (.4, 1.2, 3), (1.2, 4, 2), (4, 15, 2), (30, 150, 1), (200, 600, 1)]),
    dict(id='gold', name='Золотой контейнер', price=0, ref=GOLD_EV, ev=GOLD_EV, cat='special', accent='#FFC940', desc='Открывается только золотой пломбой. Внутри — исключительно ★ ножи и перчатки.', pool=STAR,
         bands=[(.15, .3, 5), (.3, .55, 5), (.55, .9, 4), (.9, 1.6, 4), (1.6, 4, 3), (4, 12, 2), (12, 40, 1), (40, 90, 1)]),
    # дёшево
    dict(id='kopeyka', name='Копейка', price=9, risk='high', rtp=.88, cat='cheap', accent='#B7C4D6', base='opt', desc='Девять рублей за шанс на нож. Чаще — просто девять рублей.', pool=ANY),
    dict(id='meloch', name='Мелочь', price=19, risk='mid', rtp=.88, cat='cheap', accent='#8FB3D9', base='kiosk', desc='Звенит в кармане. Иногда — очень громко.', pool=GUN),
    dict(id='kiosk', name='Ларёк', price=29, risk='mid', rtp=.88, cat='cheap', accent='#2EC4B6', badge='new', desc='Ночной ларёк у остановки. Сдачу дают патронами.', pool=GUN),
    dict(id='opt', name='Мелкий опт', price=49, risk='high', rtp=.89, cat='cheap', accent='#D6A85C', desc='Барахолка у вокзала. Скотч в три слоя, содержимое — по ситуации.', pool=ANY),
    dict(id='sdacha', name='Сдача', price=79, risk='low', rtp=.89, cat='cheap', accent='#5FD39A', base='kiosk', desc='Мелкая, но почти всегда возвращается. Низкий риск, ровный дроп.', pool=GUN),
    dict(id='fifty', name='Орёл или решка', price=99, risk='fifty', rtp=.92, cat='cheap', accent='#E8E8E8', badge='hot', base='confiscat', desc='Почти каждое второе открытие — в плюс. Без безумных иксов, зато ровно.', pool=GUN),
    # хиты
    dict(id='night', name='Ночной рейс', price=149, risk='mid', rtp=.9, cat='popular', accent='#4D8BFF', badge='hot', desc='Сняли с последнего рейса. В декларации — «музыкальное оборудование».', pool=GUN),
    dict(id='hodovoy', name='Ходовой товар', price=199, risk='mid', rtp=.9, cat='popular', accent='#FF7A2F', base='opt', desc='То, что берут все: Redline, Asiimov, Printstream и компания.', pool=FUN),
    dict(id='seal', name='Пломба', price=299, risk='mid', rtp=.9, cat='popular', accent='#E2483B', desc='Армейский бункер. Пломба целая. Пока.', pool=lambda v: v['c'] in ('rifle', 'sniper', 'pistol')),
    dict(id='toxic', name='Химзавод', price=399, risk='mid', rtp=.9, cat='popular', accent='#9BE22B', badge='new', desc='С заброшенного завода. Открывать в противогазе: внутри всё ядовито-зелёное.', pool=hue('green')),
    dict(id='confiscat', name='Конфискат', price=590, risk='high', rtp=.9, cat='popular', accent='#FF9F1C', desc='Изъято при досмотре и забыто на складе. Опись потеряна.', pool=ANY),
    dict(id='schetchik', name='Счётчик', price=690, risk='mid', rtp=.9, cat='popular', accent='#FF6A00', base='night', desc='Только StatTrak™. Каждый фраг на счету.', pool=lambda v: v['st'], st=True),
    # по оружию
    dict(id='drob', name='Дробь', price=39, risk='mid', rtp=.89, cat='weapon', accent='#C9783B', base='heavy', desc='Дробовики и пулемёты. Шумно, близко, надёжно.', pool=lambda v: v['c'] == 'heavy'),
    dict(id='pp', name='Пэпэшка', price=59, risk='mid', rtp=.89, cat='weapon', accent='#4FC3F7', base='night', desc='Пистолеты-пулемёты: MAC-10, MP9, P90 и прочая скорострельность.', pool=lambda v: v['c'] == 'smg'),
    dict(id='karman', name='Карман', price=69, risk='mid', rtp=.89, cat='weapon', accent='#B388FF', base='casino', desc='Пистолеты на любой вкус: от Glock до Desert Eagle.', pool=lambda v: v['c'] == 'pistol'),
    dict(id='deagle', name='Пустынный орёл', price=199, risk='high', rtp=.9, cat='weapon', accent='#F2C14E', base='confiscat', desc='Только Desert Eagle. Blaze, Printstream и один выстрел до легенды.', pool=weap('Desert Eagle')),
    dict(id='pricel', name='Прицел', price=249, risk='mid', rtp=.9, cat='weapon', accent='#39C0ED', base='heavy', desc='AWP подешевле. Без Dragon Lore, зато чаще в плюс.', pool=weap('AWP')),
    dict(id='m4', name='Четвёрка', price=299, risk='mid', rtp=.9, cat='weapon', accent='#5C7CFA', base='seal', desc='M4A4 и M4A1-S. Спецназ выбирает тихо.', pool=weap('M4A4', 'M4A1-S')),
    dict(id='ak', name='Калашный ряд', price=349, risk='mid', rtp=.9, cat='weapon', accent='#E85D3A', badge='hot', base='seal', desc='Только АК-47. От Elite Build до Fire Serpent.', pool=weap('AK-47')),
    dict(id='heavy', name='Тяжёлый груз', price=990, risk='high', rtp=.9, cat='weapon', accent='#FF5A1F', badge='awp', desc='Только AWP. Шестнадцать стволов и один шанс на Dragon Lore.', pool=weap('AWP'), must=['awp-dragon-lore'], must_m=600),
    # по цвету
    dict(id='orange', name='Ржавчина', price=129, risk='mid', rtp=.9, cat='color', accent='#FF8A3D', base='opt', desc='Оранжевое, медное, рыжее. Всё, что успело окислиться.', pool=hue('orange')),
    dict(id='noir', name='Нуар', price=149, risk='mid', rtp=.9, cat='color', accent='#D9D9D9', base='night', desc='Чёрное и белое. Никаких полутонов.', pool=hue('noir', 'white')),
    dict(id='purple', name='Фиолет', price=179, risk='mid', rtp=.9, cat='color', accent='#9A6BFF', base='gloves', desc='Фиолетовые скины: от аметиста до ультрафиолета.', pool=hue('purple')),
    dict(id='blue', name='Синий лёд', price=199, risk='mid', rtp=.9, cat='color', accent='#3FA9F5', base='confiscat', desc='Холодные синие скины. Хранить при −20 °C.', pool=hue('blue')),
    dict(id='red', name='Красная линия', price=249, risk='mid', rtp=.9, cat='color', accent='#FF3B3B', badge='new', base='seal', desc='Только красное. От Redline до Howl — по цвету, не по цене.', pool=hue('red')),
    dict(id='neon', name='Неон', price=299, risk='high', rtp=.9, cat='color', accent='#FF4FD8', base='gloves', desc='Розовое, кислотное, светится в темноте.', pool=hue('pink')),
    dict(id='goldc', name='Золото партии', price=449, risk='mid', rtp=.9, cat='color', accent='#FFC233', base='diplo', desc='Жёлтое и золотое. Партия сказала — надо.', pool=hue('gold')),
    # чёрный рынок
    dict(id='finka', name='Финка', price=990, risk='high', rtp=.9, cat='black', accent='#C0C0C0', badge='knife', base='diplo', desc='Шанс на нож за 990 ₽. Все предметы от ×3 — только ★ ножи.', pool=ANY, top_pool=KNIFE, top_from=3),
    dict(id='casino', name='Подпольное казино', price=1490, risk='mid', rtp=.91, cat='black', accent='#E0334B', badge='new', desc='Пистолеты, фишки и Glock Fade под сукном.', pool=lambda v: v['c'] == 'pistol', must=['glock-18-fade'], must_m=4),
    dict(id='gloves', name='Сменка', price=1990, risk='mid', rtp=.91, cat='black', accent='#9A6BFF', badge='gloves', desc='Сумка из подпольного клуба. Всё, что от ×1,5 — перчатки.', pool=ANY, top_pool=GLOVE, top_from=1.5),
    dict(id='contra', name='Контрабанда', price=4990, risk='high', rtp=.92, cat='black', accent='#FF3D00', badge='hot', desc='То, что не должно было пересечь границу: Howl, Wild Lotus, Dragon Lore.', pool=ANY,
         must=['m4a4-howl', 'ak-47-wild-lotus', 'awp-dragon-lore'], must_m=150),
    dict(id='diplo', name='Дипкурьер', price=7990, risk='mid', rtp=.92, cat='black', accent='#E4AE39', badge='knife', desc='Дипломатическую почту не досматривают. Внутри — только ★ ножи.', pool=KNIFE),
    dict(id='enot', name='Енотская доля', price=9990, risk='mid', rtp=.92, cat='black', accent='#FFD36B', badge='limited', limit=500, desc='Личный ящик главного енота. Тираж ограничен.', pool=ANY),
    dict(id='doppler', name='Допплер', price=14990, risk='mid', rtp=.92, cat='black', accent='#FF5FA2', base='gloves', desc='Только ★ ножи Doppler и Gamma Doppler: фазы, Ruby, Sapphire, Emerald.', pool=lambda v: v['c'] == 'knife' and 'Doppler' in v['n']),
    dict(id='roller', name='Хайроллер', price=24990, risk='mid', rtp=.93, cat='black', accent='#FFE08A', badge='hot', base='enot', desc='Для тех, кто не смотрит на ценник. RTP 93% и иксы до сотни.', pool=ANY),
]


def build_custom(V):
    out = []
    for spec in CUSTOM:
        cp = spec['price'] or spec['ref']
        tp = spec.get('top_pool')
        if tp:
            base_pool = spec['pool']
            frm = spec.get('top_from', 3)
            bands = spec.get('bands') or BANDS[spec['risk']]
            top_items = pick_items({**spec, 'pool': tp, 'bands': [b for b in bands if b[0] >= frm]}, V)
            low_items = pick_items({**spec, 'pool': lambda v: base_pool(v) and not tp(v), 'bands': [b for b in bands if b[0] < frm]}, V)
            items = sorted(top_items + low_items, key=lambda v: -v['price'])
        else:
            items = pick_items({**spec, 'price': cp}, V)
        prices = [v['price'] for v in items]
        c = {k: spec[k] for k in ('id', 'name', 'price', 'cat', 'accent', 'desc') if k in spec}
        c['badge'] = spec.get('badge')
        c['items'] = [v['id'] for v in items]
        if spec.get('limit'):
            c['limit'] = spec['limit']
        c['art'] = 'cases/x/%s.webp' % spec['id'] if spec.get('base') else 'cases/%s.webp' % spec['id']
        if spec.get('ev'):
            c['ev'] = spec['ev']
            ch = solve1(prices, spec['ev'])
            ev, prof = ev_of(prices, ch), sum(ch_ for p, ch_ in zip(prices, ch) if p >= spec['ev'])
            line = '%-10s ev=%7.0f  n=%2d  %s..%s' % (spec['id'], ev, len(items), min(prices), max(prices))
        else:
            rtp, P = spec['rtp'], PROFIT[spec['risk']]
            c['rtp'], c['risk'] = rtp, spec['risk']
            p_seal = SEAL_SHARE * rtp * cp / GOLD_EV
            target = (1 - SEAL_SHARE) * rtp * cp / (1 - p_seal)
            ch = solve(prices, target, cp, P)
            ev, prof = stats_of(prices, ch, cp, p_seal)
            line = '%-10s %6d ₽ %-5s rtp=%.3f окуп=%4.1f%% n=%2d  min ×%.2f  max ×%.0f  seal=%.4f%%  top=%s' % (
                spec['id'], cp, spec['risk'], ev / cp, prof * 100, len(items), min(prices) / cp, max(prices) / cp, p_seal * 100, items[0]['w'] + ' | ' + items[0]['n'] + ' ' + items[0]['wear'])
        inv = sum(1 for i in range(len(items)) for j in range(i + 1, len(items)) if items[i]['tier'] < items[j]['tier'] - 1)
        print(line + ('  инверсий=%d' % inv if inv else ''))
        c['_top'] = [v['sk'] for v in items[:3]]
        c['_base'] = spec.get('base')
        out.append(c)
    return out


# ------------------------------------------------------------------ официальные кейсы CS2
OFF_TP = {'milspec': .7992, 'restricted': .1598, 'classified': .032, 'covert': .0064, 'rare': .0026}


def off_odds(groups, skins_by_id):
    """Реальные шансы CS2: по редкости → равномерно по скинам → износ по пересечению float → StatTrak 10%."""
    total = sum(OFF_TP[t] for t, ids in groups.items() if ids)
    res = []
    for t, ids in groups.items():
        if not ids:
            continue
        pb = OFF_TP[t] / total / len(ids)
        for sid in ids:
            sk = skins_by_id[sid]
            mn, mx = sk['f']
            has_st = any(st for _, st, _ in sk['v']) and sk['c'] != 'gloves'
            parts = []
            for w, st, p in sk['v']:
                wk = WEARS[w]
                if wk == 'VN':
                    wp = 1
                else:
                    a, b = WEAR_RANGE[wk]
                    wp = max(0, min(b, mx) - max(a, mn)) / max(1e-6, mx - mn)
                parts.append(('%s.%s%s' % (sid, wk, 's' if st else ''), p, wp * ((.1 if st else .9) if has_st else 1)))
            s = sum(x[2] for x in parts) or 1
            res += [(vid, p, pb * q / s) for vid, p, q in parts]
    return res


def build_official(by_src, skins_by_id):
    crates = fetch('crates.json')
    sp = {x['market_hash_name']: x for x in fetch('skinport_rub.json')}
    out = []
    for cr in crates:
        if cr.get('type') != 'Case':
            continue
        g = {'milspec': [], 'restricted': [], 'classified': [], 'covert': [], 'rare': []}
        for it in cr.get('contains') or []:
            sk = by_src.get(it['id'])
            r = RAR.get(it['rarity']['id'])
            if sk and r in g and sk['i'] in skins_by_id:
                g[r].append(sk['i'])
            elif sk and r == 'contraband':
                pass
        for it in cr.get('contains_rare') or []:
            sk = by_src.get(it['id'])
            if sk and sk['i'] in skins_by_id:
                g['rare'].append(sk['i'])
        if not g['milspec'] or not g['covert'] or not g['rare']:
            continue
        odds = off_odds(g, skins_by_id)
        ev = sum(p * q for _, p, q in odds)
        price = nice(ev / (.9 * (1 - SEAL_SHARE)))
        p_seal = SEAL_SHARE * .9 * price / GOLD_EV
        ev_all = ev * (1 - p_seal) + p_seal * GOLD_EV
        prof = sum(q for _, p, q in odds if p >= price) * (1 - p_seal) + p_seal
        sid = 'off-' + slugify(cr['name'].replace(' Case', '').replace(' Weapon', ''))
        mk = sp.get(cr['name'])
        print('%-28s ev=%7.1f price=%5d rtp=%.3f окуп=%4.1f%% n=%d steam=%s' % (cr['name'], ev, price, ev_all / price, prof * 100, len(odds), mk and mk.get('suggested_price')))
        out.append({'id': sid, 'name': cr['name'], 'price': price, 'cat': 'official', 'badge': None, 'desc': '', 'off': {k: v for k, v in g.items() if v},
                    'year': int(str(cr.get('first_sale_date') or '2013')[:4]), 'art': 'cases/off/%s.webp' % sid, '_img': cr.get('image'), 'rtp': .9})
    out.sort(key=lambda c: -c['year'])
    return out


# ------------------------------------------------------------------ обложки
def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def dominant_hue(im):
    a = np.asarray(im.convert('RGBA').resize((120, 92)), dtype=np.float32) / 255
    hsv = np.asarray(im.convert('RGB').resize((120, 92)).convert('HSV'), dtype=np.float32)
    w = (hsv[..., 1] / 255) * (hsv[..., 2] / 255) * a[..., 3]
    hist = np.zeros(256)
    np.add.at(hist, hsv[..., 0].astype(int).ravel(), (w ** 2).ravel())
    sm = np.convolve(np.concatenate([hist[-8:], hist, hist[:8]]), np.ones(17), 'valid')[:256]
    return int(sm.argmax())


def recolor(im, accent):
    import colorsys
    r, g, b = [x / 255 for x in hex_rgb(accent)]
    th, ts, tv = colorsys.rgb_to_hsv(r, g, b)
    alpha = im.getchannel('A')
    if ts < .2:
        out = ImageEnhance.Color(im.convert('RGB')).enhance(.12)
        out = ImageEnhance.Brightness(out).enhance(1.05)
    else:
        shift = int(th * 255) - dominant_hue(im)
        h, s, v = im.convert('RGB').convert('HSV').split()
        h = h.point(lambda x: (x + shift) % 256)
        out = Image.merge('HSV', (h, s, v)).convert('RGB')
    out = out.convert('RGBA')
    out.putalpha(alpha)
    return out


def compose(case):
    from PIL import ImageDraw
    base = recolor(Image.open(PUB / 'cases' / (case['_base'] + '.webp')).convert('RGBA'), case['accent'])
    W, H = base.size
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    top = case['_top']
    order = [(1, -0.16, 0.40, 22, 0.46), (2, 0.17, 0.39, -18, 0.46), (0, 0.0, 0.43, -8, 0.6)]
    for idx, dx, cy, ang, wf in order:
        if idx >= len(top):
            continue
        src = CACHE / 'img' / (top[idx]['i'] + '.png')
        if not src.exists():
            continue
        sk = Image.open(src).convert('RGBA')
        bb = sk.getbbox()
        if bb:
            sk = sk.crop(bb)
        k = min(W * wf / sk.width, H * .3 / sk.height)
        sk = sk.resize((max(1, int(sk.width * k)), max(1, int(sk.height * k))), Image.LANCZOS).rotate(ang, expand=True, resample=Image.BICUBIC)
        sh = Image.new('RGBA', sk.size, (0, 0, 0, 0))
        sh.putalpha(sk.getchannel('A').point(lambda a: int(a * .55)))
        sh = sh.filter(ImageFilter.GaussianBlur(10))
        x, y = int(W / 2 + dx * W - sk.width / 2), int(cy * H - sk.height / 2)
        layer.alpha_composite(sh, (max(0, x + 6), max(0, y + 12)))
        layer.alpha_composite(sk, (max(0, x), max(0, y)))
    mask = Image.new('L', base.size, 0)
    ImageDraw.Draw(mask).polygon([(0, H * .565), (W, H * .595), (W, H), (0, H)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.5))
    front = base.copy()
    front.putalpha(Image.fromarray((np.asarray(base.getchannel('A'), dtype=np.float32) * np.asarray(mask, dtype=np.float32) / 255).astype(np.uint8)))
    out = base.copy()
    out.alpha_composite(layer)
    out.alpha_composite(front)
    (PUB / 'cases' / 'x').mkdir(parents=True, exist_ok=True)
    out.save(PUB / 'cases' / 'x' / (case['id'] + '.webp'), 'WEBP', quality=80, method=6)


def official_art(cases):
    import colorsys
    d = PUB / 'cases' / 'off'
    d.mkdir(parents=True, exist_ok=True)
    raw = CACHE / 'crates'
    raw.mkdir(parents=True, exist_ok=True)

    def job(c):
        src = raw / (c['id'] + '.png')
        if not (c.get('_img') and get(c['_img'], src)):
            return c['id'], None
        im = Image.open(src).convert('RGBA')
        bb = im.getbbox()
        if bb:
            im = im.crop(bb)
        im.thumbnail((360, 280), Image.LANCZOS)
        im.save(d / (c['id'] + '.webp'), 'WEBP', quality=82, method=6)
        h = dominant_hue(im) / 255
        r, g, b = colorsys.hsv_to_rgb(h, .7, 1)
        return c['id'], '#%02X%02X%02X' % (int(r * 255), int(g * 255), int(b * 255))

    with ThreadPoolExecutor(12) as ex:
        acc = dict(ex.map(job, cases))
    for c in cases:
        c['accent'] = acc.get(c['id']) or '#FFB13B'


def main():
    skins, by_src = load_skins()
    skins = apply_hues(skins) if '--no-images' in ARGS else process_images(skins)
    by_id = {s['i']: s for s in skins}
    V = variants(skins)
    print('\n== тематические кейсы')
    custom = build_custom(V)
    print('\n== официальные кейсы CS2')
    official = build_official(by_src, by_id)
    if '--no-images' not in ARGS:
        for c in custom:
            if c['_base']:
                compose(c)
        official_art(official)
    else:
        for c in official:
            c['accent'] = c.get('accent') or '#FFB13B'
    old = json.loads(OUT.read_text('utf-8')) if OUT.exists() else {}
    if '--no-images' in ARGS and old.get('cases'):
        acc = {c['id']: c.get('accent') for c in old['cases']}
        for c in official:
            c['accent'] = acc.get(c['id']) or c['accent']
    import datetime
    cat = {
        'updated': datetime.date.today().isoformat(),
        'source': 'ByMykel/CSGO-API + Skinport suggested_price (RUB)',
        'skins': [{k: s[k] for k in ('i', 'w', 'n', 'r', 'c', 'f', 'v', 'h') if k in s} for s in skins],
        'cases': [{k: v for k, v in c.items() if not k.startswith('_')} for c in custom + official],
    }
    OUT.write_text(json.dumps(cat, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print('\ncatalog.json: %.0f KB, скинов %d, кейсов %d' % (OUT.stat().st_size / 1024, len(cat['skins']), len(cat['cases'])))


if __name__ == '__main__' and 'stage1' not in ARGS:
    main()
