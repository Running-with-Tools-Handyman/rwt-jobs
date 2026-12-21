"""The work order: filled in on the job page (step 4), and the page an employee or sub works from on their phone."""
import copy
import json
from datetime import datetime, timedelta, timezone

import pytest
from playwright.sync_api import expect

from conftest import CORS, PIXEL, SUPABASE
from test_request_steps import JOB, MARCUS, REQ_ID, Job, estimate, line

LUIS = {'id': 'emp-1', 'name': 'Luis Ortega', 'job_title': 'Technician', 'phone': '803-555-0177', 'pay_rate': 28, 'pay_type': 'hourly'}
TASKS = [{'id': 'a', 'title': 'Replace kitchen faucet', 'detail': 'We supply it', 'hours': 1.5, 'materials': 140}, {'id': 'b', 'title': 'Patch hallway wall', 'hours': 2}]
PARTS = [{'item': 'Pull-down faucet', 'model': 'Moen 7594', 'qty': 1}, {'id': 'x2', 'item': 'Supply lines', 'qty': 2}]
SIGNED = estimate('signed', estimate_items=[line('Replace kitchen faucet', 500)], time_proposals=[
    {'id': 't1', 'proposed_date': '2027-01-05', 'window_label': 'Morning', 'note': 'Dog in the yard'},
    {'id': 't2', 'proposed_date': '2027-01-07', 'window_label': 'Afternoon', 'note': ''}])
VISIT = {'id': 'j1', 'token': 'wotok', 'status': 'scheduled', 'sub_id': None, 'employee_id': 'emp-1', 'subcontractors': None, 'created_at': '2026-12-20T00:00:00Z',
         'scheduled_start': '2027-01-05T13:00:00+00:00', 'scheduled_end': '2027-01-05T17:00:00+00:00', 'instructions': 'Side door', 'payout_status': 'not_ready', 'sub_amount': None,
         'tasks': [{'id': 'a', 'title': 'Replace kitchen faucet', 'detail': '', 'done_at': '2027-01-05T14:00:00Z'}], 'bring': []}


class Office(Job):
    """The job page on the work order step, remembering the visits and crew it saves."""

    def __init__(self, open_app, setup=True, crew=(LUIS,), **job):
        self.crew, self.busy = list(crew), []
        row = {'status': 'approved', 'scope': TASKS, 'parts': PARTS, 'estimates': [SIGNED], **({'work_draft': None} if setup else {}), **job}
        super().__init__(open_app, **row)

    def open(self):
        self.app.backend.rpcs['crew_options'] = self.crew
        self.app.backend.tables['jobs'] = self.busy
        super().open()

    def answer(self, route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if table == 'jobs' and req.method in ('POST', 'PATCH') and self.fail != 'jobs':
            body = req.post_data_json
            self.writes.append((req.method, table, body))
            if req.method == 'POST':
                self.row['jobs'].append({**VISIT, 'id': f'j{len(self.row["jobs"]) + 1}', **body, 'subcontractors': MARCUS if body.get('sub_id') else None})
            else:
                next(j for j in self.row['jobs'] if j['id'] in req.url).update(body)
            return route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body='[]')
        return super().answer(route)

    def who(self, name):
        return self.page.get_by_role('group', name='Who is doing it?').locator('label', has_text=name)


