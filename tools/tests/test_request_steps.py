"""The job page: Review > Price > Estimate > Work order > Bill, one step on screen at a time, saving as you go."""
import copy
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE

REQ_ID = '66666666-6666-4666-8666-666666666666'
SETTINGS = {'id': 1, 'business_name': 'RWT', 'business_phone': '803-555-0000', 'hourly_rate': 75, 'trip_charge': 50, 'min_charge': 125,
            'material_markup_pct': 20, 'default_markup_pct': 25, 'default_deposit_pct': 50, 'tax_rate_pct': 0,
            'agreement_text': 'RESIDENTIAL SERVICE AGREEMENT\n\n1. Terms.'}
TASKS = [{'id': 'a', 'title': 'Install pole', 'qty': 3, 'unit': 'hr', 'materials': 100}, {'id': 'b', 'title': 'Patch wall', 'hours': 2}]
MARCUS = {'id': 's1', 'name': 'Marcus Reed', 'trades': 'Plumbing', 'phone': '803-555-0144', 'email': 'marcus@example.com', 'active': True}
JOB = {'id': REQ_ID, 'number': 102, 'status': 'new', 'source': 'website', 'property_kind': 'homeowner', 'client_role': 'homeowner',
       'description': 'Kitchen faucet drips all day. Also a hole in the hallway drywall.', 'urgency': 'Flexible', 'work_types': ['Plumbing'],
       'internal_notes': None, 'parts': [], 'scope': [], 'answers': {}, 'track_token': 't', 'created_at': '2026-12-16T00:00:00Z',
       'customers': {'id': 'c1', 'name': 'Dana Whitfield', 'phone': '803-555-0123', 'email': 'dana@example.com'},
       'properties': {'id': 'p1', 'address': '9 Main St', 'town': 'Clover', 'paint_colors': [], 'appliances': []},
       'assignments': [], 'estimates': [], 'jobs': [], 'invoices': [], 'request_questions': [], 'activity': []}


def estimate(status='draft', **more):
    return {'id': 'est-1', 'number': 7, 'status': status, 'token': 'tok', 'created_at': '2026-12-16T00:00:00Z', 'assignment_id': None,
            'scope_text': '', 'markup_pct': 25, 'tax_rate_pct': 0, 'deposit_pct': 50, 'valid_until': '2027-01-15', 'agreement_text': '',
            'estimate_items': [], 'signatures': [], 'time_proposals': [], **more}


def line(description, price, **more):
    return {'id': description, 'sort': 0, 'kind': 'labor', 'description': description, 'qty': 1, 'unit': 'job', 'unit_cost': 0, 'unit_price': price, 'taxable': False, **more}


class Job:
    """The job page open on one job, with a pretend database that remembers what was saved."""

    def __init__(self, open_app, width=1280, subs=(MARCUS,), settings=None, **job):
        self.row = {**copy.deepcopy(JOB), **copy.deepcopy(job)}
        self.writes, self.fail = [], None
        self.app = open_app(signed_in=True, admin=True, width=width,
                            tables={'requests': [self.row], 'settings': [{**SETTINGS, **(settings or {})}], 'subcontractors': list(subs)})
        self.page = self.app.page
        self.page.route(SUPABASE + '/rest/v1/**', self.answer)
        self.open()

    def open(self):
        self.app.open(f'/request/{REQ_ID}')
        expect(self.page.get_by_role('navigation', name='Job steps')).to_be_visible()

    def answer(self, route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if req.method not in ('PATCH', 'POST', 'DELETE') or table.startswith('rpc/'):
            return route.fallback()
        body = req.post_data_json if req.method != 'DELETE' else None
        if self.fail == table:
            return route.fulfill(status=500, headers={**CORS, 'content-type': 'application/json'}, body='{"message": "The internet went away"}')
        self.writes.append((req.method, table, body))
        out = []
        if table == 'requests':
            self.row.update(body)
        elif table in ('estimates', 'assignments'):
            rows = self.row[table]
            if req.method == 'POST':
                fresh = estimate(id=f'est-{len(rows) + 1}', number=7 + len(rows)) if table == 'estimates' else {
                    'id': 'as-1', 'token': 'sub-link', 'status': 'sent', 'created_at': '2026-12-17T00:00:00Z', 'subcontractors': MARCUS, 'sub_price_items': []}
                out = {**fresh, **body}
                rows.append(out)
            else:
                allowed = [s for s in ('draft', 'sent', 'viewed', 'signed') if s in req.url.split('status=')[-1]] if 'status=eq' in req.url or 'status=in' in req.url else None
                out = [r for r in rows if r['id'] in req.url and (allowed is None or r['status'] in allowed)]
                for r in out:
                    r.update(body)
        elif table == 'estimate_items':
            if req.method == 'POST':
                next(e for e in self.row['estimates'] if e['id'] == body[0]['estimate_id'])['estimate_items'] = [{'id': str(i), **x} for i, x in enumerate(body)]
            else:
                next(e for e in self.row['estimates'] if e['id'] in req.url)['estimate_items'] = []
        route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(out))

    def step(self, name):
        return self.page.get_by_role('navigation', name='Job steps').get_by_role('button', name=name)

    def on(self, name):
        expect(self.page.locator('.rqsteps [aria-current=step]')).to_contain_text(name)

    def button(self, name):
        return self.page.get_by_role('button', name=name)

    def heading(self, name):
        return self.page.get_by_role('heading', name=name)

    def saved(self, table):
        return [b for m, t, b in self.writes if t == table and m != 'DELETE']


