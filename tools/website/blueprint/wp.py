#!/usr/bin/env python3
"""Builds what goes into WordPress for the blueprint work (the site allows no scripts, so everything is HTML + CSS):

  house.html   the click-through checklist house. One Custom HTML block, kept as the synced pattern "Checklist house"
               so the home page and the full checklist page share it.
  house.css    its styles            } both go in Appearance > Additional CSS
  hero.css     blueprint behind the  }
               home page headline     }
  motion.css   chimney smoke, the     }
               season's weather and   }
               each room's hover scene}

How the house works: WordPress.com strips <details name> and <input>, so each room is a <div id="rwt-room-KEY">
and its tap target is a link to #rwt-room-KEY. CSS :target shows that room's checks, so only one is ever open;
with no room picked, the kitchen shows. The link has no height of its own; the parts you tap are positioned over the drawing with percentages
of the block's width, so they stay on their rooms at any size.
  wide screens : name chips on the rooms, the chosen room's checks beside the drawing
  phones       : "+" dots on the drawing and a 3 x 3 grid of room buttons under it, the checks below

usage: wp.py <output folder>"""
import html, os, sys
from draw import section, SEC_ROOMS
from rooms import ROOMS, OPEN, QUOTE, U

ASSETS = 'https://running-with-tools-handyman.github.io/rwt-jobs/site/'
AR = 780.0 / 1072.0            # drawing height / width
WIDE = 0.60                    # share of the block the drawing takes on wide screens
BREAK = 960                    # px: at or below this the phone layout is used
LEGEND = (6, 44, 6, 10)        # phone room buttons: gap above, button height, gap between rows, gap below
e = html.escape


def p(v):
    s = ('%.3f' % v).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def house_html():
    section()
    rooms = ''
    for key, chip, title, link, url, checks in ROOMS:
        if key == 'attic':
            url += '#whole-house-calendar'
        lis = ''.join('<li><div class="rwt-ck"><b>%s</b><span>%s</span><em>%s</em></div></li>' % (e(t), e(w), e(f)) for t, w, f in checks)
        rooms += """<div id="rwt-room-%s" class="rwt-rm rwt-rm-%s">
<a href="#rwt-room-%s" class="rwt-sum%s"><span class="rwt-chip">%s</span><span class="rwt-dot" aria-hidden="true">+</span></a>
<div class="rwt-panel"><div class="rwt-ph"><b>%s</b><span>3 quick checks</span></div>
<ul>%s</ul>
<div class="rwt-pa"><a class="rwt-pbtn" href="%s">%s →</a><a class="rwt-plink" href="%s">Rather hand it off? Let's start fixing →</a></div></div>
</div>
""" % (key, key, key, ' rwt-l' if SEC_ROOMS[key]['anchor'] == 'l' else '', e(chip), e(title), lis, url, e(link), QUOTE)
    return """<div class="rwt-house">
<div class="rwt-house-art"><div class="rwt-house-draw"><img src="%shouse-section.svg" alt="Drawing of a house with the front wall removed, showing each room" width="1072" height="780" loading="lazy" decoding="async"></div></div>
%s</div>
""" % (ASSETS, rooms)