def test_employee_work_order_is_filled_in_from_the_job_and_sent(open_app):
    job = Office(open_app)
    job.on('Work order')
    page = job.page
    expect(page.get_by_label('Start')).to_have_value('08:00')                 # their first pick, a morning
    expect(page.get_by_label('Hours')).to_have_value('3.5')                   # the hours priced
    expect(page.get_by_label('Getting in and anything to know')).to_have_value('Dog in the yard')
    job.who('Luis Ortega').click()
    expect(job.who('Luis Ortega')).to_contain_text('Employee, free Tuesday')
    side = page.locator('.rqgrid aside')
    expect(side.get_by_role('heading')).to_have_text('What Luis gets')
    expect(side).to_contain_text('2 tasks, 2 things to bring')
    expect(side).to_contain_text('Luis never sees prices.')
    page.get_by_role('checkbox', name='Patch hallway wall').uncheck()
    page.get_by_role('checkbox', name='Supply lines').uncheck()
    side.get_by_role('button', name='Send to Luis').click()
    expect(page.locator('.rqvisit')).to_contain_text('Luis Ortega')
    sent, = job.saved('jobs')
    assert sent['employee_id'] == 'emp-1' and sent['sub_id'] is None and sent['estimate_id'] == 'est-1'
    assert [t['title'] for t in sent['tasks']] == ['Replace kitchen faucet'] and [x['item'] for x in sent['bring']] == ['Pull-down faucet']
    assert not {'hours', 'materials'} & set(sent['tasks'][0])                 # no costs go out with it
    assert datetime.fromisoformat(sent['scheduled_end'].replace('Z', '+00:00')) - datetime.fromisoformat(sent['scheduled_start'].replace('Z', '+00:00')) == timedelta(hours=3.5)
    member, = job.saved('project_crew')                                       # so it shows on their My jobs
    assert member['employee_id'] == 'emp-1' and member['role'] == 'Technician'
    assert job.row['status'] == 'scheduled' and job.row['work_draft'] is None
    expect(page.get_by_role('link', name='Text Luis')).to_have_attribute('href', __import__('re').compile('sms:8035550177.*wotok'))


def test_sub_work_order_carries_their_pay(open_app):
    priced = {'id': 'as-1', 'sub_id': 's1', 'status': 'priced', 'priced_at': '2026-12-20T00:00:00Z', 'token': 's', 'created_at': '2026-12-19T00:00:00Z', 'subcontractors': MARCUS,
              'sub_price_items': [{'id': '1', 'qty': 2, 'unit_cost': 210, 'sort': 0}]}
    job = Office(open_app, assignments=[priced], estimates=[{**SIGNED, 'assignment_id': 'as-1'}])
    expect(job.page.get_by_label('What you pay Marcus')).to_have_value('420')    # whoever priced it is picked already
    expect(job.page.locator('.rqgrid aside')).to_contain_text("Marcus sees their own pay, $420.00, never Dana's price.")
    job.page.locator('.rqgrid aside').get_by_role('button', name='Send to Marcus').click()
    expect(job.page.locator('.rqvisit')).to_be_visible()
    sent, = job.saved('jobs')
    assert sent['sub_id'] == 's1' and sent['employee_id'] is None and sent['sub_amount'] == 420
    assert not job.saved('project_crew')


def test_busy_person_is_pointed_out(open_app):
    job = Office(open_app)
    job.app.backend.tables['jobs'] = [{'id': 'other', 'employee_id': 'emp-1', 'sub_id': None, 'scheduled_start': '2027-01-07T14:00:00Z'}]
    job.page.get_by_text('Thu, Jan 7').click()
    job.who('Luis Ortega').click()
    expect(job.page.get_by_text('Luis has a job at')).to_be_visible()


def test_needs_a_day_and_keeps_the_form_when_saving_fails(open_app):
    job = Office(open_app, estimates=[estimate('signed')])
    send = job.page.locator('.rqgrid aside').get_by_role('button', name='Put it on my schedule')
    send.click()
    expect(job.page.get_by_role('alert')).to_contain_text('Pick a day first')
    job.page.get_by_label('Day', exact=True).fill('2027-01-09')
    job.fail = 'jobs'
    send.click()
    expect(job.page.get_by_role('alert')).to_contain_text('The internet went away')
    job.fail = None
    send.click()
    expect(job.page.locator('.rqvisit')).to_contain_text('Sat, Jan 9')


def test_save_without_sending_comes_back_later(open_app):
    job = Office(open_app)
    job.who('Luis Ortega').click()
    job.page.get_by_label('Getting in and anything to know').fill('Use the side door')
    job.button('Save without sending').click()
    expect(job.page.get_by_text('Saved. Nothing was sent.')).to_be_visible()
    assert not job.saved('jobs') and job.row['status'] == 'approved'
    job.page.reload()
    expect(job.page.get_by_label('Getting in and anything to know')).to_have_value('Use the side door')
    expect(job.who('Luis Ortega').get_by_role('radio')).to_be_checked()


def test_things_to_bring_can_be_added_and_taken_off(open_app):
    job = Office(open_app)
    job.page.get_by_label('Add something to bring').fill('Plumber tape')
    job.page.keyboard.press('Enter')
    expect(job.page.get_by_role('checkbox', name='Plumber tape')).to_be_checked()
    job.button('Take Supply lines off the list').click()
    expect(job.page.get_by_role('checkbox', name='Supply lines')).to_have_count(0)
    job.page.wait_for_timeout(200)
    assert [x['item'] for x in job.row['parts']] == ['Pull-down faucet', 'Plumber tape']


