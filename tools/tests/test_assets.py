"""Assets (#/assets): equipment, vehicles and big tools with value, due dates, check-out, service and
mileage; employees adding their vehicle and logging trips; and the asset costs showing up on the project
dashboard, in Financials and on pay runs. The clock is fixed at Wed Dec 16, 2026 so ages and due dates hold."""
import json

from playwright.sync_api import expect

from conftest import SESSION_KEY, USER, fake_jwt
from test_hr import EMP, HR_OWNER, MY_HR, wait_for_call
from test_financials import deck_job
from test_payroll import SETTINGS
from test_project_dashboard import PEOPLE, RID, SUBS, project

OWNER = {'signed_in': True, 'admin': True}
NOW = '2026-12-16T15:00:00'
JOE = PEOPLE[0]['id']

TRUCK = {'id': 'aaaaaaaa-0000-4000-8000-000000000001', 'kind': 'vehicle', 'name': 'Truck 1', 'asset_tag': 'RWT-1', 'category': 'truck',
         'make': 'Ford', 'model': 'F-250', 'year': 2019, 'vin': '1FT7W2BT0KEC00000', 'plate': 'ABC123', 'plate_state': 'SC',
         'status': 'in_service', 'condition': 'good', 'meter': 'miles', 'meter_reading': 81000, 'purchased_on': '2024-12-16',
         'purchase_cost': 40000, 'salvage_value': 10000, 'useful_life_years': 5, 'day_rate': None,
         'registration_expires': '2026-12-30', 'insurance_expires': '2026-12-01', 'financed': False, 'created_at': '2024-12-16T12:00:00Z'}
LIFT = {'id': 'aaaaaaaa-0000-4000-8000-000000000002', 'kind': 'equipment', 'name': 'Scissor lift', 'status': 'in_service', 'condition': 'fair',
        'meter': 'hours', 'meter_reading': 400, 'purchased_on': '2026-01-01', 'purchase_cost': 12000, 'useful_life_years': 7, 'day_rate': 150,
        'serial_no': 'SL-1', 'financed': False, 'created_at': '2026-01-01T12:00:00Z'}
OIL = {'id': 'rem-1', 'asset_id': TRUCK['id'], 'title': 'Oil change', 'every_months': 6, 'every_meter': 5000, 'last_done_on': '2026-05-01',
       'last_done_meter': 70000, 'active': True, 'created_at': '2026-01-01T00:00:00Z'}
OUT = {'id': 'co-1', 'asset_id': TRUCK['id'], 'employee_id': JOE, 'who': 'Joe Worker', 'request_id': RID, 'out_on': '2026-12-14',
       'due_back': None, 'returned_on': None, 'out_condition': 'good', 'requests': {'id': RID, 'number': 1042}}


def pin(app):
    session = {'access_token': fake_jwt(), 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'pretend', 'user': USER}
    app.context.add_init_script(f'localStorage.setItem({json.dumps(SESSION_KEY)}, {json.dumps(json.dumps(session))});')
    app.page.clock.set_fixed_time(NOW)
    return app


def office(open_app, **tables):
    t = {'assets': [TRUCK, LIFT], 'asset_reminders': [OIL], 'asset_checkouts': [OUT], 'asset_settings': [{'id': 1, 'mileage_rate': 0.725}]}
    t.update(tables)
    return pin(open_app(**OWNER, tables=t, rpcs={'crew_options': PEOPLE}))


def wait_for(app, name):
    wait_for_call(app, name)
    assert name in app.backend.calls, name


def book(cost, salvage, life, days):
    return round(cost - (cost - salvage) * days / (life * 365.25), 2)


def test_assets_is_in_the_menu_with_three_kinds(open_app):
    # Catches: the tab missing from the sidebar, or equipment, vehicles and tools not kept apart.
    app = office(open_app)
    page = app.page
    app.open('/')
    page.locator('.side').get_by_role('link', name='Assets').click()
    app.wait_for_screen('/assets')
    expect(page.get_by_role('heading', name='Assets', exact=True)).to_be_visible()
    for t in ['Equipment', 'Vehicles', 'Big tools', 'Mileage']:
        expect(page.get_by_role('tab', name=t)).to_be_visible()
    expect(page.get_by_role('link', name='Website', exact=True)).to_have_count(1)
    expect(page.locator('table.assets')).to_contain_text('Scissor lift')
    expect(page.locator('table.assets')).not_to_contain_text('Truck 1')


