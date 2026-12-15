"""Made-up report content and generated photos for the builder's tests. Nothing in here is real."""
import copy
import os

import cv2
import numpy as np

BUSINESS = "Pretend Handyman Co"

_CONTENT = {
    "v": 1,
    "job": {"name": "Corner Cafe", "subtitle": "Suite 12 interior build-out", "address": "100 Example Road, Ste 12",
            "town": "Sampletown", "state": "SC", "zip": "29000", "lat": 34.9, "lng": -80.9,
            "place_id": "ChIJexampleplaceid"},
    "report_no": "SR-007", "date": "2026-12-15", "prepared_by": "Pat Sample", "role": "Site lead",
    "show_business": False, "overview": "Back of house was cleaned up. Two items are still open.", "cover": None,
    "entries": [
        {"id": "e1", "photos": [{"id": "p1", "w": 1500, "h": 2000}, {"id": "p2", "w": 2000, "h": 1500}],
         "note": "cleaned up boh reorganized material", "materials": "", "rfi": "", "callout": False,
         "title": "Back of house", "description": "Back of house cleaned up and material reorganized.",
         "done": "Cleaned up\nMaterial reorganized", "open": ""},
        {"id": "e2", "photos": [{"id": "p3", "w": 1500, "h": 2000}, {"id": "p4", "w": 1500, "h": 2000}],
         "note": "organized the stall panels missing the hardware", "materials": "Hardware for the stall panels",
         "rfi": "Which hinge set goes on the accessible stall?", "callout": False,
         "title": "Stall panels", "description": "Stall panels organized. Hardware is missing.",
         "done": "Organized", "open": "Hardware for the stall panels is missing"},
        {"id": "e3", "photos": [{"id": "p5", "w": 2000, "h": 1500}],
         "note": "callout tile left in rain", "materials": "", "rfi": "", "callout": True,
         "title": "Tile left in the rain", "description": "Tile was left out in the rain.", "done": "", "open": ""},
    ],
}


def content(**changes):
    """A fresh copy of the sample report; keyword arguments replace top-level keys."""
    data = copy.deepcopy(_CONTENT)
    data.update(changes)
    return data


def bare_content():
    """The least a report can hold: a job name and one photo with nothing written about it."""
    return {"v": 1, "job": {"name": "Corner Cafe"},
            "entries": [{"id": "e1", "photos": [{"id": "p1", "w": 2000, "h": 1500}]}]}


def draw_photo(path, width, height, label, gray=False):
    """Write a generated picture. The file type follows the path's ending."""
    small = np.zeros((40, 40, 3), np.uint8)
    small[..., 0] = np.linspace(60, 200, 40)[None, :]
    small[..., 1] = np.linspace(80, 180, 40)[:, None]
    small[..., 2] = 110
    img = cv2.resize(small, (width, height), interpolation=cv2.INTER_LINEAR)
    scale = max(1.0, min(width, height) / 300)
    cv2.putText(img, label, (max(4, width // 12), max(20, height // 2)), cv2.FONT_HERSHEY_SIMPLEX, scale,
                (255, 255, 255), max(2, int(scale * 2)), cv2.LINE_AA)
    if gray:
        img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if path.lower().endswith((".jpg", ".jpeg")):
        cv2.imwrite(path, img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    else:
        cv2.imwrite(path, img)


def make_photos(directory, data):
    """Draw one JPEG per photo in the content, sized as the content says. Returns {photo id: path}."""
    os.makedirs(directory, exist_ok=True)
    files = {}
    for entry in data.get("entries", []):
        for photo in entry.get("photos", []):
            path = os.path.join(directory, photo["id"] + ".jpg")
            draw_photo(path, photo.get("w", 2000), photo.get("h", 1500), photo["id"])
            files[photo["id"]] = path
    return files
