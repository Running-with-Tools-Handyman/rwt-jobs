"""Office "New request": homeowner vs commercial property, and the commercial type, are saved and shown on the job."""
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE

REQ_ID = '55555555-5555-4555-8555-555555555555'
OWNER = {'signed_in': True, 'admin': True}


def catch_inserts(app):
    """Answer the three inserts the form makes and keep what was sent, so the test can read it."""
    sent = {}

    def handle(route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if req.method != 'POST' or table not in ('customers', 'properties', 'requests'):
            return route.fallback()
        sent[table] = req.post_data_json
        body = {'id': REQ_ID if table == 'requests' else f'{table}-1'}
        route.fulfill(status=201, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(body))

    app.page.route(SUPABASE + '/rest/v1/**', handle)
    return sent


def fill_basics(page):
    page.locator('input[autocomplete=given-name]').fill('Pat')
    page.locator('input[autocomplete=family-name]').fill('Manager')
    page.locator('xpath=//label[text()="Phone"]/following-sibling::input').fill('803-555-0123')
    page.locator('form textarea').first.fill('Leaking sink in the break room')
    page.locator('input[autocomplete=off]').first.fill('9 Main St')
    page.locator('input[autocomplete=address-level2]').fill('Clover')
    page.locator('select[autocomplete=address-level1]').select_option('SC')
    page.locator('input[autocomplete=postal-code]').fill('29710')
    page.keyboard.press('Escape')


def test_new_request_defaults_to_homeowner(open_app):
    app = open_app(**OWNER)
    app.open('/new')
    page = app.page
    expect(page.get_by_role('button', name='Homeowner', exact=True)).to_have_attribute('aria-pressed', 'true')
    expect(page.get_by_text('Type of commercial property')).to_have_count(0)
    expect(page.get_by_text('Homeowner First name')).to_be_visible()


def test_commercial_request_saves_type(open_app):
    # Catches: commercial jobs saved without their type, or the type kept after switching back to homeowner.
    app = open_app(**OWNER)
    sent = catch_inserts(app)
    app.open('/new')
    page = app.page
    page.get_by_role('button', name='Commercial property').click()
    expect(page.get_by_text('Contact First name')).to_be_visible()
    kind = page.locator('#commercial-type')
    expect(kind).to_be_visible()
    for t in ['Office', 'Retail', 'Mixed-use', 'Restaurant / food service', 'Industrial / warehouse', 'Other']:
        expect(kind.locator('option', has_text=t)).to_have_count(1)
    kind.select_option('Retail')
    page.locator('#business-name').fill('Main St Dental')
    fill_basics(page)
    page.get_by_role('button', name='Create request').click()
    app.wait_for_screen(f'/request/{REQ_ID}')
    assert sent['requests']['property_kind'] == 'commercial'
    assert sent['requests']['commercial_type'] == 'Retail'
    assert sent['requests']['business_name'] == 'Main St Dental'
    assert sent['requests']['client_role'] == 'building_owner'


def test_homeowner_request_drops_commercial_type(open_app):
    app = open_app(**OWNER)
    sent = catch_inserts(app)
    app.open('/new')
    page = app.page
    page.get_by_role('button', name='Commercial property').click()
    page.locator('#commercial-type').select_option('Office')
    page.locator('#business-name').fill('Old Co')
    page.get_by_role('button', name='Homeowner', exact=True).click()
    expect(page.locator('#commercial-type')).to_have_count(0)
    fill_basics(page)
    page.get_by_role('button', name='Create request').click()
    app.wait_for_screen(f'/request/{REQ_ID}')
    assert sent['requests']['property_kind'] == 'homeowner'
    assert sent['requests']['commercial_type'] is None
    assert sent['requests']['business_name'] is None
    assert sent['requests']['client_role'] == 'homeowner'


JOB = {'id': REQ_ID, 'number': 101, 'status': 'new', 'source': 'phone', 'property_kind': 'commercial', 'commercial_type': 'Retail', 'business_name': 'Main St Dental',
       'description': 'Leaking sink', 'urgency': 'Flexible', 'work_types': [], 'internal_notes': None, 'parts': [], 'scope': [],
       'answers': {}, 'track_token': 't', 'created_at': '2026-12-16T00:00:00Z',
       'customers': {'id': 'c1', 'name': 'Pat Manager', 'phone': '803-555-0123', 'email': None},
       'properties': {'id': 'p1', 'address': '9 Main St', 'town': 'Clover', 'paint_colors': [], 'appliances': []},
       'assignments': [], 'estimates': [], 'jobs': [], 'invoices': [], 'request_questions': [], 'activity': []}


def test_job_shows_commercial_type(open_app):
    app = open_app(**OWNER, tables={'requests': [JOB], 'settings': [{'id': 1, 'business_name': 'RWT'}]})
    app.open(f'/request/{REQ_ID}')
    expect(app.page.get_by_text('Commercial · Retail · Main St Dental')).to_be_visible()


def open_job(open_app, **extra):
    app = open_app(**OWNER, tables={'requests': [{**JOB, **extra}], 'settings': [{'id': 1, 'business_name': 'RWT'}]})
    app.open(f'/request/{REQ_ID}')
    expect(app.page.locator('.rqquote')).to_have_text('Leaking sink')
    return app.page


def words_on_every_step(page):
    """What the job page says on all five steps and behind More (the job, not the sidebar)."""
    seen = []
    for step in ('Review', 'Price', 'Estimate', 'Work order', 'Bill'):
        page.get_by_role('navigation', name='Job steps').get_by_role('button', name=step).click()
        expect(page.locator('.rqsteps [aria-current=step]')).to_contain_text(step)
        seen.append(page.locator('.rq').inner_text())
    page.get_by_role('button', name='More', exact=True).click()
    seen.append(page.get_by_role('dialog').inner_text())
    return ' '.join(seen).lower()


def test_commercial_job_says_client_and_building(open_app):
    # Catches: homeowner wording left on a commercial job.
    page = open_job(open_app)
    expect(page.get_by_role('heading', name='Main St Dental')).to_be_visible()
    said = words_on_every_step(page)
    assert 'client job tracker' in said and 'property profile' in said
    assert 'homeowner' not in said


def test_homeowner_job_keeps_homeowner_words(open_app):
    page = open_job(open_app, property_kind='homeowner', commercial_type=None, business_name=None)
    said = words_on_every_step(page)
    assert 'homeowner job tracker' in said and 'home profile' in said


def test_client_choices_follow_property_kind(open_app):
    app = open_app(**OWNER)
    app.open('/new')
    page = app.page
    role = page.locator('#client-role')
    expect(role.locator('option')).to_have_text(['Homeowner (lives there)', 'Landlord / property manager', 'Buying or selling (realtor job)'])
    page.get_by_role('button', name='Commercial property').click()
    expect(role.locator('option')).to_have_text(['Building owner', 'Business tenant (leases the space)', 'Property manager'])
    expect(role).to_have_value('building_owner')
