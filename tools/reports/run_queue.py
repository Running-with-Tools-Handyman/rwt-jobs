"""Workflow entry point: build every queued report, then stop.

    REPORTS_FN_URL=...  REPORTS_BUILDER_KEY=...  python3 tools/reports/run_queue.py

It asks the "reports" edge function for the next queued report, downloads its photos through
short-lived links, builds the PDF and ZIP, uploads both and reports back.

This runs on a public repository's Actions, where anyone can read the log. So it prints fixed words
and counts only: never a report's text, ids, file names or links. A failure is sent back to the
report's row for the owner to read; it is not printed.
"""
import json
import os
import sys
import tempfile
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from from_app import ReportError  # noqa: E402
from package import build_package  # noqa: E402

MAX_REPORTS = 20        # per run; a later run picks up anything left
TIMEOUT = 60            # seconds for each request
MAX_PHOTO_BYTES = 30 * 1024 * 1024


def _ask(fn_url, key, action, body=None):
    request = urllib.request.Request(
        fn_url, data=json.dumps({"action": action, **(body or {})}).encode(), method="POST",
        headers={"content-type": "application/json", "x-builder-key": key})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
        return json.loads(answer.read().decode() or "{}")


def _download(url, path):
    with urllib.request.urlopen(url, timeout=TIMEOUT) as answer:
        data = answer.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        raise ValueError("photo too large")
    with open(path, "wb") as f:
        f.write(data)


def _upload(url, path, kind):
    with open(path, "rb") as f:
        request = urllib.request.Request(url, data=f.read(), method="PUT", headers={"content-type": kind})
    with urllib.request.urlopen(request, timeout=TIMEOUT * 2):
        pass


def _build(job):
    with tempfile.TemporaryDirectory() as work:
        incoming = os.path.join(work, "in")
        os.makedirs(incoming)
        files = {}
        for i, photo in enumerate(job["photos"]):
            files[photo["id"]] = os.path.join(incoming, f"{i:03d}.jpg")      # never a name taken from the report
            _download(photo["url"], files[photo["id"]])
        result = build_package(job["content"], files, work, job.get("business_name") or "")
        _upload(job["upload"]["pdf"], result["pdf"], "application/pdf")
        _upload(job["upload"]["zip"], result["zip"], "application/zip")
    return result


def run(fn_url, key, log=print):
    """Build queued reports until none are left. Returns how many failed."""
    built = failed = 0
    for _ in range(MAX_REPORTS):
        job = _ask(fn_url, key, "builder_next").get("report")
        if not job:
            break
        done = {"id": job["id"], "build_id": job["build_id"]}
        try:
            result = _build(job)
            done.update(ok=True, pages=result["pages"], pdf_name=result["pdf_name"], zip_name=result["zip_name"],
                        photo_names=result["photo_names"])
            built += 1
            log("report built")
        except Exception as problem:  # noqa: BLE001  whatever went wrong goes back to the row, not to the log
            # A ReportError is written for the owner. Anything else may hold a link or a path, so only its kind is sent.
            done.update(ok=False, error=str(problem) if isinstance(problem, ReportError) else type(problem).__name__)
            failed += 1
            log("report failed")
        _ask(fn_url, key, "builder_done", done)
    log(f"done: {built} built, {failed} failed")
    return failed


def main():
    fn_url = os.environ.get("REPORTS_FN_URL", "")
    key = os.environ.get("REPORTS_BUILDER_KEY", "")
    if not fn_url or not key:
        print("report builder is not set up: REPORTS_FN_URL or REPORTS_BUILDER_KEY is missing")
        return 1
    try:
        failed = run(fn_url, key)
    except Exception:  # noqa: BLE001  a traceback could carry the address; say only that it failed
        print("could not reach the report queue")
        return 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
