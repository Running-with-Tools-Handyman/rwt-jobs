"""Office estimate: a draft is built one step at a time (Next / Back), saving as it goes, and sent at the end."""
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE

REQ_ID = '66666666-6666-4666-8666-666666666666'
OWNER = {'signed_in': True, 'admin': True}
SETTINGS = {'id': 1, 'business_name': 'RWT', 'business_phone': '803-555-0000', 'agreement_text': 'RESIDENTIAL SERVICE AGREEMENT\n\n1. Terms.'}
DRAFT = {'id': 'est-1', 'number': 7, 'status': 'draft', 'token': 'tok', 'request_id': REQ_ID, 'created_at': '2026-12-16T00:00:00Z',
         'scope_text': '1. Fix the sink', 'markup_pct': 25, 'tax_rate_pct': 0, 'deposit_pct': 50, 'valid_until': '2027-01-15',
         'agreement_text': '', 'estimate_items': [], 'signatures': [], 'time_proposals': []}
JOB = {'id': REQ_ID, 'number': 102, 'status': 'priced', 'source': 'phone', 'property_kind': 'commercial', 'commercial_type': 'Restaurant / food service',
       'business_name': 'Joe Diner', 'client_role': 'business_tenant', 'description': 'Leaking sink', 'urgency': 'Flexible', 'work_types': [],
       'internal_notes': None, 'parts': [], 'scope': [{'id': 'a', 'title': 'Fix the sink'}], 'answers': {}, 'track_token': 't', 'created_at': '2026-12-16T00:00:00Z',
       'customers': {'id': 'c1', 'name': 'Joe Owner', 'phone': '803-555-0123', 'email': None},
       'properties': {'id': 'p1', 'address': '9 Main St', 'town': 'Clover', 'paint_colors': [], 'appliances': []},
       'assignments': [], 'jobs': [], 'invoices': [], 'request_questions': [], 'activity': []}


