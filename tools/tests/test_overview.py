"""The office overview (the Today screen): money card, count chips, job map pins, to-do tabs, crew, job tracker."""
import datetime as dt

from playwright.sync_api import expect

OWNER = {'signed_in': True, 'admin': True}
NOW = dt.datetime.now(dt.timezone.utc)


def iso(days=0, hours=0):
    return (NOW + dt.timedelta(days=days, hours=hours)).isoformat().replace('+00:00', 'Z')


def job(i, number, status, name, lat=35.1, lng=-81.05, **more):
    return {'id': f'r{i}', 'number': number, 'status': status, 'created_at': iso(-5), 'urgency': '', 'description': '',
            'customers': {'name': name, 'phone': '555-0100'}, 'work_types': ['Drywall'],
            'properties': {'address': f'{i} Test St', 'town': 'Clover', 'lat': lat, 'lng': lng, 'pin_lat': None, 'pin_lng': None},
            'assignments': [], 'request_questions': [], 'estimates': [], 'jobs': [], 'invoices': [], **more}


JOBS = [
    job(1, 142, 'new', 'Dana Whitfield', 35.10, -81.05),
    job(2, 139, 'approved', 'Ellen Ortiz', 35.02, -81.01,
        estimates=[{'status': 'signed', 'sent_at': iso(-4), 'signed_at': iso(-1)}]),
    job(3, 135, 'invoiced', 'Gary Long', 35.11, -81.20,
        invoices=[{'status': 'sent', 'sent_at': iso(), 'created_at': iso(), 'invoice_totals': {'total': 1840, 'paid': 0}, 'payments': []},
                  # an unpaid bill from an earlier month, and a draft: neither is part of this month's gross
                  {'status': 'sent', 'sent_at': iso(-40), 'created_at': iso(-40), 'invoice_totals': {'total': 700, 'paid': 0}, 'payments': []},
                  {'status': 'draft', 'sent_at': None, 'created_at': iso(), 'invoice_totals': {'total': 55, 'paid': 0}, 'payments': []}]),
    job(4, 130, 'in_progress', 'Ann Lee', None, None, jobs=[{'status': 'in_progress', 'scheduled_start': iso(0, -2)}]),
]
CREW = {
    'employees': [{'id': 'e1', 'first_name': 'Jake', 'last_name': 'Morris', 'preferred_name': None, 'status': 'active'},
                  {'id': 'e2', 'first_name': 'Luis', 'last_name': 'Ramos', 'preferred_name': None, 'status': 'active'}],
    'time_punches': [{'id': 'p1', 'employee_id': 'e1', 'request_id': 'r4', 'clock_in': iso(0, -1), 'clock_out': None}],
    'on_my_way': [],
}


def test_overview_shows_money_counts_map_pins_and_crew(open_app):
    # Catches: the Today screen losing what the owner reads first: this month's gross, what to do now, where the jobs are, who is working.
    app = open_app(**OWNER, width=1440, height=900, tables={'requests': JOBS, **CREW})
    app.open('/')
    page = app.page
    expect(page.get_by_role('heading', name='Today')).to_be_visible()
    expect(page.locator('.ovmoney')).to_contain_text('$1,840')
    expect(page.locator('.ovmoney')).to_contain_text('Gross this month')
    expect(page.locator('.ovmoney')).to_contain_text('1 bill')
    expect(page.locator('.ovmoney')).not_to_contain_text('owed')           # what is owed lives on Financials
    chips = page.locator('.ovchip')
    expect(chips.filter(has_text='Do now')).to_contain_text('2')            # new request + signed, to schedule
    expect(chips.filter(has_text='Waiting on others')).to_contain_text('1')  # waiting on payment
    # three of the four open jobs have a map spot; the fourth is counted, not dropped silently
    expect(page.locator('.ovpin')).to_have_count(3)
    expect(page.locator('.ovmapfoot')).to_contain_text('3 of 4 open jobs have a map spot')
    expect(page.locator('.ovcrew')).to_contain_text('Clocked in 1 of 2')
    expect(page.locator('.ovperson').first).to_contain_text('On site')


