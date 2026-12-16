"""Checks on real builds: photos and form content in, PDF and ZIP out.

Needs Google Chrome, the Barlow fonts (tools/reports/install_fonts.sh), poppler-utils and qpdf.
Run: python3 -m pytest tools/reports/tests/test_package.py -q
"""
import json
import os
import re
import subprocess
import sys
import zipfile

import pikepdf
import pytest
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, TOOLS)

import samples  # noqa: E402
import build_report  # noqa: E402
import from_app  # noqa: E402
from from_app import ReportError  # noqa: E402
from package import build_package  # noqa: E402

DOM_JS = """
() => {
  const over = [];
  for (const el of document.querySelectorAll('.page-body, .fit, .page.cover')) {
    const dh = el.scrollHeight - el.clientHeight, dw = el.scrollWidth - el.clientWidth;
    if (dh > 1 || dw > 1) {
      const pg = el.closest('.page');
      over.push((pg.id || pg.className) + ' :: ' + el.className + ' dh=' + dh + ' dw=' + dw);
    }
  }
  return {pages: document.querySelectorAll('.page').length, overflow: over};
}
"""


def dom(work):
    """Open the page the PDF was printed from and measure it."""
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=build_report.CHROME, args=build_report.CHROME_ARGS)
        page = browser.new_page(viewport={"width": 528, "height": 816})
        page.emulate_media(media="print")
        page.goto("file://" + os.path.join(work, "report.html"))
        page.wait_for_function("document.documentElement.dataset.ready === '1'", timeout=30000)
        out = page.evaluate(DOM_JS)
        browser.close()
    return out


def text_of(pdf):
    out = subprocess.run(["pdftotext", "-enc", "UTF-8", pdf, "-"], capture_output=True, text=True, check=True).stdout
    return " ".join(out.split())


def info_of(pdf):
    out = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True).stdout
    return {key.strip(): value.strip() for key, value in (line.split(":", 1) for line in out.splitlines() if ":" in line)}


def links_of(pdf_path):
    """(web addresses the PDF links to, how many links jump inside the PDF)"""
    uris, inside = [], 0
    with pikepdf.open(pdf_path) as pdf:
        for page in pdf.pages:
            for annot in page.get("/Annots", []):
                action = annot.get("/A")
                if action is not None and action.get("/URI") is not None:
                    uris.append(str(action["/URI"]))
                elif annot.get("/Dest") is not None or (action is not None and action.get("/S") == pikepdf.Name.GoTo):
                    inside += 1
    return uris, inside


def build(data, tmp_path, business="", files=None):
    work = str(tmp_path)
    files = files or samples.make_photos(os.path.join(work, "in"), data)
    result = build_package(data, files, work, business)
    return {**result, "work": work, "files": files, "text": text_of(result["pdf"])}


@pytest.fixture(scope="module")
def sample(tmp_path_factory):
    return build(samples.content(), tmp_path_factory.mktemp("sample"))


def test_package_has_the_pdf_the_zip_and_their_names(sample):
    assert (sample["pdf_name"], sample["zip_name"]) == ("Corner Cafe - Site Report SR-007.pdf", "Corner Cafe - Photos SR-007.zip")
    names = ["01_Back-of-house_1-of-2.jpg", "02_Back-of-house_2-of-2.jpg", "03_Stall-panels_1-of-2.jpg",
             "04_Stall-panels_2-of-2.jpg", "05_Tile-left-in-the-rain.jpg"]
    assert sample["photo_names"] == dict(zip(["p1", "p2", "p3", "p4", "p5"], names))
    with zipfile.ZipFile(sample["zip"]) as bundle:
        assert bundle.testzip() is None
        assert bundle.namelist() == names
        for photo_id, name in sample["photo_names"].items():
            with open(sample["files"][photo_id], "rb") as original:
                assert bundle.read(name) == original.read(), f"{name} is not the photo that was sent"