def test_vehicles_show_who_has_it_value_and_what_is_due(open_app):
    # Catches: a lapsed insurance date or an oil change past due not being flagged, or a wrong book value.
    app = office(open_app)
    page = app.page
    app.open('/assets/vehicles')
    row = page.locator('table.assets tr').filter(has_text='Truck 1')
    expect(row).to_contain_text('ABC123')
    expect(row).to_contain_text('Joe Worker')
    expect(row).to_contain_text('Job #1042')
    expect(row).to_contain_text('${:,.2f}'.format(book(40000, 10000, 5, 730)))
    due = page.get_by_test_id('due-list')
    expect(due.locator('div.spread').filter(has_text='Insurance')).to_contain_text('Overdue')
    expect(due.locator('div.spread').filter(has_text='Registration')).to_contain_text('in 14 days')
    expect(due.locator('div.spread').filter(has_text='Oil change')).to_contain_text('Overdue')


def test_add_equipment(open_app):
    # Catches: a new asset saved without its kind or with money typed as text.
    app = office(open_app)
    page = app.page
    app.open('/assets/equipment')
    page.get_by_role('button', name='Add equipment').click()
    form = page.get_by_test_id('asset-form')
    form.locator('#af-name').fill('Kubota SVL65')
    form.locator('#af-serial_no').fill('KB-99')
    form.locator('#af-purchased_on').fill('2026-03-01')
    form.locator('#af-purchase_cost').fill('$54,000')
    form.locator('#af-day_rate').fill('250')
    form.get_by_role('button', name='Add equipment').click()
    wait_for(app, 'insert:assets')
    sent = app.backend.sent['insert:assets']
    assert sent['kind'] == 'equipment' and sent['name'] == 'Kubota SVL65' and sent['serial_no'] == 'KB-99'
    assert sent['purchase_cost'] == 54000 and sent['day_rate'] == 250 and sent['useful_life_years'] == 7


def test_check_in_records_condition_and_odometer(open_app):
    # Catches: checking something back in without saving its condition or the new odometer.
    app = office(open_app)
    page = app.page
    app.open('/assets/item/' + TRUCK['id'])
    card = page.get_by_test_id('checkout-card')
    expect(card).to_contain_text('Joe Worker')
    expect(card).to_contain_text('3 days')
    card.get_by_role('button', name='Check it back in').click()
    card.locator('#ci-cond').select_option('fair')
    card.locator('#ci-meter').fill('81250')
    card.get_by_role('button', name='Check in', exact=True).click()
    wait_for(app, 'update:assets')
    assert app.backend.sent['update:asset_checkouts']['return_condition'] == 'fair'
    assert app.backend.sent['update:asset_checkouts']['return_meter'] == 81250
    assert app.backend.sent['update:assets']['meter_reading'] == 81250 and app.backend.sent['update:assets']['condition'] == 'fair'


def test_log_service_ticks_off_a_reminder(open_app):
    app = office(open_app)
    page = app.page
    app.open('/assets/item/' + TRUCK['id'])
    card = page.get_by_test_id('service-card')
    card.get_by_role('button', name='Log service').click()
    card.locator('#sv-rem').select_option('rem-1')
    expect(card.locator('#sv-desc')).to_have_value('Oil change')
    card.locator('#sv-cost').fill('89.99')
    card.locator('#sv-meter').fill('81300')
    card.get_by_role('button', name='Save').click()
    wait_for(app, 'insert:asset_service')
    sent = app.backend.sent['insert:asset_service']
    assert sent['reminder_id'] == 'rem-1' and sent['cost'] == 89.99 and sent['meter'] == 81300


TRIP = {'id': 'trip-1', 'employee_id': JOE, 'who': 'Joe Worker', 'vehicle_id': 'veh-1', 'asset_id': None, 'request_id': RID, 'trip_date': '2026-12-15',
        'from_place': 'Shop', 'to_place': "Lowe's", 'purpose': 'Decking', 'miles': 20, 'rate': 0.725, 'amount': 14.5, 'status': 'submitted', 'pay_stub_id': None,
        'requests': {'id': RID, 'number': 1042}, 'employee_vehicles': {'year': 2018, 'make': 'Toyota', 'model': 'Tacoma', 'plate': 'XYZ9'}, 'assets': None}


