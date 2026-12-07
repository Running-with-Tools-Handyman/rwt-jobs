"""The quote form's "Describe the problem" box lets people talk instead of typing."""
import json

from playwright.sync_api import expect

# A pretend speech engine: the check says what was "heard" by calling window.__hear(text, final).
FAKE_SPEECH = '''
window.SpeechRecognition = class {
  start() { window.__rec = this; this.heard = []; }
  stop() { this.onend && this.onend(); }
  abort() { this.onend && this.onend(); }
};
window.__hear = (text, final) => {
  const r = window.__rec;
  const last = r.heard[r.heard.length - 1];
  if (last && !last.isFinal) r.heard.pop();
  const result = [{ transcript: text }]; result.isFinal = final;
  r.heard.push(result);
  r.onresult({ results: r.heard, resultIndex: 0 });
};
window.__fail = (error) => { window.__rec.onerror({ error }); window.__rec.onend(); };
'''
NO_SPEECH = 'delete window.SpeechRecognition; delete window.webkitSpeechRecognition;'


def quote_form(open_app, script):
    app = open_app()
    app.context.add_init_script(script)
    app.open('/quote')
    return app.page, app.page.get_by_label('Describe the problem or project')


def test_speaking_adds_words_after_what_was_typed(open_app):
    # Catches: speech replacing the typed text, or the button submitting the form.
    page, box = quote_form(open_app, FAKE_SPEECH)
    box.fill('Kitchen faucet drips.')
    mic = page.get_by_role('button', name='Talk instead of typing')
    mic.click()
    stop = page.get_by_role('button', name='Listening… tap to stop')
    expect(stop).to_have_attribute('aria-pressed', 'true')
    page.evaluate('window.__hear("the cabinet", false)')
    expect(box).to_have_value('Kitchen faucet drips. The cabinet')
    page.evaluate('window.__hear("the cabinet door won\'t close", true)')
    expect(box).to_have_value("Kitchen faucet drips. The cabinet door won't close")
    stop.click()
    expect(mic).to_have_attribute('aria-pressed', 'false')
    assert '#/quote' in page.url    # still on the form, nothing was sent


def test_blocked_microphone_says_so(open_app):
    # Catches: the button silently doing nothing when the browser blocks the mic.
    page, box = quote_form(open_app, FAKE_SPEECH)
    page.get_by_role('button', name='Talk instead of typing').click()
    page.evaluate('window.__fail("not-allowed")')
    expect(page.get_by_role('status')).to_contain_text('microphone is blocked')
    expect(page.get_by_role('button', name='Talk instead of typing')).to_be_visible()


def test_no_mic_button_where_the_browser_cannot_listen(open_app):
    # Catches: a dead mic button in browsers without speech recognition (Firefox).
    page, box = quote_form(open_app, NO_SPEECH)
    expect(box).to_be_visible()
    expect(page.get_by_role('button', name='Talk instead of typing')).to_have_count(0)


def test_portal_request_work_box_has_the_mic_too(open_app):
    # Catches: the portal's "Request work" box missing the mic the quote form has.
    from conftest import HOMEOWNER
    app = open_app(signed_in=True, overview=HOMEOWNER)
    app.context.add_init_script(FAKE_SPEECH)
    home = {'property': {'address': '12 Oak St', 'town': 'Kirkwood'}, 'requests': [], 'documents': [], 'plan': None}
    app.context.route('**/rest/v1/rpc/portal_property', lambda route: route.fulfill(
        status=200, headers={'access-control-allow-origin': '*'}, content_type='application/json', body=json.dumps(home)))
    app.open(f"/portal/home/{HOMEOWNER['homes'][0]['id']}")
    app.page.get_by_role('button', name='Request work').click()
    box = app.page.get_by_label('What needs doing?')
    box.fill('Gutter is loose.')
    app.page.get_by_role('button', name='Talk instead of typing').click()
    app.page.evaluate('window.__hear("over the garage", true)')
    expect(box).to_have_value('Gutter is loose. Over the garage')


def test_office_new_request_description_has_the_mic(open_app):
    # Catches: the owner's New request screen missing the mic for jobs taken over the phone.
    app = open_app(signed_in=True, admin=True)
    app.context.add_init_script(FAKE_SPEECH)
    app.open('/new')
    box = app.page.get_by_label('Description')
    app.page.get_by_role('button', name='Talk instead of typing').click()
    app.page.evaluate('window.__hear("water heater leaking in the garage", true)')
    expect(box).to_have_value('Water heater leaking in the garage')


def test_tenant_report_box_has_the_mic(open_app):
    # Catches: the tenant's "What's wrong?" box missing the mic.
    app = open_app()
    app.context.add_init_script(FAKE_SPEECH)
    view = {'business': {'name': 'Running With Tools Handyman', 'phone': '(314) 941-4573'}, 'landlord': 'Pat',
            'property': {'address': '12 Oak St', 'town': 'Kirkwood', 'nickname': ''}}

    def tenant(route):
        if (route.request.post_data_json or {}).get('action') == 'tenant_view':
            return route.fulfill(status=200, headers={'access-control-allow-origin': '*'},
                                 content_type='application/json', body=json.dumps(view))
        return route.fallback()
    app.context.route('**/functions/v1/portal', tenant)
    app.open('/t/made-up-token')
    box = app.page.get_by_label("What's wrong?")
    box.fill('Toilet runs.')
    app.page.get_by_role('button', name='Talk instead of typing').click()
    app.page.evaluate('window.__hear("all night", true)')
    expect(box).to_have_value('Toilet runs. All night')
