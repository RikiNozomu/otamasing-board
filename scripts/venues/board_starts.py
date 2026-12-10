"""
Official start points for the board, from the course maps on japanracing.jp (JRA:
/en/racing/go_racing/jra_racecourses/course_details/<venue>.html, NAR: /en/racing/go_racing/local_racecourses/nXX.html).
Run after copying a fresh build into packages/shared/src/venues.json:

    python3 scripts/venues/board_starts.py

It sets each track's `distances` (the official list, which the picker offers) and its `chutes`: the pockets a race
starts in when the map puts its start off the loop. Chute kinds:
  back: straight on backwards from where the back straight starts (a 2nd-corner pocket)
  home: straight on backwards from where the home straight starts (a 4th-corner pocket)
  at:   straight on backwards from the loop at official metre `s` (a pocket elsewhere, e.g. the 1st corner)
  follow: up another track of the venue to where it runs into this one (Arima Kinen: the outer course, then the inner)
  line: a hand-drawn centre line (`line`, from the far end) joining the loop at `s`; `drawn` keeps the drawn length
        (else the chute is as long as its longest race needs, which starts at the far end)
Out-to-in jump-style distances (Niigata 2850/3250 m, Nakayama 3200 m out→in) are left out.
"""
import json, math, os, sys
from geom import Loop

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, "../../packages/shared/src/venues.json")
TAIL = 10  # metres of pocket behind the gate

T, D = "Turf", "Dirt"
BACK, HOME = {"kind": "back"}, {"kind": "home"}
def bend(which, frac, **kw): return {"kind": "bend", "which": which, "frac": frac, **kw}
def c(base, *distances, **kw): return {**base, "distances": list(distances), **kw}

