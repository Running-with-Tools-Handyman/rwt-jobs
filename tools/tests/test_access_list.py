"""Settings > Logins & access: HR admins see every login and change dashboard access or block sign-in."""
from playwright.sync_api import expect

from test_hr import wait_for_call

OWNER = {'signed_in': True, 'admin': True}
SETTINGS = {'id': 1, 'business_name': 'RWT', 'business_phone': '', 'business_email': '', 'service_area': '',
            'payment_instructions': '', 'agreement_text': ''}
ME = {'email': 'owner@example.com', 'login': True, 'providers': ['google'], 'last_sign_in_at': '2026-12-15T14:00:00Z',
      'blocked': False, 'office': True, 'hr': True, 'employee': None, 'portal': None, 'me': True}
WORKER = {'email': 'sam@example.com', 'login': True, 'providers': ['email'], 'last_sign_in_at': '2026-12-14T13:00:00Z',
          'blocked': False, 'office': False, 'hr': False, 'me': False, 'portal': None,
          'employee': {'id': 'e1', 'name': 'Sam Hand', 'status': 'active', 'job_title': 'Helper'}}
REALTOR = {'email': 'rae@example.com', 'login': True, 'providers': ['email'], 'last_sign_in_at': None, 'blocked': False,
           'office': False, 'hr': False, 'me': False, 'employee': None, 'portal': {'name': 'Rae Agent', 'role': 'realtor', 'status': 'active'}}
NEWBIE = {'email': 'new@example.com', 'login': False, 'providers': [], 'last_sign_in_at': None, 'blocked': False,
          'office': True, 'hr': False, 'me': False, 'employee': None, 'portal': None}


def open_settings(open_app, hr=True, rows=None, width=1280):
    app = open_app(**OWNER, hr=hr, width=width, tables={'settings': [SETTINGS]},
                   rpcs={'access_list': rows if rows is not None else [ME, WORKER, REALTOR, NEWBIE],
                         'access_set': 'office', 'access_block': 'blocked'})
    app.open('/settings')
    return app


def row(app, email):
    return app.page.locator(f'tr[data-email="{email}"]')


def test_hr_admin_sees_every_login_and_what_it_reaches(open_app):
    app = open_settings(open_app)
    card = app.page.locator('#logins')
    expect(card.get_by_role('heading', name='Logins & access')).to_be_visible()
    expect(row(app, 'owner@example.com')).to_contain_text('Office dashboard + HR')
    expect(row(app, 'owner@example.com')).to_contain_text('You')
    expect(row(app, 'sam@example.com')).to_contain_text('Sam Hand')
    expect(row(app, 'sam@example.com')).to_contain_text('Employee app')
    expect(row(app, 'rae@example.com')).to_contain_text('Realtor portal')
    expect(row(app, 'new@example.com')).to_contain_text("Hasn't signed in yet")
    # Office dashboard level shows as the pressed button
    expect(row(app, 'new@example.com').get_by_role('radio', name='Office', exact=True)).to_have_attribute('aria-checked', 'true')
    # Only real logins can be blocked, and never your own
    expect(row(app, 'new@example.com').get_by_role('button', name='Block sign-in')).to_have_count(0)
    expect(row(app, 'owner@example.com').get_by_role('button', name='Block sign-in')).to_have_count(0)
    expect(row(app, 'owner@example.com').get_by_role('radio', name='No dashboard')).to_be_disabled()


def test_not_shown_to_office_users_without_hr(open_app):
    app = open_settings(open_app, hr=False)
    expect(app.page.get_by_role('heading', name='Settings')).to_be_visible()
    app.page.wait_for_timeout(300)
    expect(app.page.locator('#logins')).to_have_count(0)
    assert 'access_list' not in app.backend.calls


def test_change_dashboard_access(open_app):
    app = open_settings(open_app)
    app.page.on('dialog', lambda d: d.accept())
    row(app, 'sam@example.com').get_by_role('radio', name='Office', exact=True).click()
    wait_for_call(app, 'access_set')
    assert app.backend.sent['access_set'] == {'p_email': 'sam@example.com', 'p_level': 'office'}
    expect(app.page.locator('#logins .ok')).to_contain_text('sam@example.com: Office.')


def test_block_sign_in(open_app):
    app = open_settings(open_app)
    app.page.on('dialog', lambda d: d.accept())
    row(app, 'rae@example.com').get_by_role('button', name='Block sign-in').click()
    wait_for_call(app, 'access_block')
    assert app.backend.sent['access_block'] == {'p_email': 'rae@example.com', 'p_block': True}


def test_blocked_login_can_be_unblocked(open_app):
    app = open_settings(open_app, rows=[ME, {**WORKER, 'blocked': True}])
    r = row(app, 'sam@example.com')
    expect(r).to_contain_text('Blocked from signing in')
    expect(r.get_by_role('radio', name='Office', exact=True)).to_be_disabled()
    r.get_by_role('button', name='Unblock').click()
    wait_for_call(app, 'access_block')
    assert app.backend.sent['access_block'] == {'p_email': 'sam@example.com', 'p_block': False}


def test_search_and_filter(open_app):
    app = open_settings(open_app)
    card = app.page.locator('#logins')
    card.get_by_role('tab', name='Employees').click()
    expect(card.locator('tbody tr')).to_have_count(1)
    card.get_by_role('tab', name='All').click()
    card.locator('#acc-find').fill('rae')
    expect(card.locator('tbody tr')).to_have_count(1)
    expect(row(app, 'rae@example.com')).to_be_visible()


def test_give_a_new_email_access(open_app):
    app = open_settings(open_app)
    card = app.page.locator('#logins')
    card.locator('#acc-email').fill('Helper@Gmail.com ')
    card.get_by_role('button', name='Give access').click()
    wait_for_call(app, 'access_set')
    assert app.backend.sent['access_set'] == {'p_email': 'helper@gmail.com', 'p_level': 'office'}


def test_phone_layout_fits(open_app):
    app = open_settings(open_app, width=390)
    expect(row(app, 'sam@example.com')).to_be_visible()
    wide = app.page.evaluate('document.documentElement.scrollWidth')
    assert wide <= 392, wide
