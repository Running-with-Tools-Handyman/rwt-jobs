"""Lay the report out as HTML and print it to PDF with Chrome.

package.py calls this; it is not run on its own. The report data it prints comes from
from_app.report_from_content. Every piece of text passes through esc() on its way into the page.
"""
import os
import re

import cv2
import numpy as np
import pikepdf
import segno
from playwright.sync_api import sync_playwright

from from_app import ReportError
from reportlib import EMPTY, RFI_LABEL, SEVERITY_LABEL, esc, maps_url, maps_url_short

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
# The page is local files only, so the browser is kept off the network entirely.
CHROME_ARGS = ["--no-sandbox", "--font-render-hinting=none", "--no-proxy-server",
               "--host-resolver-rules=MAP * ~NOTFOUND", "--disable-background-networking",
               "--disable-component-update", "--disable-sync", "--no-first-run"]
CONTENT_W = 348.0            # page width 396 pt minus two 24 pt margins
PORTRAIT_FRAME_H = 330.0     # starting height for a portrait photo; shrinks if text needs room
COVER_PX = (1188, 612)       # 396 x 204 pt banner at 3 px per pt
COVER_TALL_PX = (1188, 1200)  # with no location block under the title, the photo takes that room too
PRODUCER = "Site report builder"

ICONS = {
    "warning": ('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .9 11.5 10.6H.5Z" fill="#FBB315"/>'
                '<path d="M6 4.4v3" stroke="#0B0B0B" stroke-width="1.2" stroke-linecap="round"/>'
                '<circle cx="6" cy="9" r=".75" fill="#0B0B0B"/></svg>'),
    "serious": ('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .5 11.5 6 6 11.5.5 6Z" fill="#F18A59"/>'
                '<path d="M6 3.5v3" stroke="#0B0B0B" stroke-width="1.2" stroke-linecap="round"/>'
                '<circle cx="6" cy="8.4" r=".75" fill="#0B0B0B"/></svg>'),
    "critical": ('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.6.6h4.8l3 3v4.8l-3 3H3.6l-3-3V3.6Z" fill="#DC3C3D"/>'
                 '<path d="M6 3.2v3.4" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>'
                 '<circle cx="6" cy="8.7" r=".75" fill="#fff"/></svg>'),
    "info": ('<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.4" fill="#0D3155"/>'
             '<circle cx="6" cy="3.5" r=".8" fill="#fff"/>'
             '<path d="M6 5.5v3.3" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/></svg>'),
    "pin": ('<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .7a3.7 3.7 0 0 0-3.7 3.7C2.3 7.2 6 11.3 6 11.3'
            's3.7-4.1 3.7-6.9A3.7 3.7 0 0 0 6 .7Z" fill="#fff"/><circle cx="6" cy="4.4" r="1.4" fill="#0D3155"/></svg>'),
}


# ---------- small pieces ----------

def room_tag(area):
    match = re.fullmatch(r"(.+?)\s+(\d{2,4})", area)
    if match:
        return f'<span class="rtag">{esc(match.group(1))}<span class="rnum">{esc(match.group(2))}</span></span>'
    return f'<span class="rtag">{esc(area)}</span>'


def photo_refs(numbers):
    if not numbers:
        return ""
    links = "".join(f'<a class="ref" href="#photo-{n:02d}">Photo {n:02d}</a>' for n in numbers)
    return f'<span class="refs">{links}</span>'


def rfi_anchor(rfi_id):
    return re.sub(r"[^a-z0-9]+", "-", rfi_id.lower()).strip("-")


def chip(status):
    return f'<span class="chip st-{esc(status)}">{esc(RFI_LABEL[status])}</span>'


def all_materials(report):
    """Every material in the report: the ones listed on a photo first, then the ones with no photo."""
    rows = [{"item": item, "area": photo["area"], "photo": photo["n"]}
            for photo in report["photos"] for item in photo.get("materials", [])]
    rows += [{"item": entry["item"], "area": entry.get("area", ""), "photo": None} for entry in report.get("materials", [])]
    return rows


def run_header(left, right):
    return f'<header class="run"><span>{left}</span><span>{right}</span></header>'


def footer(report):
    return (f'<footer class="foot"><span>{esc(report["meta"]["date"])}</span><span></span>'
            '<span>Page <span class="pg-n"></span> of <span class="pg-total"></span></span></footer>')


