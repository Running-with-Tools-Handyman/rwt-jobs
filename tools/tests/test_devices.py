"""How the app behaves on iPhone, iPad, Android, Windows and Mac: screens that fit, boxes that don't zoom,
files that open, installing, and opening without a signal (src/platform.jsx, public/sw.js)."""
import json

import pytest
from playwright.sync_api import expect

from conftest import CORS, SUPABASE
from test_field_app import CLOCK, JOB
from test_financials import deck_job
from test_hr import DATA, HR_OWNER, MY_HR
from test_project_dashboard import PEOPLE, RID, SUBS, project

OWNER = {'signed_in': True, 'admin': True}
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
SCREENS = {
    'project': (f'/project/{RID}', {**OWNER, 'tables': {'requests': [project()], 'subcontractors': SUBS}, 'rpcs': {'crew_options': PEOPLE}}, '.pdtiles'),
    'financials': ('/financials', {**OWNER, 'tables': {'requests': [deck_job()]}}, '.tiles'),
    'safety': ('/hr/safety', {**HR_OWNER, 'tables': DATA}, 'table'),
    'marketing': ('/marketing/links', OWNER, '.mkquick'),
    'field': ('/', {'signed_in': True, 'rpcs': {'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [JOB]}}, '.fieldjob'),
    'quote': ('/quote', {}, 'textarea'),
}
SIZES = [(320, 568), (360, 780), (390, 844), (844, 390), (744, 1133), (820, 1180), (1180, 820)]


@pytest.mark.parametrize('name', SCREENS)
def test_screens_fit_phones_and_tablets_and_do_not_zoom(open_app, name):
    # Catches: a screen wider than the phone or iPad (it slides sideways and hides buttons), and boxes with
    # text under 16px, which make an iPhone or iPad zoom in when tapped.
    route, setup, ready = SCREENS[name]
    app = open_app(**setup, touch=True, width=390, height=844)
    app.open(route)
    page = app.page
    page.locator(ready).first.wait_for(state='attached')
    for w, h in SIZES:
        page.set_viewport_size({'width': w, 'height': h})
        assert page.evaluate('document.documentElement.scrollWidth') <= w + 1, f'{name} is too wide at {w}x{h}'
    small = page.evaluate("""[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea')]
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.outerHTML.slice(0, 120))""")
    assert small == []


def test_menu_starts_folded_on_a_tablet_and_open_on_a_computer(open_app):
    for width, folded in [(820, 1), (1366, 0)]:
        app = open_app(**OWNER, width=width)
        app.open('/')
        expect(app.page.locator('.side')).to_be_visible()
        expect(app.page.locator('.side.folded')).to_have_count(folded)


def test_a_file_opens_its_tab_before_asking_for_the_link(open_app):
    # Catches: "View" doing nothing on an iPhone, which blocks a tab opened after waiting on the network.
    receipt = {'id': 'r1', 'vendor': "Lowe's", 'amount': 8, 'purchased_on': '2026-12-11', 'category': 'materials', 'storage_path': 'a/b.jpg', 'created_at': '2026-12-11T12:00:00Z'}
    app = open_app(**OWNER, tables={'requests': [project(project_receipts=[receipt])], 'subcontractors': SUBS}, rpcs={'crew_options': PEOPLE})
    page, order = app.page, []
    page.expose_function('noteOpen', lambda: order.append('tab'))
    page.add_init_script("const real = window.open; window.open = (...a) => { window.noteOpen(); return real.apply(window, a); };")

    def sign(route):
        if route.request.method == 'POST':
            order.append('link')
        route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps({'signedURL': '/object/sign/pretend.png?token=x'}))
    page.route(SUPABASE + '/storage/v1/object/sign/**', sign)
    app.open(f'/project/{RID}?tab=receipts')
    with page.expect_popup() as tab:
        page.get_by_role('button', name='photo', exact=True).click()
    tab.value.wait_for_url('**/pretend.png*')
    assert order == ['tab', 'link']


def test_android_gets_a_camera_button_and_iphone_does_not_need_one(open_app):
    # Android's photo picker has no camera in it; the iPhone's does.
    for agent, count in [(ANDROID, 1), (IPHONE, 0)]:
        app = open_app(user_agent=agent, touch=True, width=390, height=844)
        app.open('/quote')
        expect(app.page.get_by_text('+ Add photos or a video')).to_be_visible()
        camera = app.page.locator('input[capture=environment]')
        expect(camera).to_have_count(count)
        if count:
            camera.set_input_files({'name': 'sink.jpg', 'mimeType': 'image/jpeg', 'buffer': b'x'})
            expect(app.page.get_by_text('sink.jpg')).to_be_visible()


def test_apple_maps_only_shows_on_apple_devices(open_app):
    for agent, count in [(ANDROID, 0), (IPHONE, 1)]:
        app = open_app(signed_in=True, user_agent=agent, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [JOB]})
        app.open('/')
        expect(app.page.get_by_role('link', name='Directions')).to_be_visible()
        expect(app.page.get_by_role('link', name='Apple Maps')).to_have_count(count)


def test_install_card_gives_a_button_or_the_steps_for_that_device(open_app):
    app = open_app(signed_in=True, user_agent=IPHONE, rpcs={'my_hr': MY_HR})
    app.open('/')
    card = app.page.locator('#get-app')
    expect(card).to_contain_text('Add to Home Screen')
    app = open_app(signed_in=True, user_agent=ANDROID, rpcs={'my_hr': MY_HR})
    app.open('/')
    card = app.page.locator('#get-app')
    expect(card).to_be_visible()
    app.page.evaluate("""() => { const e = new Event('beforeinstallprompt', { cancelable: true });
        e.prompt = () => { window.asked = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); }""")
    card.get_by_role('button', name='Install the app').click()
    assert app.page.evaluate('window.asked') is True


def test_private_link_pages_keep_their_own_address_on_the_home_screen(open_app):
    # Catches: a sub adding their jobs page to the home screen and the icon opening the office sign-in instead.
    app = open_app()
    app.open('/sub/some-token')
    expect(app.page.locator('link[rel=manifest]')).to_have_count(0)
    app.page.evaluate("location.hash = '/'")
    expect(app.page.locator('link[rel=manifest]')).to_have_count(1)


def test_sub_job_board_opens_when_a_payment_is_waiting(open_app):
    # Catches: the sub's page going blank as soon as they had a payment that isn't paid yet.
    app = open_app()
    job = {'token': 'x', 'number': 102, 'work': 'Deck', 'address': '1 Test St', 'town': 'Clover', 'amount': 420, 'status': 'submitted'}
    home = {'business': {'name': 'RWT', 'phone': '555-0100'}, 'sub': {'name': 'Marcus Reed'}, 'payouts': [job], 'answered': [], 'home': None,
            **{k: [] for k in ('to_price', 'visits', 'jobs', 'priced', 'done')}}
    app.page.route(SUPABASE + '/functions/v1/portal', lambda r: r.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(home)))
    app.open('/sub/some-token')
    expect(app.page.get_by_text('Waiting for office approval')).to_be_visible()