def test_office_approves_mileage_and_sets_the_rate(open_app):
    # Catches: trips waiting with no way to approve them, or the rate not saving.
    app = office(open_app, mileage_logs=[TRIP], employee_vehicles=[{'id': 'veh-1', 'employee_id': JOE, 'year': 2018, 'make': 'Toyota', 'model': 'Tacoma', 'active': True}])
    page = app.page
    app.open('/assets/mileage')
    waiting = page.get_by_test_id('mileage-waiting')
    expect(waiting).to_contain_text('Shop → Lowe\'s')
    expect(waiting).to_contain_text('$14.50')
    waiting.get_by_role('button', name='Approve all 1').click()
    wait_for(app, 'update:mileage_logs')
    assert app.backend.sent['update:mileage_logs']['status'] == 'approved'
    page.locator('#ml-rate').fill('0.70')
    page.get_by_role('button', name='Save rate').click()
    wait_for(app, 'update:asset_settings')
    assert app.backend.sent['update:asset_settings']['mileage_rate'] == 0.7


def employee(open_app, vehicles):
    job = {'id': RID, 'number': 1042, 'customer': 'Dana Test', 'address': '12 Lake Rd'}
    app = open_app(signed_in=True, tables={'employee_vehicles': vehicles, 'asset_settings': [{'id': 1, 'mileage_rate': 0.725}]},
                   rpcs={'my_hr': MY_HR, 'my_employee_id': EMP['id'], 'my_assets': [], 'my_jobs': [job], 'my_clock': {'open': None, 'today': []}})
    return pin(app)


def test_employee_adds_their_vehicle(open_app):
    app = employee(open_app, [])
    page = app.page
    app.open('/')
    card = page.locator('#my-mileage')
    card.get_by_role('button', name='Add my vehicle').click()
    card.locator('#vf-year').fill('2018')
    card.locator('#vf-make').fill('Toyota')
    card.locator('#vf-model').fill('Tacoma')
    card.locator('#vf-insurance_company').fill('Progressive')
    card.get_by_role('button', name='Add vehicle').click()
    wait_for(app, 'insert:employee_vehicles')
    sent = app.backend.sent['insert:employee_vehicles']
    assert sent['employee_id'] == EMP['id'] and sent['make'] == 'Toyota' and sent['year'] == 2018 and sent['insurance_company'] == 'Progressive'


def test_employee_logs_a_round_trip_for_a_job(open_app):
    # Catches: a round trip not doubled, or the trip not tied to the job and vehicle.
    app = employee(open_app, [{'id': 'veh-1', 'employee_id': EMP['id'], 'year': 2018, 'make': 'Toyota', 'model': 'Tacoma', 'active': True}])
    page = app.page
    app.open('/')
    card = page.locator('#my-mileage')
    expect(card).to_contain_text('$0.725 a mile')
    card.get_by_role('button', name='Log a trip').click()
    card.locator('#tp-job').select_option(RID)
    card.locator('#tp-from').fill('Shop')
    card.locator('#tp-to').fill("Lowe's")
    card.locator('#tp-miles').fill('12')
    card.get_by_label('Round trip (double it)').check()
    expect(card.get_by_test_id('trip-total')).to_contain_text('24 miles')
    expect(card.get_by_test_id('trip-total')).to_contain_text('$17.40')
    card.get_by_role('button', name='Save trip').click()
    wait_for(app, 'insert:mileage_logs')
    sent = app.backend.sent['insert:mileage_logs']
    assert sent['miles'] == 24 and sent['vehicle_id'] == 'veh-1' and sent['request_id'] == RID and sent['round_trip'] is True
    assert sent['employee_id'] == EMP['id'] and 'rate' not in sent and 'status' not in sent