STARTS = {
    # HKJC (racing.hkjc.com course information): turf races 1200-2400 m round the loop (the 1000 m straight course is not
    # drawn), all weather 1200/1650/1800/2000 m. No pockets drawn: every start is on the loop.
    "sha-tin": {
        "turf": {"distances": [1200, 1400, 1600, 1800, 2000, 2200, 2400]},
        "awt": {"distances": [1200, 1650, 1800, 2000]},
    },
    # JRA: course_details/<venue>.html
    "tokyo": {
        "turf": {"distances": [1400, 1600, 1800, 2000, 2300, 2400, 2500, 2600, 3400], "chutes": [
            {"kind": "line", "s": 553.5, "line": [[-401.8, -79.8], [-159.5, -184.7]], "distances": [1800]},
            c(BACK, 1600),
            {"kind": "line", "s": 586, "line": [[-388.0, 92.0], [-397.0, 20.0], [-404.0, -40.0], [-404.0, -100.0], [-390.0, -140.0], [-360.0, -170.0], [-320.0, -188.0], [-280.0, -192.0], [-241.7, -186.6], [-126.2, -184.5]], "distances": [2000]},
        ]},
        "dirt": {"distances": [1200, 1300, 1400, 1600, 2100, 2400], "chutes": [c(BACK, 1600, surface=T)]},
    },
    "nakayama": {
        "turf-inner": {"distances": [1000, 1400, 1800, 2000, 2500, 3600], "chutes": [
            {"kind": "like", "along": "turf-outer", "distances": [1400]}, {"kind": "follow", "along": "turf-outer", "distances": [2500]}]},
        "turf-outer": {"distances": [1200, 1600, 2200, 2600, 4000], "chutes": [c(BACK, 1600, reach=170)]},
        "dirt": {"distances": [1000, 1200, 1700, 1800, 2400, 2500], "chutes": [c(BACK, 1200, surface=T)]},
    },
    "kyoto": {
        "turf-outer": {"distances": [1400, 1600, 1800, 2200, 2400, 3000, 3200], "chutes": [{"kind": "keep", "distances": [1400, 1600, 1800]}, c(HOME, 2400)]},
        "turf-inner": {"distances": [1100, 1200, 1400, 1600, 2000], "chutes": [{"kind": "keep", "distances": [1400, 1600]}]},
        "dirt": {"distances": [1200, 1400, 1800, 1900], "chutes": [c(BACK, 1400, surface=T)]},
    },
    "hanshin": {
        # Back-straight chutes as Nopphorn marked them on an aerial photo: a short turf pocket for turf 1400 inner / 1800 outer,
        # and below it a long one that starts dirt 1400 on turf and runs straight on into the dirt. The dirt 2000 pocket at the
        # 4th corner is turf too.
        "turf-inner": {"distances": [1200, 1400, 2000, 2200, 3000, 3200], "chutes": [
            c(BACK, 1400), c(HOME, 2200),
            {"kind": "follow", "along": "turf-outer", "distances": [3200]}]},
        "turf-outer": {"distances": [1600, 1800, 2400, 2600], "chutes": [
            c(BACK, 1800), c(HOME, 2600)]},
        "dirt": {"distances": [1200, 1400, 1800, 2000], "chutes": [
            c(BACK, 1400, surface=T), c(HOME, 2000, surface=T)]},
    },
    "chukyo": {
        # The map shows two "2,000m" starts; the one in the 4th-corner pocket is the 2200 m start.
        "turf": {"distances": [1200, 1300, 1400, 1600, 2000, 2200, 3000], "chutes": [c(BACK, 1400, 1600), c(HOME, 2200)]},
        "dirt": {"distances": [1200, 1400, 1800, 1900, 2500], "chutes": [c(BACK, 1400, surface=T)]},
    },
    "fukushima": {
        "turf": {"distances": [1000, 1200, 1700, 1800, 2000, 2600], "chutes": [c(BACK, 1200), c(HOME, 2000)]},
        "dirt": {"distances": [1000, 1150, 1700, 2400], "chutes": [c(BACK, 1150, surface=T)]},
    },
    "niigata": {
        "turf-inner": {"distances": [1200, 1400, 2000, 2200, 2400], "chutes": [c(BACK, 1200, 1400), {"kind": "follow", "along": "turf-outer", "distances": [2200, 2400]}]},
        # The straight course: 1000 m, and the 3200 m start at its far end.
        "turf-outer": {"distances": [1000, 1400, 1600, 1800, 2000, 3000, 3200], "chutes": [c(HOME, 1000, 3200), c(BACK, 1800, 2000)]},
        "dirt": {"distances": [1000, 1200, 1700, 1800], "chutes": [c(BACK, 1200, surface=T)]},
    },
    "kokura": {
        "turf": {"distances": [1000, 1200, 1700, 1800, 2000, 2600], "chutes": [c(BACK, 1200), c(HOME, 2000)]},
        "dirt": {"distances": [1000, 1700, 2400]},
    },
    "sapporo": {
        "turf": {"distances": [1000, 1200, 1500, 1800, 2000, 2600], "chutes": [c(BACK, 1200), c(bend(1, 0.5), 1500), c(HOME, 2000)]},
        "dirt": {"distances": [1000, 1700, 2400]},
    },
    "hakodate": {
        "turf": {"distances": [1000, 1200, 1700, 1800, 2000, 2600], "chutes": [c(BACK, 1200), c(HOME, 2000)]},
        "dirt": {"distances": [1000, 1700, 2400]},
    },
    # NAR: local_racecourses/nXX.html
    "mombetsu": {"dirt": {"distances": [1000, 1200, 1700, 1800, 2000, 2600], "chutes": [c(BACK, 1200), c(HOME, 2000)]}},
    "morioka": {
        "dirt": {"distances": [800, 900, 1000, 1200, 1400, 1600, 1800, 2000, 2400, 2500, 2600, 2800], "chutes": [
            {"kind": "keep", "distances": [1200, 1400, 1600, 2800]}, c(HOME, 2000)]},
        "turf": {"distances": [800, 1000, 1600, 1700, 2200, 2400, 3000]},
    },
    "urawa": {"dirt": {"distances": [800, 1300, 1400, 1600, 1900, 2000], "chutes": [c(bend(2, 0.6), 1600)]}},
    "funabashi": {
        "outer": {"distances": [1000, 1200, 1500, 1600, 1700, 1800, 2000, 2400], "chutes": [c(bend(1, 0.65), 1200), c(bend(2, 0.5), 2000), c(HOME, 1800)]},
        "inner": {"distances": [1400]},
    },
    "ohi": {
        "outer": {"distances": [1000, 1200, 1400, 1700, 1800, 2000, 2400, 2600], "chutes": [c(bend(1, 0.85), 1400)]},
        "inner": {"distances": [1500, 1600]},
    },
    "kawasaki": {"dirt": {"distances": [900, 1400, 1500, 1600, 2000, 2100], "chutes": [{"kind": "keep", "distances": [1600]}]}},
    "kanazawa": {"dirt": {"distances": [900, 1300, 1400, 1500, 1700, 1900, 2000, 2100, 2300, 2600], "chutes": [
        c(BACK, 900, 2100), c(bend(2, 0.5), 1700), c(bend(1, 0.5), 2300), c(HOME, 1500)]}},
    "sonoda": {"dirt": {"distances": [820, 1400, 1700, 1870, 2400], "chutes": [c(BACK, 820, 1870), c(HOME, 1400, 2400)]}},
    "kochi": {"dirt": {"distances": [800, 1000, 1300, 1400, 1600, 1800, 1900, 2100, 2400], "chutes": [
        c(bend(1, 0.7), 1000, 2100), c(bend(2, 0.4), 1600), c(HOME, 1400)]}},
    "saga": {"dirt": {"distances": [900, 1300, 1400, 1700, 1750, 1800, 2000, 2400, 2500], "chutes": [c(BACK, 900, 2000), c(HOME, 1400, 2500)]}},
}


