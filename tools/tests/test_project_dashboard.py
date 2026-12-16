"""Project dashboard (#/project/<id>): scheduled and in-progress jobs open it, the money adds up,
employees and subs can be put on the job, and daily reports save hours and progress."""
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE

RID = '77777777-7777-4777-8777-777777777777'
OWNER = {'signed_in': True, 'admin': True}
EMP = '88888888-8888-4888-8888-888888888881'
SUB = '99999999-9999-4999-8999-999999999991'


def project(**over):
    r = {
        'id': RID, 'number': 1042, 'status': 'in_progress', 'urgency': 'Flexible', 'work_types': ['Deck'], 'description': 'Replace rotted deck boards and rail',
        'created_at': '2026-12-01T12:00:00Z', 'updated_at': '2026-12-10T12:00:00Z', 'progress_pct': 40, 'contract_amount': None,
        'property_kind': 'homeowner', 'business_name': None, 'parts': [{'item': 'Deck screws 5 lb', 'qty': 2, 'have': False}],
        'customers': {'name': 'Dana Test', 'phone': '803-555-0100', 'email': 'dana@example.com'},
        'properties': {'id': 'p1', 'address': '12 Lake Rd', 'town': 'Lake Wylie'},
        'assignments': [], 'request_questions': [],
        'estimates': [{'id': 'e1', 'number': 7, 'status': 'signed', 'token': 'est-token', 'tax_rate_pct': 0, 'signed_at': '2026-12-05T12:00:00Z', 'created_at': '2026-12-04T12:00:00Z',
                       'estimate_items': [{'id': 'i1', 'sort': 0, 'kind': 'labor', 'description': 'Labor', 'qty': 1, 'unit_price': 3000, 'unit_cost': 2000, 'taxable': False},
                                          {'id': 'i2', 'sort': 1, 'kind': 'material', 'description': 'PT decking', 'qty': 40, 'unit': 'boards', 'unit_price': 25, 'unit_cost': 18, 'taxable': False}]}],
        'jobs': [{'id': 'j1', 'status': 'in_progress', 'scheduled_start': '2026-12-12T13:00:00Z', 'sub_id': None, 'sub_amount': None, 'subcontractors': None}],
        'invoices': [{'id': 'v1', 'kind': 'deposit', 'status': 'paid', 'tax_rate_pct': 0, 'created_at': '2026-12-05T12:00:00Z',
                      'invoice_items': [{'qty': 1, 'unit_price': 1000}], 'payments': [{'amount': 1000}], 'invoice_totals': [{'total': 1000, 'paid': 1000}]}],
        'activity': [],
        'project_crew': [{'id': 'c1', 'name': 'Joe Worker', 'role': 'Lead', 'employee_id': EMP, 'sub_id': None, 'hourly_cost': 30, 'agreed_amount': None, 'created_at': '2026-12-10T12:00:00Z'},
                         {'id': 'c2', 'name': 'Sam Sparks', 'role': 'Electrical', 'employee_id': None, 'sub_id': SUB, 'hourly_cost': None, 'agreed_amount': 600, 'created_at': '2026-12-10T12:01:00Z'}],
        'project_materials': [{'id': 'm1', 'item': 'PT decking', 'qty': 40, 'unit': 'boards', 'unit_cost': 18, 'supplier': "Lowe's", 'status': 'installed', 'sort': 0, 'created_at': '2026-12-10T12:00:00Z'}],
        'change_orders': [{'id': 'co1', 'number': 1, 'title': 'Add stair rail', 'amount': 400, 'status': 'approved', 'approved_by': 'text', 'decided_at': '2026-12-11T12:00:00Z', 'created_at': '2026-12-11T12:00:00Z'},
                          {'id': 'co2', 'number': 2, 'title': 'Stain the deck', 'amount': 650, 'status': 'pending', 'created_at': '2026-12-12T12:00:00Z'}],
        'daily_reports': [{'id': 'd1', 'report_date': '2026-12-12', 'hours': [{'crew_id': 'c1', 'name': 'Joe Worker', 'hours': 8}], 'work_done': 'Tore off old boards', 'progress_pct': 40, 'created_at': '2026-12-12T22:00:00Z'}],
        'project_receipts': [{'id': 'r1', 'vendor': "Lowe's", 'amount': 812.5, 'purchased_on': '2026-12-11', 'category': 'materials', 'created_at': '2026-12-11T12:00:00Z'}],
        'project_photos': [],
    }
    r.update(over)
    return r


