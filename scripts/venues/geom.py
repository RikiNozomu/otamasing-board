"""Geometry helpers over packages/shared/src/venues.json tracks (metres, x east, y north; s = official metres from the post)."""
import math


def closed(line):
    return line if line[0] == line[-1] else line + [line[0]]


class Loop:
    def __init__(self, track):
        self.t = track
        self.pts = closed(track["line"])
        self.at = [0.0]
        for a, b in zip(self.pts, self.pts[1:]):
            self.at.append(self.at[-1] + math.dist(a, b))
        self.L = track["length"]
        self.scale = self.at[-1] / self.L  # drawn metres per official metre

    def point(self, s):
        """(x, y, ux, uy): the point at official s and the unit direction of travel there."""
        d = (s % self.L) * self.scale
        i = 1
        while i < len(self.pts) - 1 and self.at[i] < d:
            i += 1
        a, b = self.pts[i - 1], self.pts[i]
        seg = self.at[i] - self.at[i - 1] or 1
        t = min(1, max(0, (d - self.at[i - 1]) / seg))
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / seg, (b[1] - a[1]) / seg)

    def between(self, s0, s1):
        """The line from official s0 to s1 in running order (s1 may pass the post)."""
        d0, d1 = s0 * self.scale, s1 * self.scale
        out = [self.point(s0)[:2]]
        lap = self.at[-1]
        for k in range(2):
            for p, a in zip(self.pts, self.at):
                if d0 < a + k * lap < d1:
                    out.append(tuple(p))
        out.append(self.point(s1)[:2])
        return out

    def nearest(self, x, y):
        """The official s of the loop point nearest (x, y)."""
        best = None
        for i in range(0, int(self.L)):
            px, py, _, _ = self.point(i)
            d = (px - x) ** 2 + (py - y) ** 2
            if best is None or d < best[0]:
                best = (d, i)
        return best[1]

    def straights(self, tol_deg=1.5, min_len=120):
        """[(s_from, s_to)] stretches whose heading stays within tol over 30 m windows."""
        hd = [math.atan2(self.point(s)[3], self.point(s)[2]) for s in range(int(self.L))]
        ok = [abs((hd[(s + 15) % len(hd)] - hd[s - 15] + math.pi) % (2 * math.pi) - math.pi) < math.radians(tol_deg) for s in range(len(hd))]
        runs, start = [], None
        n = len(ok)
        for s in range(2 * n):
            if ok[s % n] and start is None:
                start = s
            if not ok[s % n] and start is not None:
                if s - start >= min_len and start < n:
                    runs.append((start - 15, s + 15))
                start = None
        return runs