# Two loops of one surface share the track wherever the course map draws one.
# ("merge", base, track, thr): `track` keeps only its longest stretch more than `thr` m off `base`, and runs on base's line elsewhere.
# ("shift", base, track): `track` is `base` with the far turn (the end where track turned short) moved up the straights,
#   so the two share both straights and the shorter loop turns early with the same bend (Oi's inner course).
# ("inset", track, metres, other): move `track` that far inside its own loop, and at least that far from `other`,
#   so two loops sit side by side with a small even gap.
MERGE = {"ohi": [("merge", "inner", "outer", 20), ("shift", "outer", "inner"), ("inset", "inner", 26, "outer")]}


def project(line, p):
    """(distance, segment index, point) of the point on closed `line` nearest p."""
    best = None
    for i in range(len(line)):
        (ax, ay), (bx, by) = line[i], line[(i + 1) % len(line)]
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / ((dx * dx + dy * dy) or 1)))
        q = (ax + dx * t, ay + dy * t)
        d = math.dist(p, q)
        if best is None or d < best[0]:
            best = (d, i, q)
    return best


def area(line):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(line, line[1:] + line[:1]))


def merge(base, track, thr):
    bl, tl = base["line"], track["line"]
    if (area(bl) > 0) != (area(tl) > 0):
        bl = bl[::-1]
    n = len(tl)
    own = [project(bl, p)[0] > thr for p in tl]
    if all(own) or not any(own):
        return
    # longest circular run of own vertices
    best, k0 = (0, 0), next(i for i in range(n) if not own[i])
    i = 0
    while i < n:
        j = (k0 + i) % n
        if own[j]:
            ln = 0
            while ln < n and own[(j + ln) % n]:
                ln += 1
            if ln > best[0]:
                best = (ln, j)
            i += ln
        else:
            i += 1
    ln, r0 = best
    run = [tl[(r0 + k) % n] for k in range(ln)]
    _, ia, pa = project(bl, tl[(r0 - 1) % n])
    _, ib, pb = project(bl, tl[(r0 + ln) % n])
    shared = [pb]
    k = (ib + 1) % len(bl)
    while k != (ia + 1) % len(bl):
        shared.append(tuple(bl[k]))
        k = (k + 1) % len(bl)
    shared.append(pa)
    line = [list(p) for p in [pa] + run + shared[:-1]]
    # start at the post again (the projection of the old first point)
    _, i0, p0 = project(line, tl[0])
    if math.dist(p0, line[i0]) > 0.05:
        line.insert(i0 + 1, list(p0))
        i0 += 1
    line = line[i0:] + line[:i0]
    out = []
    for p in line:
        q = [round(p[0], 1), round(p[1], 1)]
        if not out or q != out[-1]:
            out.append(q)
    track["line"] = out