def prices(items):
    return [(i['description'], i['qty'], i['unit_price']) for i in items]


# ----- 1. Review -----

def test_a_new_request_opens_on_review_with_tasks_from_their_words(open_app):
    job = Job(open_app)
    job.on('Review')
    tasks = job.page.locator('.rqtasks li')
    expect(tasks).to_have_count(2)
    expect(tasks.nth(0)).to_contain_text('Kitchen faucet drips all day')
    expect(tasks.nth(1)).to_contain_text('A hole in the hallway drywall')
    expect(job.heading('Hours and materials')).to_have_count(0)     # one step at a time
    job.page.wait_for_timeout(1000)
    assert not job.writes                                            # looking at a request changes nothing
    job.button('Next: price it').click()
    job.on('Price')
    assert [t['title'] for t in job.row['scope']] == ['Kitchen faucet drips all day', 'A hole in the hallway drywall']


def test_tasks_can_be_added_edited_and_removed_and_save_themselves(open_app):
    job = Job(open_app)
    page = job.page
    page.get_by_label('Add a task').fill('Swap the shutoff valve')
    page.keyboard.press('Enter')
    job.button('Edit task 1').click()
    page.get_by_label('Task', exact=True).fill('Replace kitchen faucet')
    page.get_by_label('Details for whoever does it').fill('We supply the faucet')
    job.button('Done').click()
    job.button('Edit task 2').click()
    job.button('Remove task').click()
    page.wait_for_function('() => document.querySelector(".rqsaved").textContent === "Saved as you go"')
    page.wait_for_timeout(1100)
    assert [(t['title'], t['detail']) for t in job.row['scope']] == [('Replace kitchen faucet', 'We supply the faucet'), ('Swap the shutoff valve', '')]


def test_review_needs_a_task_before_next(open_app):
    job = Job(open_app, description='')
    job.button('Next: price it').click()
    expect(job.page.get_by_role('alert')).to_contain_text('Add at least one task first')
    job.on('Review')


def test_private_notes_save_themselves(open_app):
    job = Job(open_app)
    job.page.get_by_label('Private notes').fill('Side door. Dog in the yard.')
    job.step('Bill').click()
    job.on('Bill')
    assert job.row['internal_notes'] == 'Side door. Dog in the yard.'


def test_a_failed_save_says_so_and_is_tried_again(open_app):
    job = Job(open_app)
    job.fail = 'requests'
    job.button('Next: price it').click()
    expect(job.page.get_by_role('alert')).to_contain_text('Not saved yet: The internet went away')
    job.on('Review')
    job.fail = None
    job.button('Next: price it').click()
    job.on('Price')
    assert len(job.row['scope']) == 2


def test_decline_and_reopen(open_app):
    job = Job(open_app)
    job.page.once('dialog', lambda d: d.accept())
    job.button('Decline this request').click()
    expect(job.page.get_by_text('This request is declined or cancelled.')).to_be_visible()
    assert job.row['status'] == 'cancelled'
    job.button('Reopen it').click()
    expect(job.button('Decline this request')).to_be_visible()
    assert job.row['status'] == 'new'


# ----- 2. Price: me -----

