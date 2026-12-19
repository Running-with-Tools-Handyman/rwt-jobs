"""Crew hours (ideas borrowed from Workyard): a reason when clocking in far from the job, an end-of-day report with
photos at clock-out, confirming last week's hours, time-off requests, and the office's "Needs a look" list."""
import datetime
import json
import os
import subprocess

from playwright.sync_api import expect

from test_field_app import CLOCK, JOB, NOW, at_shop
from test_hr import EMP, HR_OWNER, MY_HR, wait_for_call
from test_payroll import SETTINGS, tables, this_week

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OMW = {**JOB, 'omw': {'id': 'o1', 'sent_at': NOW.isoformat(), 'eta_at': NOW.isoformat(), 'eta_minutes': 15}}
CREW = {**SETTINGS, 'auto_lunch_minutes': 0, 'geofence_feet': 500}
TODAY = datetime.date.today()
LAST_MON = TODAY - datetime.timedelta(days=TODAY.weekday() + 7)


def wait_for(app, name):
    wait_for_call(app, name)
    assert name in app.backend.calls, name


def at_job(app):
    app.page.context.grant_permissions(['geolocation'])
    app.page.context.set_geolocation({'latitude': 35.1001, 'longitude': -81.0401})


def employee(open_app, **rpcs):
    base = {'my_hr': MY_HR, 'my_clock': CLOCK, 'my_jobs': [OMW], 'my_geofence_feet': 500, 'clock_in': {'id': 'p1'}}
    return open_app(signed_in=True, rpcs={**base, **rpcs})


