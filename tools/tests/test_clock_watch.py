"""The list at the bottom of the Today screen: who clocked in late or away from the job today."""
import datetime as dt
import json
import os
import subprocess

from playwright.sync_api import expect

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OWNER = {'signed_in': True, 'admin': True}
HOUSE = {'id': 'r1', 'number': 142, 'status': 'scheduled', 'customers': {'name': 'Dana Whitfield'},
         'properties': {'address': '1 Test St', 'town': 'Clover', 'lat': 35.1, 'lng': -81.05, 'pin_lat': None, 'pin_lng': None}}
NO_SPOT = {**HOUSE, 'id': 'r2', 'number': 150, 'properties': {'address': '2 Test St', 'town': 'York', 'lat': None, 'lng': None}}
JAKE = {'id': 'e1', 'first_name': 'Jake', 'last_name': 'Morris', 'preferred_name': None, 'status': 'active'}
LUIS = {'id': 'e2', 'first_name': 'Luis', 'last_name': 'Ramos', 'preferred_name': None, 'status': 'active'}
NOW = '2026-12-28T15:00:00Z'    # Monday, 10:00 AM Eastern


def work(jid='j1', start='2026-12-28T13:00:00Z', end='2026-12-28T17:00:00Z', emp='e1', house=HOUSE, **more):   # due 8:00 AM Eastern
    return {'id': jid, 'request_id': house['id'], 'status': 'scheduled', 'employee_id': emp, 'sub_id': None,
            'scheduled_start': start, 'scheduled_end': end, 'requests': house, **more}


def punch(at, emp='e1', lat=35.1, lng=-81.05, house=HOUSE, pid='p1', **more):
    return {'id': pid, 'employee_id': emp, 'request_id': house['id'], 'clock_in': at, 'clock_out': None,
            'in_lat': lat, 'in_lng': lng, 'requests': house, **more}


def watch(now=NOW, **data):
    code = ("import { clockWatch } from './src/clock_watch.js';"
            "const d = JSON.parse(process.argv[1]); console.log(JSON.stringify(clockWatch({ ...d, now: new Date(d.now) })));")
    data = {'employees': [JAKE], 'now': now, **data}
    out = subprocess.run(['node', '--input-type=module', '-e', code, json.dumps(data)], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    r = json.loads(out)
    return [(i['employee']['id'], i['late'], i['feet'], i['missing']) for i in r['items']], r['unchecked']


def test_late_means_past_the_scheduled_time_plus_the_grace():
    # Catches: on-time people being listed, late ones being missed, or times read in the wrong time zone.
    assert watch(jobs=[work()], punches=[punch('2026-12-28T13:05:00Z')]) == ([], 0)
    assert watch(jobs=[work()], punches=[punch('2026-12-28T13:25:00Z')]) == ([('e1', 25, None, False)], 0)
    # coming back from lunch is not a second late arrival
    lunch = [punch('2026-12-28T12:58:00Z', clock_out='2026-12-28T14:00:00Z'), punch('2026-12-28T14:30:00Z', pid='p2')]
    assert watch(jobs=[work()], punches=lunch) == ([], 0)
    # yesterday's late arrival is not on today's list
    assert watch(jobs=[], punches=[punch('2026-12-27T18:00:00Z', clock_out='2026-12-27T20:00:00Z')]) == ([], 0)


def test_not_clocked_in_yet_is_listed_only_for_the_named_worker():
    # Catches: a no-show missing from the list, or people being called late for someone else's job or on their day off.
    assert watch(jobs=[work()]) == ([('e1', 120, None, True)], 0)
    assert watch(jobs=[work(emp='e2')]) == ([], 0)
    assert watch(jobs=[work(start='2026-12-28T19:00:00Z', end='2026-12-28T21:00:00Z')]) == ([], 0)   # not due until 2 PM
    assert watch(jobs=[work()], timeOff=[{'employee_id': 'e1', 'status': 'approved', 'starts': '2026-12-28', 'ends': '2026-12-29'}]) == ([], 0)


def test_a_job_over_several_days_is_due_each_workday():
    # Catches: day two of a job never being checked, or people being called late on the weekend.
    long = work(start='2026-12-24T13:00:00Z', end='2026-12-29T21:00:00Z')
    assert watch(jobs=[long]) == ([('e1', 120, None, True)], 0)
    assert watch(jobs=[long], now='2026-12-27T15:00:00Z') == ([], 0)


def test_off_site_uses_the_limit_and_counts_what_it_cannot_check():
    # Catches: a clock-in away from the job being missed, or an unknown location passing as "at the job".
    far = punch('2026-12-28T13:00:00Z', lat=35.11)    # about 3,650 ft north
    (item,), unchecked = watch(punches=[far])
    assert item[0] == 'e1' and 3600 < item[2] < 3700 and item[1] == 0 and unchecked == 0
    assert watch(punches=[far], limit=5000) == ([], 0)
    assert watch(punches=[far], limit=0) == ([], 0)
    assert watch(punches=[punch('2026-12-28T13:00:00Z', lat=None, lng=None)]) == ([], 1)
    assert watch(punches=[punch('2026-12-28T13:00:00Z', house=NO_SPOT)]) == ([], 1)


def tables():
    """The same story on the live screen: times are set around right now, so the list is never empty."""
    now = dt.datetime.now(dt.timezone.utc)
    iso = lambda t: t.isoformat().replace('+00:00', 'Z')
    far = punch(iso(now), emp='e2', lat=35.11, pid='p2', far_reason='Picking up drywall first')
    return {'employees': [JAKE, LUIS], 'time_punches': [punch(iso(now)), far], 'jobs': [], 'requests': []}


def test_the_list_is_at_the_bottom_of_today(open_app):
    # Catches: the card missing from the Today screen, sitting above the other cards, or not opening the job.
    for width in (1440, 390):
        app = open_app(**OWNER, width=width, height=900, tables=tables())
        app.open('/')
        card = app.page.locator('.ovwatch')
        expect(card.locator('h2')).to_have_text('Late or off-site clock-ins today (1)')
        row = card.locator('.ovwrow')
        expect(row).to_contain_text('Luis Ramos')
        expect(row).to_contain_text('0.7 mi from job')
        expect(row).to_contain_text('Their reason: Picking up drywall first')
        expect(row).to_have_attribute('href', '#/project/r1')
        assert card.bounding_box()['y'] > app.page.locator('.ovtrack').bounding_box()['y']
        assert app.page.evaluate('document.documentElement.scrollWidth') <= width


def test_a_clear_day_says_so(open_app):
    # Catches: an empty card that leaves the owner guessing.
    app = open_app(**OWNER, tables={**tables(), 'time_punches': []})
    app.open('/')
    expect(app.page.locator('.ovwatch')).to_contain_text('Nobody has clocked in late or away from the job today.')
