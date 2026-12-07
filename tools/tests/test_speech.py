"""The quote form's "Describe the problem" box lets people talk instead of typing."""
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