PEOPLE = [{'id': EMP, 'name': 'Joe Worker', 'job_title': 'Carpenter', 'phone': '803-555-0111', 'pay_rate': 30, 'pay_type': 'hourly'},
          {'id': '88888888-8888-4888-8888-888888888882', 'name': 'Ana Helper', 'job_title': 'Helper', 'phone': '803-555-0112', 'pay_rate': 18, 'pay_type': 'hourly'}]
SUBS = [{'id': SUB, 'name': 'Sam Sparks', 'company': 'Sparks Electric', 'trades': 'Electrical'},
        {'id': '99999999-9999-4999-8999-999999999992', 'name': 'Pat Plumb', 'company': None, 'trades': 'Plumbing'}]


def open_project(open_app, req=None, **kw):
    app = open_app(**OWNER, tables={'requests': [req or project()], 'subcontractors': SUBS}, rpcs={'crew_options': PEOPLE}, **kw)
    return app


def catch_writes(app, tables):
    """Keep what the page sends to these tables (inserts and updates) and answer like Supabase does."""
    sent = []

    def handle(route):
        req = route.request
        table = req.url[len(SUPABASE + '/rest/v1/'):].split('?')[0]
        if req.method not in ('POST', 'PATCH') or table not in tables:
            return route.fallback()
        sent.append((req.method, table, req.post_data_json))
        route.fulfill(status=201, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps([{'id': 'new'}]))

    app.page.route(SUPABASE + '/rest/v1/**', handle)
    return sent


def test_scheduled_and_in_progress_jobs_open_the_project_dashboard(open_app):
    # Catches: the job list still sending scheduled work to the old job page.
    rows = [project(), project(id='66666666-6666-4666-8666-666666666666', number=1043, status='approved', jobs=[])]
    app = open_app(**OWNER, tables={'requests': rows})
    app.open('/?f=open')
    page = app.page
    expect(page.locator(f'a.req[href="#/project/{RID}"]')).to_have_count(1)
    expect(page.locator('a.req[href="#/request/66666666-6666-4666-8666-666666666666"]')).to_have_count(1)


def test_dashboard_adds_up_the_money(open_app):
    # Contract 4000 (estimate) + 400 approved change order = 4400. Pending 650 is not counted.
    # Costs: labor 8h x $30 = 240, sub 600, receipts 812.50 vs materials list 720 -> 812.50. Expected profit 2747.50.
    app = open_project(open_app)
    app.open(f'/project/{RID}')
    page = app.page
    expect(page.get_by_role('heading', name='#1042 · Dana Test')).to_be_visible()
    tiles = page.locator('.pdtiles')
    expect(tiles).to_contain_text('40%')
    expect(tiles).to_contain_text('$4,400')
    expect(tiles).to_contain_text('$1,000')
    expect(tiles).to_contain_text('$2,747.50')
    fin = page.locator('table.fin')
    expect(fin).to_contain_text('Signed estimate #7')
    expect(fin).to_contain_text('$650.00')
    expect(fin).to_contain_text('8 hrs from daily reports')
    expect(page.get_by_text('Joe Worker')).to_be_visible()
    expect(page.get_by_text('Agreed $600.00')).to_be_visible()


