# House drawings for the website

One house, drawn by code in blueprint line style, used in two places on runningwithtoolshandyman.com:

- behind the home page headline (the front elevation, which draws itself in once)
- in the checklist sections as a house with the front wall removed, where each room opens its three quick checks

## What is here

| File | What it does |
| --- | --- |
| `draw.py` | Draws the house both ways. All sizes are in feet. |
| `site.py` | Writes the SVG files the WordPress site loads from this repo (`public/site/`). WordPress.com does not take SVG uploads, so GitHub Pages serves them. |
| `rooms.py` | The rooms, and the three checks and the link each one shows. The wording comes from the checklist pages. |
| `motion.py` | The moving sheets laid over the checklist house: chimney smoke and weather for each season (`house-sky-*.svg`) and one small scene per room that plays on hover (`house-hover-*.svg`). |
| `season.py` | Copies the current season's weather to `house-sky.svg`. The Pages deploy runs it after every build and on the first of March, June, September and December. |
| `wp.py` | Writes the pieces that live in WordPress: `house.html` (one Custom HTML block), `house.css` and `hero.css`. No scripts; it is plain HTML and CSS. |
| `hershey.json` | The single-stroke lettering used on the drawings. |

## Rebuilding after a change

```
cd tools/website/blueprint
python3 site.py ../../../public/site     # the drawings; commit and push to publish them
python3 motion.py ../../../public/site   # smoke, weather and room scenes
python3 wp.py /tmp/blueprint             # house.html, house.css, hero.css, motion.css
```

Then in WordPress:

1. `house.html` goes in the synced pattern **Checklist house** (it is one Custom HTML block). The home page and the
   full checklist page both show that pattern, so one edit updates both.
2. `house.css` and `hero.css` replace the matching parts of **Additional CSS** (they start with the comments
   "Checklist house" and "Home: house blueprint behind the headline"). `motion.css` is its own block at the end, starting
   "Checklist house motion"; deleting that block turns all the motion off.

The tap areas in `house.css` are worked out from the drawing, so if a room moves in `draw.py`, rebuild both.

## Lettering credit

The lettering is the Hershey "Roman Simplex" font. The Hershey Fonts were originally created by Dr. A. V. Hershey
while working at the U.S. National Bureau of Standards. The format of the font data was originally created by
James Hurt, Cognition, Inc., 900 Technology Park Drive, Billerica, MA 01821.
