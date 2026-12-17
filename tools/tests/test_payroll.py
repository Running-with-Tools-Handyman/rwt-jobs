"""Payroll under HR: hours with overtime, pay runs, pay stubs, tax setup, reports, and employees seeing their stubs."""
import datetime

from playwright.sync_api import expect

from test_hr import EMP, HR_OWNER, MY_HR, wait_for_call

RUN = {'id': '55555555-5555-4555-8555-555555555555', 'period_start': '2026-12-07', 'period_end': '2026-12-13',
       'pay_date': '2026-12-18', 'status': 'draft', 'notes': None}
STUB = {'id': '66666666-6666-4666-8666-666666666666', 'pay_run_id': RUN['id'], 'employee_id': EMP['id'],
        'employee_name': 'Sam Tester', 'pay_type': 'hourly', 'rate': 24, 'regular_hours': 40, 'overtime_hours': 0,
        'pto_hours': 0, 'regular_pay': 960, 'overtime_pay': 0, 'pto_pay': 0, 'bonus': 0, 'gross': 960,
        'fed_withholding': 78.65, 'social_security': 59.52, 'medicare': 13.92, 'state': 'SC', 'state_withholding': 36.0,
        'other_deduction': 0, 'other_deduction_note': None, 'reimbursement': 0, 'net_pay': 771.91, 'employer_ss': 59.52,
        'employer_medicare': 13.92, 'futa': 5.76, 'suta': 10.18, 'check_no': None, 'notes': None}
SETTINGS = {'id': 1, 'workweek_starts': 1, 'sc_sui_rate': 1.06, 'nc_sui_rate': 1, 'payroll_service': None}


def this_week():
    today = datetime.date.today()
    monday = today - datetime.timedelta(days=today.weekday())
    return [(monday + datetime.timedelta(days=i)).isoformat() for i in range(7)]


def tables(**more):
    t = {'employees': [EMP], 'payroll_settings': [SETTINGS], 'pay_runs': [], 'pay_stubs': [], 'time_entries': []}
    t.update(more)
    return t


def wait_for(app, name, tries=30):
    wait_for_call(app, name, tries)
    assert name in app.backend.calls, name


def test_payroll_tab_and_overview(open_app):
    # Catches: payroll not reachable from HR, or the overview not counting people on payroll.
    app = open_app(**HR_OWNER, tables=tables())
    app.open('/hr')
    app.page.get_by_role('navigation', name='HR sections').get_by_role('link', name='Payroll').click()
    expect(app.page.get_by_role('heading', name='Payroll', exact=True)).to_be_visible()
    expect(app.page.locator('.tile').filter(has_text='On payroll')).to_contain_text('1')
    expect(app.page.get_by_text("It doesn't move money or file anything.", exact=False)).to_be_visible()


def test_hours_grid_splits_overtime_and_saves(open_app):
    # Catches: more than 40 hours in a week not showing as overtime, or typed hours not being saved.
    week = this_week()
    entries = [{'id': f't{i}', 'employee_id': EMP['id'], 'work_date': d, 'hours': 9, 'source': 'manual', 'request_id': None}
               for i, d in enumerate(week[:5])]
    app = open_app(**HR_OWNER, tables=tables(time_entries=entries))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Hours').click()
    row = app.page.get_by_role('row').filter(has_text='Sam Tester')
    expect(row.locator('td').nth(8)).to_have_text('40')    # regular
    expect(row.locator('td').nth(9)).to_have_text('5')     # overtime
    app.page.get_by_label(f'Sam Tester hours {week[5]}').fill('4')
    expect(row.locator('td').nth(9)).to_have_text('9')
    app.page.get_by_role('button', name='Save hours').click()
    wait_for(app, 'insert:time_entries')
    sent = app.backend.sent['insert:time_entries']
    assert sent['work_date'] == week[5] and sent['hours'] == 4 and sent['source'] == 'manual'


