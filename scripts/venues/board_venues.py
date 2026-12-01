"""
Venues the board has that the broadcast intro does not, for otamasing-broadcast-intro's scripts/venues/build_venue.py
(put this file next to it, `from board_venues import EXTRA; VENUES.update(EXTRA)`, run `build_venue.py <id> --plot`),
then copy the result into packages/shared/src/venues.json without its height profile.

Course facts: JRA course guides (A course) and keiba.go.jp/guide/course/. Rails are the OSM ways inside each course,
checked so the drawn lap is 0.98-1.0 of the official one. OpenStreetMap maps the NAR tracks only as their outer
grounds and infield, so Sonoda, Kochi, Saga and Mombetsu run a fixed distance outside the infield: right lap length,
corners approximate. Mombetsu has its outer (1600 m) course only. The new Nagoya course (Yatomi, 2022) is not in
OpenStreetMap yet.
"""
EXTRA = {
    "fukushima": {
        "name": "Fukushima Racecourse", "city": "Fukushima, Fukushima", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [140.4770, 37.7605, 140.4875, 37.7695], "direction": "right", "stands": "206610538",
        "tracks": [
            {"id": "turf", "label": "Turf", "surface": "Turf", "rails": ["554109084"], "offset": 4,
             "length": 1600.0, "homestretch": 292.0, "height": 1.9},
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["697240941"], "offset": 3,
             "length": 1444.6, "homestretch": 295.7, "height": 2.1},
        ],
        "outline": ["697240940", "554109102", "697240942", "697240941", "554109084", "554109085"],
    },
    "sapporo": {
        "name": "Sapporo Racecourse", "city": "Chuo-ku, Sapporo", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [141.3195, 43.0730, 141.3300, 43.0820], "direction": "right", "stands": "963625252",
        "tracks": [
            {"id": "turf", "label": "Turf", "surface": "Turf", "rails": ["168589926"], "offset": 4,
             "length": 1640.9, "homestretch": 266.1, "height": 0.7},
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["569027793:inset:20"], "offset": 3,
             "length": 1487.0, "homestretch": 264.3, "height": 0.9},
        ],
        "outline": ["569027792", "168589926", "569027793"],
    },
    "hakodate": {
        "name": "Hakodate Racecourse", "city": "Hakodate, Hokkaido", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [140.7685, 41.7772, 140.7805, 41.7849], "direction": "right", "stands": "NE",
        "tracks": [
            {"id": "turf", "label": "Turf", "surface": "Turf", "rails": ["567002721"], "offset": 4,
             "length": 1626.6, "homestretch": 262.1, "height": 3.5},
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["567002721:inset:22"], "offset": 3,
             "length": 1475.8, "homestretch": 260.3, "height": 3.4},
        ],
        "outline": ["567002720", "567002721", "567002722", "1317463814", "1317463815"],
    },
    "niigata": {
        "name": "Niigata Racecourse", "city": "Kita-ku, Niigata", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [139.1815, 37.9435, 139.1965, 37.9532], "direction": "left", "stands": "332008126",
        "tracks": [
            {"id": "turf-inner", "label": "Turf (Inner)", "surface": "Turf", "rails": ["332008108"], "offset": 4,
             "length": 1623.0, "homestretch": 358.7, "height": 0.8, "distances": [1200, 1400, 2200, 2400]},
            {"id": "turf-outer", "label": "Turf (Outer)", "surface": "Turf", "rails": ["332008108", "567314661"], "offset": 4,
             "length": 2223.0, "homestretch": 658.7, "height": 2.2, "distances": [1600, 1800, 2000, 3000]},
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["567314664"], "offset": 3,
             "length": 1472.5, "homestretch": 353.9, "height": 0.6},
        ],
        "outline": ["567314658", "332008108", "567314661", "567314664", "567314666"],
    },
    "kokura": {
        "name": "Kokura Racecourse", "city": "Kokuraminami-ku, Kitakyushu", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [130.8688, 33.8383, 130.8775, 33.8472], "direction": "right", "stands": "1416733547",
        "tracks": [
            {"id": "turf", "label": "Turf", "surface": "Turf", "rails": ["137541144"], "offset": 4,
             "length": 1615.1, "homestretch": 293.0, "height": 3.0},
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["569617111"], "offset": 3,
             "length": 1445.4, "homestretch": 291.3, "height": 2.9},
        ],
        "outline": ["569617109", "137541144", "569617110", "569617111", "569617114"],
    },
    "sonoda": {
        "name": "Sonoda Racecourse", "facts": "NAR (keiba.go.jp)", "city": "Amagasaki, Hyogo", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [135.4398, 34.7636, 135.4508, 34.7688], "direction": "right", "stands": "1061363519",
        "tracks": [
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["569565269"], "offset": 29,
             "length": 1051.0, "homestretch": 213.0, "height": 1.23},
        ],
        "outline": ["136608965", "569565269"],
    },
    "kochi": {
        "name": "Kochi Racecourse", "facts": "NAR (keiba.go.jp)", "city": "Kochi, Kochi", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [133.527, 33.5, 133.5362, 33.5088], "direction": "right", "stands": "230471144",
        "tracks": [
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["230461861"], "offset": 29,
             "length": 1100.0, "homestretch": 200.0, "height": 1.58},
        ],
        "outline": ["230461862", "230461861"],
    },
    "saga": {
        "name": "Saga Racecourse", "facts": "NAR (keiba.go.jp)", "city": "Tosu, Saga", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [130.467, 33.3462, 130.478, 33.3547], "direction": "right", "stands": "850680074",
        "tracks": [
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["569588630"], "offset": 22,
             "length": 1100.0, "homestretch": 200.0, "height": 1.0},
        ],
        "outline": ["569588624", "569588630"],
    },
    "mombetsu": {
        "name": "Mombetsu Racecourse", "facts": "NAR (keiba.go.jp)", "city": "Hidaka, Hokkaido", "country": "JP", "timezone": "Asia/Tokyo",
        "bbox": [141.9905, 42.5333, 142.0142, 42.5452], "direction": "right", "stands": "886907162",
        "tracks": [
            {"id": "dirt", "label": "Dirt", "surface": "Dirt", "rails": ["423438361"], "offset": 53,
             "length": 1600.0, "homestretch": 330.0, "height": 1.54},
        ],
        "outline": ["569227699", "423438361"],
    },
}
