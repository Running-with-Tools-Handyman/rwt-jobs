"""The quote form can be filled out with one thumb on a phone."""
from playwright.sync_api import expect


def phone_form(open_app):
    app = open_app(width=390, height=760)
    app.open('/quote')
    return app.page


def test_send_button_stays_in_thumb_reach(open_app):
    # Catches: the main button only at the very bottom of a long page, out of reach until you scroll all the way.
    page = phone_form(open_app)
    send = page.get_by_role('button', name='Get my free quote')
    expect(send).to_be_in_viewport()
    box = send.bounding_box()
    assert box['y'] + box['height'] > 760 - 90, 'send button should sit at the bottom of the screen'


def test_everything_tappable_is_thumb_sized(open_app):
    # Catches: small radio dots and chips that are hard to hit one-handed.
    page = phone_form(open_app)
    page.get_by_role('button', name='Plumbing').click()
    expect(page.get_by_role('button', name='Plumbing')).to_have_attribute('aria-pressed', 'true')
    small = page.evaluate('''() => [...document.querySelectorAll('.qform .chip, .qform .choice, .qform .micbtn, .qform .btn')]
        .filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent)''')
    assert small == []


def test_answers_are_whole_row_taps(open_app):
    # Catches: needing to hit the tiny radio dot instead of the whole answer.
    page = phone_form(open_app)
    row = page.locator('.choice', has_text='Within a week')
    row.click(position={'x': 300, 'y': 20})
    expect(page.get_by_role('radio', name='Within a week')).to_be_checked()
    expect(row).to_have_class('check choice on')