def test_starting_a_pay_run_works_out_overtime_pay(open_app):
    # Catches: the pay run not paying overtime at time and a half.
    week = this_week()
    entries = [{'id': f't{i}', 'employee_id': EMP['id'], 'work_date': d, 'hours': 9, 'source': 'manual'} for i, d in enumerate(week[:5])]
    app = open_app(**HR_OWNER, tables=tables(time_entries=entries))
    app.open('/hr/payroll')
    app.page.get_by_role('button', name='Run payroll').click()
    app.page.get_by_role('button', name='Start a pay run').click()
    # the pay run only counts hours inside its own dates, so pay for the week the hours are in
    app.page.get_by_label('Period starts').fill(week[0])
    app.page.get_by_label('Period ends').fill(week[6])
    app.page.get_by_role('button', name='Create pay run').click()
    wait_for(app, 'insert:pay_stubs')
    stub = app.backend.sent['insert:pay_stubs'][0]
    assert stub['regular_hours'] == 40 and stub['overtime_hours'] == 5
    assert stub['gross'] == 40 * 24 + 5 * 36
    assert stub['state'] == 'SC' and stub['fed_withholding'] > 0 and stub['net_pay'] < stub['gross']


def test_pay_run_bonus_updates_pay_and_approves(open_app):
    # Catches: changes on a draft not recalculating, or approve not locking the run.
    app = open_app(**HR_OWNER, tables=tables(pay_runs=[RUN], pay_stubs=[STUB]))
    app.open('/hr/payroll/' + RUN['id'])
    row = app.page.get_by_role('row').filter(has_text='Sam Tester')
    expect(row).to_contain_text('$960.00')
    app.page.get_by_label('Sam Tester Bonus $').fill('100')
    expect(row).to_contain_text('$1,060.00')
    app.page.get_by_role('button', name='Approve pay run').click()
    wait_for(app, 'update:pay_runs')
    assert app.backend.sent['update:pay_stubs']['gross'] == 1060
    assert app.backend.sent['update:pay_runs']['status'] == 'approved'


def test_pay_stubs_print_page(open_app):
    app = open_app(**HR_OWNER, tables=tables(pay_runs=[{**RUN, 'status': 'approved'}], pay_stubs=[STUB]))
    app.open('/hr/paystubs/' + RUN['id'])
    stub = app.page.locator('.paystub')
    expect(stub).to_contain_text('Sam Tester')
    expect(stub).to_contain_text('Net pay')
    expect(stub).to_contain_text('$771.91')
    expect(stub).to_contain_text('SC income tax')


def test_reports_total_the_quarter(open_app):
    # Catches: quarter totals leaving out approved runs or counting only one half of Social Security.
    app = open_app(**HR_OWNER, tables=tables(pay_runs=[{**RUN, 'status': 'paid'}], pay_stubs=[STUB]))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Reports').click()
    q4 = app.page.get_by_role('row').filter(has_text='Q4')
    expect(q4).to_contain_text('$960.00')
    expect(q4).to_contain_text('$119.04')      # 59.52 x 2
    expect(app.page.get_by_role('button', name='Download every paycheck (CSV)')).to_be_enabled()


def test_tax_setup_saves_w4(open_app):
    app = open_app(**HR_OWNER, tables=tables())
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Tax setup').click()
    app.page.get_by_role('button', name='Sam Tester', exact=True).click()
    app.page.get_by_label('Sam Tester filing status').select_option('married')
    app.page.get_by_label('Sam Tester state allowances').fill('2')
    app.page.get_by_role('button', name='Save Sam Tester').click()
    wait_for(app, 'update:employees')
    sent = app.backend.sent['update:employees']
    assert sent['w4_filing_status'] == 'married' and sent['state_allowances'] == 2


def test_employee_sees_their_pay_stubs(open_app):
    # Catches: employees not being able to see their own approved stubs.
    stub = {**STUB, 'period_start': RUN['period_start'], 'period_end': RUN['period_end'], 'pay_date': RUN['pay_date']}
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_pay_stubs': [stub]})
    app.open('/')
    card = app.page.locator('#my-pay')
    expect(card).to_contain_text('My pay stubs')
    card.get_by_role('button', name='Paid Fri, Dec 18, 2026').click()
    expect(card).to_contain_text('$771.91')