def shift_turn(base, track):
    bl, tl = base["line"], track["line"]
    # the straights' axis: the longest chord of the loop
    a, b = max(((p, q) for p in bl for q in bl), key=lambda pq: math.dist(*pq))
    ux, uy = (b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b)
    along = lambda p: p[0] * ux + p[1] * uy
    across = lambda p: -p[0] * uy + p[1] * ux
    lo, hi = min(map(along, bl)), max(map(along, bl))
    r = (max(map(across, bl)) - min(map(across, bl))) / 2
    # which end the track turns short at: where it reaches least far
    far_lo = min(map(along, tl)) - lo > hi - max(map(along, tl))
    shift = (base["length"] - track["length"]) / 2 * Loop(base).scale
    if far_lo:
        turn = lambda p: along(p) < lo + r
        gone = lambda p: lo + r <= along(p) < lo + r + shift
        move = (ux * shift, uy * shift)
    else:
        turn = lambda p: along(p) > hi - r
        gone = lambda p: hi - r - shift < along(p) <= hi - r
        move = (-ux * shift, -uy * shift)
    out = []
    for p in bl:
        if gone(p):
            continue
        q = [p[0] + move[0], p[1] + move[1]] if turn(p) else p
        out.append([round(q[0], 1), round(q[1], 1)])
    track["line"] = out


def inset(track, d, other):
    pts = track["line"]
    sign = 1 if area(pts) > 0 else -1  # left of travel is inside on an anticlockwise loop
    n = len(pts)
    out = []
    for i in range(n):
        (ax, ay), (bx, by), (cx, cy) = pts[i - 1], pts[i], pts[(i + 1) % n]
        normals = []
        for dx, dy in ((bx - ax, by - ay), (cx - bx, cy - by)):
            ln = math.hypot(dx, dy) or 1
            normals.append((-dy / ln * sign, dx / ln * sign))
        mx, my = normals[0][0] + normals[1][0], normals[0][1] + normals[1][1]
        ln = math.hypot(mx, my) or 1
        cos = max(0.5, (mx * normals[0][0] + my * normals[0][1]) / ln)  # miter, capped at 2x
        p = (bx + mx / ln * d / cos, by + my / ln * d / cos)
        gap, _, q = project(other["line"], p)
        if 0 < gap < d:  # where the straights taper, keep clear of the other loop
            p = (q[0] + (p[0] - q[0]) * d / gap, q[1] + (p[1] - q[1]) * d / gap)
        out.append([round(p[0], 1), round(p[1], 1)])
    track["line"] = out


def tangent_chute(loop, s, run, extra, reach=0):
    x, y, ux, uy = loop.point(s)
    length = max(run + TAIL, reach)
    m = length * loop.scale
    return {"join": round(s, 1), "length": round(length, 1), "line": [[round(x - ux * m, 1), round(y - uy * m, 1)], [round(x, 1), round(y, 1)]], **extra}


def run_for(L, join, d):
    return (d - L + join) % L


