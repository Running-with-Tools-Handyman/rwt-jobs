"""Workflow entry point: build every queued report, then stop.

    REPORTS_FN_URL=...  python3 tools/reports/run_queue.py      (inside a GitHub Actions job)

It asks the "reports" edge function for the next queued report, downloads its photos through
short-lived links, builds the PDF and ZIP, uploads both and reports back.

There is no key or password. The job proves who it is with the identity token GitHub Actions gives
it (OpenID Connect): a token signed by GitHub that names this repository, the branch and the workflow.
The function checks that signature and those names. The job needs `id-token: write` to ask for one.

This runs on a public repository's Actions, where anyone can read the log. So it prints fixed words
and counts only: never a report's text, ids, file names or links. A failure is sent back to the
report's row for the owner to read; it is not printed.
"""
import json
import os
import sys
import tempfile
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from from_app import ReportError  # noqa: E402
from package import build_package  # noqa: E402

MAX_REPORTS = 20        # per run; a later run picks up anything left
TIMEOUT = 60            # seconds for each request
MAX_PHOTO_BYTES = 30 * 1024 * 1024


def builder_token(audience, request_url, request_token):
    """Ask GitHub for this job's identity token, made out to `audience` (the function's address).

    request_url and request_token are ACTIONS_ID_TOKEN_REQUEST_URL and ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    which GitHub sets for a job that has `id-token: write`.
    """
    joiner = "&" if "?" in request_url else "?"
    request = urllib.request.Request(
        f"{request_url}{joiner}audience={urllib.parse.quote(audience, safe='')}",
        headers={"Authorization": "bearer " + request_token, "Accept": "application/json", "User-Agent": "site-report-builder"})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
        return json.loads(answer.read().decode())["value"]


def _ask(fn_url, token, action, body=None):
    request = urllib.request.Request(
        fn_url, data=json.dumps({"action": action, **(body or {})}).encode(), method="POST",
        headers={"content-type": "application/json", "x-builder-token": token()})    # a fresh token each time: they are short-lived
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


def run(fn_url, token, log=print):
    """Build queued reports until none are left. Returns how many failed.

    token   a function that returns this job's identity token (see builder_token)
    """
    built = failed = 0
    for _ in range(MAX_REPORTS):
        job = _ask(fn_url, token, "builder_next").get("report")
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
        _ask(fn_url, token, "builder_done", done)
    log(f"done: {built} built, {failed} failed")
    return failed


def main():
    fn_url = os.environ.get("REPORTS_FN_URL", "")
    request_url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    request_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "")
    if not fn_url or not request_url or not request_token:
        print("report builder is not set up: it must run as a GitHub Actions job that may ask for an identity token")
        return 1
    try:
        failed = run(fn_url, lambda: builder_token(fn_url, request_url, request_token))
    except Exception:  # noqa: BLE001  a traceback could carry the address; say only that it failed
        print("could not reach the report queue")
        return 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
