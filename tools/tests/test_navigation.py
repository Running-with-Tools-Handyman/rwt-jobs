"""Every screen has a Back button and a link to the website, and Back goes somewhere sensible."""
import json
import os

import pytest
from playwright.sync_api import expect

from conftest import CARD_PAGE, DIST, HOMEOWNER, SITE

HOME_ID = HOMEOWNER['homes'][0]['id']
PENDING_REALTOR = {'profile': {**HOMEOWNER['profile'], 'role': 'realtor', 'status': 'pending'}, 'homes': []}

# (what the screen is, route, how the visitor is signed in)
SCREENS = [
    ('quote form', '/quote', {}),
    ('sub pricing page', '/s/made-up-token', {}),
    ('estimate', '/e/made-up-token', {}),
    ('invoice', '/i/made-up-token', {}),
    ('work order', '/w/made-up-token', {}),
    ('tenant report form', '/t/made-up-token', {}),
    ('job tracker', '/track/made-up-token', {}),
    ('sub job board', '/sub/made-up-token', {}),
    ('portal sign in', '/portal', {}),
    ('portal welcome questions', '/portal', {'signed_in': True}),
    ('portal waiting for approval', '/portal', {'signed_in': True, 'overview': PENDING_REALTOR}),
    ('portal home', '/portal', {'signed_in': True, 'overview': HOMEOWNER}),
    ('portal profile', '/portal/profile', {'signed_in': True, 'overview': HOMEOWNER}),
    ('portal add a home', '/portal/add', {'signed_in': True, 'overview': HOMEOWNER}),
    ('portal one home', f'/portal/home/{HOME_ID}', {'signed_in': True, 'overview': HOMEOWNER}),
    ('office sign in', '/', {}),
    ('office, signed in but not the owner', '/', {'signed_in': True}),
    ('office dashboard', '/', {'signed_in': True, 'admin': True}),
    ('office new request', '/new', {'signed_in': True, 'admin': True}),
    ('office job page', '/request/made-up-id', {'signed_in': True, 'admin': True}),
    ('office subs', '/subs', {'signed_in': True, 'admin': True}),
    ('office clients', '/people', {'signed_in': True, 'admin': True}),
    ('office inspections', '/inspections', {'signed_in': True, 'admin': True}),
    ('office inspection review', '/inspection/made-up-id', {'signed_in': True, 'admin': True}),
    ('office settings', '/settings', {'signed_in': True, 'admin': True}),
    ('office reports', '/reports', {'signed_in': True, 'admin': True}),
    ('office one report', '/report/made-up-id', {'signed_in': True, 'admin': True}),
    ('office HR employees', '/hr', {'signed_in': True, 'admin': True, 'hr': True}),
    ('office HR employee file', '/hr/employee/new', {'signed_in': True, 'admin': True, 'hr': True}),
    ('office HR handbook', '/hr/handbook', {'signed_in': True, 'admin': True, 'hr': True}),
    ('office HR payroll', '/hr/payroll', {'signed_in': True, 'admin': True, 'hr': True}),
    ('office HR safety', '/hr/safety', {'signed_in': True, 'admin': True, 'hr': True}),
    ('office HR, no HR access', '/hr', {'signed_in': True, 'admin': True}),
    ('employee home', '/', {'signed_in': True, 'rpcs': {'my_hr': {'employee': {'first_name': 'Sam', 'last_name': 'T'}, 'handbook': [], 'trainings': []}}}),
    ('office marketing', '/marketing', {'signed_in': True, 'admin': True}),
    ('office marketing links', '/marketing/links', {'signed_in': True, 'admin': True}),
    ('office my trainings', '/me', {'signed_in': True, 'admin': True}),
    ('office HR print', '/hr/print', {'signed_in': True, 'admin': True, 'hr': True}),
    ('employee onboarding link', '/join/made-up-token', {'rpcs': {'invite_info': {'ok': True, 'first_name': 'Sam'}}}),
    ('employee onboarding, bad link', '/join/made-up-token', {}),
    ('employee my info sign in', '/myinfo', {}),
    ('employee my info', '/myinfo', {'signed_in': True, 'rpcs': {'my_onboarding': {'id': 'x', 'first_name': 'Sam', 'last_name': 'T', 'uploads': []}}}),
]
OWNER = {'signed_in': True, 'admin': True}
PORTAL_USER = {'signed_in': True, 'overview': HOMEOWNER}


@pytest.mark.parametrize('name,route,who', SCREENS, ids=[s[0] for s in SCREENS])
def test_screen_has_one_back_button_and_a_website_link(open_app, name, route, who):
    # Catches: a screen (or one of its states) rendered without the navigation row.
    app = open_app(**who)
    app.open(route)
    expect(app.back).to_be_visible()
    expect(app.back).to_have_count(1)
    expect(app.website).to_be_visible()
    expect(app.website).to_have_attribute('href', SITE)