def test_project_dashboard_counts_equipment_and_mileage(open_app):
    # Catches: equipment on a job not adding to its costs, or the Equipment tab missing.
    lift_out = {'id': 'co-2', 'asset_id': LIFT['id'], 'request_id': RID, 'who': 'Joe Worker', 'employee_id': JOE, 'out_on': '2026-12-14', 'returned_on': '2026-12-15',
                'assets': {'id': LIFT['id'], 'name': 'Scissor lift', 'kind': 'equipment', 'day_rate': 150}}
    trip = {**TRIP, 'status': 'approved'}
    app = pin(open_app(**OWNER, tables={'requests': [project()], 'subcontractors': SUBS, 'asset_checkouts': [lift_out], 'mileage_logs': [trip], 'assets': [LIFT, TRUCK]},
                       rpcs={'crew_options': PEOPLE}))
    page = app.page
    app.open(f'/project/{RID}')
    expect(page.locator('.card').filter(has_text='Project financials')).to_contain_text('Equipment and mileage')
    expect(page.locator('.card').filter(has_text='Project financials')).to_contain_text('$314.50')
    page.get_by_role('tab', name='Equipment').click()
    expect(page.get_by_test_id('job-equipment')).to_contain_text('Scissor lift')
    expect(page.get_by_test_id('job-equipment')).to_contain_text('2 days × $150.00 = $300.00')
    costs = page.locator('.card').filter(has_text='Equipment and mileage costs')
    expect(costs).to_contain_text('$314.50')
    page.get_by_role('button', name='Assign equipment').click()
    page.locator('#pe-asset').select_option(LIFT['id'])
    page.get_by_role('button', name='Assign to this job').click()
    expect(page.get_by_text('Scissor lift is already on this job.')).to_be_visible()
    page.locator('#pe-asset').select_option(TRUCK['id'])
    page.get_by_role('button', name='Assign to this job').click()
    wait_for(app, 'insert:asset_checkouts')
    assert app.backend.sent['insert:asset_checkouts']['request_id'] == RID and app.backend.sent['insert:asset_checkouts']['asset_id'] == TRUCK['id']


def test_financials_show_equipment_and_vehicle_costs(open_app):
    # Catches: depreciation, upkeep or mileage missing from Financials, or put in the wrong month.
    app = pin(open_app(**OWNER, hr=True, tables={'requests': [deck_job()], 'pay_runs': [], 'assets': [TRUCK],
                                                  'asset_service': [{'done_on': '2026-12-10', 'cost': 80}],
                                                  'mileage_logs': [{'trip_date': '2026-12-05', 'amount': 14.5, 'status': 'approved'}]}))
    app.open('/financials')
    page = app.page
    dep = round(30000 * 31 / (5 * 365.25), 2)
    cell = lambda k: page.locator(f'tr[data-row="{k}"] td').nth(0)  # noqa: E731
    expect(cell('asset_dep')).to_have_text('${:,.2f}'.format(dep))
    expect(cell('asset_upkeep')).to_have_text('$80.00')
    expect(cell('mileage')).to_have_text('$14.50')
    expect(cell('asset_costs')).to_have_text('${:,.2f}'.format(dep + 80 + 14.5))
    expect(cell('net_after_assets')).to_have_text('${:,.2f}'.format(round(2747.5 - (dep + 80 + 14.5), 2)))
    expect(page.locator('tr[data-row="asset_dep"] td').nth(1)).to_have_text('${:,.2f}'.format(round(30000 * 30 / (5 * 365.25), 2)))  # November


def test_pay_run_pays_back_approved_mileage(open_app):
    # Catches: approved mileage never reaching a paycheck, or being paid twice.
    trip = {'id': 'trip-9', 'employee_id': EMP['id'], 'vehicle_id': 'veh-1', 'asset_id': None, 'trip_date': '2026-12-08', 'miles': 40, 'amount': 29, 'status': 'approved', 'pay_stub_id': None}
    entries = [{'id': 't1', 'employee_id': EMP['id'], 'work_date': '2026-12-08', 'hours': 8, 'source': 'manual'}]
    app = pin(open_app(**HR_OWNER, tables={'employees': [EMP], 'payroll_settings': [SETTINGS], 'pay_runs': [], 'pay_stubs': [], 'time_entries': entries, 'mileage_logs': [trip]}))
    app.open('/hr/payroll')
    app.page.get_by_role('button', name='Run payroll').click()
    app.page.get_by_role('button', name='Start a pay run').click()
    app.page.get_by_role('button', name='Create pay run').click()
    wait_for(app, 'update:mileage_logs')
    stub = app.backend.sent['insert:pay_stubs'][0]
    assert stub['reimbursement'] == 29
    assert app.backend.sent['update:mileage_logs'] == {'pay_stub_id': 'new-row-id'}


def test_assets_without_database_setup(open_app):
    app = pin(open_app(**OWNER))
    page = app.page

    def missing(route):
        route.fulfill(status=404, headers={'access-control-allow-origin': '*', 'content-type': 'application/json'},
                      body=json.dumps({'code': '42P01', 'message': 'relation "public.assets" does not exist'}))
    page.route('**/rest/v1/assets*', missing)
    app.open('/assets/vehicles')
    expect(page.get_by_text("Assets aren't set up yet")).to_be_visible()
