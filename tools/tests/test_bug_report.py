"""Report a bug: office users get a button bottom-right that screenshots the page, asks what went wrong and saves it."""
from playwright.sync_api import expect

OWNER = {'signed_in': True, 'admin': True}
BUG = {
    'id': 'b0000000-0000-4000-8000-000000000001', 'number': 7, 'created_at': '2026-12-16T15:00:00Z',
    'reporter_email': 'test.person@example.com', 'description': 'Save button did nothing on the estimate',
    'page_url': 'http://x/#/request/abc', 'page_title': 'RWT Jobs', 'screenshot_path': 'b0000000-0000-4000-8000-000000000001.png',
    'browser': 'Chrome on Windows', 'viewport': '1280x800 @1x', 'errors': [], 'status': 'planned',
    'claude_plan': '1. The save handler swallows the error.\n2. Show the error and retry.', 'fix_pr': None,
}


def test_office_screens_have_the_bug_button(open_app):
    app = open_app(**OWNER)
    app.open('/')
    btn = app.page.get_by_role('button', name='Report a bug')
    expect(btn).to_be_visible()
    box = btn.bounding_box()
    assert box['x'] > 1280 - 300 and box['y'] > 800 - 120, box     # bottom right


def test_no_bug_button_for_customers_or_the_public(open_app):
    # Catches: the button leaking onto the quote form, the portal, or a signed-in non-office account.
    app = open_app()
    app.open('/quote')
    expect(app.page.locator('form').first).to_be_visible()
    expect(app.page.get_by_role('button', name='Report a bug')).to_have_count(0)
    app = open_app(signed_in=True, admin=False)
    app.open('/')
    expect(app.page.get_by_text('This is the office area')).to_be_visible()
    expect(app.page.get_by_role('button', name='Report a bug')).to_have_count(0)


def test_report_takes_a_screenshot_and_saves_it(open_app):
    app = open_app(**OWNER)
    app.open('/settings')
    page = app.page
    page.get_by_role('button', name='Report a bug').click()
    dialog = page.get_by_role('dialog')
    expect(dialog.get_by_role('img', name='Screenshot of this page')).to_be_visible()
    page.get_by_role('button', name='Send bug report').click()
    expect(dialog.get_by_role('alert')).to_contain_text('Say what went wrong')
    page.get_by_label('What went wrong?').fill('Settings page will not save my phone number')
    page.get_by_role('button', name='Send bug report').click()
    expect(dialog.get_by_role('heading', name='Thanks, bug sent')).to_be_visible()
    calls = app.backend.calls
    assert any(c.startswith('upload:bugs/') and c.endswith('.png') for c in calls), calls
    assert 'insert:bug_reports' in calls, calls
    assert calls.index('insert:bug_reports') > max(i for i, c in enumerate(calls) if c.startswith('upload:bugs/'))


def test_report_sends_page_user_time_and_browser(open_app):
    app = open_app(**OWNER)
    sent = {}

    def grab(route):
        if route.request.method == 'POST':
            sent.update(route.request.post_data_json)
        route.fallback()
    app.page.route('**/rest/v1/bug_reports**', grab)
    app.open('/subs')
    page = app.page
    page.get_by_role('button', name='Report a bug').click()
    expect(page.get_by_role('img', name='Screenshot of this page')).to_be_visible()
    page.get_by_label('What went wrong?').fill('Sub list is empty')
    page.get_by_role('button', name='Send bug report').click()
    expect(page.get_by_role('heading', name='Thanks, bug sent')).to_be_visible()
    assert sent['description'] == 'Sub list is empty'
    assert sent['page_url'].endswith('#/subs')
    assert sent['reporter_email'] == 'test.person@example.com'
    assert sent['browser'] and sent['user_agent'] and sent['viewport'] and sent['seen_at']
    assert sent['screenshot_path'] == sent['id'] + '.png'


def test_escape_closes_without_sending(open_app):
    app = open_app(**OWNER)
    app.open('/')
    page = app.page
    page.get_by_role('button', name='Report a bug').click()
    expect(page.get_by_role('dialog')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    assert 'insert:bug_reports' not in app.backend.calls


def test_phone_button_sits_above_the_tab_bar(open_app):
    app = open_app(**OWNER, width=390, height=844)
    app.open('/')
    btn = app.page.get_by_role('button', name='Report a bug')
    expect(btn).to_be_visible()
    tabbar = app.page.locator('.tabbar').bounding_box()
    assert btn.bounding_box()['y'] + btn.bounding_box()['height'] < tabbar['y']


def test_bug_list_shows_plan_and_approve(open_app):
    app = open_app(**OWNER, tables={'bug_reports': [BUG]})
    sent = {}

    def grab(route):
        if route.request.method == 'PATCH':
            sent.update(route.request.post_data_json)
            return route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        route.fallback()
    app.page.route('**/rest/v1/bug_reports**', grab)
    app.open('/bugs')
    page = app.page
    expect(page.get_by_text('Bug #7')).to_be_visible()
    expect(page.get_by_text('Save button did nothing on the estimate')).to_be_visible()
    expect(page.get_by_text("Claude's fix plan")).to_be_visible()
    page.get_by_role('button', name='Approve the fix').click()
    page.wait_for_timeout(300)
    assert sent.get('status') == 'approved'
