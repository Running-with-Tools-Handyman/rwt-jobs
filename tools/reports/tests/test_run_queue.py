"""The workflow's entry point, against a local stand-in for the function and the storage links.

Run: python3 -m pytest tools/reports/tests/test_run_queue.py -q
"""
import http.server
import io
import json
import os
import subprocess
import sys
import threading
import zipfile

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, TOOLS)

import samples  # noqa: E402
import run_queue  # noqa: E402

KEY = "test-builder-key"
TOKEN = "SECRETTOKEN"
REPORT_ID = "11111111-2222-4333-8444-555555555555"
BUILD_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"


class Stub:
    """Plays the reports function (builder_next, builder_done) and the signed storage links."""

    def __init__(self, tmp_path):
        self.tmp_path = tmp_path
        self.queue, self.done, self.uploads, self.photos = [], [], {}, {}
        self.fail_photos = False
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _send(self, status, body=b"", kind="application/json"):
                self.send_response(status)
                self.send_header("content-type", kind)
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
                if self.headers.get("x-builder-key") != KEY:
                    return self._send(401, b'{"error": "no"}')
                if body["action"] == "builder_next":
                    return self._send(200, json.dumps({"report": outer.queue.pop(0) if outer.queue else None}).encode())
                if body["action"] == "builder_done":
                    outer.done.append({k: v for k, v in body.items() if k != "action"})
                    return self._send(200, b'{"ok": true}')
                return self._send(400, b'{"error": "unknown"}')

            def do_GET(self):
                name = self.path.split("?")[0].rsplit("/", 1)[-1]
                if outer.fail_photos or TOKEN not in self.path or name not in outer.photos:
                    return self._send(500, b"nope", "text/plain")
                return self._send(200, outer.photos[name], "image/jpeg")

            def do_PUT(self):
                kind = self.path.split("?")[0].rsplit("/", 1)[-1]
                outer.uploads[kind] = (self.headers.get("content-type"), self.rfile.read(int(self.headers["content-length"])))
                return self._send(200, b"{}")

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        self.fn = self.base + "/functions/v1/reports"

    def add(self, data, report_id=REPORT_ID):
        files = samples.make_photos(str(self.tmp_path / ("in-" + report_id[:4])), data) if data.get("entries") else {}
        for photo_id, path in files.items():
            with open(path, "rb") as f:
                self.photos[photo_id] = f.read()
        self.queue.append({
            "id": report_id, "build_id": BUILD_ID, "content": data, "business_name": "",
            "photos": [{"id": photo_id, "url": f"{self.base}/photo/{photo_id}?token={TOKEN}"} for photo_id in files],
            "upload": {"pdf": f"{self.base}/upload/pdf?token={TOKEN}", "zip": f"{self.base}/upload/zip?token={TOKEN}"}})


@pytest.fixture
def stub(tmp_path):
    s = Stub(tmp_path)
    yield s
    s.server.shutdown()


def run(stub):
    lines = []
    failed = run_queue.run(stub.fn, KEY, log=lines.append)
    return failed, lines


def test_builds_and_uploads_the_queued_report(stub):
    stub.add(samples.content())
    failed, lines = run(stub)
    assert (failed, lines) == (0, ["report built", "done: 1 built, 0 failed"])
    kind, pdf = stub.uploads["pdf"]
    assert (kind, pdf[:4]) == ("application/pdf", b"%PDF")
    kind, bundle = stub.uploads["zip"]
    assert kind == "application/zip"
    assert len(zipfile.ZipFile(io.BytesIO(bundle)).namelist()) == 5
    assert stub.done == [{
        "id": REPORT_ID, "build_id": BUILD_ID, "ok": True, "pages": 10,
        "pdf_name": "Corner Cafe - Site Report SR-007.pdf", "zip_name": "Corner Cafe - Photos SR-007.zip",
        "photo_names": {"p1": "01_Back-of-house_1-of-2.jpg", "p2": "02_Back-of-house_2-of-2.jpg",
                        "p3": "03_Stall-panels_1-of-2.jpg", "p4": "04_Stall-panels_2-of-2.jpg",
                        "p5": "05_Tile-left-in-the-rain.jpg"}}]


