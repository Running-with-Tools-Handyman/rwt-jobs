#!/usr/bin/env python3
"""Motion layers for the checklist house (house-section.svg). Each file is a see-through sheet the same size as the
drawing, laid over it by the site's CSS, so the drawing itself never changes:

  house-sky-winter.svg / -spring / -summer / -fall   chimney smoke plus that season's weather
  house-sky.svg                                      a copy of the current season's sheet (see season.py)
  house-hover-<room>.svg                             the little scene a room plays while the mouse is on it

The motion is SMIL (<animate>), because CSS animation does not run reliably in an SVG used as a background image.
Everything is white line art, kept thin and faint. Visitors with "reduce motion" on never get these files: the
page's CSS leaves the layer out for them.

usage: motion.py <output folder>"""
import math, os, random, sys
from draw import (FF1, C1, FF2, C2, PL, MW, PITCH, RX, RT, OH, GX0, GX1, GSLAB, GPL, GRX, GP, GRT, PART, rtop, gtop)

W, H, X0, GY, S = 1072, 780, 262, 702, 16.0
ROOMS = ['roof', 'attic', 'bedroom', 'bathroom', 'kitchen', 'laundry', 'garage', 'crawl', 'deck']
SEASONS = ['winter', 'spring', 'summer', 'fall']


def X(x): return X0 + x * S
def Y(y): return GY - y * S


def n(v):
    s = ('%.1f' % v).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def pt(x, y): return '%s %s' % (n(X(x)), n(Y(y)))


def sheet(body, defs=''):
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" fill="none" stroke="#fff" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">\n%s%s\n</svg>\n') % (
        W, H, W, H, '<defs>%s</defs>\n' % defs if defs else '', body)