def test_back_returns_to_the_previous_app_screen(open_app):
    # Catches: Back ignoring where the person came from (always the website, or nothing).
    app = open_app()
    app.open_alone(app.url('/portal'))
    app.page.get_by_role('link', name="Let's start fixing").click()
    app.wait_for_screen('/quote')
    app.back.click()
    app.wait_for_screen('/portal')


def test_back_returns_to_the_website_page_they_came_from(open_app):
    # Catches: Back sending someone who came from a website page to the home page instead of that page.
    app = open_app()
    app.page.goto(SITE + 'kitchen-checklist/')
    app.page.locator('#to-quote').click()
    expect(app.back).to_be_visible()
    app.back.click()
    app.page.wait_for_url(SITE + 'kitchen-checklist/')


@pytest.mark.parametrize('route,who', [
    ('/track/made-up-token', {}), ('/quote', {}), ('/portal', {}), ('/', {}), ('/', OWNER), ('/portal', PORTAL_USER),
    # sign-in and "not yours" screens are top screens wherever they show up, e.g. an emailed job link opened while signed out
    ('/request/made-up-id', {}), ('/portal/profile', {}), ('/subs', {'signed_in': True}), ('/portal/profile', {'signed_in': True}),
], ids=['tracker', 'quote form', 'portal sign in', 'office sign in', 'office dashboard', 'portal home',
        'office sign in on a job link', 'portal sign in on an inner link', 'not the owner on an office link', 'portal welcome questions on an inner link'])
def test_back_on_a_top_screen_opened_directly_goes_to_the_website_home_page(open_app, route, who):
    # Catches: a dead Back button when the link was opened straight from a text or an email (no previous page).
    app = open_app(**who)
    app.open_alone(app.url(route))
    app.back.click()
    app.page.wait_for_url(SITE)


@pytest.mark.parametrize('route,parent,who', [
    ('/subs', '/', OWNER), ('/people', '/', OWNER), ('/settings', '/', OWNER), ('/new', '/', OWNER),
    ('/inspections', '/', OWNER), ('/request/made-up-id', '/', OWNER), ('/inspection/made-up-id', '/inspections', OWNER),
    ('/reports', '/', OWNER), ('/report/made-up-id', '/reports', OWNER),
    ('/portal/profile', '/portal', PORTAL_USER), ('/portal/add', '/portal', PORTAL_USER), (f'/portal/home/{HOME_ID}', '/portal', PORTAL_USER),
])
def test_back_on_an_inner_screen_opened_directly_goes_up_one_level(open_app, route, parent, who):
    # Catches: an inner screen opened from a link (an emailed job link, a bookmark) whose Back leaves the app
    # or goes to the wrong list.
    app = open_app(**who)
    app.open_alone(app.url(route))
    app.back.click()
    app.wait_for_screen(parent)


def test_going_up_a_level_does_not_trap_the_person_between_two_screens(open_app):
    # Catches: the "up one level" step being added to the history, so Back on the list returns to the inner
    # screen and the two bounce forever.
    app = open_app(**OWNER)
    app.open_alone(app.url('/subs'))
    app.back.click()
    app.wait_for_screen('/')
    app.back.click()
    app.page.wait_for_url(SITE)


def test_back_still_works_after_the_page_is_reloaded(open_app):
    # Catches: losing track of where this screen sits on reload (pull-to-refresh on a phone): forgetting the
    # previous screen, or forgetting that this is the first screen and leaving a dead Back button.
    app = open_app()
    app.open_alone(app.url('/portal'))
    app.page.get_by_role('link', name="Let's start fixing").click()
    app.wait_for_screen('/quote')
    app.page.reload()
    app.back.click()
    app.wait_for_screen('/portal')
    app.page.reload()                     # first screen, with the quote form still ahead of it in the history
    app.back.click()
    app.page.wait_for_url(SITE)


def test_back_keeps_count_when_the_browser_buttons_are_used_too(open_app):
    # Catches: the count of screens drifting when the browser's own Back and Forward are mixed in,
    # which would leave a dead Back button on the first screen or skip a screen.
    app = open_app()
    app.open_alone(app.url('/portal'))
    app.page.get_by_role('link', name="Let's start fixing").click()
    app.wait_for_screen('/quote')
    app.page.go_back()
    app.wait_for_screen('/portal')
    app.page.go_forward()
    app.wait_for_screen('/quote')
    app.back.click()
    app.wait_for_screen('/portal')
    app.back.click()                      # first screen again, nothing behind it
    app.page.wait_for_url(SITE)


def test_back_after_signing_in_by_link_does_not_return_to_the_sign_in_step(open_app):
    # Catches: Back on the first screen after a Google or emailed-link sign-in going back into the sign-in
    # hand-off (the provider's page, or the address that carries the sign-in tokens).
    app = open_app(admin=True)
    app.page.goto(SITE + 'pretend-sign-in-provider/')
    app.page.locator('#signed-in').click()
    expect(app.page.get_by_role('heading', name='Today')).to_be_visible()
    app.page.wait_for_function("!location.hash.includes('access_token')")
    app.back.click()
    app.page.wait_for_url(SITE)