def room_css(A, phone):
    out = ''
    for n, (key, z) in enumerate(SEC_ROOMS.items()):
        l, t, w, h = z['box']
        out += '.rwt-rm-%s .rwt-sum::before{left:%s%%;width:%s%%;margin-top:%s%%;padding-bottom:%s%%%s}\n' % (
            key, p(l * A), p(w * A), p(t * A * AR), p(h * A * AR), ';transform:rotate(%sdeg)' % z['tilt'] if 'tilt' in z else '')
        if 'box2' in z:
            l, t, w, h = z['box2']
            out += '.rwt-rm-%s .rwt-sum::after{content:"";left:%s%%;width:%s%%;margin-top:%s%%;padding-bottom:%s%%;transform:rotate(-%sdeg)}\n' % (
                key, p(l * A), p(w * A), p(t * A * AR), p(h * A * AR), z['tilt'])
        if phone:
            gap, bh, rowgap, _ = LEGEND
            out += '.rwt-rm-%s .rwt-dot{left:%s%%;margin-top:%s%%}\n' % (key, p(z['dot'][0]), p(z['dot'][1] * AR))
            out += '.rwt-rm-%s .rwt-chip{left:%s%%;top:%dpx}\n' % (key, p(2 + (n % 3) * 32.667), gap + (n // 3) * (bh + rowgap))
        else:
            out += '.rwt-rm-%s .rwt-chip{left:%s%%;margin-top:%s%%}\n' % (key, p(z['chip'][0] * A), p(z['chip'][1] * A * AR))
    return out


def on_sel():
    """Selectors for the open room: the one in the address (#rwt-room-KEY), or the default room when none is."""
    def on(x):
        return '.rwt-house .rwt-rm:target %s,.rwt-house:not(:has(.rwt-rm:target)) .rwt-rm-%s %s' % (x, OPEN, x)
    return dict(on=on('.rwt-panel'), on_sum=on('.rwt-sum::before') + ',' + on('.rwt-sum::after'),
                on_chip=on('.rwt-chip'), on_chipb=on('.rwt-chip::before'), on_dot=on('.rwt-dot'))


def house_css():
    section()
    gap, bh, rowgap, below = LEGEND
    legend = gap + 3 * bh + 2 * rowgap + below
    return """/* Checklist house: pick a room, see its checks (synced pattern "Checklist house") */
.rwt-house,.rwt-house *,.rwt-house ::before,.rwt-house ::after{box-sizing:border-box}
.rwt-house{position:relative;margin-top:36px !important;color:#000;text-align:left;line-height:1.4}
.rwt-house::after{content:"";display:block;clear:both}
.rwt-house-art{background:#000}
.rwt-house-draw{position:relative;height:0;padding-bottom:%(ar)s%%;overflow:hidden}
.rwt-house-draw img{position:absolute;top:0;left:0;display:block;width:100%%;height:100%%;max-width:none;margin:0;border:0}
.rwt-house .rwt-rm{margin:0;padding:0;border:0;scroll-margin-top:%(smt)s}
.rwt-house .rwt-rm .rwt-panel{display:none}
%(on)s{display:block}
.rwt-house a.rwt-sum{display:block;height:0;margin:0;padding:0;cursor:pointer;color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent}
.rwt-house .rwt-sum::before,.rwt-house .rwt-sum::after{position:absolute;top:0;height:0;transition:background .15s}
.rwt-house .rwt-sum::before{content:""}
.rwt-house .rwt-sum:hover::before,.rwt-house .rwt-sum:hover::after{background:rgba(255,255,255,.12)}
%(on_sum)s{background:rgba(255,255,255,.22);box-shadow:inset 0 0 0 2px #fff}
.rwt-house .rwt-sum:focus{outline:none}
.rwt-house .rwt-sum:focus-visible::before{outline:3px solid #fff;outline-offset:-3px}
.rwt-house .rwt-sum:focus-visible .rwt-chip{outline:3px solid #fff;outline-offset:2px}
.rwt-chip{position:absolute;top:0;display:flex;align-items:center;white-space:nowrap;line-height:1;font-weight:800;text-transform:uppercase}
.rwt-panel{background:#fff;border:2px solid #000;box-shadow:8px 8px 0 #000;color:#000}
.rwt-ph{display:flex;justify-content:space-between;align-items:baseline;gap:12px;background:#000;color:#fff;padding:14px 20px}
.rwt-ph b{font-size:22px;line-height:1.2;font-weight:900;letter-spacing:-.2px}
.rwt-ph span{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#bbb;white-space:nowrap}
.rwt-panel ul{list-style:none;margin:0;padding:6px 20px}
.rwt-panel li{display:flex;align-items:flex-start;margin:0;padding:15px 0;border-bottom:1px solid #ddd}
.rwt-panel li:last-child{border-bottom:0}
.rwt-panel li::before{content:"";flex:none;width:20px;height:20px;margin:2px 12px 0 0;border:2px solid #000}
.rwt-ck{flex:1;min-width:0}
.rwt-ck b{display:block;font-size:17px;line-height:1.3;font-weight:800}
.rwt-ck span{display:block;margin-top:3px;color:#444;font-size:14px;line-height:1.45}
.rwt-ck em{display:inline-block;margin-top:8px;padding:3px 6px;border:1px solid #000;font-style:normal;font-size:11px;line-height:1.3;font-weight:700;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.rwt-pa{padding:6px 20px 22px}
.rwt-house a.rwt-pbtn,.rwt-house a.rwt-pbtn:hover,.rwt-house a.rwt-pbtn:focus{display:block;padding:15px 16px;background:#000;color:#fff;text-align:center;text-decoration:none;font-size:16px;line-height:1.3;font-weight:800}
.rwt-house a.rwt-plink,.rwt-house a.rwt-plink:hover,.rwt-house a.rwt-plink:focus{display:block;margin-top:12px;color:#000;text-align:center;text-decoration:underline;font-size:14px;line-height:1.3;font-weight:700}
@media (min-width:%(wide)dpx){
.rwt-house-art{float:left;width:%(share)s%%}
.rwt-house .rwt-rm{margin-left:%(panel)s%%}
.rwt-chip{gap:6px;padding:4px 7px 4px 6px;background:#fff;color:#000;border:2px solid #fff;font-size:10.5px;letter-spacing:.06em;transform:translate(-50%%,-50%%);transition:background .15s,color .15s}
.rwt-l .rwt-chip{transform:translateY(-50%%)}
.rwt-chip::before{content:"+";font-size:1.3em;line-height:.75;font-weight:900;transition:transform .2s}
.rwt-house .rwt-sum:hover .rwt-chip,%(on_chip)s{background:#000;color:#fff}
%(on_chipb)s{transform:rotate(45deg)}
.rwt-dot{display:none}
%(rooms_wide)s}
@media (max-width:%(narrow)dpx){
.rwt-house{max-width:560px !important;margin-top:22px !important}
.rwt-house .rwt-rm{scroll-margin-top:min(calc(72.8vw + 150px),570px)}
.rwt-house-art{padding-bottom:%(legend)dpx}
.rwt-chip{justify-content:center;width:30.667%%;height:%(bh)dpx;margin-top:%(ar)s%%;background:#000;color:#fff;border:1.5px solid rgba(255,255,255,.75);font-size:12px;letter-spacing:.05em}
%(on_chip)s{background:#fff;color:#000;border-color:#fff}
.rwt-dot{position:absolute;top:0;display:flex;align-items:center;justify-content:center;width:17px;height:17px;border-radius:50%%;background:#fff;color:#000;font-size:14px;line-height:1;font-weight:900;transform:translate(-50%%,-50%%);box-shadow:0 0 0 2.5px rgba(255,255,255,.28)}
%(on_dot)s{background:#000;color:#fff;box-shadow:0 0 0 2px #fff;transform:translate(-50%%,-50%%) rotate(45deg)}
.rwt-panel{margin:16px 8px 0 0}
.rwt-ph{padding:12px 16px}
.rwt-ph b{font-size:20px}
.rwt-panel ul{padding:2px 16px}
.rwt-panel li{padding:12px 0}
.rwt-ck{display:flex;align-items:center}
.rwt-ck b{flex:1;font-size:15.5px}
.rwt-ck span{display:none}
.rwt-ck em{flex:none;margin:0 0 0 12px}
.rwt-pa{padding:4px 16px 16px}
%(rooms_narrow)s}
@media (prefers-reduced-motion:reduce){
.rwt-house .rwt-sum::before,.rwt-house .rwt-sum::after,.rwt-chip,.rwt-chip::before{transition:none}
}
""" % dict(ar=p(AR * 100), wide=BREAK + 1, narrow=BREAK, share=p(WIDE * 100), panel=p(WIDE * 100 + 30 / 11.0),
           legend=legend, bh=bh, smt='90px', **on_sel(), rooms_wide=room_css(WIDE, False), rooms_narrow=room_css(1.0, True))


def motion_css(assets=None):
    """Lays the motion sheets from motion.py over the checklist house. One ::after holds every layer: the nine room
    scenes (shrunk to nothing until their room is hovered, so they are loaded up front) and then the weather sheet.
    Leaves the drawing alone for anyone with reduce motion turned on."""
    from motion import ROOMS
    a = assets or ASSETS
    imgs = ','.join('url(%shouse-hover-%s.svg)' % (a, k) for k in ROOMS) + ',url(%shouse-sky.svg)' % a
    def sizes(on):
        return ','.join('100% 100%' if k == on else '0 0' for k in ROOMS) + ',100% 100%'
    hover = ''.join('.rwt-house:has(.rwt-rm-%s>.rwt-sum:hover) .rwt-house-draw::after{background-size:%s}\n' % (k, sizes(k)) for k in ROOMS)
    focus = ''.join('.rwt-house:has(.rwt-rm-%s>.rwt-sum:focus-visible) .rwt-house-draw::after{background-size:%s}\n' % (k, sizes(k)) for k in ROOMS)
    tap = ''.join('.rwt-house:has(.rwt-rm-%s:target) .rwt-house-draw::after{background-size:%s}\n' % (k, sizes(k)) for k in ROOMS)
    return """/* Checklist house motion (Dec 2026): chimney smoke and this season's weather over the drawing, and a small scene in each room while the mouse is on it (phones: the room you tap). The drawings live on GitHub Pages (tools/website/blueprint/motion.py). Off for reduce motion. Delete this whole block to undo. */
@media (prefers-reduced-motion:no-preference){
.rwt-house-draw::after{content:"";position:absolute;top:0;left:0;width:100%%;height:100%%;pointer-events:none;background-image:%(imgs)s;background-repeat:no-repeat;background-position:0 0;background-size:%(none)s}
%(focus)s}
@media (prefers-reduced-motion:no-preference) and (hover:hover){
%(hover)s}
@media (prefers-reduced-motion:no-preference) and (hover:none){
%(tap)s}
""" % dict(imgs=imgs, none=sizes(None), hover=hover, focus=focus, tap=tap)


SCRIM = 'radial-gradient(ellipse %s at 50%% 50%%,rgba(0,0,0,.84) 0%%,rgba(0,0,0,.66) 50%%,rgba(0,0,0,%s) 100%%)'


def hero_css(sel='.rwt-hero'):
    art = 'url(%shouse-elevation.svg)' % ASSETS
    return """/* Home: house blueprint behind the headline. The drawing is as tall as the section and sits on its bottom edge (on small phones it is sized so the whole house fits across); a soft dark oval keeps the words readable */
%(sel)s{background-image:%(wide)s,%(art)s;background-repeat:no-repeat,repeat-x;background-position:center,center bottom;background-size:100%% 100%%,auto 100%%}
%(sel)s .is-style-outline .wp-block-button__link{background-color:#000 !important}
%(sel)s p.rwt-d4{display:table;padding:3px 10px;background:#000}
@media (max-width:700px){
%(sel)s{background-image:%(phone)s,%(art)s}
}
@media (max-width:480px){
%(sel)s{background-size:100%% 100%%,%(fit)s%% auto}
}
@media (prefers-reduced-motion:reduce){
%(sel)s{background-image:%(wide)s,%(still)s}
}
@media (prefers-reduced-motion:reduce) and (max-width:700px){
%(sel)s{background-image:%(phone)s,%(still)s}
}
""" % dict(still='url(%shouse-elevation-still.svg)' % ASSETS, fit=p(2400 / 528.0 * 92), sel=sel, art=art, wide=SCRIM % ('46% 66%', '0'), phone=SCRIM % ('95% 64%', '.28'))


if __name__ == '__main__':
    dest = sys.argv[1]
    os.makedirs(dest, exist_ok=True)
    for name, body in (('house.html', house_html()), ('house.css', house_css()), ('hero.css', hero_css()), ('motion.css', motion_css())):
        open(os.path.join(dest, name), 'w').write(body)
        print(name, len(body), 'bytes')
