"""Browser checks for the app. They drive the real production build in Chrome.

    python3 -m pytest tools/tests -q
    npm test            (these, then the report builder's checks and the reports function's checks)

Nothing here talks to the real Supabase project or the real website. Every request to
either one is answered by the stand-ins below, so the checks change no data and are safe
to run at any time. Needs Python with pytest and Playwright, and Google Chrome.
"""
import base64
import functools
import http.server
import datetime
import json
import os
import re
import subprocess
import threading
import time
import uuid
from urllib.parse import parse_qs, urlparse

import pytest
from playwright.sync_api import expect, sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DIST = os.path.join(ROOT, 'dist')
SITE = 'https://runningwithtoolshandyman.com/'
SUPABASE = 'https://egjkkbgirefvpqealihs.supabase.co'
SESSION_KEY = 'sb-egjkkbgirefvpqealihs-auth-token'
CARD_PAGE = 'https://checkout.stripe.com/'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
WAIT_MS = 4000      # everything is local, so a screen that has not appeared by now is not coming
expect.set_options(timeout=WAIT_MS)
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
PIXEL = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=')

USER = {
    'id': '00000000-0000-4000-8000-000000000001', 'aud': 'authenticated', 'role': 'authenticated',
    'email': 'test.person@example.com', 'email_confirmed_at': '2026-01-01T00:00:00Z', 'phone': '',
    'app_metadata': {'provider': 'email', 'providers': ['email']}, 'user_metadata': {'full_name': 'TEST Person'},
    'identities': [], 'created_at': '2026-01-01T00:00:00Z', 'updated_at': '2026-01-01T00:00:00Z', 'is_anonymous': False,
}
HOMEOWNER = {
    'profile': {'id': USER['id'], 'role': 'customer', 'status': 'active', 'full_name': 'TEST Person', 'phone': '555-0100',
                'email': USER['email'], 'brokerage': None, 'license_no': None},
    'homes': [{'id': '11111111-1111-4111-8111-111111111111', 'address': '1 Test Street', 'town': 'Clover', 'nickname': None,
               'requests': [], 'inspections': []}],
}


def _b64(obj):
    return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')


def fake_jwt():
    """Shaped like a Supabase access token. It is never checked by anything real."""
    return '.'.join([_b64({'alg': 'HS256', 'typ': 'JWT'}),
                     _b64({'sub': USER['id'], 'role': 'authenticated', 'email': USER['email'], 'exp': int(time.time()) + 3600}),
                     'not-a-real-signature'])


def _pick(row, select):
    """PostgREST's select, for the forms the app uses: plain columns and alias:column->key->>key."""
    if not select or select == '*':
        return dict(row)
    out = {}
    for item in select.split(','):
        alias, _, path = item.strip().rpartition(':')
        steps = re.split(r'->>?', path)
        value = row.get(steps[0])
        for step in steps[1:]:
            value = value.get(step) if isinstance(value, dict) else None
        out[alias or steps[-1]] = value
    return out


