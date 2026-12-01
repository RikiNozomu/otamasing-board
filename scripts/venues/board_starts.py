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
  line: a hand-drawn centre line (`line`, from the far end) joining the loop at `s`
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
    # JRA: course_details/<venue>.html
    "tokyo": {
        "turf": {"distances": [1400, 1600, 1800, 2000, 2300, 2400, 2500, 2600, 3400], "chutes": [
            {"kind": "line", "s": 553.5, "line": [[-401.8, -79.8], [-159.5, -184.7]], "distances": [1800]},
            c(BACK, 1600),
            {"kind": "line", "s": 313.0, "line": [[-388.0, 92.0], [-397.0, 20.0], [-390.0, -25.0], [-344.0, -46.0]], "distances": [2000]},
        ]},
        "dirt": {"distances": [1200, 1300, 1400, 1600, 2100, 2400], "chutes": [c(BACK, 1600, surface=T)]},
    },
    "nakayama": {
        "turf-inner": {"distances": [1000, 1400, 1800, 2000, 2500, 3600], "chutes": [
            c(bend(1, 0.6), 1400), {"kind": "follow", "along": "turf-outer", "distances": [2500]}]},
        "turf-outer": {"distances": [1200, 1600, 2200, 2600, 4000], "chutes": [c(BACK, 1600)]},
        "dirt": {"distances": [1000, 1200, 1700, 1800, 2400, 2500], "chutes": [c(BACK, 1200, surface=T)]},
    },
    "kyoto": {
        "turf-outer": {"distances": [1400, 1600, 1800, 2200, 2400, 3000, 3200], "chutes": [{"kind": "keep", "distances": [1400, 1600, 1800]}, c(HOME, 2400)]},
        "turf-inner": {"distances": [1100, 1200, 1400, 1600, 2000], "chutes": [{"kind": "keep", "distances": [1400, 1600]}]},
        "dirt": {"distances": [1200, 1400, 1800, 1900], "chutes": [c(BACK, 1400, surface=T)]},
    },
    "hanshin": {
        "turf-inner": {"distances": [1200, 1400, 2000, 2200, 3000, 3200], "chutes": [
            {"kind": "keep", "distances": [1400]}, c(HOME, 2200), {"kind": "follow", "along": "turf-outer", "distances": [3200]}]},
        "turf-outer": {"distances": [1600, 1800, 2400, 2600], "chutes": [{"kind": "keep", "distances": [1800]}, c(HOME, 2600)]},
        "dirt": {"distances": [1200, 1400, 1800, 2000], "chutes": [{"kind": "keep", "distances": [1400]}, c(HOME, 2000)]},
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
        "dirt": {"distances": [1000, 1200, 1700, 1800], "chutes": [c(BACK, 1200)]},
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
        "outer": {"distances": [1000, 1200, 1500, 1600, 1700, 1800, 2000, 2400], "chutes": [c(bend(1, 0.5), 1200), c(bend(2, 0.5), 2000), c(HOME, 1800)]},
        "inner": {"distances": [1400]},
    },
    "ohi": {
        "outer": {"distances": [1000, 1200, 1400, 1700, 1800, 2000, 2400, 2600], "chutes": [c(BACK, 1400)]},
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


def tangent_chute(loop, s, run, extra):
    x, y, ux, uy = loop.point(s)
    m = (run + TAIL) * loop.scale
    return {"join": round(s, 1), "length": round(run + TAIL, 1), "line": [[round(x - ux * m, 1), round(y - uy * m, 1)], [round(x, 1), round(y, 1)]], **extra}


def run_for(L, join, d):
    return (d - L + join) % L


def build(venue):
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
                chutes.append(tangent_chute(loop, s, run, extra))
            elif kind == "line":
                chutes.append({"join": ch["s"], "length": round(max(run_for(L, ch["s"], d) for d in ch["distances"]), 1), "line": ch["line"], **extra})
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


if __name__ == "__main__":
    venues = json.load(open(FILE))
    for v in venues:
        build(v)
    json.dump(venues, open(FILE, "w"), ensure_ascii=False, separators=(",", ":"))