def standard_run(report):
    meta = report["meta"]
    return run_header(esc(meta["project"]), f'{esc(meta["report_kind"])} {esc(meta["report_no"])}')


# ---------- cover ----------

def make_cover(src, crop, dst, size=COVER_PX):
    """Cut the cover banner from a site photo and tone it blueprint blue."""
    img = cv2.imread(src, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("cover photo cannot be read")
    height, width = img.shape[:2]
    x0, y0, x1, y1 = crop
    box = img[round(y0 * height):round(y1 * height), round(x0 * width):round(x1 * width)]
    box_h, box_w = box.shape[:2]
    target = size[0] / size[1]
    if box_w / box_h > target:
        new_w = max(1, round(box_h * target))
        left = (box_w - new_w) // 2
        box = box[:, left:left + new_w]
    else:
        new_h = max(1, round(box_w / target))
        top = (box_h - new_h) // 2
        box = box[top:top + new_h, :]
    box = cv2.resize(box, size, interpolation=cv2.INTER_AREA)
    gray = cv2.normalize(cv2.cvtColor(box, cv2.COLOR_BGR2GRAY), None, 0, 255, cv2.NORM_MINMAX)
    ramp = np.linspace(0.0, 1.0, 256).reshape(256, 1, 1)
    dark = np.array([64, 36, 8], dtype=np.float64)        # BGR of #082440
    light = np.array([248, 240, 232], dtype=np.float64)   # BGR of #E8F0F8
    lut = (dark + (light - dark) * ramp).astype(np.uint8)
    toned = cv2.LUT(cv2.merge([gray, gray, gray]), lut)
    cv2.imwrite(dst, toned, [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_OPTIMIZE, 1])


def title_block(meta):
    """Cover title block: report number, date, and who prepared it when that was given."""
    def cell(label, text, span=""):
        return f'<div class="tb-cell{span}"><span class="tb-l">{label}</span><span class="tb-v">{esc(text)}</span></div>'

    cells = [cell("Report", meta["report_no"]), cell("Date", meta["date"])]
    prepared = ", ".join(part for part in (meta["prepared_by"], meta["role"]) if part)
    if prepared:
        cells.append(cell("Prepared by", prepared, " full"))
    return f'<div class="tb two">{"".join(cells)}</div>'


def location_block(loc):
    """Address, coordinates when known, a map button and a QR code. Nothing at all without an address."""
    if not loc:
        return ""
    address = "<br>".join(esc(line) for line in loc["address"])
    coords = f'<p class="loc-coord">{loc["lat"]:.6f}, {loc["lng"]:.6f}</p>' if "lat" in loc and "lng" in loc else ""
    short = maps_url_short(loc)
    qr = segno.make(short, error="m").svg_inline(border=0, dark="#15202B", omitsize=True)
    return f'''<div class="cv-loc fit">
    <div class="loc-text">
      <h2 class="loc-h">Project location</h2>
      <address class="loc-addr">{address}</address>
      {coords}
      <a class="btn" href="{esc(maps_url(loc))}">{ICONS["pin"]}Open in Google Maps</a>
    </div>
    <a class="qr" href="{esc(short)}">{qr}Scan for map</a>
  </div>'''


def render_cover(report, img_rel):
    meta, loc = report["meta"], report.get("location")
    # With no company named, the report type takes the wordmark's place.
    company = meta.get("company", "")
    kind = esc(meta["report_kind"]) if company else ""
    subtitle = f'<p class="cv-sub">{esc(meta["subtitle"])}</p>' if meta.get("subtitle") else ""
    return f'''
<section class="page cover{"" if loc else " no-loc"}" id="cover">
  <div class="cv-top"><span class="wordmark">{esc(company or meta["report_kind"])}</span>
    <span class="cv-kind">{kind}</span></div>
  <div class="cv-photo"><img src="{img_rel}/cover.jpg" alt=""></div>
  <div class="cv-band">
    <h1{' class="long"' if len(meta["project"]) > 36 else ""}>{esc(meta["project"])}</h1>
    {subtitle}
    {title_block(meta)}
  </div>
  {location_block(loc)}
</section>'''


# ---------- summary and callouts (flowing) ----------

def rfi_breakdown(rfis):
    active = [r for r in rfis if r["status"] != "closed"]
    parts = []
    for status in ("open", "draft", "answered"):
        count = sum(r["status"] == status for r in active)
        if count:
            parts.append(f"{count} {RFI_LABEL[status].lower()}")
    return len(active), ", ".join(parts)


def render_summary_flow(report):
    rfi_count, rfi_note = rfi_breakdown(report["rfis"])
    kpis = [
        ("#callouts", len(report["callouts"]), "Callouts", ""),
        ("#rfi-log", rfi_count, "RFIs", rfi_note),
        ("#materials", len(all_materials(report)), "Materials needed", ""),
        ("#photo-log", len(report["photos"]), "Photos", ""),
    ]
    cells = "".join(
        f'<a class="kpi" href="{href}"><span class="kpi-v">{value}</span><span class="kpi-l">{esc(label)}</span>'
        + (f'<span class="kpi-s">{esc(note)}</span>' if note else "") + "</a>"
        for href, value, label, note in kpis)
    blocks = [
        '<div class="block sec-head keep-next" id="summary"><h2>At a glance</h2></div>',
        f'<div class="block kpis">{cells}</div>',
    ]
    paragraphs = [line.strip() for line in report["overview"].splitlines() if line.strip()]
    if paragraphs:
        blocks.append('<div class="block sec-head keep-next" id="overview"><h2>Overview</h2></div>')
        # One block per paragraph and per work item, so a long one can run on to the next page.
        blocks += [f'<div class="block prose{" more" if i else ""}"><p>{esc(p)}</p></div>' for i, p in enumerate(paragraphs)]
    if report["progress"]:
        blocks.append('<div class="block sec-head keep-next" id="work"><h2>Work completed</h2></div>')
    for area in report["progress"]:
        tag = room_tag(area["area"]) if area["area"] else ""
        blocks += [f'<div class="block area{" more" if i else ""}">{"" if i else tag}<ul class="dots"><li>{esc(item)}</li></ul></div>'
                   for i, item in enumerate(area["items"])]
    if report["open_items"]:
        # One block per item, so a long list can run on to the next page.
        blocks.append('<div class="block sec-head keep-next" id="open-items"><h2>Open items</h2></div>')
        blocks += [f'<div class="block open-item"><span>{esc(item["text"])}</span>'
                   f'{photo_refs(item.get("photos", []))}</div>' for item in report["open_items"]]
    blocks.append('<div class="block sec-head keep-next" id="callouts"><h2>Callouts</h2></div>')
    if not report["callouts"]:
        blocks.append(f'<div class="block empty">{esc(EMPTY["callouts"])}</div>')
    for callout in report["callouts"]:
        severity = callout["severity"]
        blocks.append(
            f'<div class="block callout sev-{severity}"><div class="co-top">'
            f'<span class="sev">{ICONS[severity]}{SEVERITY_LABEL[severity]}</span>{photo_refs(callout.get("photos", []))}'
            f'</div><h3>{esc(callout["title"])}</h3><p>{esc(callout["body"])}</p></div>')
    return '<div class="flow">' + "\n".join(blocks) + "</div>"


# ---------- photo log ----------

def render_index(report, manifest, img_rel):
    """Thumbnail index. Up to 16 photos sit four across; more go five across, 20 to a page."""
    by_n = {m["n"]: m for m in manifest}
    photos = report["photos"]
    count = len(photos)
    per_page, grid = (16, "idx-grid") if count <= 16 else (20, "idx-grid five")
    pages = []
    for start in range(0, count, per_page):
        tiles = "".join(
            f'<a class="idx" href="#photo-{p["n"]:02d}"><div class="idx-thumb">'
            f'<img src="{img_rel}/{by_n[p["n"]]["thumb"]}" alt=""><span class="idx-n">{p["n"]:02d}</span></div>'
            f'<div class="idx-cap">{esc(p["area"] or p["title"])}</div></a>'
            for p in photos[start:start + per_page])
        if start == 0:
            page_id = "photo-log"
            note = "1 photo. Tap it to open it." if count == 1 else f"{count} photos. Tap one to open it."
            head = f'<h2>Photo log</h2><p class="sec-note">{note}</p>'
        else:
            page_id = f"photo-log-{start // per_page + 1}"
            head = "<h2>Photo log, continued</h2>"
        pages.append(f'''
<section class="page index" id="{page_id}">
  {standard_run(report)}
  <div class="page-body">
    <div class="sec-head">{head}</div>
    <div class="{grid}">{tiles}</div>
  </div>
  {footer(report)}
</section>''')
    return "".join(pages)


def render_photo(report, photo, entry, position, total, img_rel):
    landscape = entry["orientation"] == "landscape"
    ratio = entry["w"] / entry["h"]
    frame_h = CONTENT_W / ratio if landscape else PORTRAIT_FRAME_H
    title = esc(photo["title"])
    image = (f'<figure class="ph-frame"><img src="{img_rel}/{entry["pdf_img"]}" '
             f'width="{entry["w"]}" height="{entry["h"]}" alt="{title}"></figure>')
    tags = (room_tag(photo["area"]) if photo["area"] else "") + f'<span>{esc(photo["date"])}</span>'
    head = (f'<div class="ph-head"><div class="ph-num">{photo["n"]:02d}</div><div><h3>{title}</h3>'
            f'<div class="ph-tags">{tags}</div></div></div>')
    description = (f'<div class="fld"><div class="fld-l">Description</div><p>{esc(photo["description"])}</p></div>'
                   if photo["description"] else "")
    materials = photo.get("materials", [])
    if materials:
        rows = "".join(f"<li>{esc(item)}</li>" for item in materials)
        materials_html = f'<div class="fld"><div class="fld-l">Materials needed</div><ul class="dots">{rows}</ul></div>'
    else:
        materials_html = '<div class="fld"><div class="fld-l">Materials needed</div><p class="none">None listed</p></div>'
    linked = [r for r in report["rfis"] if photo["n"] in r.get("photos", [])]
    if linked:
        parts = "".join(
            f'<p><a class="rfi-id" href="#{rfi_anchor(r["id"])}">{esc(r["id"])}</a>{chip(r["status"])}</p>'
            f'<p>{esc(r["question"])}</p>' for r in linked)
        rfi_html = f'<div class="fld"><div class="fld-l">RFI</div>{parts}</div>'
    else:
        rfi_html = '<div class="fld"><div class="fld-l">RFI</div><p class="none">None</p></div>'
    file_row = f'<div class="ph-file">File {esc(entry["file"])}</div>'
    if landscape:
        body = head + image + description + f'<div class="ph-pair">{materials_html}{rfi_html}</div>' + file_row
    else:
        body = (head + f'<div class="ph-split">{image}<div class="ph-side">{materials_html}{rfi_html}</div></div>'
                + description + file_row)
    orientation = "landscape" if landscape else "portrait"
    return f'''
<section class="page photo {orientation}" id="photo-{photo["n"]:02d}" style="--frame-h:{frame_h:.1f};--ar:{ratio:.4f}">
  {run_header("Photo log", f"{position} of {total}")}
  <div class="page-body">{body}</div>
  {footer(report)}
</section>'''


# ---------- RFI log, materials, sign-off (flowing) ----------

def render_closing_flow(report):
    meta = report["meta"]
    blocks = ['<div class="block sec-head keep-next" id="rfi-log"><h2>RFI log</h2></div>']
    if not report["rfis"]:
        blocks.append(f'<div class="block empty">{esc(EMPTY["rfis"])}</div>')
    for rfi in report["rfis"]:
        blocks.append(
            f'<div class="block rfi" id="{rfi_anchor(rfi["id"])}"><div class="rfi-top">'
            f'<span class="id">{esc(rfi["id"])}{chip(rfi["status"])}</span>{photo_refs(rfi.get("photos", []))}</div>'
            f'<h3>{esc(rfi["subject"])}</h3><p>{esc(rfi["question"])}</p></div>')

    blocks.append('<div class="block sec-head keep-next" id="materials"><h2>Materials needed</h2></div>')
    materials = all_materials(report)
    if not materials:
        blocks.append(f'<div class="block empty">{esc(EMPTY["materials"])}</div>')
    for m in materials:
        detail = [esc(m["area"])] if m["area"] else []
        if m["photo"]:
            detail.append(f'<a href="#photo-{m["photo"]:02d}">Photo {m["photo"]:02d}</a>')
        blocks.append(
            f'<div class="block mat"><span class="item">{esc(m["item"])}</span><span class="qty"></span>'
            f'<span class="meta">{", ".join(detail)}</span></div>')

    company = meta.get("company", "")
    rows = [("Prepared by", meta["prepared_by"])]
    if meta["role"]:
        rows.append(("Role", ", ".join(part for part in (meta["role"], company) if part)))
    elif company:
        rows.append(("Company", company))
    rows += [("Report date", meta["date"]), ("Report", meta["report_no"])]
    cells = "".join(f"<div><span>{label}</span><b>{esc(value)}</b></div>" for label, value in rows if value)
    blocks.append('<div class="block sec-head keep-next" id="signoff"><h2>Sign-off</h2></div>')
    blocks.append(f'<div class="block sign">{cells}</div>')
    if report["signoff"].get("photo_note"):
        blocks.append(f'<p class="block sign-note">{esc(report["signoff"]["photo_note"])}</p>')
    return '<div class="flow">' + "\n".join(blocks) + "</div>"


# ---------- document ----------

def render_html(report, manifest, img_rel):
    with open(os.path.join(HERE, "templates", "report.css"), encoding="utf-8") as f:
        css = f.read()
    with open(os.path.join(HERE, "templates", "paginate.js"), encoding="utf-8") as f:
        script = f.read()
    by_n = {m["n"]: m for m in manifest}
    total = len(report["photos"])
    photos = "".join(render_photo(report, photo, by_n[photo["n"]], i, total, img_rel)
                     for i, photo in enumerate(report["photos"], 1))
    flow_page = (f'<section class="page flowpage">{standard_run(report)}<div class="page-body"></div>'
                 f'{footer(report)}</section>')
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{esc(report["meta"]["pdf_title"])}</title>
<style>
{css}
</style>
</head>
<body>
{render_cover(report, img_rel)}
{render_summary_flow(report)}
{render_index(report, manifest, img_rel)}
{photos}
{render_closing_flow(report)}
<template id="tpl-flowpage">{flow_page}</template>
<script>
{script}
</script>
</body>
</html>
'''


def too_long_message(where):
    """What to tell the owner when text will not fit: where is "cover", "summary" or "photo-07"."""
    if where == "cover":
        return "The job name or address is too long to fit on the cover. Shorten it and make the report again."
    if where.startswith("photo-"):
        return f"The text for photo {int(where[6:])} is too long to fit on a page. Shorten it and make the report again."
    return "One of the summary items is too long to fit on a page. Shorten it and make the report again."


def print_pdf(html_path, pdf_path):
    """Print the laid-out page with Chrome. Returns the number of pages.

    Raises ReportError instead of printing a page whose text is cut off.
    """
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=CHROME_ARGS)
        page = browser.new_page(viewport={"width": 528, "height": 816})
        page.emulate_media(media="print")
        page.goto("file://" + html_path)
        page.wait_for_function("document.documentElement.dataset.ready === '1'", timeout=60000)
        pages = page.evaluate("document.querySelectorAll('.page').length")
        overflow = page.evaluate("JSON.parse(document.documentElement.dataset.overflow || '[]')")
        if overflow:
            browser.close()
            raise ReportError(too_long_message(overflow[0]))
        page.pdf(path=pdf_path, width="5.5in", height="8.5in", print_background=True,
                 prefer_css_page_size=True, margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
                 outline=True, tagged=True)
        browser.close()
    return pages


def finish_pdf(raw_path, out_path, report):
    """Set document info and viewing defaults, then save one clean file.

    pikepdf edits the browser's file in place, so its tags, outline and links are kept exactly.
    The only names written are the report's own: its title and, when given, who prepared it.
    """
    meta = report["meta"]
    subject = f'{meta["report_kind"]} {meta["report_no"]}, {meta["date"]}'
    with pikepdf.open(raw_path) as pdf:
        pdf.docinfo["/Title"] = meta["pdf_title"]
        pdf.docinfo["/Subject"] = subject
        pdf.docinfo["/Creator"] = PRODUCER
        pdf.docinfo["/Producer"] = PRODUCER
        if meta["prepared_by"]:
            pdf.docinfo["/Author"] = meta["prepared_by"]
        pdf.Root.PageLayout = pikepdf.Name.OneColumn
        pdf.Root.ViewerPreferences = pikepdf.Dictionary(DisplayDocTitle=True)
        with pdf.open_metadata(set_pikepdf_as_editor=False) as xmp:
            xmp["dc:title"] = meta["pdf_title"]
            xmp["dc:description"] = subject
            xmp["xmp:CreatorTool"] = PRODUCER
            xmp["pdf:Producer"] = PRODUCER
            if meta["prepared_by"]:
                xmp["dc:creator"] = [meta["prepared_by"]]
        pdf.save(out_path)
