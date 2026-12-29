"""The demo copy (/demo/): made-up data only, nothing sent to the real backend, changes that stick until Start over."""
import datetime
import os


import pytest
from playwright.sync_api import expect

from conftest import DIST, SUPABASE

DEMO = os.path.join(DIST, 'demo')


def files(folder):
    for root, _, names in os.walk(folder):
        for n in names:
            if n.endswith(('.js', '.html', '.css')):
                with open(os.path.join(root, n), encoding='utf-8') as f:
                    yield n, f.read()


@pytest.fixture
def demo(browser, base):
    ctx = browser.new_context(viewport={'width': 1366, 'height': 900}, timezone_id='America/New_York')
    page = ctx.new_page()
    page.asked, page.errors = [], []
    page.on('request', lambda r: page.asked.append(r.url))
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' and 'demo' in m.text else None)
    page.route(lambda u: not u.startswith((base, 'blob:', 'data:')), lambda r: r.abort())
    page.base = base + "/demo/"
    yield page
    assert not page.errors
    assert not [u for u in page.asked if u.startswith(SUPABASE) or 'demo.invalid' in u]
    ctx.close()


def view(page, name):
    with page.expect_navigation():
        page.get_by_label('View as').select_option(label=name)


def test_the_real_app_and_the_demo_are_kept_apart(base):
    real = [t for n, t in files(os.path.join(DIST, 'assets'))]
    assert not any('rwt-demo:' in t or 'demo.invalid' in t for t in real), 'demo code got into the real app'
    for name, text in files(os.path.join(DEMO, 'assets')):
        for secret in ('egjkkbgirefvpqealihs', 'sb_publishable_s3D6', '941-4573', '3149414573', 'claude.ai/artifact'):
            assert secret not in text, f'{secret} is in demo/{name}'


@pytest.mark.parametrize('day', ['2027-01-01', '2027-02-06', '2027-03-02', '2028-02-29'])
def test_it_looks_current_on_any_day(demo, day):
    """A holiday, a weekend, the start of a month and a leap day."""
    demo.clock.install(time=datetime.datetime.fromisoformat(day + 'T15:30:00+00:00'))
    demo.goto(demo.base)
    expect(demo.get_by_role('heading', name='Today', exact=True)).to_be_visible()
    expect(demo.get_by_text('Good morning, Alex.')).to_be_visible()
    demo.goto(demo.base + '#/commercial')
    expect(demo.get_by_role('heading', name='Commercial projects')).to_be_visible()
    text = demo.locator('#root').inner_text()
    assert 'NaN' not in text and 'undefined' not in text and 'Invalid Date' not in text


def test_a_signature_sticks_until_start_over(demo):
    demo.goto(demo.base)
    view(demo, 'Homeowner: estimate to sign')
    expect(demo.get_by_text('AWAITING APPROVAL', exact=False)).to_be_visible()
    day = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
    demo.locator('input[type=date]').first.fill(day)
    demo.get_by_role('checkbox').check()
    demo.locator('label:text-is("Print your full name") + input').fill('Carol Hutchins')
    box = demo.locator('canvas').bounding_box()
    demo.locator('canvas').scroll_into_view_if_needed()
    box = demo.locator('canvas').bounding_box()
    demo.mouse.move(box['x'] + 30, box['y'] + 40); demo.mouse.down()
    demo.mouse.move(box['x'] + 160, box['y'] + 80, steps=8); demo.mouse.up()
    demo.get_by_role('button', name='Sign & approve').click()
    expect(demo.get_by_text('Awaiting approval')).to_have_count(0)
    view(demo, 'Homeowner: job tracker')
    expect(demo.get_by_text('Review & sign your estimate')).to_have_count(0)
    demo.get_by_role('button', name='Start over').click()
    expect(demo.get_by_role('heading', name='Today', exact=True)).to_be_visible()
    view(demo, 'Homeowner: job tracker')
    expect(demo.get_by_text('Review & sign your estimate')).to_be_visible()


@pytest.mark.parametrize('name, sees', [
    ('Owner: Commercial dashboard', 'Commercial projects'), ('Employee: my jobs and hours', 'Hi Nate'), ('Sub: job list', 'Hi Dale'),
    ('Homeowner account', 'Hi Carol'), ('Landlord account', 'Hi Carla'), ('Realtor account', 'Hi Simone'), ('New customer: ask for a quote', "Let's start fixing"),
])
def test_view_as(demo, name, sees):
    demo.goto(demo.base)
    view(demo, name)
    expect(demo.get_by_role('heading', name=sees)).to_be_visible()


def test_the_demo_does_not_touch_the_real_sign_in(demo, base):
    demo.goto(base + "/")
    demo.evaluate("localStorage.setItem('sb-egjkkbgirefvpqealihs-auth-token', 'mine')")
    demo.goto(demo.base)
    expect(demo.get_by_role('heading', name='Today', exact=True)).to_be_visible()
    demo.get_by_role('button', name='Start over').click()
    expect(demo.get_by_role('heading', name='Today', exact=True)).to_be_visible()
    demo.goto(base + "/cal.html")
    assert demo.evaluate("localStorage.getItem('sb-egjkkbgirefvpqealihs-auth-token')") == 'mine'


def test_an_employee_drives_over_and_clocks_in(demo):
    demo.goto(demo.base)
    view(demo, 'Employee: my jobs and hours')
    demo.get_by_role('button', name='On my way').first.click()
    demo.get_by_role('button', name='Send: on my way').click()
    demo.locator('button:enabled', has_text='Clock in').first.click()
    expect(demo.get_by_role('button', name='Clock out')).to_be_visible()
    view(demo, 'Owner: handyman dashboard')
    expect(demo.get_by_text('Nate B.').first).to_be_visible()
