"""The workflow's runner against the function's real logic, with nothing stubbed between them.

tools/reports/run_queue.py (Python) and supabase/functions/reports/core.js (JavaScript) are written and
tested apart; this is where a field one of them names differently from the other would show up.
Needs Node. Run: python3 -m pytest tools/reports/tests/test_runner_and_function.py -q
"""
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import samples  # noqa: E402
import run_queue  # noqa: E402

RUNNER_TOKEN = "runner-request-token"
REPORT = "11111111-2222-4333-8444-555555555555"

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node to run the function's logic")


class Function:
    def __init__(self):
        self.process = subprocess.Popen(["node", os.path.join(HERE, "fake_function.mjs")], stdout=subprocess.PIPE, text=True)
        self.base = f"http://127.0.0.1:{int(self.process.stdout.readline())}"
        self.fn = self.base + "/fn"

    def token(self, coming_from=""):
        """A function that fetches the job's identity token, as the workflow does. coming_from: "", "branch" or "repository"."""
        service = self.base + "/oidc?api-version=2.0" + (f"&as={coming_from}" if coming_from else "")
        return lambda: run_queue.builder_token(self.fn, service, RUNNER_TOKEN)

    def call(self, path, body=None, method=None, headers=None, raw=False):
        data = body if isinstance(body, (bytes, type(None))) else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method or ("POST" if data is not None else "GET"),
                                         headers={"content-type": "application/json", **(headers or {})})
        with urllib.request.urlopen(request, timeout=30) as answer:
            got = answer.read()
        return got if raw else json.loads(got or b"null")

    def add_report(self, data, tmp_path, skip=()):
        self.call("/admin/row", {"id": REPORT, "content": data})
        for photo_id, path in samples.make_photos(str(tmp_path / "in"), data).items():
            if photo_id not in skip:
                with open(path, "rb") as f:
                    self.call(f"/file/{REPORT}/{photo_id}.jpg", f.read(), method="PUT")

    def owner(self, body):
        return self.call("/fn", body, headers={"Authorization": "Bearer owner"})

    def row(self):
        return self.call(f"/admin/row?id={REPORT}")


@pytest.fixture
def function():
    f = Function()
    yield f
    f.process.terminate()


def test_a_report_goes_from_make_report_to_ready(function, tmp_path):
    function.add_report(samples.content(), tmp_path)
    assert function.owner({"action": "build", "id": REPORT}) == {"ok": True}
    assert function.row()["status"] == "queued"

    lines = []
    assert run_queue.run(function.fn, function.token(), log=lines.append) == 0
    assert lines == ["report built", "done: 1 built, 0 failed"]

    row = function.row()
    out = row["output"]
    assert (row["status"], row["build_error"]) == ("ready", None)
    assert (out["pdf_name"], out["zip_name"], out["pages"]) == (
        "Corner Cafe - Site Report SR-007.pdf", "Corner Cafe - Photos SR-007.zip", 10)
    assert out["photo_names"]["p5"] == "05_Tile-left-in-the-rain.jpg"
    assert out["content_at"] == row["build_requested_at"]
    assert function.call("/file/" + out["pdf_path"], raw=True)[:4] == b"%PDF"
    assert function.call("/file/" + out["zip_path"], raw=True)[:2] == b"PK"

    # making it again replaces the files of the build before
    function.owner({"action": "build", "id": REPORT})
    assert run_queue.run(function.fn, function.token(), log=lines.append) == 0
    again = function.row()["output"]
    assert again["pdf_path"] != out["pdf_path"]
    stored = function.call("/admin/files")
    assert out["pdf_path"] not in stored and out["zip_path"] not in stored
    assert again["pdf_path"] in stored and again["zip_path"] in stored


def test_a_photo_that_never_arrived_is_named_on_the_report(function, tmp_path):
    function.add_report(samples.content(), tmp_path, skip=("p3",))
    function.owner({"action": "build", "id": REPORT})
    assert run_queue.run(function.fn, function.token(), log=lambda line: None) == 1
    row = function.row()
    assert (row["status"], row["build_error"]) == ("error", "Photo 3 did not upload. Remove it and add it again.")


def test_the_business_name_reaches_the_pdf_only_when_switched_on(function, tmp_path):
    function.add_report(samples.content(show_business=True), tmp_path)
    function.owner({"action": "build", "id": REPORT})
    assert run_queue.run(function.fn, function.token(), log=lambda line: None) == 0
    pdf = tmp_path / "branded.pdf"
    pdf.write_bytes(function.call("/file/" + function.row()["output"]["pdf_path"], raw=True))
    text = subprocess.run(["pdftotext", str(pdf), "-"], capture_output=True, text=True, check=True).stdout
    assert "Site lead, Pretend Handyman Co" in " ".join(text.split())


@pytest.mark.parametrize("coming_from", ["branch", "repository"])
def test_a_run_from_anywhere_but_the_main_workflow_gets_nothing(function, tmp_path, coming_from):
    # A genuine GitHub token, properly signed, but for another branch or another repository.
    function.add_report(samples.content(), tmp_path)
    function.owner({"action": "build", "id": REPORT})
    with pytest.raises(urllib.error.HTTPError) as refused:
        run_queue.run(function.fn, function.token(coming_from), log=lambda line: None)
    assert refused.value.code == 401
    assert function.row()["status"] == "queued"
