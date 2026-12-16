"""Photos and the form's content in; report.pdf and photos.zip out.

    python3 tools/reports/package.py <content.json> <photos folder> <out folder>

The photos folder holds one file per photo, named <photo id>.jpg. The out folder gets the PDF and
the ZIP under the names the owner will see. Needs Google Chrome and the fonts (install_fonts.sh).
"""
import json
import os
import sys
import tempfile
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cv2  # noqa: E402

import build_report  # noqa: E402
from from_app import ReportError, output_names, report_from_content  # noqa: E402
from reportlib import validate_data  # noqa: E402

PDF_LONG_EDGE = 1300
THUMB_LONG_EDGE = 420


def _resized(img, long_edge):
    height, width = img.shape[:2]
    scale = long_edge / max(height, width)
    if scale >= 1:
        return img
    return cv2.resize(img, (max(1, round(width * scale)), max(1, round(height * scale))), interpolation=cv2.INTER_AREA)


def _write_jpeg(path, img, quality):
    cv2.imwrite(path, img, [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_OPTIMIZE, 1])


def _is_jpeg(path):
    with open(path, "rb") as f:
        return f.read(2) == b"\xff\xd8"


def build_package(content, photo_files, work_dir, business_name=""):
    """Build the report.

    content         the form's content (see from_app)
    photo_files     {photo id: path of the uploaded picture}
    work_dir        an empty folder to work in; the results land in work_dir/out
    business_name   printed only when the report's "show my business name" switch is on

    Returns {"pdf", "zip", "pdf_name", "zip_name", "pages", "photo_names"}.
    Raises ReportError for anything the owner can fix.
    """
    report, photos = report_from_content(content, business_name)
    names = output_names(content)
    img_dir = os.path.join(work_dir, "img")
    out_dir = os.path.join(work_dir, "out")
    os.makedirs(img_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    manifest = []
    for photo in photos:
        n, src = photo["n"], photo_files.get(photo["id"])
        if not src or not os.path.isfile(src):
            raise ReportError(f"Photo {n} did not upload. Remove it and add it again.")
        img = cv2.imread(src, cv2.IMREAD_COLOR)
        if img is None:
            raise ReportError(f"Photo {n} could not be read. Remove it and add it again.")
        height, width = img.shape[:2]
        pdf_img, thumb = f"{n:02d}.jpg", f"{n:02d}_t.jpg"
        _write_jpeg(os.path.join(img_dir, pdf_img), _resized(img, PDF_LONG_EDGE), 82)
        _write_jpeg(os.path.join(img_dir, thumb), _resized(img, THUMB_LONG_EDGE), 78)
        if not _is_jpeg(src):     # the phone always sends JPEG; anything else is turned into one for the ZIP
            converted = os.path.join(img_dir, f"{n:02d}_full.jpg")
            _write_jpeg(converted, img, 92)
            src = converted
        manifest.append({"n": n, "src": src, "file": photo["file"], "pdf_img": pdf_img, "thumb": thumb,
                         "w": width, "h": height, "orientation": "portrait" if height > width else "landscape"})
    validate_data(report, manifest)

    cover = next(m for m in manifest if m["n"] == report["meta"]["cover_photo"])
    cover_size = build_report.COVER_PX if report["location"] else build_report.COVER_TALL_PX
    build_report.make_cover(cover["src"], report["meta"]["cover_crop"], os.path.join(img_dir, "cover.jpg"), cover_size)

    html_path = os.path.join(os.path.abspath(work_dir), "report.html")
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(build_report.render_html(report, manifest, "img"))

    pdf_path = os.path.join(out_dir, "report.pdf")
    fd, raw = tempfile.mkstemp(suffix=".pdf", dir=work_dir)
    os.close(fd)
    try:
        pages = build_report.print_pdf(html_path, raw)
        build_report.finish_pdf(raw, pdf_path, report)
    finally:
        os.remove(raw)

    zip_path = os.path.join(out_dir, "photos.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_STORED) as bundle:     # JPEGs do not shrink; store them as they are
        for entry in manifest:
            bundle.write(entry["src"], entry["file"])

    return {"pdf": pdf_path, "zip": zip_path, "pdf_name": names["pdf"], "zip_name": names["zip"], "pages": pages,
            "photo_names": {photo["id"]: photo["file"] for photo in photos}}


def main(content_path, photos_dir, out_dir):
    with open(content_path, encoding="utf-8") as f:
        content = json.load(f)
    files = {os.path.splitext(name)[0]: os.path.join(photos_dir, name) for name in sorted(os.listdir(photos_dir))}
    with tempfile.TemporaryDirectory() as work:
        result = build_package(content, files, work)
        os.makedirs(out_dir, exist_ok=True)
        os.replace(result["pdf"], os.path.join(out_dir, result["pdf_name"]))
        os.replace(result["zip"], os.path.join(out_dir, result["zip_name"]))
    print(f"pages={result['pages']}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