def test_assign_an_employee_from_hr(open_app):
    # Catches: employee picked but not saved with their id, or the HR pay rate not carried over as the hourly cost.
    app = open_project(open_app, req=project(project_crew=[]))
    sent = catch_writes(app, ('project_crew', 'activity'))
    app.open(f'/project/{RID}')
    page = app.page
    page.get_by_role('button', name='Assign employee').click()
    page.locator('#crew-pick').select_option(label='Ana Helper (Helper)')
    expect(page.locator('#crew-cost')).to_have_value('18')
    expect(page.locator('#crew-role')).to_have_value('Helper')
    page.get_by_role('button', name='Assign', exact=True).click()
    page.wait_for_function('() => !document.querySelector("#crew-pick")')
    crew = [b for m, t, b in sent if t == 'project_crew']
    assert crew and crew[0]['employee_id'] == PEOPLE[1]['id'] and crew[0]['sub_id'] is None and crew[0]['hourly_cost'] == 18


def test_assign_a_sub(open_app):
    app = open_project(open_app, req=project(project_crew=[]))
    sent = catch_writes(app, ('project_crew', 'activity'))
    app.open(f'/project/{RID}')
    page = app.page
    page.get_by_role('button', name='Assign sub').click()
    page.locator('#crew-pick').select_option(label='Pat Plumb')
    page.locator('#crew-amount').fill('$1,250')
    page.get_by_role('button', name='Assign', exact=True).click()
    page.wait_for_function('() => !document.querySelector("#crew-pick")')
    crew = [b for m, t, b in sent if t == 'project_crew'][0]
    assert crew['sub_id'] == SUBS[1]['id'] and crew['employee_id'] is None and crew['agreed_amount'] == 1250 and crew['role'] == 'Plumbing'


def test_daily_report_saves_hours_and_progress(open_app):
    app = open_project(open_app)
    sent = catch_writes(app, ('daily_reports', 'requests', 'activity'))
    app.open(f'/project/{RID}?tab=reports')
    page = app.page
    page.get_by_role('button', name="Write today's report").click()
    page.locator('#dr-h-c1').fill('7.5')
    page.locator('#dr-done').fill('Set new joists')
    page.locator('#dr-pct').fill('60')
    page.get_by_role('button', name='Save report').click()
    page.wait_for_function('() => !document.querySelector("#dr-done")')
    rep = [b for m, t, b in sent if t == 'daily_reports'][0]
    assert rep['hours'] == [{'crew_id': 'c1', 'name': 'Joe Worker', 'hours': 7.5}] and rep['progress_pct'] == 60
    assert any(t == 'requests' and b == {'progress_pct': 60} for m, t, b in sent)


def test_change_order_approval_records_how(open_app):
    app = open_project(open_app)
    sent = catch_writes(app, ('change_orders', 'activity'))
    app.open(f'/project/{RID}?tab=changes')
    page = app.page
    assert 'Stain%20the%20deck' in page.get_by_role('link', name='Text to client').get_attribute('href')
    page.get_by_role('button', name='Client approved').click()
    page.locator('select[id^=how-]').select_option('phone call')
    page.get_by_role('button', name='Mark approved').click()
    page.wait_for_function('() => !document.querySelector("select[id^=how-]")')
    co = [b for m, t, b in sent if t == 'change_orders'][0]
    assert co['status'] == 'approved' and co['approved_by'] == 'phone call'


def test_tells_the_owner_when_the_database_setup_is_missing(open_app):
    app = open_app(**OWNER)

    def missing(route):
        if route.request.url.startswith(SUPABASE + '/rest/v1/requests'):
            return route.fulfill(status=400, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(
                {'code': 'PGRST200', 'message': "Could not find a relationship between 'requests' and 'project_crew' in the schema cache"}))
        return route.fallback()
    app.page.route(SUPABASE + '/rest/v1/**', missing)
    app.open(f'/project/{RID}')
    expect(app.page.get_by_text("The database setup for project dashboards hasn't been run yet")).to_be_visible()


def test_fits_a_phone(open_app):
    app = open_project(open_app, width=390, height=844)
    page = app.page
    for tab in ('', '?tab=materials', '?tab=receipts', '?tab=changes'):
        app.open(f'/project/{RID}{tab}')
        expect(page.locator('.pdtiles')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') <= 391, tab