def test_back_after_paying_by_card_does_not_return_to_the_card_page(open_app):
    # Catches: Back on the invoice, right after a card payment, sending the homeowner back into the finished
    # payment page.
    app = open_app()
    app.page.goto(CARD_PAGE + 'c/pay/pretend-session')
    app.page.locator('#paid').click()
    expect(app.back).to_be_visible()
    app.back.click()
    app.page.wait_for_url(SITE)


def test_homeowner_using_google_at_the_portal_lands_on_their_portal(open_app):
    # Catches: a homeowner who taps "Continue with Google" on the portal being dropped on the office screen
    # ("This is the office area") instead of their own portal.
    app = open_app(overview=HOMEOWNER)
    app.open('/portal')
    app.page.get_by_role('button', name='Continue with Google').click()
    expect(app.page.get_by_role('heading', name='Hi TEST')).to_be_visible()
    app.wait_for_screen('/portal')


def test_owner_using_google_on_an_emailed_job_link_lands_on_that_job(open_app):
    # Catches: the owner opening a job link from an alert email, signing in with Google, and landing on the
    # dashboard instead of the job the email was about.
    app = open_app(admin=True)
    app.open('/request/made-up-id')
    app.page.get_by_role('button', name='Continue with Google').click()
    expect(app.page.get_by_role('link', name='Jobs', exact=True)).to_be_visible()      # signed in: the office menu is showing
    app.wait_for_screen('/request/made-up-id')


def test_owner_sent_from_the_portal_to_the_dashboard_can_still_go_back(open_app):
    # Catches: the hand-off from the portal address to the dashboard staying in the history, so Back on the
    # dashboard lands on the portal address and is thrown forward to the dashboard again, forever.
    app = open_app(**OWNER)
    app.page.goto(SITE + 'about-me/')
    app.page.locator('#to-portal').click()
    expect(app.page.get_by_role('heading', name='Today')).to_be_visible()
    app.back.click()
    app.page.wait_for_url(SITE + 'about-me/')


def test_website_link_on_the_dashboard_opens_the_website_home_page(open_app):
    # Catches: the owner having no working way from the office dashboard to the website's main page.
    app = open_app(**OWNER)
    app.open('/')
    app.website.click()
    app.page.wait_for_url(SITE)


@pytest.mark.parametrize('width', [320, 375])
@pytest.mark.parametrize('route,who', [('/', OWNER), ('/quote', {}), ('/portal', PORTAL_USER)], ids=['office dashboard', 'quote form', 'portal home'])
def test_back_and_website_fit_on_a_phone(open_app, route, who, width):
    # Catches: the row overflowing or the two controls overlapping on a narrow phone, or a Back button too small to tap.
    app = open_app(**who, width=width, height=700)
    app.open(route)
    b, w = app.back.bounding_box(), app.website.bounding_box()
    assert b['height'] >= 40, f"Back is only {b['height']}px tall"
    assert b['x'] >= 0 and w['x'] + w['width'] <= width, 'a control runs off the side of the screen'
    assert b['x'] + b['width'] <= w['x'], 'Back and Website overlap'
    assert app.page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'the page scrolls sideways'


def test_back_and_website_are_left_off_printed_pages(open_app):
    # Catches: the navigation row printing on an invoice or estimate that a homeowner saves as a PDF.
    app = open_app()
    app.open('/i/made-up-token')
    expect(app.back).to_be_visible()
    app.page.emulate_media(media='print')
    expect(app.back).to_be_hidden()
    expect(app.website).to_be_hidden()


# ---- the "Add to calendar" helper page (a separate small page, opened from the website's checklists) ----
TASK = 'bathroom-re-seal-the-grout'


def test_calendar_page_back_returns_to_the_checklist_they_came_from(open_app):
    # Catches: the calendar page stranding someone who tapped "Add to calendar" on a checklist.
    app = open_app()
    app.page.goto(SITE + 'all-checklists-page/')      # not the page this task belongs to, so a wrong shortcut shows
    app.page.locator('#to-calendar').click()
    expect(app.page.get_by_role('heading', name='Re-seal the grout')).to_be_visible()
    app.back.click()
    app.page.wait_for_url(SITE + 'all-checklists-page/')


def test_calendar_page_opened_directly_goes_back_to_its_checklist(open_app):
    # Catches: a dead Back button on a calendar link opened on its own (shared or bookmarked).
    with open(os.path.join(DIST, 'cal', 'tasks.json'), encoding='utf-8') as f:
        checklist = json.load(f)[TASK]['page']
    assert checklist.startswith(SITE)
    app = open_app()
    app.open_alone(f'{app.base}/cal.html?t={TASK}')
    expect(app.page.get_by_role('heading', name='Re-seal the grout')).to_be_visible()
    expect(app.website).to_have_attribute('href', SITE)
    app.back.click()
    app.page.wait_for_url(checklist)