def test_changing_a_sent_work_order_keeps_what_was_ticked(open_app):
    job = Office(open_app, status='in_progress', jobs=[{**VISIT, 'status': 'in_progress'}])
    job.busy.append(job.row['jobs'][0])
    visit = job.page.locator('.rqvisit')
    expect(visit).to_contain_text('1 of 1 done')
    job.button('Change it').click()
    job.page.get_by_role('checkbox', name='Patch hallway wall').check()
    job.page.locator('.rqgrid aside').get_by_role('button', name='Save changes').click()
    expect(visit).to_contain_text('1 of 2 done')
    sent, = job.saved('jobs')
    assert [bool(t['done_at']) for t in sent['tasks']] == [True, False]
    assert job.row['status'] == 'in_progress' and not job.saved('requests')     # moving a detail does not move the job back


def test_messages_from_the_job_and_cancelling(open_app):
    job = Office(open_app, status='scheduled', jobs=[copy.deepcopy(VISIT)], activity=[
        {'id': '1', 'event': 'Message from the job', 'actor': 'employee', 'detail': 'Luis Ortega: The valve is rusted through', 'created_at': '2027-01-05T15:00:00Z'}])
    expect(job.page.locator('.rqvisit')).to_contain_text('The valve is rusted through')
    job.page.once('dialog', lambda d: d.accept())
    job.button('Cancel this visit').click()
    expect(job.page.get_by_role('group', name='Who is doing it?')).to_be_visible()
    assert job.row['jobs'][0]['status'] == 'cancelled' and job.row['status'] == 'approved'


def test_finishing_one_of_two_visits_leaves_the_job_open(open_app):
    job = Office(open_app, status='in_progress', jobs=[copy.deepcopy(VISIT), {**copy.deepcopy(VISIT), 'id': 'k2', 'scheduled_start': '2027-01-08T13:00:00Z'}])
    job.page.on('dialog', lambda d: d.accept())
    job.button('Mark it done').first.click()
    expect(job.page.locator('.rqst', has_text='Done')).to_be_visible()
    assert job.row['status'] == 'in_progress'


def test_before_the_database_is_ready_it_still_schedules_the_old_way(open_app):
    job = Office(open_app, setup=False)
    expect(job.who('Luis Ortega')).to_have_count(0)
    expect(job.button('Save without sending')).to_have_count(0)
    job.who('Marcus Reed').click()
    job.page.locator('.rqgrid aside').get_by_role('button', name='Send to Marcus').click()
    expect(job.page.locator('.rqvisit')).to_be_visible()
    sent, = job.saved('jobs')
    assert not {'employee_id', 'tasks', 'bring'} & set(sent)


@pytest.mark.parametrize('jobs', [[], [VISIT]], ids=['filling in', 'sent'])
def test_office_side_fits_a_phone(open_app, jobs):
    job = Office(open_app, width=390, status='scheduled' if jobs else 'approved', jobs=copy.deepcopy(jobs))
    expect(job.page.locator('.rqfoot')).to_be_visible()
    assert job.page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0
    if not jobs:
        job.who('Luis Ortega').click()
        job.page.locator('.rqfoot').get_by_role('button', name='Send to Luis').click()
        expect(job.page.locator('.rqvisit')).to_be_visible()


# ----- the page on their phone -----