class Backend:
    """What the pretend Supabase project answers. Tests set these before opening a page."""

    def __init__(self):
        self.admin = False      # answer to rpc is_admin
        self.overview = None    # answer to rpc portal_overview (None = signed in but no profile yet)
        self.hr = False         # answer to rpc is_hr_admin (None = the HR setup has not been run on the database)
        self.rpcs = {}          # answers for other database functions, e.g. {'my_hr': {...}}
        self.calls = []         # names of database functions the page called, in order
        self.sent = {}          # what the page last sent to each database function
        self.tables = {}        # rows to answer for a table, e.g. {'employees': [...]}; anything else is empty
        # ---- site reports (test_reports.py) ----
        self.reports = []       # rows of the site_reports table
        self.files = {}         # the private "reports" bucket: {path: bytes}
        self.fn = {}            # answers of the "reports" function per action: a dict, (status, dict), or callable(body)
        self.report_calls = []  # every request the app made to that table, bucket and function, in order
        self.fail_uploads = 0   # how many of the next photo uploads are refused
        self.fail_saves = 0     # how many of the next saves of a report are refused (no signal)
        self.upload_delay = 0   # seconds each photo upload takes
        self._last = None

    def now(self):
        """The pretend database clock: the real time, and never the same answer twice."""
        stamp = datetime.datetime.now(datetime.timezone.utc)
        if self._last and stamp <= self._last:
            stamp = self._last + datetime.timedelta(milliseconds=1)
        self._last = stamp
        return stamp.isoformat()

    def add_report(self, content=None, **columns):
        """Put a row in site_reports, the way the table's defaults would."""
        stamp = self.now()
        row = {'id': str(uuid.uuid4()), 'created_at': stamp, 'updated_at': stamp, 'content': content or {}, 'status': 'draft',
               'build_id': None, 'build_requested_at': None, 'build_error': None, 'output': None, **columns}
        self.reports.append(row)
        return row

    def finish_build(self, row, pages=10):
        """What the builder workflow does: store the PDF and the ZIP and mark the report ready."""
        out = f"{row['id']}/out/build-1"
        self.files[out + '/report.pdf'] = b'%PDF-1.7 pretend report'
        self.files[out + '/photos.zip'] = b'PK pretend photos'
        photos = [p for e in row['content'].get('entries', []) for p in e.get('photos', [])]
        row.update(status='ready', build_error=None, output={
            'pdf_path': out + '/report.pdf', 'zip_path': out + '/photos.zip',
            'pdf_name': 'Corner Cafe - Site Report SR-001.pdf', 'zip_name': 'Corner Cafe - Photos SR-001.zip', 'pages': pages,
            'photo_names': {p['id']: f'{i:02d}_Photo.jpg' for i, p in enumerate(photos, 1)},
            'built_at': self.now(), 'content_at': row['build_requested_at']})

    def _reports_table(self, route, send):
        req = route.request
        query = {k: v[0] for k, v in parse_qs(urlparse(req.url).query).items()}
        body = req.post_data_json if req.method in ('POST', 'PATCH') else None
        self.report_calls.append({'to': 'table', 'method': req.method, 'query': query, 'body': body})
        wanted = query.get('id', '')
        rows = [r for r in self.reports if not wanted or wanted == 'eq.' + r['id']]
        if req.method == 'PATCH' and self.fail_saves:
            self.fail_saves -= 1
            return send({'code': '57014', 'details': None, 'hint': None, 'message': 'pretend outage'}, 500)
        if req.method == 'POST':
            rows = [self.add_report((body or {}).get('content'))]
        elif req.method == 'PATCH':
            for row in rows:        # the table's trigger: updated_at moves only when the content changes, by the database clock
                if 'content' in body and body['content'] != row['content']:
                    row['updated_at'] = self.now()
                row.update({k: v for k, v in body.items() if k != 'updated_at'})
        elif req.method == 'DELETE':
            self.reports = [r for r in self.reports if r not in rows]
        elif query.get('order', '').startswith('created_at.desc'):
            rows = sorted(rows, key=lambda r: r['created_at'], reverse=True)
        if req.method != 'GET' and 'return=representation' not in (req.headers.get('prefer') or ''):
            return route.fulfill(status=204, headers=CORS)
        picked = [_pick(r, query.get('select')) for r in rows]
        status = 201 if req.method == 'POST' else 200
        if 'vnd.pgrst.object' in (req.headers.get('accept') or ''):
            if len(picked) != 1:
                return send({'code': 'PGRST116', 'details': 'The result contains 0 rows', 'hint': None,
                             'message': 'Cannot coerce the result to a single JSON object'}, 406)
            return send(picked[0], status)
        return send(picked, status)

    def _reports_bucket(self, route, rest, send):
        req = route.request
        if req.method == 'POST' and rest == 'sign/reports':             # links for a list of files
            paths = req.post_data_json['paths']
            self.report_calls.append({'to': 'bucket', 'method': 'sign', 'paths': paths})
            return send([{'error': None, 'path': p, 'signedURL': f'/object/sign/reports/{p}?token=pretend'} if p in self.files
                         else {'error': 'Object not found', 'path': p, 'signedURL': None} for p in paths])
        if req.method == 'GET' and rest.startswith('sign/reports/'):     # one of those links being opened
            name = rest[len('sign/reports/'):]
            if name not in self.files:
                return send({'error': 'not found'}, 404)
            kind = 'application/pdf' if name.endswith('.pdf') else 'application/zip' if name.endswith('.zip') else 'image/jpeg'
            return route.fulfill(status=200, headers={**CORS, 'content-type': kind}, body=self.files[name])
        if req.method == 'POST' and rest.startswith('reports/'):         # a photo upload
            name = rest[len('reports/'):]
            if self.upload_delay:
                time.sleep(self.upload_delay)
            if self.fail_uploads:
                self.fail_uploads -= 1
                return send({'statusCode': '500', 'error': 'Internal', 'message': 'The upload did not go through'}, 500)
            self.files[name] = req.post_data_buffer or b''
            self.report_calls.append({'to': 'bucket', 'method': 'upload', 'path': name, 'type': req.headers.get('content-type')})
            return send({'Key': 'reports/' + name, 'Id': 'pretend'})
        if req.method == 'DELETE' and rest == 'reports':                 # removing files
            gone = req.post_data_json['prefixes']
            self.report_calls.append({'to': 'bucket', 'method': 'remove', 'paths': gone})
            for name in gone:
                self.files.pop(name, None)
            return send([{'name': name} for name in gone])
        return send({'message': 'not found'}, 404)

    def _reports_fn(self, route, send):
        req = route.request
        body = req.post_data_json or {}
        action = body.get('action')
        self.report_calls.append({'to': 'fn', 'action': action, 'body': body})
        if not (req.headers.get('authorization') or '').startswith('Bearer ey'):    # the owner's session, not the public key
            return send({'error': 'Please sign in as the owner.'}, 401)
        answer = self.fn.get(action)
        if callable(answer):
            answer = answer(body)
        if answer is None and action == 'build':        # queue it, as the real function does
            row = next((r for r in self.reports if r['id'] == body.get('id')), None)
            if not row:
                return send({'error': 'That report was not found.'}, 404)
            row.update(status='queued', build_requested_at=self.now(), build_error=None)
            answer = {'ok': True}
        if answer is None:
            return send({'error': 'Unknown action.'}, 400)
        status, answer = answer if isinstance(answer, tuple) else (200, answer)
        return send(answer, status)

    def answer(self, route):
        req = route.request
        path = req.url[len(SUPABASE):].split('?')[0]
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS)

        def send(body, status=200):
            route.fulfill(status=status, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(body))

        if path == '/auth/v1/user':
            return send(USER)
        if path == '/auth/v1/authorize':    # "Continue with Google": the provider signs the person in and sends them back
            back = parse_qs(urlparse(req.url).query)['redirect_to'][0]
            return route.fulfill(status=302, headers={
                'location': f'{back}#access_token={fake_jwt()}&expires_in=3600&refresh_token=pretend&token_type=bearer'})
        if path.startswith('/auth/v1/'):
            return send({})
        if path == '/functions/v1/portal':
            action = (req.post_data_json or {}).get('action')
            if action == 'public_config':
                return send({'maps_key': ''})
            return send({'error': 'This link is not valid any more.'}, 404)   # every token in these checks is made up
        if path == '/rest/v1/site_reports':
            return self._reports_table(route, send)
        stored = path[len('/storage/v1/object/'):] if path.startswith('/storage/v1/object/') else None
        if stored is not None and (stored in ('reports', 'sign/reports') or stored.startswith(('reports/', 'sign/reports/'))):
            return self._reports_bucket(route, stored, send)        # the reports bucket only; other buckets are answered below
        if path == '/functions/v1/reports':
            return self._reports_fn(route, send)
        if path == '/rest/v1/rpc/is_admin':
            return send(self.admin)
        if path == '/rest/v1/rpc/portal_overview':
            return send(self.overview if self.overview is not None else {'profile': None, 'homes': []})
        if path == '/rest/v1/rpc/is_hr_admin':
            if self.hr is None:
                return send({'code': 'PGRST202', 'details': None, 'hint': None,
                             'message': 'Could not find the function public.is_hr_admin without parameters in the schema cache'}, 404)
            return send(self.hr)
        if path.startswith('/storage/v1/object/sign/'):
            return send({'signedURL': '/object/sign/pretend.png?token=x'})
        if path.startswith('/storage/v1/object/'):    # an upload
            self.calls.append('upload:' + path[len('/storage/v1/object/'):])
            return send({'Key': path[len('/storage/v1/object/'):]})
        if path.startswith('/rest/v1/rpc/'):
            name = path[len('/rest/v1/rpc/'):]
            self.calls.append(name)
            self.sent[name] = req.post_data_json
            if name in self.rpcs:
                return send(self.rpcs[name])
            return send({'code': 'P0001', 'details': None, 'hint': None, 'message': 'Not found'}, 400)
        if path.startswith('/rest/v1/') and req.method == 'POST':     # an insert: answer with the new row
            body = req.post_data_json
            row = {'id': 'new-row-id', 'token': 'new-link-token', **(body[0] if isinstance(body, list) else body or {})}
            self.calls.append('insert:' + path[len('/rest/v1/'):])
            self.sent['insert:' + path[len('/rest/v1/'):]] = body
            return send(row if 'vnd.pgrst.object' in (req.headers.get('accept') or '') else [row], 201)
        if path.startswith('/rest/v1/') and req.method in ('PATCH', 'DELETE'):   # an update or delete: note it
            name = ('update:' if req.method == 'PATCH' else 'delete:') + path[len('/rest/v1/'):]
            self.calls.append(name)
            self.sent[name] = req.post_data_json if req.method == 'PATCH' else req.url.split('?', 1)[-1]
            return send([])
        if path.startswith('/rest/v1/'):
            rows = self.tables.get(path[len('/rest/v1/'):], [])
            if rows and req.method == 'GET':
                return send(rows[0] if 'vnd.pgrst.object' in (req.headers.get('accept') or '') else rows)
            if 'vnd.pgrst.object' in (req.headers.get('accept') or ''):     # .single() with no matching row
                return send({'code': 'PGRST116', 'details': 'The result contains 0 rows', 'hint': None,
                             'message': 'Cannot coerce the result to a single JSON object'}, 406)
            return send([])
        return send({'message': 'not found'}, 404)


