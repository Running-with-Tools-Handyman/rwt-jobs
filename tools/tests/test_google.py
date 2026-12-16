"""Settings > Google: connect the business Google account, flip what goes to Calendar, Tasks and
Contacts, sync now, and the Time off card on employee files."""
from playwright.sync_api import expect

from test_hr import wait_for_call, HR_OWNER, DATA, EMP

OWNER = {'signed_in': True, 'admin': True}
SETTINGS = {'id': 1, 'business_name': 'RWT', 'business_phone': '', 'business_email': 'rwthandy@gmail.com', 'service_area': '',
            'payment_instructions': '', 'agreement_text': ''}
SWITCHES = {'cal_jobs': True, 'cal_crew_invites': False, 'cal_visits': True, 'cal_birthdays': True, 'cal_anniversaries': True,
            'cal_time_off': True, 'task_followups': True, 'task_materials': True, 'task_hr': True, 'task_equipment': True,
            'contacts_customers': True, 'contacts_subs': True, 'contacts_employees': False}
NOT_CONNECTED = {'id': 1, **SWITCHES, 'google_email': None, 'connected_at': None, 'last_sync_at': None, 'last_sync_note': None, 'last_error': None}
CONNECTED = {**NOT_CONNECTED, 'google_email': 'rwthandy@gmail.com', 'connected_at': '2026-12-16T03:00:00Z',
             'last_sync_at': '2026-12-16T03:23:00Z', 'last_sync_note': '12 added.'}


def open_google(open_app, row, width=1280, hr=True):
    app = open_app(**OWNER, hr=hr, width=width, tables={'settings': [SETTINGS], 'google_settings': [row]}, rpcs={'access_list': []})
    app.open('/settings/google')
    return app


def test_settings_has_general_and_google_tabs(open_app):
    app = open_app(**OWNER, tables={'settings': [SETTINGS], 'google_settings': [NOT_CONNECTED]})
    app.open('/settings')
    expect(app.page.get_by_role('tab', name='General')).to_have_attribute('aria-selected', 'true')
    expect(app.page.get_by_role('button', name='Save settings')).to_be_visible()
    app.page.get_by_role('tab', name='Google').click()
    app.wait_for_screen('/settings/google')
    expect(app.page.get_by_role('button', name='Connect Google')).to_be_visible()
    expect(app.page.get_by_role('button', name='Save settings')).to_have_count(0)
    # the office menu still has exactly one "Website" link
    expect(app.website).to_have_count(1)


def test_connect_sends_the_browser_to_google(open_app, base):
    app = open_google(open_app, NOT_CONNECTED)
    back = f'{base}/#/settings/google?google=connected'     # stands in for Google's consent screen sending them back
    app.backend.functions['google'] = {'url': back}
    app.page.get_by_role('button', name='Connect Google').click()
    app.page.wait_for_url(back)
    assert app.backend.sent['fn:google'] == {'action': 'start'}
    expect(app.page.get_by_text('Google is connected. The first sync is running')).to_be_visible()


def test_switches_save_one_at_a_time(open_app):
    app = open_google(open_app, NOT_CONNECTED)
    for title in ('Google Calendar', 'Google Tasks', 'Google Contacts'):
        expect(app.page.get_by_role('heading', name=title)).to_be_visible()
    jobs = app.page.get_by_role('checkbox', name='Scheduled jobs')
    expect(jobs).to_be_checked()
    invites = app.page.get_by_role('checkbox', name='Invite the assigned employees to their jobs')
    expect(invites).not_to_be_checked()
    app.page.get_by_role('checkbox', name='Employees (label RWT Employees)').check()
    wait_for_call(app, 'update:google_settings')
    assert app.backend.sent['update:google_settings'] == {'contacts_employees': True}
    jobs.uncheck()
    expect(invites).to_be_disabled()     # invites only make sense with jobs on the calendar


def test_connected_shows_account_and_sync_now(open_app):
    app = open_google(open_app, CONNECTED)
    expect(app.page.get_by_text('Connected', exact=True)).to_be_visible()
    expect(app.page.locator('.google-connect')).to_contain_text('rwthandy@gmail.com')
    expect(app.page.locator('.google-connect')).to_contain_text('12 added.')
    app.backend.functions['google'] = {'ok': True, 'note': '3 added, 1 ticked off.'}
    app.page.get_by_role('button', name='Sync now').click()
    expect(app.page.get_by_text('3 added, 1 ticked off.')).to_be_visible()
    assert app.backend.sent['fn:google'] == {'action': 'sync'}
    expect(app.page.get_by_role('button', name='Disconnect')).to_be_visible()


def test_shows_how_to_turn_it_on_before_the_database_setup(open_app):
    app = open_app(**OWNER, tables={'settings': [SETTINGS]})
    app.open('/settings/google')
    expect(app.page.get_by_text("Google isn't switched on yet.")).to_be_visible()


def test_phone_layout_fits(open_app):
    app = open_google(open_app, CONNECTED, width=390)
    expect(app.page.get_by_role('button', name='Sync now')).to_be_visible()
    wide = app.page.evaluate('document.documentElement.scrollWidth')
    assert wide <= 392, wide


def test_time_off_on_employee_file(open_app):
    off = {'id': 'off1', 'employee_id': EMP['id'], 'start_date': '2026-12-22', 'end_date': '2026-12-24', 'kind': 'vacation', 'status': 'requested', 'note': 'Family trip'}
    app = open_app(**HR_OWNER, tables={**DATA, 'time_off': [off]})
    app.open('/hr/employee/' + EMP['id'])
    card = app.page.locator('.card').filter(has=app.page.get_by_role('heading', name='Time off'))
    expect(card).to_contain_text('3 days')
    expect(card).to_contain_text('Family trip')
    card.get_by_role('button', name='Approve').click()
    wait_for_call(app, 'update:time_off')
    assert app.backend.sent['update:time_off'] == {'status': 'approved'}
    card.get_by_role('button', name='+ Add time off').click()
    card.get_by_label('First day off').fill('2027-01-05')
    card.get_by_label('Last day off').fill('2027-01-06')
    card.get_by_label('Kind').select_option('sick')
    card.get_by_role('button', name='Save time off').click()
    wait_for_call(app, 'insert:time_off')
    sent = app.backend.sent['insert:time_off']
    sent = sent[0] if isinstance(sent, list) else sent
    assert sent['start_date'] == '2027-01-05' and sent['end_date'] == '2027-01-06' and sent['kind'] == 'sick'
    assert sent['employee_id'] == EMP['id'] and sent['status'] == 'approved'