class Phone:
    """A work order link opened on a phone, answered by a pretend portal that remembers ticks and photos."""

    def __init__(self, open_app, kind='sub', status='scheduled', signed_in=False, rpcs=None, old=False, **more):
        start = datetime.now(timezone.utc) + timedelta(hours=1)
        self.d = {
            'business': {'name': 'RWT', 'phone': '803-555-0000'}, 'request_number': 142, 'request_id': REQ_ID, 'work_types': ['Plumbing'], 'description': 'Faucet drips', 'location': None,
            'customer': {'name': 'Dana Whitfield', 'phone': '803-555-0123'}, 'property': {'address': '412 Lakeshore Dr', 'town': 'Lake Wylie', 'access_notes': 'Side door is easiest.'},
            'job': {'status': status, 'scheduled_start': start.isoformat(), 'scheduled_end': None, 'instructions': 'Side door is easiest. Dog in the yard.', 'completion_notes': None},
            'assigned': {'name': 'Marcus Reed' if kind == 'sub' else 'Luis Ortega', 'kind': kind}, 'sub': {'name': 'Marcus Reed'} if kind == 'sub' else None,
            'payout': {'status': 'not_ready', 'amount': 420} if kind == 'sub' else None, 'photos': [], 'media': [], 'on_way': None, 'scope': [], 'scope_text': None, 'parts': [],
            'tasks': [{'id': 'a', 'title': 'Replace kitchen faucet', 'detail': '', 'done_at': None}, {'id': 'b', 'title': 'Patch hallway wall', 'detail': 'Fist size', 'done_at': None}],
            'bring': [{'id': 'p', 'item': 'Supply lines', 'model': '', 'qty': 2, 'loaded': False}], **more}
        if old:
            for k in ('tasks', 'bring', 'assigned', 'on_way', 'media', 'request_id'):
                del self.d[k]
        self.calls, self.fail = [], None
        self.app = open_app(signed_in=signed_in, rpcs=rpcs, width=390, height=844)
        self.page = self.app.page
        self.page.route(SUPABASE + '/functions/v1/portal', self.answer)
        self.page.route(SUPABASE + '/storage/v1/object/upload/sign/**', lambda r: r.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body='{"Key": "x"}'))
        self.app.open('/w/wotok')

    def answer(self, route):
        b = route.request.post_data_json or {}
        action = b.get('action')
        out = {'ok': True}
        if route.request.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS)
        self.calls.append((action, b))
        if action == self.fail:
            return route.fulfill(status=500, headers={**CORS, 'content-type': 'application/json'}, body='{"error": "No signal"}')
        if action == 'job_view':
            out = self.d
        elif action == 'job_tick':
            row = next(x for x in self.d['bring' if b['list'] == 'bring' else 'tasks'] if x['id'] == b['id'])
            row['loaded' if b['list'] == 'bring' else 'done_at'] = b['done'] and (True if b['list'] == 'bring' else '2027-01-05T14:00:00Z') or None
        elif action == 'job_on_way':
            now = datetime.now(timezone.utc)
            self.d['on_way'] = out['on_way'] = {'sent_at': now.isoformat(), 'eta_at': (now + timedelta(minutes=b['eta_minutes'])).isoformat()}
        elif action == 'job_update':
            self.d['job']['status'] = b['status']
            if b['status'] == 'completed' and self.d['payout']:
                self.d['payout']['status'] = 'submitted'
        elif action == 'job_photo_url':
            out = {'path': f'p/{b["phase"]}', 'upload_token': 't'}
        elif action == 'job_photo_saved':
            self.d['photos'].append({'id': str(len(self.d['photos'])), 'phase': b['path'][2:], 'url': None})
            out['photos'] = self.d['photos']
        route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(out))

    def button(self, name):
        return self.page.get_by_role('button', name=name)

    def did(self, action):
        return [b for a, b in self.calls if a == action]


def test_a_sub_goes_from_on_my_way_to_finished(open_app):
    ph = Phone(open_app)
    page = ph.page
    expect(page.get_by_text('Work order 142 for Marcus')).to_be_visible()
    expect(page.get_by_text('Your pay $420')).to_be_visible()
    expect(page.get_by_text('Dog in the yard')).to_have_count(1)
    expect(page.locator('.woknow p')).to_have_count(1)                         # the same note is not said twice
    page.get_by_role('checkbox', name='Supply lines, 2').check()
    ph.button('On my way').click()
    page.get_by_role('button', name='30 min').click()
    ph.button('Tell Dana: about').click()
    expect(page.get_by_text('Dana knows to expect you about')).to_be_visible()
    assert ph.did('job_on_way')[0]['eta_minutes'] == 30
    ph.button('Start job').click()
    expect(page.get_by_role('heading', name='0 of 2 done')).to_be_visible()
    expect(ph.button('Finish job')).to_be_disabled()
    expect(page.get_by_text('Tick off the tasks and add one after photo to finish')).to_be_visible()
    page.get_by_role('checkbox', name='Replace kitchen faucet').check()
    page.get_by_role('checkbox', name='Patch hallway wall').check()
    expect(page.get_by_role('heading', name='2 of 2 done')).to_be_visible()
    page.get_by_label('Add after photos').set_input_files({'name': 'done.png', 'mimeType': 'image/png', 'buffer': PIXEL})
    expect(page.get_by_text('After, 1 added')).to_be_visible()
    page.get_by_label('Notes for the office').fill('Used a new valve')
    ph.button('Finish job').click()
    expect(page.get_by_role('heading', name='All done')).to_be_visible()
    expect(page.get_by_text('Your pay of $420.00: sent in, waiting for the office.')).to_be_visible()
    assert [(b['id'], b['done']) for b in ph.did('job_tick')] == [('p', True), ('a', True), ('b', True)]
    assert ph.did('job_update')[-1]['notes'] == 'Used a new valve'


