"""Turn the Reports form's content into the data the report builder prints.

The form keeps one JSON document per report; its shape is written down in
docs/superpowers/plans/2026-12-15-reports-tab.md. Nothing here reads files or the network.
"""
import datetime
import re

MAX_PHOTOS = 40
PHOTO_ID = re.compile(r"[A-Za-z0-9_-]{1,40}")


# How many characters each box may hold. The form sets the same limits (src/report_content.js) and the AI's
# wording is cut to them (supabase/functions/reports/core.js), so text only goes over when something skipped
# the form. The numbers are sized so that a box filled to its limit still fits on a page.
LIMITS = {
    "job_name": 60, "subtitle": 80, "address": 60, "town": 30, "state": 20, "zip": 10,
    "report_no": 12, "date": 20, "prepared_by": 32, "role": 32, "overview": 800,
    "title": 60, "note": 800, "description": 800, "done": 400, "open": 400, "materials": 400, "rfi": 400,
}
_LABEL = {
    "job_name": "The job name", "subtitle": "The line under the job name", "address": "The street address",
    "town": "The city", "state": "The state", "zip": "The ZIP code", "report_no": "The report number",
    "date": "The date", "prepared_by": "The prepared-by name", "role": "The role", "overview": "The overview",
    "title": "A title", "note": "A note", "description": "A description", "done": "A got-done box",
    "open": "A still-open box", "materials": "A materials box", "rfi": "An RFI question",
}


class ReportError(ValueError):
    """A problem the owner can fix in the form. The message is written for them and is safe to show."""


def _text(value):
    return "" if value is None else str(value).strip()


def _limited(value, key):
    text = _text(value)
    if len(text) > LIMITS[key]:
        raise ReportError(f"{_LABEL[key]} is too long (over {LIMITS[key]} characters). "
                          "Shorten it and make the report again.")
    return text


def _lines(value, key):
    return [line.strip() for line in _limited(value, key).splitlines() if line.strip()]


def _slug(title):
    """Words joined with dashes for a file name: 'Back of house' -> 'Back-of-house'."""
    slug = "-".join(re.findall(r"[^\W_]+", title))[:40].strip("-")
    return slug or "Photo"


def _file_safe(text, limit=80):
    """Letters, digits, spaces and . _ - only, so the name survives any phone, mail app or drive."""
    kept = "".join(ch for ch in text if ch.isalnum() or ch in " ._-")
    return " ".join(kept.split())[:limit].strip(" ._-")


def _date(value):
    """2026-12-15 -> Dec 15, 2026. Anything else typed is kept; nothing typed means today."""
    value = _limited(value, "date")
    if value:
        try:
            day = datetime.date.fromisoformat(value)
        except ValueError:
            return value
    else:
        day = datetime.date.today()
    return f"{day:%b} {day.day}, {day.year}"


def _location(job):
    street, town, state, zip_code = (_limited(job.get(key), key) for key in ("address", "town", "state", "zip"))
    if not street and not town:
        return None
    second = ", ".join(part for part in (town, " ".join(part for part in (state, zip_code) if part)) if part)
    lines = [line for line in (street, second) if line]
    location = {"address": lines, "query": ", ".join(lines)}
    lat, lng = job.get("lat"), job.get("lng")
    if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (lat, lng)):
        location["lat"], location["lng"] = float(lat), float(lng)
    if _text(job.get("place_id")):
        location["place_id"] = _text(job.get("place_id"))
    return location


def output_names(content):
    """File names for the PDF and the ZIP, e.g. 'Corner Cafe - Site Report SR-007.pdf'."""
    content = content if isinstance(content, dict) else {}
    name = _file_safe(_text((content.get("job") or {}).get("name"))) or "Report"
    number = _file_safe(_text(content.get("report_no")), 20) or "SR-001"
    return {"pdf": f"{name} - Site Report {number}.pdf", "zip": f"{name} - Photos {number}.zip"}


