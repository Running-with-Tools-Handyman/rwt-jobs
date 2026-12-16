"""Shared report rules: escaping, map links, checks on the data, empty-state wording."""
import html
from urllib.parse import quote, quote_plus

SEVERITIES = ("critical", "serious", "warning", "info")
RFI_STATUSES = ("draft", "open", "answered", "closed")
SEVERITY_LABEL = {"critical": "Critical", "serious": "Serious", "warning": "Watch", "info": "Note"}
RFI_LABEL = {"draft": "Draft", "open": "Open", "answered": "Answered", "closed": "Closed"}
EMPTY = {
    "rfis": "No RFIs on this report.",
    "materials": "No materials listed on this report.",
    "callouts": "No callouts on this report.",
}
MAPS_SEARCH = "https://www.google.com/maps/search/?api=1"


def esc(text):
    """Escape text for HTML body or attribute use, leaving the visible characters literal."""
    return html.escape(str(text), quote=True)


def maps_url(location):
    """Tap-to-open link: the address, plus the place id when the address was picked from Google's list."""
    url = f"{MAPS_SEARCH}&query={quote_plus(location['query'])}"
    if location.get("place_id"):
        url += f"&query_place_id={quote(location['place_id'], safe='')}"
    return url


def maps_url_short(location):
    """Link for the QR code: coordinates when known (short, so the code stays coarse), else the address."""
    if "lat" in location and "lng" in location:
        return f"{MAPS_SEARCH}&query={location['lat']:.6f}%2C{location['lng']:.6f}"
    return f"{MAPS_SEARCH}&query={quote_plus(location['query'])}"


def validate_data(report, manifest):
    """Raise ValueError naming the first problem; return None when the data is usable."""
    known = [m["n"] for m in manifest]
    numbers = [p["n"] for p in report.get("photos", [])]
    if sorted(numbers) != sorted(known) or len(set(numbers)) != len(numbers):
        raise ValueError(f"photos: numbers {numbers} do not match the prepared photos {known}")
    known = set(known)

    for i, callout in enumerate(report.get("callouts", [])):
        if callout.get("severity") not in SEVERITIES:
            raise ValueError(f"callouts[{i}]: severity {callout.get('severity')!r} is not one of {SEVERITIES}")
        for n in callout.get("photos", []):
            if n not in known:
                raise ValueError(f"callouts[{i}] points at photo {n}, which is not in the report")

    ids = [r.get("id") for r in report.get("rfis", [])]
    if len(set(ids)) != len(ids):
        raise ValueError(f"rfis: ids are not unique: {ids}")
    for i, rfi in enumerate(report.get("rfis", [])):
        if rfi.get("status") not in RFI_STATUSES:
            raise ValueError(f"rfis[{i}]: status {rfi.get('status')!r} is not one of {RFI_STATUSES}")
        for n in rfi.get("photos", []):
            if n not in known:
                raise ValueError(f"rfis[{i}] points at photo {n}, which is not in the report")

    for i, item in enumerate(report.get("open_items", [])):
        for n in item.get("photos", []):
            if n not in known:
                raise ValueError(f"open_items[{i}] points at photo {n}, which is not in the report")