def test_two_boxes_a_task_make_the_price(open_app):
    job = Job(open_app)
    page = job.page
    job.button('Next: price it').click()
    page.get_by_label('Hours for Kitchen faucet drips all day').fill('1.5')
    page.get_by_label('Materials for Kitchen faucet drips all day').fill('140')
    row = page.locator('.rqprices > div', has_text='Kitchen faucet')
    expect(row.locator('.amt')).to_have_text('$280.50')              # 1.5 x $75 + $140 + 20%
    expect(page.locator('.rqtotals .big')).to_contain_text('$330.50')   # plus the $50 trip
    expect(page.get_by_text('No price yet on: A hole in the hallway drywall.')).to_be_visible()
    job.button('Next: check the estimate').click()
    job.on('Estimate')
    est, = job.row['estimates']
    assert prices(est['estimate_items']) == [('Kitchen faucet drips all day', 1.5, 75), ('Materials: Kitchen faucet drips all day', 1, 168), ('Trip charge', 1, 50)]
    assert est['deposit_pct'] == 50 and est['scope_text'] == '1. Kitchen faucet drips all day\n2. A hole in the hallway drywall'
    expect(page.get_by_text('No price on: A hole in the hallway drywall.')).to_be_visible()


def test_price_is_needed_before_the_estimate(open_app):
    job = Job(open_app)
    job.button('Next: price it').click()
    job.button('Next: check the estimate').click()
    expect(job.page.get_by_role('alert')).to_contain_text('Put hours or materials on at least one task first')
    assert not job.row['estimates']


def test_rates_changed_for_one_job_are_still_there_after_a_reload(open_app):
    job = Job(open_app, scope=TASKS)
    page = job.page
    job.button('Next: price it').click()
    job.button('Change for this job').click()
    page.get_by_label('$ an hour').fill('90')
    page.get_by_label('% on materials').fill('35')
    page.get_by_label('Deposit %').fill('30')
    job.button('Next: check the estimate').click()
    job.on('Estimate')
    assert [i['unit_price'] for i in job.row['estimates'][0]['estimate_items']] == [90, 135, 90, 50]
    page.reload()
    job.on('Estimate')
    job.step('Price').click()
    expect(page.locator('.rqratelist')).to_have_text('$90.00 an hour35% on materials30% deposit')
    expect(page.locator('.rqtotals .big')).to_contain_text('$635.00')
    assert len(job.row['estimates']) == 1


def test_changing_a_task_updates_the_draft_estimate(open_app):
    job = Job(open_app, scope=TASKS)
    job.button('Next: price it').click()
    job.button('Next: check the estimate').click()
    job.on('Estimate')
    job.step('Review').click()
    job.button('Edit task 2').click()
    job.page.get_by_label('Task', exact=True).fill('Patch and paint wall')
    job.step('Estimate').click()
    job.on('Estimate')
    expect(job.page.locator('.rqlines').first).to_contain_text('Patch and paint wall')
    est, = job.row['estimates']
    assert 'Patch and paint wall' in [i['description'] for i in est['estimate_items']] and est['scope_text'].endswith('2. Patch and paint wall')


def test_add_a_dump_fee_and_it_survives_a_reload(open_app):
    job = Job(open_app, scope=TASKS)
    page = job.page
    job.button('Next: price it').click()
    job.button('Add something else, like a dump fee').click()
    page.get_by_label('What it is').fill('Dump fee')
    page.get_by_label('Your cost').fill('40')
    page.get_by_label('Price', exact=True).fill('60')
    job.button('Next: check the estimate').click()
    job.on('Estimate')
    assert prices(job.row['estimates'][0]['estimate_items'])[-1] == ('Dump fee', 1, 60)
    page.reload()
    job.step('Price').click()
    expect(page.get_by_label('What it is')).to_have_value('Dump fee')
    expect(page.get_by_label('Hours for Install pole')).to_have_value('3')


def test_hand_written_lines_are_kept_as_they_are(open_app):
    job = Job(open_app, status='priced', scope=TASKS, estimates=[estimate(estimate_items=[line('Everything, one price', 900, unit_cost=300)])])
    job.on('Estimate')
    job.step('Price').click()
    expect(job.heading('Every line')).to_be_visible()
    expect(job.page.get_by_label('Description')).to_have_value('Everything, one price')
    job.page.get_by_label('Markup %').fill('50')
    job.button('Apply to every line').click()
    expect(job.page.get_by_label('Price', exact=True)).to_have_value('450')
    job.page.once('dialog', lambda d: d.accept())
    job.button('Go back to hours and rates').click()
    expect(job.page.get_by_label('Hours for Install pole')).to_have_value('3')


# ----- 2. Price: a sub -----