def report_from_content(content, business_name=""):
    """Return (report, photos).

    report  the data build_report prints
    photos  every photo in report order: {"n": 1, "id": "p1", "file": "01_Back-of-house_1-of-2.jpg", "title": ...}
    """
    content = content if isinstance(content, dict) else {}
    job = content.get("job") if isinstance(content.get("job"), dict) else {}
    name = _limited(job.get("name"), "job_name")
    if not name:
        raise ReportError("Add a job name before making the report.")
    entries = [entry for entry in (content.get("entries") or []) if isinstance(entry, dict)]
    total = sum(len(entry.get("photos") or []) for entry in entries)
    if total == 0:
        raise ReportError("Add at least one photo before making the report.")
    if total > MAX_PHOTOS:
        raise ReportError(f"A report can hold up to {MAX_PHOTOS} photos. This one has {total}.")

    date = _date(content.get("date"))
    report_no = _limited(content.get("report_no"), "report_no") or "SR-001"
    photos, pages, progress, groups = [], [], [], {}
    open_items, callouts, rfis, loose_materials = [], [], [], []
    seen = set()
    for entry in entries:
        title = _limited(entry.get("title"), "title")
        description = _limited(entry.get("description"), "description") or _limited(entry.get("note"), "note")
        materials = _lines(entry.get("materials"), "materials")
        entry_photos = entry.get("photos") or []
        numbers = []
        for i, photo in enumerate(entry_photos, 1):
            photo_id = _text(photo.get("id")) if isinstance(photo, dict) else ""
            if not PHOTO_ID.fullmatch(photo_id) or photo_id in seen:
                raise ReportError("A photo in this report has a name the builder cannot use.")
            seen.add(photo_id)
            n = len(photos) + 1
            numbers.append(n)
            count = f"{i} of {len(entry_photos)}" if len(entry_photos) > 1 else ""
            photo_title = ", ".join(part for part in (title or "Site photo", count) if part)
            file_name = "_".join(part for part in (f"{n:02d}", _slug(title), count.replace(" ", "-")) if part) + ".jpg"
            photos.append({"n": n, "id": photo_id, "file": file_name, "title": photo_title})
            pages.append({"n": n, "title": photo_title, "area": "", "date": date, "description": description,
                          "materials": materials if i == 1 else []})
        if not entry_photos:
            loose_materials += [{"item": item, **({"area": title} if title else {})} for item in materials]

        done = _lines(entry.get("done"), "done")
        if done:
            if title not in groups:
                groups[title] = {"area": title, "items": []}
                progress.append(groups[title])
            groups[title]["items"] += done
        still_open = _lines(entry.get("open"), "open")
        open_items += [{"text": line, "photos": numbers} for line in still_open]
        if entry.get("callout"):
            callouts.append({"title": title or "Callout", "severity": "warning",
                             "body": description or " ".join(still_open), "photos": numbers})
        question = " ".join(_lines(entry.get("rfi"), "rfi"))
        if question:
            rfis.append({"id": f"RFI-{len(rfis) + 1:02d}", "status": "open", "subject": title or "RFI",
                         "question": question, "photos": numbers})

    cover_id = _text(content.get("cover"))
    meta = {
        "project": name, "subtitle": _limited(job.get("subtitle"), "subtitle"), "report_kind": "Site report",
        "report_no": report_no, "date": date,
        "prepared_by": _limited(content.get("prepared_by"), "prepared_by"), "role": _limited(content.get("role"), "role"),
        "cover_photo": next((p["n"] for p in photos if p["id"] == cover_id), 1), "cover_crop": [0, 0, 1, 1],
        "pdf_title": f"{name} Site Report {report_no}",
    }
    if content.get("show_business") and _text(business_name):
        meta["company"] = _text(business_name)
    if len(photos) == 1:
        photo_note = "1 photo file travels with this report. Its file name starts with its photo number."
    else:
        photo_note = f"{len(photos)} photo files travel with this report. Each file name starts with its photo number."
    report = {
        "draft": False, "meta": meta, "location": _location(job), "overview": _limited(content.get("overview"), "overview"),
        "progress": progress, "open_items": open_items, "callouts": callouts,
        "photos": pages, "rfis": rfis, "materials": loose_materials,
        "signoff": {"photo_note": photo_note},
    }
    return report, photos