def test_every_page_is_half_letter_and_the_count_matches_the_layout(sample):
    with pikepdf.open(sample["pdf"]) as pdf:
        boxes = {tuple(float(v) for v in page.MediaBox) for page in pdf.pages}
        count = len(pdf.pages)
    assert boxes == {(0.0, 0.0, 396.0, 612.0)}
    assert count == sample["pages"] == dom(sample["work"])["pages"]


def test_nothing_overflows_its_page(sample):
    assert dom(sample["work"])["overflow"] == []


def test_the_sample_reads_like_the_model_report(sample):
    text = sample["text"]
    for expected in ("Corner Cafe", "Suite 12 interior build-out", "SR-007", "Dec 15, 2026", "Pat Sample, Site lead",
                     "Project location", "100 Example Road, Ste 12", "34.900000, -80.900000", "At a glance", "Overview",
                     "Work completed", "Material reorganized", "Open items", "Hardware for the stall panels is missing",
                     "Callouts", "Watch", "Tile was left out in the rain.", "Photo log", "Back of house, 2 of 2",
                     "RFI-01", "Which hinge set goes on the accessible stall?", "Materials needed", "Sign-off",
                     "5 photo files travel with this report.", "File 03_Stall-panels_1-of-2.jpg"):
        assert expected in text, f"missing from the PDF: {expected}"


def test_map_links_and_photo_references_are_tappable(sample):
    uris, inside = links_of(sample["pdf"])
    assert ("https://www.google.com/maps/search/?api=1&query=100+Example+Road%2C+Ste+12%2C+Sampletown%2C+SC+29000"
            "&query_place_id=ChIJexampleplaceid") in uris
    assert "https://www.google.com/maps/search/?api=1&query=34.900000%2C-80.900000" in uris
    assert inside >= 5 + 2 + 1 + 2     # index tiles, open item photos, callout photo, RFI photos


def test_unbranded_by_default(sample, tmp_path):
    # the business name is handed over but the switch is off: it must not appear anywhere
    built = build(samples.content(), tmp_path, business=samples.BUSINESS)
    info = info_of(built["pdf"])
    raw = subprocess.run(["strings", built["pdf"]], capture_output=True, text=True, check=True).stdout
    with open(os.path.join(built["work"], "report.html"), encoding="utf-8") as page:
        markup = page.read()      # letter-spaced headings do not read back as words from the PDF, so check the page too
    everything = " ".join([built["text"], markup, json.dumps(info), raw, built["pdf_name"], built["zip_name"],
                           *built["photo_names"].values()]).lower()
    for trace in ("pretend", "handyman", "running with tools", "rwt", "supabase", "github"):
        assert trace not in everything, f"{trace!r} found in an unbranded report"
    assert (info["Creator"], info["Producer"]) == ("Site report builder", "Site report builder")
    assert (info["Title"], info["Author"]) == ("Corner Cafe Site Report SR-007", "Pat Sample")


def test_business_name_prints_when_the_switch_is_on(tmp_path):
    built = build(samples.content(show_business=True), tmp_path, business=samples.BUSINESS)
    with open(os.path.join(built["work"], "report.html"), encoding="utf-8") as page:
        markup = page.read()
    assert f'<span class="wordmark">{samples.BUSINESS}</span>' in markup
    assert '<span class="cv-kind">Site report</span>' in markup
    assert f"Site lead, {samples.BUSINESS}" in built["text"]


def test_markup_in_notes_prints_as_text(tmp_path):
    data = samples.content()
    data["job"]["name"] = "Corner <i>Cafe</i> & Co"
    data["entries"][0].update(description='<b>bold</b> & "quotes" <script>document.title="x"</script> done ✅ 👍',
                              done="5 < 6 & 7 > 2", open="<img src=x onerror=alert(1)>")
    built = build(data, tmp_path)
    packed = "".join(built["text"].split())      # line breaks can fall anywhere, so compare without spaces
    assert '<b>bold</b>&"quotes"<script>document.title="x"</script>done' in packed
    assert "5<6&7>2" in packed
    assert "<imgsrc=xonerror=alert(1)>" in packed
    assert info_of(built["pdf"])["Title"] == "Corner <i>Cafe</i> & Co Site Report SR-007"
    assert dom(built["work"])["overflow"] == []