def test_an_employee_sees_no_money(open_app):
    ph = Phone(open_app, kind='employee')
    expect(ph.page.get_by_text('Work order 142 for Luis')).to_be_visible()
    assert '$' not in ph.page.locator('body').inner_text()


def mine(**more):
    return {'my_jobs': [{'id': REQ_ID, 'number': 142, 'omw': None}], 'my_clock': {'open': None}, 'my_geofence_feet': 500, 'on_my_way': {'sent_at': datetime.now(timezone.utc).isoformat(), 'eta_at': '2027-01-05T14:00:00Z'},
            'clock_in': {}, **more}


def test_a_signed_in_employee_is_clocked_in_when_they_start(open_app):
    ph = Phone(open_app, kind='employee', signed_in=True, rpcs=mine())
    expect(ph.button('Already there? Start job')).to_have_count(0)              # they have to say they are on the way first
    ph.button('On my way').click()
    ph.button('Tell Dana: about').click()
    ph.button('Start job').click()
    expect(ph.page.get_by_text("You're clocked in.")).to_be_visible()
    assert not ph.did('job_on_way') and ph.app.backend.sent['on_my_way']['p_request'] == REQ_ID
    assert ph.app.backend.sent['clock_in']['p_request'] == REQ_ID
    assert ph.did('job_update')[0]['status'] == 'in_progress'


def test_a_clock_in_problem_is_said_out_loud(open_app):
    rpcs = mine(my_jobs=[{'id': REQ_ID, 'number': 142, 'omw': mine()['on_my_way']}])
    del rpcs['clock_in']
    ph = Phone(open_app, kind='employee', signed_in=True, rpcs=rpcs)
    ph.button('Start job').click()
    expect(ph.page.get_by_text("The job is started, but you're not clocked in: Not found")).to_be_visible()


def test_a_tick_that_does_not_save_comes_back_off(open_app):
    ph = Phone(open_app, status='in_progress')
    ph.fail = 'job_tick'
    box = ph.page.get_by_role('checkbox', name='Replace kitchen faucet')
    box.click()
    expect(ph.page.get_by_role('alert')).to_contain_text('No signal')
    expect(box).not_to_be_checked()


def test_something_extra_goes_to_the_office(open_app):
    ph = Phone(open_app, status='in_progress')
    ph.button('Send it to the office').click()
    ph.page.get_by_label('Message to the office').fill('Valve is rusted')
    ph.button('Send').click()
    expect(ph.page.get_by_text('Sent. Wait for the office before you do anything extra.')).to_be_visible()
    assert ph.did('job_extra')[0]['text'] == 'Valve is rusted'


def test_works_with_the_older_portal_answer(open_app):
    ph = Phone(open_app, old=True, scope=[{'kind': 'labor', 'description': 'Install pole', 'qty': 1, 'unit': 'job'}])
    expect(ph.page.get_by_text('Install pole')).to_be_visible()
    expect(ph.button('On my way')).to_have_count(0)
    ph.button('Start job').click()
    expect(ph.page.get_by_text('Add one after photo to finish')).to_be_visible()


@pytest.mark.parametrize('status', ['scheduled', 'in_progress', 'completed'])
def test_nothing_runs_off_the_side(open_app, status):
    ph = Phone(open_app, status=status, bring=[{'id': 'p', 'item': 'Half-inch-exterior-grade-plywood-' * 3, 'model': '', 'qty': 1, 'loaded': False}])
    expect(ph.page.locator('.wohead h1')).to_be_visible()
    assert ph.page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0