def kt(vals):
    """keyTimes for evenly spaced values."""
    k = len(vals) - 1
    return ';'.join(n(i / k) if i not in (0, k) else str(i // k) for i in range(k + 1))


def loop(attr, values, dur, begin=0, times=None, extra=''):
    return '<animate attributeName="%s" values="%s" keyTimes="%s" dur="%ss" begin="%ss" repeatCount="indefinite"%s/>' % (
        attr, ';'.join(values), times or kt(values), n(dur), n(begin), extra)


def move(values, dur, begin=0, times=None, kind='translate', additive=False):
    return '<animateTransform attributeName="transform" type="%s" values="%s" keyTimes="%s" dur="%ss" begin="%ss" repeatCount="indefinite"%s/>' % (
        kind, ';'.join(values), times or kt(values), n(dur), n(begin), ' additive="sum"' if additive else '')


# ------------------------------------------------------------------ outside: where weather may fall (not inside the house)
def house_outline():
    pts = [(-1.7, -1.6), (-1.7, rtop(-1.7) + 0.3), (4.6, rtop(4.6) + 0.3), (4.6, 41.4), (8.0, 41.4), (8.0, rtop(8.0) + 0.3),
           (RX, rtop(RX) + 0.3), (MW + 1.7, rtop(MW + 1.7) + 0.3), (MW + 1.7, PL - 1.3), (GX0, PL - 1.3),
           (GX0, gtop(GX0) + 0.3), (GRX, gtop(GRX) + 0.3), (GX1 + 1.6, gtop(GX1 + 1.6) + 0.3), (GX1 + 1.6, -1.6)]
    return 'M' + 'L'.join(pt(*p) for p in pts) + 'Z'


OUTSIDE = ('<mask id="out" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="#fff"/>'
           '<path d="%s" fill="#000"/><rect y="%s" width="%d" height="%d" fill="#000"/></mask>') % (W, H, W, H, house_outline(), n(Y(0) - 1), W, H)


# ------------------------------------------------------------------ chimney smoke (every season)
CURL = 'M-5 1.5a5 5 0 1 1 5.5 3.6a2.6 2.6 0 0 1-2.4-3.4'


def smoke(count=5, dur=7.0):
    x0, y0 = X(6.3), Y(41.25)
    path = 'M0 0C1 -12 6 -20 22 -24S62 -30 100 -33S160 -36 215 -38'
    out = []
    for i in range(count):
        b = -dur * i / count
        out.append('<g opacity="0"><animateMotion path="%s" dur="%ss" begin="%ss" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".3 .2 .6 1"/>%s'
                   '<g><path d="%s" stroke-width="1.2" vector-effect="non-scaling-stroke"/>%s%s</g></g>' % (
                       path, n(dur), n(b), loop('opacity', ['0', '.75', '.5', '0'], dur, b, '0;.12;.6;1'),
                       CURL, move(['.55', '1.4', '2.3'], dur, b, '0;.4;1', 'scale'), move(['0', '160', '290'], dur, b, '0;.4;1', 'rotate', True)))
    return '<g transform="translate(%s %s)">%s</g>' % (n(x0), n(y0), ''.join(out))


# ------------------------------------------------------------------ the four seasons
def winter(r):
    flakes = []
    for i in range(70):
        x = r.uniform(-10, W + 10)
        dur = r.uniform(9, 16)
        b = -r.uniform(0, dur)
        sway = r.uniform(8, 22) * r.choice((-1, 1))
        drift = r.uniform(-30, 10)
        vals = ['%s %s' % (n(x + drift * t + sway * math.sin(t * 6.28 * 1.5)), n(-12 + (Y(0) + 4) * t)) for t in [j / 6 for j in range(7)]]
        near = r.random() < 0.35
        shape = ('<path d="M-3 0H3M-1.5 -2.6L1.5 2.6M-1.5 2.6L1.5 -2.6" stroke-width=".9"/>' if near else
                 '<circle r="%s" fill="#fff" stroke="none"/>' % n(r.uniform(.9, 1.6)))
        flakes.append('<g opacity="%s">%s%s</g>' % (n(r.uniform(.4, .8) if near else r.uniform(.3, .65)), shape, move(vals, dur, b)))
    # snow lying on the roofs and the ground: soft bumpy lines
    def drift_line(x1, x2, f, lift=.32, bump=.16, step=.9):
        p, x, k = [], x1, 0
        while x <= x2 + 1e-6:
            p.append((x, f(x) + lift + (bump if k % 2 else 0)))
            x += step / 2
            k += 1
        d = 'M' + pt(*p[0])
        for a, b2 in zip(p[1::2], p[2::2]):
            d += 'Q%s %s' % (pt(*a), pt(*b2))
        return '<path d="%s" stroke-width="1.6" stroke-opacity=".85"/>' % d
    lying = ''.join([drift_line(-1.5, 4.9, rtop), drift_line(7.7, RX, rtop), drift_line(RX, MW + OH, rtop),
                     drift_line(GRX, GX1 + 1.0, gtop), drift_line(GX0, GRX, gtop),
                     drift_line(4.75, 7.85, lambda x: 41.15, .12, .14, .7),
                     drift_line(-15.2, -14.1, lambda x: 0, .05, .14), drift_line(-10.6, -0.6, lambda x: 4.0, .04, .12, 1.0),
                     drift_line(48.2, 49.9, lambda x: 0, .05, .14)])
    return '<g mask="url(#out)">%s</g>%s' % (''.join(flakes), lying)


def spring(r):
    drops = []
    for i in range(64):
        x = r.uniform(0, W + 60)
        dur = r.uniform(.8, 1.25)
        b = -r.uniform(0, dur)
        drops.append('<path d="M%s 0l-3 13" stroke-width=".9" stroke-opacity="%s">%s</path>' % (
            n(x), n(r.uniform(.3, .6)), move(['0 -20', '-%s %s' % (n((Y(0) + 20) * 3 / 13), n(Y(0) + 2))], dur, b)))
    rip = ''
    for i, (x, y) in enumerate(((-15.0, 0), (-9.0, 4.0), (-2.0, 4.0), (48.9, 0), (49.6, 0), (-14.5, 0))):
        d = 1.6 + i * .23
        b = -i * .37
        rip += '<ellipse cx="%s" cy="%s" rx="1" ry=".3" stroke-width=".9">%s%s%s</ellipse>' % (
            n(X(x)), n(Y(y) - 1), loop('rx', ['1', '9'], d, b), loop('ry', ['.3', '2.4'], d, b), loop('opacity', ['.8', '0'], d, b))
    return '<g mask="url(#out)">%s</g>%s' % (''.join(drops), rip)


def summer(r):
    cx, cy = 968, 96
    rays = ''.join('<path d="M%s %sL%s %s"/>' % (n(cx + 34 * math.cos(a)), n(cy + 34 * math.sin(a)), n(cx + (48 if k % 2 else 42) * math.cos(a)), n(cy + (48 if k % 2 else 42) * math.sin(a)))
                   for k, a in enumerate([i * math.pi / 8 for i in range(16)]))
    sun = ('<circle cx="%d" cy="%d" r="25" stroke-width="1.6" stroke-opacity=".9"/><circle cx="%d" cy="%d" r="19" stroke-width=".9" stroke-opacity=".45"/>'
           '<g stroke-width="1.35" stroke-opacity=".8">%s%s</g>') % (cx, cy, cx, cy, rays, move(['0 %d %d' % (cx, cy), '360 %d %d' % (cx, cy)], 60, 0, None, 'rotate'))
    sun += '<circle cx="%d" cy="%d" r="31" stroke-width=".9">%s%s</circle>' % (cx, cy, loop('r', ['30', '33', '30'], 4), loop('stroke-opacity', ['.15', '.4', '.15'], 4))
    wave = 'M0 0c-4 -5 4 -10 0 -15s4 -10 0 -15s4 -10 0 -15'
    heat = ''
    for i, (x, base) in enumerate(((9.0, rtop(9.0)), (12.5, rtop(12.5)), (18.5, rtop(18.5)), (22.0, rtop(22.0)), (36.0, gtop(36.0)), (42.5, gtop(42.5)))):
        dur, b = 3.2, -i * 0.55
        heat += '<path d="%s" stroke-width="1" opacity="0">%s%s</path>' % (
            wave, move(['%s %s' % (n(X(x)), n(Y(base) - 6)), '%s %s' % (n(X(x) + 3), n(Y(base) - 34))], dur, b), loop('opacity', ['0', '.55', '0'], dur, b))
    return sun + heat


LEAF = 'M-5 0Q-1 -4.2 5 0Q-1 4.2 -5 0ZM-5 0H6'


def fall(r):
    leaves = []
    for i in range(24):
        x = r.uniform(0, W - 60)
        dur = r.uniform(10, 17)
        b = -r.uniform(0, dur)
        sway = r.uniform(18, 34)
        vals = ['%s %s' % (n(x + 70 * t + sway * math.sin(t * 6.28 * 1.25)), n(-12 + (Y(0) - 2) * t)) for t in [j / 8 for j in range(9)]]
        spin = r.choice((-1, 1)) * r.uniform(360, 720)
        leaves.append('<g opacity="%s"><g>%s<path d="%s" stroke-width="1" transform="scale(%s)">%s</path></g></g>' % (
            n(r.uniform(.45, .85)), move(vals, dur, b), LEAF, n(r.uniform(.9, 1.4)), move(['0', n(spin)], dur, b, None, 'rotate')))
    resting = ''.join('<path d="%s" stroke-width="1" stroke-opacity=".7" transform="translate(%s %s) rotate(%d) scale(1.1)"/>' % (LEAF, n(X(x)), n(Y(y) - 2), a)
                      for x, y, a in ((-14.8, 0, 8), (-12.1, 0, -14), (-8.6, 4.0, 4), (-1.6, 4.0, -10), (48.7, 0, 12), (MW + OH + .3, rtop(MW + OH) - .55, 0)))
    return '<g mask="url(#out)">%s</g>%s' % (''.join(leaves), resting)


def sky(season):
    r = random.Random(season)
    body = {'winter': winter, 'spring': spring, 'summer': summer, 'fall': fall}[season](r)
    return sheet(smoke() + '\n' + body, OUTSIDE)


# ------------------------------------------------------------------ one little scene per room (plays on hover)
def flow(points, dur, rev=False, w=1.1):
    """Dashes running along a line (air in a duct)."""
    d = 'M' + 'L'.join(pt(*p) for p in points)
    return '<path d="%s" stroke-width="%s" stroke-dasharray="3 7" stroke-opacity=".9">%s</path>' % (
        d, n(w), loop('stroke-dashoffset', ['0', '-20'] if not rev else ['0', '20'], dur))


def bez(p0, p1, p2, p3, k=18):
    return [((1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t * t * p2[0] + t ** 3 * p3[0],
             (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t * t * p2[1] + t ** 3 * p3[1]) for t in [i / k for i in range(k + 1)]]


def drop(x, y1, y2, dur, begin=0, splash=True, size=1.0):
    """A water drop swells at (x, y1), falls to y2 and splashes."""
    fall_at = .45
    out = '<path d="M0 -%s Q%s 0 0 %s Q-%s 0 0 -%s" fill="#fff" stroke="none" opacity="0">%s%s%s</path>' % (
        n(3.2 * size), n(1.9 * size), n(1.8 * size), n(1.9 * size), n(3.2 * size),
        move(['%s %s' % (n(X(x)), n(Y(y1))), '%s %s' % (n(X(x)), n(Y(y1))), '%s %s' % (n(X(x)), n(Y(y2)))], dur, begin, '0;%s;%s' % (n(fall_at), n(fall_at + .22))),
        move(['.3', '1', '1', '1'], dur, begin, '0;%s;%s;1' % (n(fall_at), n(fall_at + .22)), 'scale', True),
        loop('opacity', ['0', '.95', '.95', '0', '0'], dur, begin, '0;.1;%s;%s;1' % (n(fall_at + .22), n(fall_at + .23))))
    if splash:
        t0 = fall_at + .22
        out += '<ellipse cx="%s" cy="%s" rx="1" ry=".4" stroke-width=".9" opacity="0">%s%s%s</ellipse>' % (
            n(X(x)), n(Y(y2) + 1), loop('rx', ['1', '1', '8'], dur, begin, '0;%s;1' % n(t0)), loop('ry', ['.4', '.4', '2'], dur, begin, '0;%s;1' % n(t0)),
            loop('opacity', ['0', '0', '.85', '0'], dur, begin, '0;%s;%s;1' % (n(t0), n(t0 + .01))))
    return out


def wisp(x, y, rise, dur, begin, w=1.1, side=1):
    """A thin curl of steam or air that rises and fades."""
    d = 'M0 0c%s -4 %s -8 0 -12s%s -8 0 -12' % (n(4 * side), n(-4 * side), n(4 * side))
    return '<path d="%s" stroke-width="%s" opacity="0">%s%s%s</path>' % (
        d, n(w), move(['%s %s' % (n(X(x)), n(Y(y))), '%s %s' % (n(X(x) + 3 * side), n(Y(y) - rise))], dur, begin),
        move(['1 .6', '1.3 1'], dur, begin, None, 'scale', True), loop('opacity', ['0', '.8', '0'], dur, begin))


def zee(x, y, s, dur, begin):
    d = 'M0 0h%sl-%s %sh%s' % (n(s), n(s), n(s), n(s))
    return '<path d="%s" stroke-width="1.2" opacity="0">%s%s</path>' % (
        d, move(['%s %s' % (n(X(x)), n(Y(y))), '%s %s' % (n(X(x) + 22), n(Y(y) - 26))], dur, begin), loop('opacity', ['0', '.9', '0'], dur, begin))


def room_roof():
    pts = [(-OH, rtop(-OH) + .2), (RX, rtop(RX) + .2), (MW + OH, rtop(MW + OH) + .2)]
    d = 'M' + 'L'.join(pt(*p) for p in pts)
    seg = sum(math.hypot((b[0] - a[0]) * S, (b[1] - a[1]) * S) for a, b in zip(pts, pts[1:]))
    glint = '<path d="%s" stroke-width="3" stroke-dasharray="70 %d" opacity=".9">%s</path>' % (
        d, int(seg + 200), loop('stroke-dashoffset', ['70', '70', n(-seg)], 3.0, 0, '0;.15;1'))
    glint += '<path d="%s" stroke-width="7" stroke-opacity=".18" stroke-dasharray="70 %d">%s</path>' % (
        d, int(seg + 200), loop('stroke-dashoffset', ['70', '70', n(-seg)], 3.0, 0, '0;.15;1'))
    drips = drop(-OH - .3, rtop(-OH) - .75, 23.0, 1.8, 0, False) + drop(MW + OH + .3, rtop(MW + OH) - .75, 23.0, 1.8, -.9, False)
    return glint + drips


def room_attic():
    out = flow(bez((18.6, PL + 2.2), (21.0, PL + 3.4), (22.6, PL + 2.6), (22.9, PL + 0.25)), .8)
    out += flow(bez((18.6, PL + 1.2), (20.0, PL + 1.3), (20.2, PL + 0.9), (20.4, PL + 0.25)), .8)
    out += flow(bez((12.2, PL + 1.9), (9.6, PL + 3.2), (7.8, PL + 2.4), (7.6, PL + 0.25)), .8, rev=True)
    cx, cy = X(15.35), Y(PL + 1.05)
    blades = ''.join('<path d="M0 0Q%s %s %s %s"/>' % (n(3 * math.cos(a + .6)), n(3 * math.sin(a + .6)), n(6 * math.cos(a)), n(6 * math.sin(a))) for a in (0, 2.094, 4.189))
    out += '<g transform="translate(%s %s)" stroke-width="1.1"><g>%s%s</g></g>' % (n(cx), n(cy), blades, move(['0', '360'], .6, 0, None, 'rotate'))
    out += '<circle cx="%s" cy="%s" r="2" fill="#fff" stroke="none">%s</circle>' % (n(X(13.85)), n(Y(PL + 2.75)), loop('opacity', ['1', '.15', '1'], 1.2))
    return out


def room_bedroom():
    out = ''
    ax, ay = X(15.7), Y(24.7)
    for i in range(3):
        b = -i * .6
        out += '<path d="M-9 4Q0 12 9 4" stroke-width="1.2" transform="translate(%s %s)" opacity="0">%s%s</path>' % (
            n(ax), n(ay), move(['%s %s' % (n(ax), n(ay)), '%s %s' % (n(ax), n(ay + 16))], 1.8, b), loop('opacity', ['0', '.9', '0'], 1.8, b))
    out += '<circle cx="%s" cy="%s" r="2" fill="#fff" stroke="none">%s</circle>' % (n(ax), n(Y(24.6)), loop('opacity', ['1', '1', '.1', '.1'], .9, 0, '0;.45;.5;1'))
    for i, s in enumerate((5, 6.5, 8)):
        out += zee(8.4, 18.9, s, 3.6, -i * 1.2)
    return out


def room_bathroom():
    L = PART + .2
    out = drop(L + 1.02, 21.45, 15.95, 1.7, 0) + drop(L + 1.02, 21.45, 15.95, 1.7, -.85, True, .85)
    out += drop(28.25, 18.92, 18.66, 2.3, -.4, False, .7)        # the sink tap drips too
    out += wisp(24.95, 23.9, 22, 2.6, 0, 1, 1) + wisp(25.35, 23.9, 22, 2.6, -1.3, 1, -1)   # steam drifting up to the fan
    return out


def room_kitchen():
    x1, x2, b, t = 5.55, 7.45, 7.6, 8.55
    pot = '<path d="M%sV%sH%sV%sM%sH%sM%sH%s" stroke-width="1.35"/>' % (
        pt(x1, t), n(Y(b)), n(X(x2)), n(Y(t)), pt(x1 - .3, t), n(X(x2 + .3)), pt(x1 - .45, t - .25), n(X(x1)))
    pot += '<path d="M%sH%s" stroke-width="1.35"/><path d="M%sQ%s %s" stroke-width="1.1"/>' % (
        pt(x2, t - .25), n(X(x2 + .45)), pt(6.1, t + .12), pt(6.5, t + .45), pt(6.9, t + .12))
    lid = '<g>%s%s</g>' % (pot, move(['0 0', '0 0', '0 -1.5', '0 0', '0 0'], 1.4, 0, '0;.4;.5;.6;1'))
    steam = ''.join(wisp(x, t + .45, 22, 2.4, -k * .8, 1.1, 1 if k % 2 else -1) for k, x in enumerate((6.0, 6.5, 7.0)))
    flame = ''.join('<path d="M%s q-2 -3 0 -6 q2 3 0 6" stroke-width="1">%s</path>' % (pt(x, b - .05), loop('opacity', ['.4', '1', '.5', '.9', '.4'], .9, -k * .3))
                    for k, x in enumerate((5.9, 6.5, 7.1)))
    return lid + steam + flame + drop(11.2, 7.88, 7.32, 2.1, -.5, False, .7)


def room_laundry():
    cx, cy = X(21.75 + 1.2), Y(5.35)
    clothes = ('<path d="M-5 -2Q-2 -6 2 -4Q5 -2 3 1"/><path d="M-3 4Q0 1 4 4"/><circle cx="-3" cy="2" r="1.3"/>')
    out = '<g transform="translate(%s %s)" stroke-width="1.1"><g>%s%s</g></g>' % (n(cx), n(cy), clothes, move(['0', '360'], 1.1, 0, None, 'rotate'))
    wx, wy = X(19.2 + 1.2), Y(5.35)
    out += ('<clipPath id="wd"><circle cx="%s" cy="%s" r="8.4"/></clipPath><g clip-path="url(#wd)">'
            '<path d="M-14 0q3.5 -3 7 0t7 0t7 0t7 0t7 0V12H-14Z" stroke-width="1" fill="#fff" fill-opacity=".18">%s</path></g>') % (
        n(wx), n(wy), move(['%s %s' % (n(wx - 7), n(wy)), '%s %s' % (n(wx), n(wy - 1.5)), '%s %s' % (n(wx - 7), n(wy))], 1.0))
    shake = move(['0 0', '.8 0', '-.8 0', '0 0'], .2)
    out += '<g>%s<path d="M%sH%s" stroke-width="1" stroke-opacity=".6"/></g>' % (shake, pt(21.85, 3.85), n(X(24.05)))
    for k in range(2):                                          # warm air out of the dryer vent
        out += wisp(22.95, 9.0, 18, 1.8, -k * .9, 1, 1 if k else -1)
    return out


def room_garage():
    top, bot = 9.35, GSLAB + .3
    hgt = (top - bot) * S
    panels = ''.join('<path d="M%sH%s"/>' % (pt(30.95, top - k * (top - bot) / 4), n(X(47.05))) for k in range(1, 4))
    wins = ''.join('<rect x="%s" y="%s" width="%s" height="9" rx="1"/>' % (n(X(x)), n(Y(top - .45)), n(2.3 * S)) for x in (32.0, 35.4, 38.8, 42.2))
    door = ('<rect x="%s" y="%s" width="%s" height="%s" fill="#000" fill-opacity=".86" stroke-width="2.2"/><g stroke-width="1.1">%s%s</g>' % (
        n(X(30.95)), n(Y(top)), n((47.05 - 30.95) * S), n(hgt), panels, wins))
    clip = '<clipPath id="gd"><rect x="%s" y="%s" width="%s" height="%s"/></clipPath>' % (n(X(30.7)), n(Y(top) - 1), n(16.6 * S), n(hgt + 2))
    times = '0;.12;.5;.54;.78;1'
    vals = ['0 -%s' % n(hgt), '0 -%s' % n(hgt), '0 0', '0 0', '0 -%s' % n(hgt), '0 -%s' % n(hgt)]
    out = clip + '<g clip-path="url(#gd)"><g>%s%s</g></g>' % (door, move(vals, 5, 0, times))
    wood = '<rect x="%s" y="%s" width="%s" height="%s" stroke-width="1.2"/>' % (n(X(38.0)), n(Y(GSLAB + .3)), n(2.4 * S), n(.3 * S - 1))
    bump = '<path d="M%sl-4 -5M%sl0 -7M%sl4 -5" stroke-width="1.1" opacity="0">%s</path>' % (
        pt(38.4, GSLAB + .75), pt(39.2, GSLAB + .9), pt(40.0, GSLAB + .75), loop('opacity', ['0', '0', '1', '0', '0'], 5, 0, '0;.5;.52;.62;1'))
    light = '<circle cx="%s" cy="%s" r="3" fill="#fff" stroke="none">%s</circle>' % (n(X(39.0)), n(Y(8.3)), loop('opacity', ['.2', '1', '.2'], .5))
    return out + wood + bump + light


def room_crawl():
    ox, oy = 1.5, 1.35
    out = '<clipPath id="cr"><rect x="%s" y="%s" width="%s" height="%s"/></clipPath>' % (n(X(.67)), n(Y(2.2)), n((MW - 1.34) * S), n(2.2 * S))
    beam = '<path d="M0 -3L300 -26V26L0 3Z" fill="#fff" fill-opacity=".13" stroke-width=".9" stroke-opacity=".55"/>'
    out += '<g clip-path="url(#cr)"><g transform="translate(%s %s)"><g>%s%s</g></g></g>' % (
        n(X(ox)), n(Y(oy)), beam, move(['-5', '5', '-5'], 4.5, 0, None, 'rotate'))
    out += '<g transform="translate(%s %s)"><g><rect x="-14" y="-3" width="14" height="6" rx="1.5" stroke-width="1.3"/><path d="M-10 -3V3" stroke-width="1"/>%s</g></g>' % (
        n(X(ox)), n(Y(oy)), move(['-5', '5', '-5'], 4.5, 0, None, 'rotate'))
    for k, x in enumerate((9.9, 20.2)):                           # it picks out the piers as it passes
        out += '<rect x="%s" y="%s" width="%s" height="%s" stroke-width="1.6" opacity="0">%s</rect>' % (
            n(X(x - .55)), n(Y(2.2)), n(1.2 * S), n(2.2 * S), loop('opacity', ['0', '.8', '0', '0'], 4.5, -k * .3, '0;.25;.5;1'))
    return out


def room_deck():
    out = ''
    for k, x in enumerate((-13.2, -12.35, -11.5)):                # air leaving the AC unit
        out += wisp(x, 3.45, 34, 1.6, -k * .5, 1, 1 if k % 2 else -1)
    for k, x in enumerate((-9.1, -2.2, -1.2)):                   # water beads up on a sealed deck
        b = -k * .7
        out += drop(x, 8.4, 4.12, 2.2, b, False, .8)
        out += '<path d="M%s a2.6 2 0 0 1 5.2 0" stroke-width="1.2" opacity="0">%s</path>' % (
            pt(x - .16, 4.05), loop('opacity', ['0', '0', '.95', '.95', '0'], 2.2, b, '0;.66;.68;.92;1'))
    return out


ROOM_FN = {'roof': room_roof, 'attic': room_attic, 'bedroom': room_bedroom, 'bathroom': room_bathroom, 'kitchen': room_kitchen,
           'laundry': room_laundry, 'garage': room_garage, 'crawl': room_crawl, 'deck': room_deck}


def files():
    out = {'house-sky-%s.svg' % s: sky(s) for s in SEASONS}
    for k in ROOMS:
        out['house-hover-%s.svg' % k] = sheet(ROOM_FN[k]())
    return out


if __name__ == '__main__':
    from season import season_on
    import datetime
    dest = sys.argv[1]
    os.makedirs(dest, exist_ok=True)
    fs = files()
    fs['house-sky.svg'] = fs['house-sky-%s.svg' % season_on(datetime.date.today())]
    for name, body in fs.items():
        open(os.path.join(dest, name), 'w').write(body)
        print(name, len(body), 'bytes')