def test_bare_report_builds_and_leaves_out_empty_parts(tmp_path):
    built = build(samples.bare_content(), tmp_path)
    text = built["text"]
    for expected in ("Corner Cafe", "Site report", "SR-001", "At a glance", "Photo log", "Sign-off",
                     "No callouts on this report.", "1 photo file travels with this report."):
        assert expected in text, f"missing from the PDF: {expected}"
    for absent in ("Project location", "Scan for map", "Overview", "Work completed", "Open items", "Prepared by", "Role",
                   "Description", "Not set", ", ,", "None None"):
        assert absent not in text, f"an empty part was printed: {absent}"
    assert "Author" not in info_of(built["pdf"])
    assert dom(built["work"])["overflow"] == []


def test_address_without_coordinates_links_by_address(tmp_path):
    data = samples.content()
    data["job"].update(lat=None, lng=None, place_id=None)
    built = build(data, tmp_path)
    assert "Project location" in built["text"] and "Sampletown, SC 29000" in built["text"]
    assert not re.search(r"\d+\.\d{6}, -?\d+\.\d{6}", built["text"])
    uris, _ = links_of(built["pdf"])
    assert set(uris) == {"https://www.google.com/maps/search/?api=1&query=100+Example+Road%2C+Ste+12%2C+Sampletown%2C+SC+29000"}


def test_long_notes_keep_every_word(tmp_path):
    words = [f"n{i:03d}" for i in range(150)]
    data = samples.content()
    data["entries"][0].update(description=" ".join(words), materials="\n".join(f"part{i:02d} bracket" for i in range(12)),
                              open="\n".join(f"open{i:02d} item still to do on site" for i in range(12)))
    data["overview"] = " ".join(f"v{i:03d}" for i in range(150))
    built = build(data, tmp_path)
    missing = [w for w in words + [f"part{i:02d}" for i in range(12)] + [f"open{i:02d}" for i in range(12)]
               + [f"v{i:03d}" for i in range(150)] if w not in built["text"]]
    assert missing == []
    assert dom(built["work"])["overflow"] == []


def test_odd_photos_build(tmp_path):
    shapes = {"big": (6000, 4000, ".jpg", False), "png": (1200, 900, ".png", False),
              "wide": (4000, 400, ".jpg", False), "gray": (1500, 2000, ".jpg", True)}
    data = samples.bare_content()
    data["entries"] = [{"id": f"e-{name}", "photos": [{"id": name}], "note": f"{name} photo"} for name in shapes]
    files = {}
    for name, (width, height, ending, gray) in shapes.items():
        files[name] = str(tmp_path / (name + ending))
        samples.draw_photo(files[name], width, height, name, gray=gray)
    built = build(data, tmp_path, files=files)
    assert dom(built["work"])["overflow"] == []
    with zipfile.ZipFile(built["zip"]) as bundle:
        assert len(bundle.namelist()) == 4
        for name in bundle.namelist():
            assert bundle.read(name)[:2] == b"\xff\xd8", f"{name} is not a JPEG"


def test_forty_photos_index_runs_to_two_pages(tmp_path):
    data = samples.bare_content()
    data["entries"] = [{"id": f"e{e}", "title": f"Area {e}", "note": "progress photo",
                        "photos": [{"id": f"p{e}-{i}", "w": 800, "h": 600} for i in range(5)]} for e in range(8)]
    built = build(data, tmp_path)
    assert "Photo log, continued" in built["text"]
    assert "Area 7, 5 of 5" in built["text"]
    assert built["pages"] >= 40 + 4
    assert dom(built["work"])["overflow"] == []


def test_a_photo_that_did_not_arrive_is_named_for_the_owner(tmp_path):
    data = samples.content()
    files = samples.make_photos(str(tmp_path / "in"), data)
    missing = {k: v for k, v in files.items() if k != "p3"}
    with pytest.raises(ReportError, match=r"^Photo 3 did not upload\. Remove it and add it again\.$"):
        build_package(data, missing, str(tmp_path))
    with open(files["p1"], "w", encoding="utf-8") as broken:
        broken.write("not a picture")
    with pytest.raises(ReportError, match=r"^Photo 1 could not be read\. Remove it and add it again\.$"):
        build_package(data, files, str(tmp_path))


