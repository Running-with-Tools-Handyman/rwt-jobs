"""Office "Add project": work agreed outside the request/estimate flow goes straight into the job list."""
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE
from test_new_request import fill_basics

REQ_ID = '66666666-6666-4666-8666-666666666666'
OWNER = {'signed_in': True, 'admin': True}


def catch_inserts(app):
    """Answer the inserts the form makes and keep what was sent, so the test can read it."""
    sent = {}

    def handle(route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if req.method != 'POST' or table not in ('customers', 'properties', 'requests', 'jobs', 'activity'):
            return route.fallback()
        sent.setdefault(table, []).append(req.post_data_json)
        body = {'id': REQ_ID if table == 'requests' else f'{table}-1'}
        route.fulfill(status=201, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(body))

    app.page.route(SUPABASE + '/rest/v1/**', handle)
    return sent


def test_dashboard_and_sidebar_offer_add_project(open_app):
    app = open_app(**OWNER)
    app.open('/')
    page = app.page
    expect(page.get_by_role('link', name='+ Add project')).to_be_visible()
    expect(page.get_by_role('link', name='+ New request')).to_be_visible()
    expect(page.locator('aside').get_by_role('link', name='Add project')).to_have_count(1)


def test_agreed_project_skips_to_scheduling(open_app):
    # Catches: a phone-agreed job landing back at "New" instead of "To schedule", or losing the price.
    app = open_app(**OWNER)
    sent = catch_inserts(app)
    app.open('/new-project')
    page = app.page
    expect(page.get_by_role('heading', name='Add project')).to_be_visible()
    expect(page.get_by_role('button', name='Agreed, needs a date')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#start-date')).to_have_count(0)
    fill_basics(page)
    page.locator('#price').fill('$2,500')
    page.get_by_role('button', name='Add project').click()
    app.wait_for_screen(f'/request/{REQ_ID}')
    r = sent['requests'][0]
    assert r['status'] == 'approved'
    assert r['source'] == 'agreed by phone call'
    assert '$2,500.00' in r['internal_notes']
    assert 'jobs' not in sent
    assert any(a.get('event') == 'Project added by office' and 'price $2,500.00' in a.get('detail', '') for a in sent['activity'])


def test_scheduled_commercial_project_makes_work_order(open_app):
    app = open_app(**OWNER)
    sent = catch_inserts(app)
    app.open('/new-project')
    page = app.page
    page.get_by_role('button', name='Commercial property').click()
    page.locator('#commercial-type').select_option('Office')
    page.locator('#business-name').fill('Main St Dental')
    fill_basics(page)
    page.locator('#agreed-by').select_option('in person')
    page.get_by_role('button', name='Scheduled', exact=True).click()
    page.get_by_role('button', name='Add project').click()
    page.wait_for_timeout(300)
    assert 'requests' not in sent   # a scheduled project needs its date before it saves
    page.locator('#start-date').fill('2027-01-05')
    page.get_by_role('button', name='Add project').click()
    app.wait_for_screen(f'/request/{REQ_ID}')
    r = sent['requests'][0]
    assert r['status'] == 'scheduled'
    assert r['property_kind'] == 'commercial' and r['commercial_type'] == 'Office' and r['business_name'] == 'Main St Dental'
    job = sent['jobs'][0]
    assert job['request_id'] == REQ_ID and job['status'] == 'scheduled' and job['sub_id'] is None
    assert job['scheduled_start'].startswith('2027-01-05')


def test_new_request_points_to_add_project(open_app):
    app = open_app(**OWNER)
    app.open('/new')
    app.page.get_by_role('link', name='Add it as a project').click()
    expect(app.page.get_by_role('heading', name='Add project')).to_be_visible()