def build(venue):
    by_id = {t["id"]: t for t in venue["tracks"]}
    for kind, base, track, *thr in MERGE.get(venue["id"], []):
        if kind == "merge":
            merge(by_id[base], by_id[track], *thr)
        elif kind == "shift":
            shift_turn(by_id[base], by_id[track])
        else:
            inset(by_id[base], track, by_id[thr[0]])
    loops = {t["id"]: Loop(t) for t in venue["tracks"]}
    spec = STARTS.get(venue["id"], {})
    for t in venue["tracks"]:
        sp = spec.get(t["id"])
        if not sp:
            continue
        loop = loops[t["id"]]
        L = t["length"]
        t["distances"] = sp["distances"]
        chutes = []
        for ch in sp.get("chutes", []):
            extra = {"distances": ch["distances"]}
            if "surface" in ch:
                extra["surface"] = ch["surface"]
            kind = ch["kind"]
            if kind == "keep":
                old = t["chutes"][len(chutes)]
                run = max(run_for(L, old["join"], d) for d in ch["distances"])
                chutes.append({**old, **extra, "length": round(max(old["length"], run), 1)})
                continue
            if kind in ("back", "home", "at", "bend"):
                st = loop.straights()
                if kind == "at":
                    s = ch["s"]
                elif kind == "back":
                    s = st[0][0] + 20
                elif kind == "home":
                    s = L - t["homestretch"]
                else:
                    a0, a1 = (st[1][1] - L, st[0][0]) if ch["which"] == 1 else (st[0][1], st[1][0])
                    s = (a0 + (a1 - a0) * ch["frac"]) % L
                run = max(run_for(L, s, d) for d in ch["distances"])
                chutes.append(tangent_chute(loop, s, run, extra, ch.get("reach", 0)))
            elif kind == "like":
                chutes.append({"like": ch["along"], **extra})  # filled in below, once the other track has its chutes
            elif kind == "line":
                run = max(run_for(L, ch["s"], d) for d in ch["distances"])
                if ch.get("drawn"):  # metres up the chute as drawn, so a start can sit short of its far end
                    run = max(run, sum(math.dist(a, b) for a, b in zip(ch["line"], ch["line"][1:])) / loop.scale)
                chutes.append({"join": ch["s"], "length": round(run, 1), "line": ch["line"], **extra})
            elif kind == "follow":
                other = loops[ch["along"]]
                # where the other track runs back into this one: its last point off this loop before rejoining
                near = lambda so: min(math.dist(other.point(so)[:2], loop.point(si)[:2]) for si in range(0, int(L), 4))
                so = int(other.L * 0.95)
                while near(so) < 4 and so > 0:
                    so -= 5
                so += 5
                x, y, _, _ = other.point(so)
                s = loop.nearest(x, y)
                run = max(run_for(L, s, d) for d in ch["distances"])
                line = other.between(so - run, so)
                chutes.append({"join": float(s), "length": round(run, 1), "line": [[round(p[0], 1), round(p[1], 1)] for p in line], **extra})
        if chutes:
            t["chutes"] = chutes
        else:
            t.pop("chutes", None)
    # "like": the same pocket as another track's first chute, joining this loop where that one ends
    for t in venue["tracks"]:
        for i, ch in enumerate(t.get("chutes", [])):
            if "like" not in ch:
                continue
            other = by_id[ch.pop("like")]["chutes"][0]
            loop = loops[t["id"]]
            j = loop.nearest(*other["line"][-1])
            drawn = sum(math.dist(a, b) for a, b in zip(other["line"], other["line"][1:]))
            run = max(run_for(t["length"], j, d) for d in ch["distances"])
            t["chutes"][i] = {"join": float(j), "length": round(max(drawn / loop.scale, run), 1), "line": other["line"], **ch}


if __name__ == "__main__":
    venues = json.load(open(FILE))
    for v in venues:
        build(v)
    json.dump(venues, open(FILE, "w"), ensure_ascii=False, separators=(",", ":"))