ADD_LINK = """url => { const a = document.createElement('a'); a.id = 'the-link'; a.href = url; a.target = '_blank';
    a.rel = 'noopener'; a.textContent = 'link in a message'; document.body.append(a); }"""


class App:
    def __init__(self, context, base, backend):
        self.context, self.base, self.backend = context, base, backend
        self.page = context.new_page()

    def url(self, route=''):
        """Address of an app screen, e.g. url('/quote')."""
        return f'{self.base}/#{route}' if route else f'{self.base}/'

    def open(self, route=''):
        self.page.goto(self.url(route))

    def open_alone(self, address):
        """Open an address the way a texted or emailed link does: in a new tab with nothing behind it.
        (A page the test navigates to itself still has the browser's blank start page behind it.)"""
        inbox = self.context.new_page()
        inbox.goto(SITE + 'pretend-inbox/')
        inbox.evaluate(ADD_LINK, address)
        with self.context.expect_page() as opened:
            inbox.locator('#the-link').click()
        self.page = opened.value

    @property
    def back(self):
        return self.page.get_by_role('button', name='Back', exact=True)

    @property
    def website(self):
        return self.page.get_by_role('link', name='Website', exact=True)

    def wait_for_screen(self, route):
        self.page.wait_for_function('r => location.hash === r', arg='#' + route, timeout=5000)