def test_empty_queue_does_nothing(stub):
    assert run(stub) == (0, ["done: 0 built, 0 failed"])
    assert stub.done == [] and stub.uploads == {}


def test_failure_is_reported_and_log_stays_clean(stub, capfd):
    stub.add(samples.content())
    stub.fail_photos = True
    failed = run_queue.run(stub.fn, KEY)
    printed = "".join(capfd.readouterr())
    assert failed == 1
    assert stub.done == [{"id": REPORT_ID, "build_id": BUILD_ID, "ok": False, "error": "HTTPError"}]
    assert printed.splitlines() == ["report failed", "done: 0 built, 1 failed"]
    for private in ("http", "127.0.0.1", TOKEN, REPORT_ID, BUILD_ID, "Corner", "tile", "Traceback"):
        assert private not in printed


def test_a_problem_the_owner_can_fix_sends_its_message(stub):
    data = samples.content()
    data["job"]["name"] = ""
    stub.add(data)
    failed, lines = run(stub)
    assert failed == 1
    assert stub.done[0]["error"] == "Add a job name before making the report."


def test_one_bad_report_does_not_stop_the_next(stub):
    bad = samples.content()
    bad["entries"] = []
    stub.add(bad, "99999999-2222-4333-8444-555555555555")
    stub.add(samples.content())
    failed, lines = run(stub)
    assert (failed, lines) == (1, ["report failed", "report built", "done: 1 built, 1 failed"])
    assert [d["ok"] for d in stub.done] == [False, True]
    assert stub.done[0]["error"] == "Add at least one photo before making the report."


def test_a_run_stops_after_its_limit(stub, monkeypatch):
    monkeypatch.setattr(run_queue, "MAX_REPORTS", 2)
    for i in range(3):
        bad = samples.content()
        bad["entries"] = []
        stub.add(bad, f"{i}0000000-2222-4333-8444-555555555555")
    failed, lines = run(stub)
    assert len(stub.done) == 2 and len(stub.queue) == 1


def command(env):
    clean = {k: v for k, v in os.environ.items() if not k.startswith("REPORTS_")}
    return subprocess.run([sys.executable, os.path.join(TOOLS, "run_queue.py")], capture_output=True, text=True, env={**clean, **env})


def test_missing_settings_exit_1_without_printing_values():
    out = command({"REPORTS_BUILDER_KEY": "sekret-value"})
    assert out.returncode == 1
    assert out.stdout.strip() == "report builder is not set up: REPORTS_FN_URL or REPORTS_BUILDER_KEY is missing"
    assert "sekret-value" not in out.stdout + out.stderr


def test_unreachable_queue_exits_1_and_prints_no_address():
    out = command({"REPORTS_FN_URL": "http://127.0.0.1:9/functions/v1/reports", "REPORTS_BUILDER_KEY": "sekret-value"})
    assert out.returncode == 1
    assert out.stdout.strip() == "could not reach the report queue"
    assert "127.0.0.1" not in out.stdout + out.stderr and "sekret-value" not in out.stdout + out.stderr


def test_wrong_key_exits_1(stub):
    out = command({"REPORTS_FN_URL": stub.fn, "REPORTS_BUILDER_KEY": "not-the-key"})
    assert out.returncode == 1 and out.stdout.strip() == "could not reach the report queue"


def test_command_builds_the_queue(stub):
    stub.add(samples.content())
    out = command({"REPORTS_FN_URL": stub.fn, "REPORTS_BUILDER_KEY": KEY})
    assert (out.returncode, out.stdout.splitlines()) == (0, ["report built", "done: 1 built, 0 failed"])
    assert stub.done[0]["ok"] is True