def test_chips_switch_the_list_and_pins_pick_the_tracked_job(open_app):
    # Catches: the count chips and the map pins doing nothing when tapped.
    app = open_app(**OWNER, width=1440, height=900, tables={'requests': JOBS, **CREW})
    app.open('/')
    page = app.page
    track = page.locator('.ovtrack')
    expect(track).to_contain_text('#142 · Dana Whitfield')                  # the top "do now" job to start with
    page.locator('.ovchip').filter(has_text='Waiting on others').click()
    expect(page.locator('.ovdo h2')).to_have_text('Waiting on others')
    expect(page.locator('.ovdo')).to_contain_text('Waiting on payment')
    page.locator('.ovpin[title^="#139"] .ovpin-hit').click()
    expect(track).to_contain_text('#139 · Ellen Ortiz')
    expect(track.locator('li[aria-current="step"]')).to_contain_text('Signed')
    expect(track.locator('a.ovgo')).to_have_attribute('href', '#/request/r2')


def test_map_shows_one_name_and_counts_jobs_that_sit_close_together(open_app):
    # Catches: job names piling up over the map, and jobs at one address hiding each other with no way to reach them.
    town = [job(i, 200 + i, 'new', f'Client {i}', 35.10 + i / 5000, -81.05) for i in range(1, 6)]
    same = [job(i, 200 + i, 'new', f'Client {i}', 35.40, -80.60) for i in (6, 7)]
    app = open_app(**OWNER, width=390, height=844, tables={'requests': town + same})
    app.open('/')
    page = app.page
    expect(page.locator('.ovpin-lbl')).to_have_count(1)                     # only the tracked job is named
    box, area = page.locator('.ovpin-lbl').bounding_box(), page.locator('.ovmap').bounding_box()
    assert box['x'] >= area['x'] and box['x'] + box['width'] <= area['x'] + area['width']
    counts = page.locator('.ovpin-n')
    assert sum(int(n) for n in counts.all_inner_texts()) + page.locator('.ovpin-dot').count() == 7
    page.locator('.ovpin.many').filter(has=page.get_by_text('2', exact=True)).locator('.ovpin-hit').click()
    expect(page.locator('.ovpin[title^="#206"]')).to_have_count(1)          # same address: fanned out, both can be tapped
    page.locator('.ovpin[title^="#207"] .ovpin-hit').click()
    expect(page.locator('.ovtrack')).to_contain_text('#207 · Client 7')
    page.locator('.ovpin[title^="#206"] .ovpin-hit').click()
    expect(page.locator('.ovtrack')).to_contain_text('#206 · Client 6')


def test_overview_on_a_phone_stacks_into_one_column(open_app):
    # Catches: the overview's three columns squeezing onto a phone screen.
    app = open_app(**OWNER, width=390, height=844, tables={'requests': JOBS, **CREW})
    app.open('/')
    page = app.page
    expect(page.locator('.ovmoney')).to_be_visible()
    money, mapcard = page.locator('.ovmoney').bounding_box(), page.locator('.ovmapcard').bounding_box()
    assert mapcard['y'] > money['y'] and abs(mapcard['x'] - money['x']) < 2 and mapcard['width'] <= 390
    assert page.evaluate('document.documentElement.scrollWidth') <= 390


def test_overview_still_works_without_the_crew_tables(open_app):
    # Catches: a database without the time clock or crew list breaking the whole Today screen.
    app = open_app(**OWNER, tables={'requests': JOBS})
    app.open('/')
    expect(app.page.locator('.ovcrew')).to_contain_text('No crew yet')
    expect(app.page.locator('.ovmoney')).to_contain_text('$1,840')