def test_app_opens_without_a_signal_and_keeps_no_customer_data(open_app):
    app = open_app(**OWNER, tables={'requests': [project()]})
    app.open('/')
    page = app.page
    page.evaluate('navigator.serviceWorker.ready.then(() => true)')
    kept = page.evaluate("caches.open('rwt-app-1').then((c) => c.keys()).then((k) => k.map((r) => r.url))")
    assert any('/assets/index-' in u for u in kept)
    assert all(u.startswith(app.base) for u in kept)
    app.context.set_offline(True)
    page.reload()
    expect(page.get_by_text('No internet.')).to_be_visible()
    expect(page.locator('.side')).to_be_visible()
    app.context.set_offline(False)
    expect(page.get_by_text('No internet.')).to_have_count(0)


def test_moving_a_job_waits_for_the_button(open_app):
    # Catches: an iPhone's date wheel moving the job (and emailing the customer) on the first day it lands on.
    import datetime
    day = datetime.date.today()
    job = {'id': 'j1', 'request_id': 'r1', 'status': 'scheduled', 'scheduled_start': f'{day.isoformat()}T17:00:00Z', 'scheduled_end': None, 'sub_id': None,
           'subcontractors': None, 'requests': {'number': 41, 'work_types': [], 'customers': {'name': 'Pat Doe'}, 'properties': {}, 'project_crew': []}}
    app = open_app(**OWNER, tables={'jobs': [job]})
    asked = []
    app.page.on('dialog', lambda x: (asked.append(x.message), x.accept()))
    app.open('/schedule')
    app.page.get_by_role('button', name='Move', exact=True).click()
    app.page.get_by_label('New day for job 41').fill((day + datetime.timedelta(days=1)).isoformat())
    app.page.wait_for_timeout(150)
    assert asked == []
    app.page.get_by_role('button', name='Move it').click()
    expect(app.page.get_by_text('moved to')).to_be_visible()
    assert len(asked) == 1 and 'update:jobs' in app.backend.calls