def test_send_it_to_a_sub(open_app):
    job = Job(open_app, scope=TASKS)
    page = job.page
    page.get_by_label('Send it to a sub').check()
    job.button('Next: pick a sub').click()
    expect(page.get_by_text('Hours and materials')).to_have_count(0)
    page.get_by_label('Marcus Reed').check()
    page.get_by_label('Note, if you need one').fill('Home after 3')
    expect(job.button('Text it to Marcus')).to_be_visible()
    job.button("Just make the link, I'll send it myself").click()
    expect(page.get_by_text('Sent, not opened yet')).to_be_visible()
    assert job.saved('assignments') == [{'request_id': REQ_ID, 'sub_id': 's1', 'message': 'Home after 3'}]
    assert job.row['status'] == 'assigned'


def priced_by_marcus():
    return {'id': 'as-1', 'token': 'sub-link', 'sub_id': 's1', 'status': 'priced', 'created_at': '2026-12-17T00:00:00Z', 'subcontractors': MARCUS,
            'sub_price_items': [{'id': 'i1', 'sort': 0, 'kind': 'labor', 'description': 'Install pole', 'qty': 1, 'unit': 'job', 'unit_cost': 400}]}


def test_use_a_subs_price(open_app):
    job = Job(open_app, status='priced', scope=TASKS, assignments=[priced_by_marcus()])
    job.on('Price')
    expect(job.page.get_by_text('Marcus charges')).to_be_visible()
    job.button("Use Marcus's price").click()
    expect(job.heading("Marcus Reed's price, plus yours")).to_be_visible()
    expect(job.page.locator('.rqtotals .big')).to_contain_text('$500.00')      # $400 and 25%
    est, = job.row['estimates']
    assert est['assignment_id'] == 'as-1' and prices(est['estimate_items']) == [('Install pole', 1, 500)]
    job.button('Next: check the estimate').click()
    expect(job.page.locator('.rqlines').first).not_to_contain_text('400')


def test_a_question_from_the_sub_can_be_answered_on_the_price_step(open_app):
    asked = {'id': 'q1', 'assignment_id': 'as-1', 'question': 'Gas or electric?', 'answer': None, 'created_at': '2026-12-17T00:00:00Z'}
    job = Job(open_app, status='assigned', scope=TASKS, assignments=[{**priced_by_marcus(), 'status': 'viewed', 'sub_price_items': []}], request_questions=[asked])
    job.on('Price')
    expect(job.page.get_by_text('Gas or electric?')).to_be_visible()
    job.page.get_by_placeholder('They called? Type their answer here').fill('Gas')
    job.button('Answer for them').click()
    job.page.wait_for_timeout(300)
    assert job.saved('request_questions')[0]['answer'] == 'Gas'


# ----- 3. Estimate -----

def ready(open_app, **more):
    job = Job(open_app, **{'scope': TASKS, **more})
    job.button('Next: price it').click()
    job.button('Next: check the estimate').click()
    job.on('Estimate')
    return job


def test_send_locks_the_estimate(open_app):
    job = ready(open_app)
    job.page.once('dialog', lambda d: d.accept())
    job.button('Just email it').click()
    expect(job.heading('Waiting for Dana to sign')).to_be_visible()
    assert job.row['estimates'][0]['status'] == 'sent' and job.row['status'] == 'estimate_sent'
    job.step('Price').click()
    expect(job.heading('Dana has this price')).to_be_visible()
    expect(job.page.get_by_label('Hours for Install pole')).to_have_count(0)
    # tasks can still be corrected for the crew, without touching what the client was sent
    before = copy.deepcopy(job.row['estimates'][0])
    job.step('Review').click()
    job.button('Edit task 1').click()
    job.page.get_by_label('Task', exact=True).fill('Install flag pole')
    job.step('Estimate').click()
    job.on('Estimate')
    assert job.row['scope'][0]['title'] == 'Install flag pole' and job.row['estimates'] == [before]


def test_saying_no_to_the_question_sends_nothing(open_app):
    job = ready(open_app)
    job.page.once('dialog', lambda d: d.dismiss())
    job.button('Just email it').click()
    job.page.wait_for_timeout(300)
    assert job.row['estimates'][0]['status'] == 'draft'


def test_change_the_price_after_sending(open_app):
    job = Job(open_app, status='estimate_sent', scope=TASKS, estimates=[estimate('viewed', estimate_items=[line('Install pole', 500)])])
    expect(job.heading('Dana opened it, not signed yet')).to_be_visible()
    job.page.once('dialog', lambda d: d.accept())
    job.button('Change the price').click()
    job.on('Price')
    old, new = job.row['estimates']
    assert old['status'] == 'void' and new['status'] == 'draft' and prices(new['estimate_items']) == [('Install pole', 1, 500)]