def calc(js):
    """Runs a few lines against src/hours_review.js in Node and returns what they print as JSON."""
    out = subprocess.run(['node', '--input-type=module', '-e',
                          f"import * as h from '{ROOT}/src/hours_review.js'; console.log(JSON.stringify(await (async () => {{ {js} }})()));"],
                         check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


# ---------- 1. far from the job ----------
def test_clocking_in_far_from_the_job_asks_why(open_app):
    # Catches: a clock-in 10 miles from the job going through with no reason, or the reason not being sent.
    app = employee(open_app)
    at_shop(app)
    app.open('/')
    job = app.page.locator('#my-jobs .fieldjob').first
    job.get_by_role('button', name="I'm here: clock in").click()
    prompt = job.locator('.farcheck')
    expect(prompt).to_contain_text("You're about 10.")
    expect(prompt).to_contain_text('mi from this job')
    assert 'clock_in' not in app.backend.calls
    expect(prompt.get_by_role('button', name='Clock in anyway')).to_be_disabled()
    prompt.get_by_label('Why are you clocking in here').fill('Picking up tile at the supply house')
    prompt.get_by_role('button', name='Clock in anyway').click()
    wait_for(app, 'clock_in')
    body = app.backend.sent['clock_in']
    assert body['p_far_reason'] == 'Picking up tile at the supply house' and body['p_request'] == 'req-1'
    assert round(body['p_lat'], 2) == 35.24


def test_clocking_in_at_the_job_goes_straight_through(open_app):
    # Catches: the far-from-job prompt showing when the worker is standing at the job.
    app = employee(open_app)
    at_job(app)
    app.open('/')
    app.page.locator('#my-jobs .fieldjob').first.get_by_role('button', name="I'm here: clock in").click()
    wait_for(app, 'clock_in')
    assert 'p_far_reason' not in app.backend.sent['clock_in']


# ---------- 2. end-of-day report ----------
OPEN = {**CLOCK, 'open': {'id': 'p1', 'clock_in': (NOW - datetime.timedelta(hours=6)).isoformat(), 'request_id': 'req-1'}}


def test_clock_out_sends_the_days_report_and_photos(open_app):
    # Catches: the wrap-up not showing at clock-out, photos not uploading to the project, or the report not filed.
    app = employee(open_app, my_clock=OPEN, clock_out={'id': 'p1'}, crew_daily_report='r1')
    at_job(app)
    app.open('/')
    clock = app.page.locator('#my-clock')
    clock.get_by_role('button', name='Clock out').click()
    wrap = clock.locator('#wrap-up')
    expect(wrap).to_contain_text('Wrap up the day')
    expect(wrap.get_by_role('button', name='Clock out and send report')).to_be_disabled()
    wrap.get_by_label('What got done today').fill('Hung the hall drywall')
    wrap.get_by_label('Any problems').fill('Soft spot in the subfloor')
    wrap.get_by_label('Add photos').set_input_files([{'name': 'hall.jpg', 'mimeType': 'image/jpeg', 'buffer': b'\xff\xd8\xff'}])
    expect(wrap).to_contain_text('1 photo picked')
    wrap.get_by_role('button', name='Clock out and send report').click()
    wait_for(app, 'crew_daily_report')
    assert app.backend.calls.index('clock_out') < app.backend.calls.index('crew_daily_report')
    uploads = [c for c in app.backend.calls if c.startswith('upload:project/req-1/photo-crew-')]
    assert len(uploads) == 1 and uploads[0].endswith('hall.jpg')
    body = app.backend.sent['crew_daily_report']
    assert body['p_request'] == 'req-1' and body['p_work_done'] == 'Hung the hall drywall'
    assert body['p_issues'] == 'Soft spot in the subfloor'
    assert body['p_photos'] == [{'path': uploads[0][len('upload:project/'):]}]
    expect(clock).to_contain_text('Your report and photos went to the office')


def test_clock_out_without_a_report(open_app):
    # Catches: a worker who has nothing to report being unable to clock out.
    app = employee(open_app, my_clock=OPEN, clock_out={'id': 'p1'})
    app.open('/')
    clock = app.page.locator('#my-clock')
    clock.get_by_role('button', name='Clock out').click()
    clock.get_by_role('button', name='Clock out, no report').click()
    wait_for(app, 'clock_out')
    app.page.wait_for_timeout(300)
    assert 'crew_daily_report' not in app.backend.calls


def test_clock_out_is_one_tap_before_the_setup_is_run(open_app):
    # Catches: the wrap-up calling a database function that isn't there yet.
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': OPEN, 'my_jobs': [OMW], 'clock_out': {'id': 'p1'}})
    app.open('/')
    app.page.locator('#my-clock').get_by_role('button', name='Clock out').click()
    wait_for(app, 'clock_out')
    expect(app.page.locator('#wrap-up')).to_have_count(0)


# ---------- 4. weekly sign-off ----------
WEEK = {'week_start': LAST_MON.isoformat(), 'week_end': (LAST_MON + datetime.timedelta(days=6)).isoformat(),
        'this_week': (LAST_MON + datetime.timedelta(days=7)).isoformat(), 'total': 15.5, 'signoff': None,
        'days': [{'date': LAST_MON.isoformat(), 'hours': 8, 'jobs': ['#12']},
                 {'date': (LAST_MON + datetime.timedelta(days=1)).isoformat(), 'hours': 7.5, 'jobs': []}]}


def test_worker_confirms_last_weeks_hours(open_app):
    # Catches: the hours card missing, or "These hours are right" not signing the right week.
    app = employee(open_app, my_week_hours=WEEK, sign_my_hours={'id': 's1'})
    app.open('/')
    card = app.page.locator('#my-week')
    expect(card).to_contain_text('15.5 hrs')
    expect(card).to_contain_text('#12')
    card.get_by_role('button', name='These hours are right').click()
    wait_for(app, 'sign_my_hours')
    assert app.backend.sent['sign_my_hours'] == {'p_week': LAST_MON.isoformat(), 'p_agree': True, 'p_note': None}


def test_worker_says_hours_are_wrong_with_a_note(open_app):
    # Catches: "Something's wrong" going to the office with no explanation.
    app = employee(open_app, my_week_hours=WEEK, sign_my_hours={'id': 's1'})
    app.open('/')
    card = app.page.locator('#my-week')
    card.get_by_role('button', name="Something's wrong").click()
    card.get_by_role('button', name='Send to the office').click()
    expect(card).to_contain_text('Tell the office what looks wrong')
    assert 'sign_my_hours' not in app.backend.calls
    card.get_by_label('What looks wrong').fill('I stayed until 5 on Tuesday')
    card.get_by_role('button', name='Send to the office').click()
    wait_for(app, 'sign_my_hours')
    assert app.backend.sent['sign_my_hours']['p_agree'] is False
    assert app.backend.sent['sign_my_hours']['p_note'] == 'I stayed until 5 on Tuesday'


# ---------- 5. time off ----------
def test_worker_asks_for_time_off(open_app):
    # Catches: the request form missing, paid hours not guessed from weekdays, or the request not sent.
    app = employee(open_app, my_time_off=[], request_time_off={'id': 't1'})
    app.open('/')
    card = app.page.locator('#my-time-off')
    card.get_by_role('button', name='Ask for time off').click()
    monday = TODAY + datetime.timedelta(days=7 - TODAY.weekday())
    card.get_by_label('First day off').fill(monday.isoformat())
    card.get_by_label('Last day off').fill((monday + datetime.timedelta(days=4)).isoformat())
    expect(card.get_by_label('Paid hours')).to_have_value('40')
    card.get_by_label('Time off note').fill('Beach week')
    card.get_by_role('button', name='Send request').click()
    wait_for(app, 'request_time_off')
    body = app.backend.sent['request_time_off']
    assert body['p_starts'] == monday.isoformat() and body['p_kind'] == 'vacation' and body['p_hours'] == 40 and body['p_note'] == 'Beach week'
    expect(card).to_contain_text('Sent. The office will approve or deny it here.')


# ---------- 3. the office's review list ----------
def week_day(i):
    return (LAST_MON + datetime.timedelta(days=i)).isoformat()


FAR = {'id': 'pf', 'employee_id': EMP['id'], 'request_id': 'req-1', 'clock_in': f'{week_day(0)}T12:00:00Z', 'clock_out': f'{week_day(0)}T20:00:00Z',
       'in_lat': 35.24, 'in_lng': -81.12, 'in_feet': 52000, 'out_feet': 40, 'far_reason': 'At the supply house', 'reviewed_at': None,
       'note': None, 'edited_by_office': False, 'out_lat': None, 'out_lng': None}
LONG = {**FAR, 'id': 'pl', 'clock_in': f'{week_day(1)}T11:00:00Z', 'clock_out': f'{week_day(1)}T23:30:00Z', 'in_feet': 30, 'far_reason': None}


def test_office_review_list_flags_far_and_long_shifts(open_app):
    # Catches: a far-away clock-in or a 12-hour shift slipping into payroll unseen, or "Looks right" not clearing it.
    entries = [{'id': 'e1', 'employee_id': EMP['id'], 'work_date': week_day(0), 'hours': 8, 'source': 'clock'}]
    dispute = {'id': 's1', 'employee_id': EMP['id'], 'week_start': week_day(0), 'hours': 8, 'agrees': False, 'note': 'Missing Saturday'}
    app = open_app(**HR_OWNER, tables=tables(payroll_settings=[CREW], time_punches=[FAR, LONG], time_entries=entries, hours_signoffs=[dispute]))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Hours').click()
    app.page.get_by_role('button', name='Previous period').click()
    box = app.page.locator('#hours-review')
    expect(box).to_contain_text('clocked in 9.8 mi from the job')
    expect(box).to_contain_text('Their reason: At the supply house')
    expect(box).to_contain_text('12.5-hour shift')
    expect(box).to_contain_text('says their hours for the week of')
    expect(box).to_contain_text('Missing Saturday')
    expect(box.get_by_role('heading')).to_contain_text('(3)')
    box.locator('.trow').filter(has_text='9.8 mi').get_by_role('button', name='Looks right').click()
    wait_for(app, 'update:time_punches')
    assert app.backend.sent['update:time_punches']['reviewed_at']
    box.get_by_role('button', name='We sorted it out').click()
    wait_for(app, 'update:hours_signoffs')
    assert app.backend.sent['update:hours_signoffs']['agrees'] is True
    # Fix the times opens the punch editor, and saving marks it looked at.
    box.locator('.trow').filter(has_text='12.5-hour').get_by_role('button', name='Fix the times').click()
    app.page.locator('#punch-fix').get_by_role('button', name='Save punch').click()
    for _ in range(30):
        if app.backend.calls.count('update:time_punches') >= 2:
            break
        app.page.wait_for_timeout(100)
    assert app.backend.sent['update:time_punches']['edited_by_office'] is True
    assert app.backend.sent['update:time_punches']['reviewed_at']


def test_starting_a_pay_run_warns_about_unchecked_shifts(open_app):
    # Catches: payroll being started while shifts still need a look, with no warning.
    app = open_app(**HR_OWNER, tables=tables(payroll_settings=[CREW], time_punches=[FAR]))
    app.open('/hr/payroll')
    app.page.get_by_role('button', name='Run payroll').click()
    app.page.get_by_role('button', name='Start a pay run').click()
    app.page.get_by_label('Period starts').fill(week_day(0))
    app.page.get_by_label('Period ends').fill(week_day(6))
    said = []
    app.page.once('dialog', lambda d: (said.append(d.message), d.dismiss()))
    app.page.get_by_role('button', name='Create pay run').click()
    app.page.wait_for_timeout(500)
    assert said and 'still needs a look' in said[0]
    assert 'insert:pay_runs' not in app.backend.calls


def test_office_approves_time_off_and_it_lands_on_the_pay_stub(open_app):
    # Catches: approving not saving, or approved paid time off not filling PTO on the pay run.
    week = this_week()
    pending = {'id': 't1', 'employee_id': EMP['id'], 'starts': week[1], 'ends': week[2], 'kind': 'vacation', 'hours': 16,
               'note': 'Dentist and a day off', 'status': 'pending', 'decided_note': None}
    app = open_app(**HR_OWNER, tables=tables(payroll_settings=[CREW], time_off_requests=[pending]))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Hours').click()
    desk = app.page.locator('#time-off-desk')
    expect(desk).to_contain_text('1 waiting')
    expect(desk).to_contain_text('Dentist and a day off')
    desk.get_by_label('Note to Sam Tester').fill('Have fun')
    desk.get_by_role('button', name='Approve').click()
    wait_for(app, 'update:time_off_requests')
    sent = app.backend.sent['update:time_off_requests']
    assert sent['status'] == 'approved' and sent['decided_note'] == 'Have fun'

    approved = {**pending, 'status': 'approved'}
    app2 = open_app(**HR_OWNER, tables=tables(payroll_settings=[CREW], time_off_requests=[approved]))
    app2.open('/hr/payroll')
    app2.page.get_by_role('button', name='Run payroll').click()
    app2.page.get_by_role('button', name='Start a pay run').click()
    app2.page.get_by_label('Period starts').fill(week[0])
    app2.page.get_by_label('Period ends').fill(week[6])
    app2.page.get_by_role('button', name='Create pay run').click()
    wait_for(app2, 'insert:pay_stubs')
    stub = app2.backend.sent['insert:pay_stubs'][0]
    assert stub['pto_hours'] == 16 and stub['pto_pay'] == 16 * 24


def test_far_from_job_limit_is_a_setting(open_app):
    # Catches: the office having no way to change or turn off the far-from-job check.
    app = open_app(**HR_OWNER, tables=tables(payroll_settings=[CREW]))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Tax setup').click()
    app.page.get_by_label('Far from job feet').fill('800')
    app.page.get_by_role('button', name='Save settings').click()
    wait_for(app, 'insert:payroll_settings')
    assert app.backend.sent['insert:payroll_settings']['geofence_feet'] == 800


def test_schedule_shows_who_is_off(open_app):
    monday = TODAY - datetime.timedelta(days=TODAY.weekday())
    off = {'id': 't1', 'starts': (monday + datetime.timedelta(days=2)).isoformat(), 'ends': (monday + datetime.timedelta(days=2)).isoformat(),
           'kind': 'vacation', 'employees': {'first_name': 'Sam', 'preferred_name': None, 'last_name': 'Tester'}}
    app = open_app(signed_in=True, admin=True, tables={'jobs': [], 'requests': [], 'time_off_requests': [off]})
    app.open('/schedule')
    expect(app.page.locator('.sched-off')).to_have_text('Off: Sam Tester (vacation)')


# ---------- the rules on their own ----------
def test_review_rules_and_pto_math():
    r = calc("""
      const per = { start: '2026-12-07', end: '2026-12-13' };
      const items = h.reviewItems({ per, limit: 500, weekStarts: 1, today: '2026-12-19', now: Date.parse('2026-12-19T12:00:00Z'),
        punches: [
          { id: 'a', employee_id: 'e', clock_in: '2026-12-07T12:00:00Z', clock_out: '2026-12-07T20:00:00Z', in_lat: 1, in_feet: 600 },
          { id: 'b', employee_id: 'e', clock_in: '2026-12-08T12:00:00Z', clock_out: '2026-12-08T20:00:00Z', in_lat: 1, in_feet: 400 },
          { id: 'c', employee_id: 'e', clock_in: '2026-12-09T12:00:00Z', clock_out: '2026-12-09T20:00:00Z', in_lat: null, in_lng: null },
          { id: 'd', employee_id: 'e', clock_in: '2026-12-10T12:00:00Z', clock_out: '2026-12-10T20:00:00Z', in_lat: 1, in_feet: 9000, reviewed_at: 'x' },
        ],
        entries: [{ employee_id: 'e', work_date: '2026-12-07', hours: 44 }],
        signoffs: [{ employee_id: 'e', week_start: '2026-12-07', hours: 40, agrees: true }],
        people: [{ id: 'e' }, { id: 'f' }] });
      return {
        kinds: items.map((i) => i.kind + ':' + (i.punch ? i.punch.id : '')),
        action: h.needsAction(items),
        pto: h.ptoForRun([{ employee_id: 'e', status: 'approved', kind: 'vacation', hours: 24, starts: '2026-12-12', ends: '2026-12-14' },
                          { employee_id: 'e', status: 'approved', kind: 'unpaid', hours: 8, starts: '2026-12-08', ends: '2026-12-08' },
                          { employee_id: 'e', status: 'pending', kind: 'sick', hours: 8, starts: '2026-12-09', ends: '2026-12-09' }], 'e', '2026-12-07', '2026-12-13'),
        weeks: h.weeksIn('2026-12-01', '2026-12-31', 1),
        feet: h.feetFrom({ lat: 35.1, lng: -81.04 }, { lat: 35.1145, lng: -81.04 }),
        labels: [h.distanceLabel(120), h.distanceLabel(12466)],
        weekdays: h.weekdaysBetween('2026-12-21', '2026-12-27'),
      };""")
    # far (600 > 500) and no-location shifts flagged; 400 ft and already-reviewed shifts are not
    assert r['kinds'] == ['shift:a', 'shift:c', 'overtime:', 'changed:']
    assert r['action'] == 2
    assert r['pto'] == 16                     # 2 of the 3 vacation days fall in the period; unpaid and pending don't count
    assert r['weeks'] == ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']
    assert 5250 < r['feet'] < 5320
    assert r['labels'] == ['120 ft', '2.4 mi']
    assert r['weekdays'] == 5