def website_page(base, path):
    """A stand-in for a page of the real website, with the links the real one has into the app."""
    return f'''<!doctype html><meta charset="utf-8"><title>Website {path}</title>
<h1>Pretend website page {path}</h1>
<a id="to-quote" href="{base}/#/quote">Let's start fixing</a>
<a id="to-portal" href="{base}/#/portal">Homeowner &amp; Realtor Login</a>
<a id="to-office" href="{base}/#/">Employee login</a>
<a id="to-calendar" href="{base}/cal.html?t=bathroom-re-seal-the-grout">Add to calendar</a>
<a id="signed-in" href="{base}/#access_token={fake_jwt()}&expires_in=3600&refresh_token=pretend&token_type=bearer&type=magiclink">Finish signing in</a>'''


@pytest.fixture(scope='session')
def base():
    """Builds the app from the current source and serves the build, the way GitHub Pages does."""
    if not os.environ.get('SKIP_BUILD'):
        subprocess.run(['npm', 'run', 'build', '--silent'], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=DIST))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{server.server_address[1]}'
    server.shutdown()


@pytest.fixture(scope='session')
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, args=['--no-sandbox'])
        yield b
        b.close()


@pytest.fixture
def open_app(base, browser):
    """open_app(signed_in=False, admin=False, overview=None, hr=False, tables=None, rpcs=None, width=1280, height=800) -> App"""
    contexts = []

    def start(signed_in=False, admin=False, overview=None, hr=False, tables=None, rpcs=None, width=1280, height=800, user_agent=None):
        backend = Backend()
        backend.admin, backend.overview, backend.hr, backend.tables, backend.rpcs = admin, overview, hr, tables or {}, rpcs or {}
        context = browser.new_context(viewport={'width': width, 'height': height}, **({'user_agent': user_agent} if user_agent else {}))
        context.set_default_timeout(WAIT_MS)
        contexts.append(context)
        if signed_in:
            session = {'access_token': fake_jwt(), 'token_type': 'bearer', 'expires_in': 3600,
                       'expires_at': int(time.time()) + 3600, 'refresh_token': 'pretend', 'user': USER}
            context.add_init_script(
                f'if (location.origin === {json.dumps(base)}) localStorage.setItem({json.dumps(SESSION_KEY)}, {json.dumps(json.dumps(session))});')

        def outside(route):
            url = route.request.url
            if url.startswith(base):
                return route.continue_()
            if url.startswith(SUPABASE):
                return backend.answer(route)
            if url.startswith(SITE):
                if route.request.resource_type == 'document':
                    return route.fulfill(status=200, content_type='text/html', body=website_page(base, url[len(SITE) - 1:]))
                return route.fulfill(status=200, content_type='image/png', body=PIXEL)
            if url.startswith(CARD_PAGE):
                return route.fulfill(status=200, content_type='text/html', body=(
                    '<!doctype html><title>Pretend card payment page</title>'
                    f'<a id="paid" href="{base}/#/i/made-up-token?paid=1">Pay</a>'))
            return route.abort()    # maps, fonts and anything else the checks do not need

        context.route('**/*', outside)
        return App(context, base, backend)

    yield start
    for c in contexts:
        c.close()