def test_employee_clocks_in_with_a_job(open_app):
    # Catches: the clock-in button missing for employees, or the chosen job not being sent.
    clock = {'open': None, 'week': [], 'jobs': [{'id': 'job-1', 'label': '#12 · 5 Lake Rd'}]}
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': clock, 'clock_in': {'id': 'p1'}})
    app.open('/')
    card = app.page.locator('#my-clock')
    card.get_by_label('Which job').select_option('job-1')
    card.get_by_role('button', name='Clock in').click()
    wait_for(app, 'clock_in')
    assert app.backend.sent['clock_in']['p_request'] == 'job-1'


def test_employee_clocks_out(open_app):
    started = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=2)).isoformat()
    clock = {'open': {'id': 'p1', 'clock_in': started, 'clock_out': None, 'request_id': None}, 'week': [{'id': 'p1', 'clock_in': started, 'clock_out': None}], 'jobs': []}
    app = open_app(signed_in=True, rpcs={'my_hr': MY_HR, 'my_clock': clock, 'clock_out': {'id': 'p1'}})
    app.open('/')
    card = app.page.locator('#my-clock')
    expect(card).to_contain_text("You're clocked in")
    expect(card).to_contain_text('This week: 2 hours')
    card.locator('input').fill('Finished the deck boards')
    card.get_by_role('button', name='Clock out').click()
    wait_for(app, 'clock_out')
    assert app.backend.sent['clock_out']['p_note'] == 'Finished the deck boards'


def test_office_sees_who_is_on_the_clock_and_can_fix_a_punch(open_app):
    # Catches: someone who forgot to clock out not being visible, or the office fix not saving.
    started = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=3)).isoformat()
    punch = {'id': 'p1', 'employee_id': EMP['id'], 'clock_in': started, 'clock_out': None, 'request_id': None,
             'in_lat': 35.1, 'in_lng': -81.0, 'out_lat': None, 'out_lng': None, 'note': None, 'edited_by_office': False}
    app = open_app(**HR_OWNER, tables=tables(time_punches=[punch]))
    app.open('/hr/payroll')
    app.page.get_by_role('tab', name='Hours').click()
    now = app.page.locator('.card').filter(has_text='On the clock now')
    expect(now).to_contain_text('Sam Tester')
    now.get_by_role('button', name='Clock them out').click()
    app.page.get_by_role('button', name='Save punch').click()
    wait_for(app, 'update:time_punches')
    sent = app.backend.sent['update:time_punches']
    assert sent['clock_out'] and sent['edited_by_office'] is True


def test_pay_stub_shows_where_they_clocked_in_and_out(open_app):
    # Catches: the office not seeing clock-in/out locations under a stub, or the map links missing.
    punch = {'id': 'p1', 'employee_id': EMP['id'], 'clock_in': '2026-12-08T13:00:00+00:00', 'clock_out': '2026-12-08T21:30:00+00:00',
             'in_lat': 35.1, 'in_lng': -81.04, 'out_lat': 35.11, 'out_lng': -81.05, 'request_id': 'r1', 'requests': {'number': 12}}
    app = open_app(**HR_OWNER, tables=tables(pay_runs=[{**RUN, 'status': 'approved'}], pay_stubs=[STUB], time_punches=[punch]))
    app.open('/hr/paystubs/' + RUN['id'])
    card = app.page.locator('.punchmap')
    expect(card).to_contain_text('Where Sam clocked in and out')
    expect(card).to_contain_text('#12')
    links = card.get_by_role('link', name='map')
    expect(links).to_have_count(2)
    assert 'query=35.1,-81.04' in links.first.get_attribute('href')
    expect(card.locator('.mapbox')).to_have_count(1)