def test_fonts_are_embedded_and_nothing_falls_back(sample):
    out = subprocess.run(["pdffonts", sample["pdf"]], capture_output=True, text=True, check=True).stdout
    rows = out.splitlines()[2:]
    assert rows, "no fonts listed"
    stray = [row for row in rows if "Barlow" not in row.split()[0]]
    assert stray == [], "text fell back to another font; run tools/reports/install_fonts.sh"
    assert all(" yes " in row for row in rows)


def test_pdf_passes_a_structural_check(sample):
    check = subprocess.run(["qpdf", "--check", sample["pdf"]], capture_output=True, text=True)
    assert check.returncode == 0, check.stdout + check.stderr


def test_command_line_builds_from_a_folder(tmp_path):
    data = samples.content()
    samples.make_photos(str(tmp_path / "photos"), data)
    (tmp_path / "content.json").write_text(json.dumps(data), encoding="utf-8")
    run = subprocess.run([sys.executable, os.path.join(TOOLS, "package.py"), str(tmp_path / "content.json"),
                          str(tmp_path / "photos"), str(tmp_path / "out")], capture_output=True, text=True)
    assert run.returncode == 0, run.stdout + run.stderr
    assert sorted(os.listdir(tmp_path / "out")) == ["Corner Cafe - Photos SR-007.zip", "Corner Cafe - Site Report SR-007.pdf"]
    assert run.stdout.strip().startswith("pages=")


MIXED = ("Framing at the east wall is complete and the inspector signed off on the rough in this morning before lunch. ")
SHOUTED = MIXED.upper()


def at_the_limits(sentence):
    """Every box in the form filled to its limit with the given sentence repeated."""
    def fill(key):
        return (sentence * 20)[:from_app.LIMITS[key]].strip()

    data = samples.content()
    data["job"].update(name=fill("job_name"), subtitle=fill("subtitle"), address=fill("address"), town=fill("town"))
    data.update(report_no=fill("report_no"), prepared_by=fill("prepared_by"), role=fill("role"), overview=fill("overview"))
    for entry in data["entries"]:
        entry.update(title=fill("title"), note=fill("note"), description=fill("description"), done=fill("done"),
                     open=fill("open"), materials=fill("materials"), rfi=fill("rfi"), callout=True)
    return data


@pytest.mark.parametrize("sentence", [MIXED, SHOUTED], ids=["mixed case", "all capitals"])
def test_every_box_filled_to_its_limit_still_fits(tmp_path, sentence):
    built = build(at_the_limits(sentence), tmp_path)
    assert dom(built["work"])["overflow"] == []
    assert "".join(sentence.split())[:60] in "".join(built["text"].split())


def test_materials_one_per_line_to_the_limit_still_fit(tmp_path):
    data = samples.content()
    data["entries"][0]["materials"] = "\n".join(["2x4 stud"] * 80)[:from_app.LIMITS["materials"]]
    built = build(data, tmp_path)
    assert dom(built["work"])["overflow"] == []


def test_text_that_cannot_fit_stops_the_build_and_says_where(tmp_path, monkeypatch):
    # the form's limits keep this from happening; with them lifted, the builder must refuse rather than clip
    monkeypatch.setitem(from_app.LIMITS, "description", 100000)
    monkeypatch.setitem(from_app.LIMITS, "job_name", 100000)
    data = samples.content()
    data["entries"][1]["description"] = MIXED * 80
    with pytest.raises(ReportError, match=r"^The text for photo 3 is too long to fit on a page\. Shorten it and make the report again\.$"):
        build(data, tmp_path / "photo")
    data = samples.content()
    data["job"]["name"] = "Corner Cafe " * 40
    with pytest.raises(ReportError, match=r"^The job name or address is too long to fit on the cover\."):
        build(data, tmp_path / "cover")