def start(open_app, width=1280, agreement=None):
    draft = {**DRAFT, 'agreement_text': agreement if agreement is not None else ''}
    app = open_app(**OWNER, width=width, tables={'requests': [{**JOB, 'estimates': [draft]}], 'settings': [SETTINGS]})
    writes = []

    def handle(route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if req.method in ('PATCH', 'POST', 'DELETE') and not table.startswith('rpc/'):
            writes.append((req.method, table, req.post_data_json))
            return route.fulfill(status=201 if req.method == 'POST' else 204, headers={**CORS, 'content-type': 'application/json'}, body='[]' if req.method == 'POST' else '')
        return route.fallback()

    app.page.route(SUPABASE + '/rest/v1/**', handle)
    app.open(f'/request/{REQ_ID}')
    expect(app.page.get_by_text('Step 1 of 5')).to_be_visible()
    return app, writes


def next_btn(page):
    return page.get_by_role('button', name='Next:')


def test_draft_shows_one_step_at_a_time(open_app):
    app, _ = start(open_app)
    page = app.page
    expect(page.get_by_role('heading', name='Price lines')).to_be_visible()
    expect(page.get_by_text('Scope of work (client sees this)')).to_have_count(0)     # later steps are hidden
    expect(page.get_by_role('button', name='Send to client')).to_have_count(0)


def test_next_needs_a_priced_line_then_saves(open_app):
    app, writes = start(open_app)
    page = app.page
    next_btn(page).click()
    expect(page.get_by_text('Add at least one line with a description and a price first.')).to_be_visible()
    assert not writes
    page.locator('td[data-l=Description] input').fill('Replace sink trap')
    page.locator('td[data-l="Your cost"] input').fill('80')
    page.get_by_role('button', name='Apply 25% markup').click()
    expect(page.locator('td[data-l=Price] input')).to_have_value('100')
    next_btn(page).click()
    expect(page.get_by_text('Step 2 of 5')).to_be_visible()
    items = [w for w in writes if w[:2] == ('POST', 'estimate_items')]
    assert items and items[-1][2][0]['description'] == 'Replace sink trap' and items[-1][2][0]['unit_price'] == 100
    expect(page.get_by_text('Deposit to start (50%)')).to_be_visible()


def test_back_keeps_what_was_typed_and_review_lists_everything(open_app):
    app, _ = start(open_app)
    page = app.page
    page.locator('td[data-l=Description] input').fill('Replace sink trap')
    page.locator('td[data-l=Price] input').fill('150')
    next_btn(page).click()
    next_btn(page).click()
    expect(page.get_by_role('heading', name='Scope', exact=True)).to_be_visible()
    page.get_by_label('Scope of work (client sees this)').fill('Swap the trap under the bar sink')
    page.get_by_role('button', name='← Back').click()
    page.get_by_role('button', name='← Back').click()
    expect(page.locator('td[data-l=Description] input')).to_have_value('Replace sink trap')
    page.get_by_role('button', name='Review & send').click()        # finished steps can be jumped to from the step bar
    expect(page.get_by_text('Step 5 of 5')).to_be_visible()
    review = page.locator('.review')
    expect(review).to_contain_text('Replace sink trap')
    expect(review).to_contain_text('$150.00')
    expect(review).to_contain_text('Swap the trap under the bar sink')
    expect(page.get_by_role('button', name='Send to client →')).to_be_visible()


def test_agreement_step_shows_what_was_picked_for_the_job(open_app):
    agreement = 'COMMERCIAL SERVICE AGREEMENT\n\nADDITIONAL TERMS: RESTAURANT / FOOD SERVICE PROPERTY\na) x\n\nADDITIONAL TERMS: LEASED SPACE\na) y\n'
    app, _ = start(open_app, agreement=agreement)
    page = app.page
    page.locator('td[data-l=Description] input').fill('Replace sink trap')
    page.locator('td[data-l=Price] input').fill('150')
    for _ in range(3):
        next_btn(page).click()
    expect(page.get_by_text('Step 4 of 5')).to_be_visible()
    picked = page.locator('.wizard')
    expect(picked).to_contain_text('Picked for this job: Commercial · Restaurant / food service · Joe Diner · client is')
    expect(page.get_by_text('COMMERCIAL SERVICE AGREEMENT', exact=True)).to_be_visible()
    expect(page.get_by_text('Extra terms: RESTAURANT / FOOD SERVICE PROPERTY')).to_be_visible()
    expect(page.get_by_text('Extra terms: LEASED SPACE')).to_be_visible()


def test_send_marks_it_sent(open_app):
    app, writes = start(open_app)
    page = app.page
    page.locator('td[data-l=Description] input').fill('Replace sink trap')
    page.locator('td[data-l=Price] input').fill('150')
    for _ in range(4):
        next_btn(page).click()
    page.once('dialog', lambda d: d.accept())
    page.get_by_role('button', name='Send to client →').click()
    page.wait_for_timeout(500)
    assert any(m == 'PATCH' and t == 'estimates' and (b or {}).get('status') == 'sent' for m, t, b in writes)
    assert any(m == 'PATCH' and t == 'requests' and (b or {}).get('status') == 'estimate_sent' for m, t, b in writes)


def test_job_progress_strip(open_app):
    app, _ = start(open_app)
    strip = app.page.get_by_role('navigation', name='Job progress')
    expect(strip).to_contain_text('✓ Scope')
    expect(strip).to_contain_text('✓ Sub price')        # a draft estimate means the sub step is behind us
    expect(strip.locator('[aria-current=step]')).to_have_text('4. Estimate')


def test_phone_steps_fit(open_app):
    app, _ = start(open_app, width=390)
    page = app.page
    width = page.evaluate("document.querySelector('.wizsteps').scrollWidth - document.querySelector('.wizsteps').clientWidth")
    assert width <= 0
