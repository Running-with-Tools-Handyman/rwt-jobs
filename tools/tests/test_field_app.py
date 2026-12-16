"""Field app on the employee page: only their jobs, address + directions, "On my way" with an arrival time,
and on a scheduled day, "On my way" before clocking in to that job."""
import datetime

from playwright.sync_api import expect

from test_hr import MY_HR, wait_for_call

NOW = datetime.datetime.now(datetime.timezone.utc)
JOB = {'id': 'req-1', 'number': 12, 'status': 'scheduled', 'role': 'Lead', 'work': ['Deck repair'],
       'description': 'Replace 6 deck boards', 'address': '5 Lake Rd', 'town': 'Lake Wylie', 'state': 'SC', 'zip': '29710',
       'lat': 35.10, 'lng': -81.04, 'pin_note': 'Park in the side drive', 'access_notes': 'Gate code 1234',
       'customer': 'Jane Doe', 'phone': '8035551234', 'job_id': 'job-1',
       'starts': NOW.isoformat(), 'ends': (NOW + datetime.timedelta(hours=4)).isoformat(), 'instructions': None,
       'today': True, 'omw': None}
LATER = {**JOB, 'id': 'req-2', 'number': 14, 'work': ['Paint'], 'address': '9 Hill St', 'today': False, 'omw': None,
         'starts': (NOW + datetime.timedelta(days=3)).isoformat(), 'phone': None, 'customer': 'Bob Ray', 'lat': None, 'lng': None}
CLOCK = {'open': None, 'week': [], 'jobs': [{'id': 'req-1', 'label': '#12 · 5 Lake Rd'}, {'id': 'req-2', 'label': '#14 · 9 Hill St'}]}


def at_shop(app):
    # The phone shares a spot about 10 miles from the job.
    app.page.context.grant_permissions(['geolocation'])
    app.page.context.set_geolocation({'latitude': 35.24, 'longitude': -81.12})


def wait_for(app, name):
    wait_for_call(app, name)
    assert name in app.backend.calls, name


def test_employee_sees_only_their_jobs_with_address_and_directions(open_app):
    # Catches: the jobs card missing, the address not shown, or directions not pointing at the job.
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [JOB, LATER]})
    app.open('/')
    card = app.page.locator('#my-jobs')
    expect(card).to_contain_text('5 Lake Rd, Lake Wylie, SC 29710')
    expect(card).to_contain_text('Gate code 1234')
    expect(card.locator('.fieldjob')).to_have_count(2)
    first = card.locator('.fieldjob').first
    expect(first).to_contain_text('Today')
    assert '35.1,-81.04' in first.get_by_role('link', name='Directions').get_attribute('href')
    assert first.get_by_role('link', name='Call Jane').get_attribute('href') == 'tel:8035551234'
    # No pin on the second job: directions go to the typed address.
    assert '9%20Hill%20St' in card.locator('.fieldjob').nth(1).get_by_role('link', name='Directions').get_attribute('href')


def test_on_my_way_sends_arrival_time_and_location(open_app):
    # Catches: "On my way" not sending, the arrival-time guess missing, or the location not going with it.
    sent = {**JOB, 'omw': {'id': 'o1', 'sent_at': NOW.isoformat(), 'eta_at': (NOW + datetime.timedelta(minutes=30)).isoformat(), 'eta_minutes': 30}}
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [JOB], 'on_my_way': sent['omw']})
    at_shop(app)
    app.open('/')
    job = app.page.locator('#my-jobs .fieldjob').first
    job.get_by_role('button', name='On my way').click()
    expect(job).to_contain_text('When will you get there?')
    expect(job).to_contain_text('minutes from where you are')
    job.get_by_role('button', name='30 min').click()
    app.backend.rpcs['my_jobs'] = [sent]
    job.get_by_role('button', name='Send: on my way').click()
    wait_for(app, 'on_my_way')
    body = app.backend.sent['on_my_way']
    assert body['p_request'] == 'req-1' and body['p_eta_minutes'] == 30
    assert round(body['p_lat'], 2) == 35.24 and round(body['p_lng'], 2) == -81.12
    expect(job).to_contain_text('On the way · arriving about')
    assert 'sms:8035551234' in job.get_by_role('link', name='Text Jane too').get_attribute('href')


def test_clock_in_waits_for_on_my_way_on_a_scheduled_day(open_app):
    # Catches: an employee clocking in to today's job without telling the customer they're coming.
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [JOB, LATER], 'clock_in': {'id': 'p1'}})
    app.open('/')
    clock = app.page.locator('#my-clock')
    clock.get_by_label('Which job').select_option('req-1')
    expect(clock).to_contain_text('Tap On my way on it in My jobs')
    expect(clock.get_by_role('button', name='Clock in')).to_be_disabled()
    # A job that isn't on today's schedule clocks in as before.
    clock.get_by_label('Which job').select_option('req-2')
    clock.get_by_role('button', name='Clock in').click()
    wait_for(app, 'clock_in')
    assert app.backend.sent['clock_in']['p_request'] == 'req-2'


def test_after_on_my_way_clock_in_from_the_job(open_app):
    # Catches: the "I'm here" button not clocking in to that job.
    sent = {**JOB, 'omw': {'id': 'o1', 'sent_at': NOW.isoformat(), 'eta_at': NOW.isoformat(), 'eta_minutes': 20}}
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [sent], 'clock_in': {'id': 'p1'}})
    app.open('/')
    app.page.locator('#my-jobs').get_by_role('button', name="I'm here: clock in").click()
    wait_for(app, 'clock_in')
    assert app.backend.sent['clock_in']['p_request'] == 'req-1'


def test_no_jobs_message(open_app):
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': []})
    app.open('/')
    expect(app.page.locator('#my-jobs')).to_contain_text("You're not on any jobs right now")