def test_an_estimate_signed_a_moment_ago_is_left_alone(open_app):
    job = Job(open_app, status='estimate_sent', scope=TASKS, estimates=[estimate('sent', estimate_items=[line('Install pole', 500)])])
    job.row['estimates'][0]['status'] = 'signed'
    job.page.once('dialog', lambda d: d.accept())
    job.button('Change the price').click()
    expect(job.page.get_by_role('alert')).to_contain_text('left alone')
    assert [e['status'] for e in job.row['estimates']] == ['signed']


def test_words_and_agreement_can_be_changed(open_app):
    job = ready(open_app)
    page = job.page
    job.button('Change what it covers').click()
    page.get_by_label('What it covers', exact=True).fill('Pole in the yard, wall patched and painted')
    job.button('Change agreement').click()
    page.get_by_label('Agreement text').fill('MY OWN TERMS')
    job.step('Bill').click()
    job.on('Bill')
    est = job.row['estimates'][0]
    assert est['scope_text'] == 'Pole in the yard, wall patched and painted' and est['agreement_text'] == 'MY OWN TERMS'
    page.reload()
    expect(page.get_by_text('Pole in the yard, wall patched and painted')).to_be_visible()
    job.button('Put the standard one back').click()
    expect(page.get_by_text('Residential service agreement')).to_be_visible()


def test_commercial_agreement_shows_its_extra_terms(open_app):
    job = ready(open_app, property_kind='commercial', commercial_type='Restaurant / food service', business_name='Joe Diner', client_role='business_tenant')
    expect(job.page.get_by_text('Commercial service agreement')).to_be_visible()
    expect(job.page.get_by_text('Extra terms: RESTAURANT / FOOD SERVICE PROPERTY')).to_be_visible()


# ----- 4 and 5. Work order and bill -----

def test_work_order_waits_for_a_yes_which_can_be_given_by_hand(open_app):
    job = Job(open_app, scope=TASKS)
    job.step('Work order').click()
    expect(job.heading('The estimate comes first')).to_be_visible()
    job.page.once('dialog', lambda d: d.accept())
    job.button('Dana already said yes, go ahead').click()
    expect(job.heading('Bring')).to_be_visible()
    assert job.row['status'] == 'approved'


def test_signed_job_opens_on_the_work_order(open_app):
    signed = estimate('signed', estimate_items=[line('Install pole', 500)], time_proposals=[{'id': 't1', 'proposed_date': '2027-01-05', 'window_label': 'Morning', 'note': ''}])
    job = Job(open_app, status='approved', scope=TASKS, estimates=[signed])
    job.on('Work order')
    expect(job.page.get_by_role('radio', name='Tue, Jan 5')).to_be_checked()
    job.step('Estimate').click()
    expect(job.heading('Dana signed')).to_be_visible()
    expect(job.button('Change the price')).to_have_count(0)


def test_sub_waiting_for_pay_opens_on_the_bill(open_app):
    done = {'id': 'j1', 'token': 'w', 'status': 'completed', 'sub_id': 's1', 'sub_amount': 400, 'payout_status': 'submitted', 'scheduled_start': '2026-12-20T14:00:00Z',
            'created_at': '2026-12-18T00:00:00Z', 'subcontractors': MARCUS}
    job = Job(open_app, status='completed', scope=TASKS, jobs=[done])
    job.on('Bill')
    expect(job.heading('Check the photos and pay Marcus Reed')).to_be_visible()
    expect(job.button('Create final invoice')).to_be_visible()


# ----- everything else -----

def test_more_holds_status_activity_and_delete(open_app):
    job = Job(open_app)
    expect(job.button('Delete this job…')).to_have_count(0)
    job.button('More').click()
    sheet = job.page.get_by_role('dialog')
    expect(sheet.get_by_label('Status')).to_have_value('new')
    expect(sheet.get_by_text('Home profile')).to_be_visible()
    expect(sheet.get_by_role('button', name='Delete this job…')).to_be_visible()
    job.page.keyboard.press('Escape')
    expect(sheet).to_have_count(0)


def test_every_step_fits_a_phone(open_app):
    job = Job(open_app, width=390, scope=TASKS)
    for name in ('Review', 'Price', 'Estimate', 'Work order', 'Bill'):
        job.step(name).click()
        job.on(name)
        assert job.page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, name
        foot = job.page.locator('.rqfoot').bounding_box()
        tabs = job.page.locator('.tabbar').bounding_box()
        assert foot['y'] + foot['height'] <= tabs['y'] + 1, name
