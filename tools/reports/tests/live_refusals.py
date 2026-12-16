"""TEMPORARY live check. It runs once, from a pull-request job, and is removed in the next commit.

It asks the deployed "reports" function for the builder's actions in every way that must be refused,
including with this job's own genuine GitHub identity token: a pull-request run is not the builder.
It prints statuses and the function's fixed error words only, never a token.
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from run_queue import builder_token  # noqa: E402   the builder's own way of asking GitHub for its token

FN = os.environ["REPORTS_FN_URL"]
NOBODY = "00000000-0000-4000-8000-00000000beef"


def ask(method, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(FN, data=data, method=method, headers={"content-type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            return answer.status, answer.read().decode()[:160], dict(answer.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:160], dict(e.headers)


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def part(value):
    return b64(json.dumps(value, separators=(",", ":")).encode())


def read(piece):
    return json.loads(base64.urlsafe_b64decode(piece + "=" * (-len(piece) % 4)))


real = builder_token(FN, os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"], os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"])
head, claims = read(real.split(".")[0]), read(real.split(".")[1])
print("this job's token names:", json.dumps({k: claims.get(k) for k in ("iss", "aud", "repository_id", "ref", "event_name", "workflow_ref")}))
print("kinds:", json.dumps({k: type(claims.get(k)).__name__ for k in ("aud", "repository_id", "exp", "nbf", "iat")}),
      "| signed with", head.get("alg"), "| good for", claims.get("exp", 0) - int(time.time()), "more seconds")

now = int(time.time())
# What the real builder's token would say. Nobody but GitHub can sign it.
perfect = {
    "iss": "https://token.actions.githubusercontent.com", "aud": FN, "iat": now - 5, "nbf": now - 5, "exp": now + 300,
    "repository": "Running-with-Tools-Handyman/rwt-jobs", "repository_id": "1480666238",
    "ref": "refs/heads/main", "event_name": "workflow_dispatch",
    "workflow_ref": "Running-with-Tools-Handyman/rwt-jobs/.github/workflows/reports.yml@refs/heads/main",
}
key = {"typ": "JWT", "alg": "RS256", "kid": head["kid"]}
made_up = f"{part(key)}.{part(perfect)}.{b64(os.urandom(256))}"
moved = f"{real.split('.')[0]}.{part(perfect)}.{real.split('.')[2]}"
unsigned = f"{part({'alg': 'none', 'kid': head['kid']})}.{part(perfect)}.{b64(b'none')}"

nxt = {"action": "builder_next"}
done = {"action": "builder_done", "id": NOBODY, "build_id": NOBODY, "ok": True}
tidy = {"action": "tidy", "entries": [{"id": "e1", "note": "live check"}]}
build = {"action": "build", "id": NOBODY}
CASES = [
    ("an unknown action", "POST", {"action": "live-check"}, {}, 400),
    ("GET instead of POST", "GET", None, {}, 405),
    ("the builder's next report: no token", "POST", nxt, {}, 401),
    ("the builder's next report: a word, not a token", "POST", nxt, {"x-builder-token": "let-me-in"}, 401),
    ("the builder's next report: perfect claims, unsigned", "POST", nxt, {"x-builder-token": unsigned}, 401),
    ("the builder's next report: perfect claims, made-up signature under GitHub's key name", "POST", nxt, {"x-builder-token": made_up}, 401),
    ("the builder's next report: perfect claims under this job's real GitHub signature", "POST", nxt, {"x-builder-token": moved}, 401),
    ("the builder's next report: this pull-request job's genuine token", "POST", nxt, {"x-builder-token": real}, 401),
    ("the builder's done: this pull-request job's genuine token", "POST", done, {"x-builder-token": real}, 401),
    ("tidy: not signed in", "POST", tidy, {}, 401),
    ("tidy: GitHub's token offered as a sign-in", "POST", tidy, {"Authorization": "Bearer " + real, "x-builder-token": real}, 401),
    ("make report: not signed in", "POST", build, {}, 401),
    ("make report: GitHub's token offered as a sign-in", "POST", build, {"Authorization": "Bearer " + real}, 401),
]

wrong = 0
for name, method, body, headers, expected in CASES:
    status, said, _ = ask(method, body, headers)
    ok = status == expected
    wrong += not ok
    print(f"{'ok  ' if ok else 'WRONG'} {status} (expected {expected})  {name}  ->  {said}")

status, _, answer_headers = ask("OPTIONS")
cors = {k.lower(): v for k, v in answer_headers.items() if k.lower().startswith("access-control-")}
ok = status == 200 and cors.get("access-control-allow-origin") == "*"
wrong += not ok
print(f"{'ok  ' if ok else 'WRONG'} {status} (expected 200)  the browser's pre-flight  ->  {json.dumps(cors)}")

print("live check:", "every one refused as expected" if not wrong else f"{wrong} WRONG")
sys.exit(1 if wrong else 0)
