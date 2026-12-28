"""The Commercial side (#/commercial): its button, menu, dashboard, department schedule, plans, billing, subs and records."""
import copy
import datetime as dt
import json
import os
import subprocess

from playwright.sync_api import expect

from conftest import CORS, SUPABASE

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OWNER = {'signed_in': True, 'admin': True, 'hr': True}
TODAY = dt.date.today()
A, B, H = 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003'
SUB, SUB2, EMP = 's1', 's2', 'e1'


def d(n):
    return (TODAY + dt.timedelta(days=n)).isoformat()


def block(i, rid, trade, start, end, **more):
    return {'id': i, 'request_id': rid, 'trade': trade, 'task': None, 'sub_id': None, 'employee_ids': [], 'who': None, 'starts_on': d(start),
            'ends_on': d(end), 'status': 'planned', 'after_id': None, 'note': None, 'created_at': d(-20) + 'T12:00:00Z', **more}


SCHEDULE = [
    block('t1', A, 'Plumbing', -9, -2, task='Rough-in', sub_id=SUB, who='Rivera Plumbing', status='working'),
    block('t2', A, 'Drywall', -1, 8, who='Sam Lee', employee_ids=[EMP], after_id='t1'),
    block('t3', A, 'Electrical', 2, 12, sub_id=SUB2, who='Bright Electric'),
    block('t4', B, 'Electrical', 5, 15, sub_id=SUB2, who='Bright Electric'),
    block('t5', B, 'HVAC', 14, 24, who=None),
    block('t6', A, 'Painting', 20, 27, who='Sam Lee', employee_ids=[EMP], after_id='t2'),
]
SUBS = [
    {'id': SUB, 'name': 'Rivera Plumbing', 'company': 'Rivera Plumbing LLC', 'phone': '555-0111', 'email': '', 'trades': 'Plumbing', 'active': True, 'insurance_expires': d(-3), 'wc_expires': None, 'license_expires': None},
    {'id': SUB2, 'name': 'Bright Electric', 'company': '', 'phone': '555-0112', 'email': '', 'trades': 'Electrical', 'active': True, 'insurance_expires': d(200), 'wc_expires': None, 'license_expires': None},
]
SOV = [{'id': 'v1', 'request_id': A, 'description': 'Framing', 'amount': 40000, 'sort': 1}, {'id': 'v2', 'request_id': A, 'description': 'Rough plumbing', 'amount': 60000, 'sort': 2}]
APP1 = {'id': 'pa1', 'request_id': A, 'number': 1, 'period_to': d(-30), 'retainage_pct': 10, 'completed': 20000, 'retainage': 2000, 'previous': 0, 'due': 18000,
        'lines': [{'id': 'v1', 'description': 'Framing', 'amount': 40000, 'pct': 50}, {'id': 'v2', 'description': 'Rough plumbing', 'amount': 60000, 'pct': 0}],
        'status': 'paid', 'sent_on': d(-28), 'paid_on': d(-10), 'paid_amount': 18000, 'paid_how': 'Check', 'created_at': d(-30) + 'T12:00:00Z'}
CONTRACT = {'id': 'c1', 'request_id': A, 'sub_id': SUB, 'sub_name': 'Rivera Plumbing', 'trade': 'Plumbing', 'amount': 38000, 'retainage_pct': 10, 'scope': 'All plumbing',
            'status': 'signed', 'signed_on': d(-25), 'files': [], 'created_at': d(-25) + 'T12:00:00Z'}
SUBPAY = {'id': 'sp1', 'request_id': A, 'contract_id': 'c1', 'paid_on': d(-5), 'amount': 12000, 'waiver_type': 'partial', 'waiver_on': None, 'files': [], 'note': None, 'created_at': d(-5) + 'T12:00:00Z'}
PLANS = [
    {'id': 'p2', 'request_id': A, 'kind': 'plans', 'name': 'Architectural set', 'version': 2, 'plan_set': 'p1', 'is_current': True, 'issued_on': d(-4), 'note': None, 'storage_path': f'{A}/doc-2-a.pdf', 'file_name': 'a2.pdf', 'size_bytes': 9_400_000, 'created_at': d(-4) + 'T12:00:00Z'},
    {'id': 'p1', 'request_id': A, 'kind': 'plans', 'name': 'Architectural set', 'version': 1, 'plan_set': 'p1', 'is_current': False, 'issued_on': d(-40), 'note': None, 'storage_path': f'{A}/doc-1-a.pdf', 'file_name': 'a1.pdf', 'size_bytes': 9_000_000, 'created_at': d(-40) + 'T12:00:00Z'},
]
RFI = {'id': 'f1', 'request_id': A, 'number': 1, 'subject': 'Beam size at grid B4', 'question': 'W10 or W12?', 'asked_to': 'Architect', 'asked_on': d(-12), 'due_on': d(-2), 'answer': None, 'answered_on': None, 'status': 'open', 'files': []}
BIG = [
    {'request_id': A, 'name': 'Main St Dental build-out', 'starts_on': d(-30), 'ends_on': d(45), 'retainage_pct': 10},
    {'request_id': B, 'name': 'Harbor Retail Center', 'starts_on': d(3), 'ends_on': d(80), 'retainage_pct': 10},
]


def request(rid, number, status, **more):
    return {'id': rid, 'number': number, 'status': status, 'urgency': '', 'progress_pct': 0, 'contract_amount': None, 'work_types': [], 'description': 'Work', 'business_name': None,
            'property_kind': 'homeowner', 'created_at': d(-40) + 'T12:00:00Z', 'customers': {'name': f'Client {number}', 'phone': '555-0100'},
            'properties': {'address': f'{number} Test St', 'town': 'Rock Hill', 'state': 'SC', 'lat': 34.9 + number / 2000, 'lng': -81.02 - number / 3000, 'pin_lat': None, 'pin_lng': None},
            'assignments': [], 'request_questions': [], 'estimates': [], 'jobs': [], 'invoices': [], 'activity': [], 'project_crew': [], 'project_materials': [], 'change_orders': [],
            'daily_reports': [], 'project_receipts': [], 'project_photos': [], **more}


def big_request(rid, number, status, big, **more):
    mine = lambda rows: [r for r in rows if r['request_id'] == rid]
    return request(rid, number, status, property_kind='commercial', commercial_projects=big, trade_schedule=mine(SCHEDULE), pay_apps=mine([APP1]), sub_contracts=mine([CONTRACT]),
                   sub_payments=mine([SUBPAY]), city_inspections=[], project_permits=[], rfis=mine([RFI]), submittals=[], punch_items=[], project_documents=mine(PLANS), **more)


REQS = [
    big_request(A, 201, 'in_progress', BIG[0], business_name='Main St Dental', contract_amount=100000, progress_pct=35, customers={'name': 'Dr. Kim Park', 'phone': '555-0101'},
                project_photos=[{'id': 'ph1', 'storage_path': f'{A}/photo-1.jpg', 'caption': 'Framing', 'taken_on': d(-3), 'created_at': d(-3)}],
                project_receipts=[{'id': 'r1', 'request_id': A, 'vendor': 'Lowes', 'amount': 450, 'category': 'materials', 'purchased_on': d(-6), 'trade': None, 'created_at': d(-6)}]),
    big_request(B, 202, 'approved', BIG[1], business_name='Harbor LLC', contract_amount=240000),
    request(H, 150, 'approved', customers={'name': 'Ellen Ortiz', 'phone': '555-0102'}),
]
TABLES = {'requests': REQS, 'commercial_projects': BIG, 'subcontractors': SUBS, 'trade_schedule': [s for s in SCHEDULE if s['request_id'] == A], 'sov_items': SOV, 'pay_apps': [APP1],
          'sub_contracts': [CONTRACT], 'sub_payments': [SUBPAY], 'project_documents': PLANS, 'rfis': [RFI], 'commercial_bids': []}
RPCS = {'crew_options': [{'id': EMP, 'name': 'Sam Lee', 'job_title': 'Drywall lead', 'pay_rate': 28, 'pay_type': 'hourly', 'phone': ''}]}


def office(open_app, tables=None, **kw):
    app = open_app(**{**OWNER, 'width': 1440, 'height': 900, **kw}, tables={**copy.deepcopy(TABLES), **(tables or {})}, rpcs=RPCS)
    app.page.on('dialog', lambda x: x.accept())
    return app


def one_project(open_app, tables=None, **kw):
    # The stand-in database ignores filters, so a project page is given only its own rows.
    return office(open_app, tables={'requests': [REQS[0]], 'commercial_projects': [BIG[0]], **(tables or {})}, **kw)


def calc(js):
    """Runs a snippet against src/commercial_calc.js in Node (its one import, lib.js, only needs round2 here)."""
    src = open(os.path.join(ROOT, 'src/commercial_calc.js')).read().replace("import { round2 } from './lib.js';", 'const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;')
    out = subprocess.run(['node', '--input-type=module', '-e', src + f'\nconsole.log(JSON.stringify((() => {{ {js} }})()));'], capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


# ---------- math ----------
def test_done_work_frees_the_crew_today_but_stays_on_past_days():
    r = calc("""const b = (trade, who, status) => ({ trade, who, status, starts_on: '2026-03-02', ends_on: '2026-03-06' });
      const items = [b('Plumbing', 'Al, Bo', 'done'), b('HVAC', 'Cy', 'working'), b('HVAC', 'Cy, Di', 'planned'), b('Painting', null, 'planned')];
      return [crewOn(items, '2026-03-04', '2026-03-04'), crewOn(items, '2026-03-03', '2026-03-04'), crewOn(items, '2026-03-07', '2026-03-04')];""")
    assert r[0] == [{'trade': 'HVAC', 'names': ['Cy', 'Di']}, {'trade': 'Painting', 'names': []}]
    assert r[1][-1] == {'trade': 'Plumbing', 'names': ['Al', 'Bo']}
    assert r[2] == []


def test_a_late_trade_pushes_the_ones_waiting_on_it():
    r = calc("""const b = (id, s, e, x = {}) => ({ id, trade: id, request_id: 'r', starts_on: s, ends_on: e, status: 'planned', ...x });
      const items = [b('plumb', '2026-03-02', '2026-03-06', { status: 'working' }), b('dry', '2026-03-09', '2026-03-13', { after_id: 'plumb' }), b('paint', '2026-03-16', '2026-03-18', { after_id: 'dry' }), b('hvac', '2026-03-09', '2026-03-10')];
      return [realDates(items, '2026-03-11'), realDates(items.map((i) => (i.id === 'plumb' ? { ...i, status: 'done' } : i)), '2026-03-08'), realDates([b('x', '2026-03-09', '2026-03-10', { after_id: 'y' }), b('y', '2026-03-09', '2026-03-10', { after_id: 'x' })], '2026-03-01')];""")
    late, fine, loop = r
    assert late['plumb']['late'] == 5
    assert (late['dry']['starts'], late['dry']['slip']) == ('2026-03-12', 3)      # the day after today, since plumbing still isn't done
    assert (late['paint']['starts'], late['paint']['slip']) == ('2026-03-17', 1)  # drywall now ends Mar 16
    assert late['hvac']['slip'] == 0
    assert all(v['slip'] == 0 for v in fine.values())                             # finished on time: nothing moves
    assert set(loop) == {'x', 'y'}                                                # two trades waiting on each other don't hang the page


def test_progress_billing_and_retainage_add_up_to_the_contract():
    r = calc("""const L = (p) => [{ id: 1, amount: 40000, pct: p }, { id: 2, amount: 60000, pct: p }];
      const one = { ...payApp(L(50), 10, []), status: 'sent', number: 1 }, two = { ...payApp(L(100), 10, [one]), status: 'sent', number: 2 }, out = payApp(L(100), 0, [one, two]);
      return { one, two, out, held: retainageHeld([one, two]) };""")
    assert (r['one']['due'], r['two']['due'], r['held'], r['out']['due']) == (45000, 45000, 10000, 10000)


def test_budget_counts_each_cost_once():
    rows = calc("""return budgetRows({ budgets: [{ trade: 'Plumbing', amount: 40000 }, { trade: 'Drywall', amount: 1000 }], contracts: [{ id: 'c', sub_id: 's', trade: 'Plumbing', amount: 38000, status: 'signed' }, { id: 'x', sub_id: 'z', trade: 'HVAC', amount: 9, status: 'draft' }],
      payments: [{ contract_id: 'c', amount: 12000 }], receipts: [{ trade: 'Plumbing', amount: 500 }, { trade: null, amount: 70 }], crew: [{ id: 'm', trade: 'Drywall', hourly_cost: 30 }, { id: 'k', sub_id: 's', trade: 'Plumbing', agreed_amount: 38000 }], reports: [{ hours: [{ crew_id: 'm', hours: 40 }] }] });""")
    by = {r['trade']: r for r in rows}
    assert (by['Plumbing']['spent'], by['Plumbing']['expected'], by['Plumbing']['left']) == (12500, 38500, 1500)
    assert (by['Drywall']['labor'], by['Drywall']['left']) == (1200, -200)
    assert by['']['receipts'] == 70 and 'HVAC' not in by


# ---------- getting there ----------
def test_commercial_button_sits_next_to_website_and_swaps_the_menu(open_app):
    app = office(open_app)
    app.open('/')
    page = app.page
    btn = page.get_by_role('link', name='Commercial', exact=True)
    expect(btn).to_be_visible()
    site, com = app.website.bounding_box(), btn.bounding_box()
    assert 0 < com['x'] - (site['x'] + site['width']) < 40 and abs(com['y'] - site['y']) < 4
    expect(page.locator('#alljobs, .ovtrack')).not_to_contain_text('Main St Dental')     # big projects stay off the handyman side
    btn.click()
    app.wait_for_screen('/commercial')
    menu = page.get_by_label('Office menu')
    for gone in ('New request', 'Marketing', 'Inspections'):
        expect(menu.get_by_role('link', name=gone, exact=True)).to_have_count(0)
    for there in ('Overview', 'Projects', 'Schedule', 'Bids', 'Subs', 'Clients', 'Financials', 'Assets', 'HR', 'Settings'):
        expect(menu.get_by_role('link', name=there, exact=True)).to_be_visible()
    # a shared screen keeps the commercial menu
    menu.get_by_role('link', name='Subs', exact=True).click()
    expect(menu.get_by_role('link', name='Bids', exact=True)).to_be_visible()
    page.get_by_role('link', name='Handyman', exact=True).click()
    expect(menu.get_by_role('link', name='New request', exact=True)).to_be_visible()


def test_homeowner_pages_do_not_get_the_button(open_app):
    app = open_app()
    app.open('/quote')
    expect(app.website).to_be_visible()
    expect(app.page.get_by_role('link', name='Commercial', exact=True)).to_have_count(0)


def test_dashboard_shows_commercial_projects_only_and_what_is_wrong(open_app):
    app = office(open_app)
    app.open('/commercial')
    page = app.page
    expect(page.locator('.cprow')).to_have_count(2)
    expect(page.locator('.shellmain')).not_to_contain_text('Ellen Ortiz')
    todo = page.locator('.ovdo')
    for text in ('Plumbing is 2 days past its finish date', 'Rivera Plumbing: insurance expired', '1 sub payment with no lien waiver', 'RFI #1 has no answer'):
        expect(todo).to_contain_text(text)
    expect(page.locator('.ovtwo')).to_contain_text('$2,000')      # retainage held
    todo.get_by_text('no lien waiver').click()
    app.wait_for_screen(f'/project/{A}?tab=subs')


def test_each_project_lists_who_is_assigned_that_day(open_app):
    # Catches: a project showing the wrong crew when people move between jobs from one day to the next.
    app = office(open_app)
    app.open('/commercial/projects')
    page = app.page
    main, harbor = page.locator(f'#p-{A} .crewon'), page.locator(f'#p-{B} .crewon')
    expect(main).to_have_text('Assigned todayDrywall Sam Lee')        # plumbing's booking ended 2 days ago
    expect(harbor).to_have_text('Assigned todayNobody')
    expect(page.locator('.crewday')).to_contain_text('1 assigned across 1 project')
    for _ in range(5):
        page.get_by_role('button', name='Day after').click()
    expect(main).to_contain_text('Bright Electric')
    expect(main).to_contain_text('Sam Lee')
    expect(harbor).to_contain_text('Electrical Bright Electric')
    page.get_by_role('button', name='Back to today').click()
    expect(harbor).to_have_text('Assigned todayNobody')
    app.open('/commercial')
    expect(page.locator(f'#p-{A} .crewon')).to_contain_text('Sam Lee')


def test_project_page_shows_who_is_assigned_and_leads_to_the_schedule(open_app):
    app = one_project(open_app)
    app.open(f'/project/{A}')
    card = app.page.locator('#whos-here')
    expect(card.locator('.crewon')).to_have_text('Drywall Sam Lee')
    card.get_by_role('button', name='Day before').click()
    expect(card).to_contain_text('Yesterday')
    card.get_by_role('button', name='Move crews').click()
    app.wait_for_screen(f'/project/{A}?tab=schedule')


def test_handyman_screens_still_work_before_the_database_step(open_app):
    # Catches: the app going live before the SQL is run and breaking the everyday screens.
    app = office(open_app, tables={'requests': [REQS[2]]})

    def missing(route):
        route.fulfill(status=404, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps({'code': 'PGRST205', 'message': "Could not find the table 'public.commercial_projects' in the schema cache"}))
    app.page.route(SUPABASE + '/rest/v1/commercial_projects**', missing)
    app.open('/')
    expect(app.page.locator('.ovtrack')).to_contain_text('Ellen Ortiz')
    app.page.route(SUPABASE + '/rest/v1/requests**', missing)
    app.open('/commercial/projects')
    expect(app.page.get_by_text("isn't switched on yet")).to_be_visible()


# ---------- schedule ----------
def view(page, name):
    page.get_by_role('group', name='Ways to see the schedule').get_by_role('button', name=name).click()


def spot(page, row, day):
    """The middle of a day on a timeline row (row: its data-track)."""
    expect(page.locator(f'[data-track="{row}"]')).to_be_visible()
    return page.evaluate("""([row, day]) => { const t = document.querySelector(`[data-track="${row}"]`); t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect();
      const n = Math.round((new Date(day + 'T12:00:00') - new Date(t.dataset.from + 'T12:00:00')) / 864e5); return [r.left + ((n + 0.5) / t.dataset.days) * r.width, r.top + r.height - 6]; }""", [row, day])


def middle(loc):
    loc.scroll_into_view_if_needed()
    x = loc.bounding_box()
    return x['x'] + x['width'] / 2, x['y'] + x['height'] / 2


def drag(page, a, b):
    page.mouse.move(*a)
    page.mouse.down()
    page.mouse.move(a[0] + 8, a[1], steps=2)
    page.mouse.move(*b, steps=6)
    page.mouse.up()


def moved_block(app, name='update:trade_schedule'):
    return app.backend.sent[name]


def test_schedule_has_every_view_and_remembers_the_last_one(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    labels = page.locator('.tl-label')
    for t in ('Plumbing', 'HVAC', 'Electrical', 'Drywall', 'Painting'):
        expect(labels.filter(has_text=t)).to_have_count(1)
    expect(page.locator('.tl-trouble')).to_contain_text('4 crew bookings')
    view(page, 'By project')
    expect(labels.filter(has_text='Main St Dental')).to_have_count(1)
    expect(labels.filter(has_text='Harbor Retail')).to_have_count(1)
    view(page, 'By person or sub')
    expect(labels.filter(has_text='Nobody picked yet')).to_have_count(1)
    expect(page.locator('[data-track="sub:s2"] .tl-bar')).to_have_count(2)
    view(page, 'Timeline')
    expect(labels.filter(has_text='after Plumbing')).to_have_count(1)
    expect(page.locator('.tl-real')).to_have_count(1)
    view(page, 'Calendar')
    expect(page.locator('.cal-month .cal-day.now, .cal-month [data-day].now')).to_have_count(1)
    view(page, 'Today and this week')
    expect(page.locator('.dayrow')).to_have_count(7)
    expect(page.locator('.dayrow').first).to_contain_text('Drywall · Sam Lee')
    for z, n in (('Day', 1), ('Month', 28)):
        page.get_by_role('group', name='Zoom').get_by_role('button', name=z).click()
        expect(page.locator('.dayrow')).to_have_count(n)
    page.reload()
    expect(page.get_by_role('button', name='Today and this week')).to_have_attribute('aria-pressed', 'true')


def test_zoom_and_filters_work_together(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    ticks = page.locator('.tl-tick')
    for z, n in (('Day', 14), ('Week', 6), ('Month', 6)):
        page.get_by_role('group', name='Zoom').get_by_role('button', name=z).click()
        expect(ticks).to_have_count(n)
    page.get_by_role('button', name='Filter').click()
    page.get_by_label('Only this person or sub').select_option(label='Bright Electric')
    expect(page.locator('.tl-bar')).to_have_count(2)
    page.get_by_label('Only this project').select_option(label='Harbor Retail Center')
    expect(page.locator('.tl-bar')).to_have_count(1)
    view(page, 'Calendar')
    expect(page.locator('.calchip', has_text='Main St Dental')).to_have_count(0)
    page.get_by_role('button', name='Show all').click()
    page.get_by_label('Only this trade').select_option('Painting')
    view(page, 'By trade')
    expect(page.locator('.tl-label').filter(has_text='Plumbing')).to_have_count(0)


def test_behind_schedule_explains_and_fixes(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    page.get_by_role('button', name="See what's behind").click()
    todo = page.locator('.reclist')
    for text in ('2 days past its finish date', 'waiting on Plumbing', 'Bright Electric booked twice'):
        expect(todo).to_contain_text(text)
    todo.locator('li', has_text='Drywall').get_by_role('button', name='Move to').click()
    expect(page.locator('.tl-toast')).to_contain_text('Drywall moved to')
    assert app.backend.calls.count('update:trade_schedule') == 1     # painting still has room, so it stays
    assert moved_block(app)['starts_on'] > d(0)
    page.get_by_role('button', name='Undo').click()
    expect(page.locator('.tl-toast')).to_contain_text('Put back')
    assert moved_block(app) == {'starts_on': d(-1), 'ends_on': d(8)}


def test_dragging_a_bar_moves_dates_and_tapping_still_opens_it(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    drag(page, spot(page, 'HVAC', d(16)), spot(page, 'HVAC', d(16)))       # let go where it started: nothing saved
    page.get_by_role('group', name='Zoom').get_by_role('button', name='Week').click()
    assert 'update:trade_schedule' not in app.backend.calls
    a = spot(page, 'HVAC', d(16))
    drag(page, (a[0], a[1] - 18), spot(page, 'HVAC', d(19)))
    expect(page.locator('.tl-toast')).to_contain_text('HVAC moved to')
    assert moved_block(app) == {'starts_on': d(17), 'ends_on': d(27)}
    expect(page.get_by_role('dialog')).to_have_count(0)                     # letting go is not also a tap
    page.get_by_role('button', name='Close').click()
    grip = page.locator('[data-block="t5"] .tl-grip')
    drag(page, middle(grip), spot(page, 'HVAC', d(26)))
    expect(page.locator('.tl-toast')).to_contain_text('now finishes')
    assert moved_block(app) == {'ends_on': d(26)}
    page.get_by_role('button', name='Close').click()
    page.wait_for_timeout(100)
    page.locator('[data-block="t5"]').click(position={'x': 20, 'y': 10})
    expect(page.get_by_role('form', name='Change crew')).to_be_visible()


def test_escape_drops_nothing(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    a = spot(page, 'HVAC', d(16))
    page.mouse.move(a[0], a[1] - 18)
    page.mouse.down()
    page.mouse.move(a[0] + 60, a[1] - 18, steps=4)
    expect(page.locator('.dragchip')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.locator('.dragchip')).to_have_count(0)
    page.mouse.up()
    assert 'update:trade_schedule' not in app.backend.calls


def test_dragging_between_rows_hands_work_over(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    view(page, 'By person or sub')
    a, b = spot(page, 'none', d(16)), spot(page, 'emp:e1', d(16))
    a = spot(page, 'none', d(16))
    drag(page, (a[0], a[1] - 18), (b[0], page.locator('[data-track="emp:e1"]').bounding_box()['y'] + 5))
    expect(page.locator('.tl-toast')).to_contain_text('HVAC: Sam Lee')
    assert moved_block(app) == {'sub_id': None, 'employee_ids': [EMP], 'who': 'Sam Lee'}
    assert app.backend.sent['insert:project_crew'][0]['employee_id'] == EMP      # so they can clock in there
    page.get_by_role('button', name='Undo').click()
    expect(page.locator('.tl-toast')).to_contain_text('Put back')
    assert 'delete:project_crew' in app.backend.calls
    view(page, 'By project')
    bar = middle(page.locator('[data-block="t5"]'))
    drag(page, bar, (bar[0], page.locator(f'[data-track="{A}"]').bounding_box()['y'] + 5))
    expect(page.locator('.tl-toast')).to_contain_text('HVAC moved to Main St Dental build-out')
    assert moved_block(app) == {'request_id': A, 'after_id': None}


def test_dragging_a_name_books_them(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    name = page.locator('.traychip', has_text='Sam Lee')
    drag(page, middle(name), middle(page.locator('[data-block="t5"]')))           # onto work already booked: joins it
    expect(page.locator('.tl-toast')).to_contain_text('HVAC: Sam Lee')
    assert moved_block(app)['employee_ids'] == [EMP]
    page.get_by_role('button', name='Close').click()
    drag(page, middle(name), spot(page, 'Plumbing', d(9)))                         # onto an empty spot: the form, filled in
    form = page.get_by_role('form', name='Add crew')
    expect(form.get_by_label('Department')).to_have_value('Plumbing')
    expect(form.get_by_label('Starts', exact=True)).to_have_value(d(9))
    expect(form.get_by_role('button', name='Sam Lee')).to_have_attribute('aria-pressed', 'true')


def test_dragging_on_the_calendar_list_timeline_and_late_views(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    zoom = lambda z: page.get_by_role('group', name='Zoom').get_by_role('button', name=z).click()
    view(page, 'Calendar')
    zoom('Week')
    days = page.locator('.cal [data-day]')
    chip = page.locator('.cal .calchip[data-block="t2"]').first
    src = chip.evaluate("e => e.closest('[data-day]').dataset.day")
    to = days.nth(6) if src != days.nth(6).get_attribute('data-day') else days.nth(0)
    n = (dt.date.fromisoformat(to.get_attribute('data-day')) - dt.date.fromisoformat(src)).days
    drag(page, middle(chip), middle(to))
    expect(page.locator('.tl-toast')).to_contain_text('Drywall moved to')
    assert moved_block(app) == {'starts_on': d(-1 + n), 'ends_on': d(8 + n)}
    view(page, 'Today and this week')
    a, b = page.locator(f'[data-day="{d(0)}"] [data-block="t2"]'), page.locator(f'[data-day="{d(2)}"] h3')
    drag(page, middle(a), middle(b))
    page.wait_for_function("() => document.querySelector('.tl-toast')")
    assert moved_block(app) == {'starts_on': d(1), 'ends_on': d(10)}
    for v in ('Timeline', 'Behind schedule'):
        app.backend.sent.clear()
        view(page, v)
        a = spot(page, 't3', d(5))
        drag(page, (a[0], a[1] - 18), spot(page, 't3', d(7)))
        page.wait_for_timeout(150)
        assert moved_block(app) == {'starts_on': d(4), 'ends_on': d(14)}, v


def test_deadlines_drag_to_a_new_day_but_permits_are_locked(open_app):
    reqs = copy.deepcopy(REQS)
    reqs[0]['city_inspections'] = [{'id': 'i1', 'name': 'Above ceiling', 'trade': 'Electrical', 'inspect_on': None, 'status': 'to_schedule'}]
    reqs[0]['project_permits'] = [{'id': 'q1', 'name': 'Building permit', 'status': 'issued', 'expires_on': d(0)}]
    app = office(open_app, tables={'requests': reqs}, height=1500)    # tall enough for the whole month
    app.open('/commercial/schedule')
    page = app.page
    view(page, 'Deadlines')
    expect(page.locator('.tray')).to_contain_text('Past due')
    expect(page.locator('.tray')).to_contain_text('Needs a date')
    today = page.locator(f'.cal [data-day="{d(0)}"]')
    expect(today.locator('.locked')).to_contain_text('Building permit')
    drag(page, middle(page.locator('.tray .calchip', has_text='Above ceiling')), middle(today))
    expect(page.locator('.tl-toast')).to_contain_text('Above ceiling is now')
    assert app.backend.sent['update:city_inspections'] == {'inspect_on': d(0), 'status': 'scheduled'}
    page.get_by_role('button', name='Undo').click()
    expect(page.locator('.tl-toast')).to_contain_text('Put back')
    assert app.backend.sent['update:city_inspections'] == {'inspect_on': None, 'status': 'to_schedule'}
    assert 'update:project_permits' not in app.backend.calls


def test_a_finger_holds_to_drag_and_swipes_to_scroll(open_app):
    app = office(open_app, width=390, height=844)
    app.open('/commercial/schedule')
    page = app.page
    view(page, 'Today and this week')
    cdp = app.context.new_cdp_session(page)
    cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': True})
    card, target = page.locator(f'[data-day="{d(0)}"] [data-block="t2"]'), page.locator(f'[data-day="{d(1)}"] h3')
    page.evaluate("document.querySelector('.daylist').scrollIntoView({ block: 'start' }); window.scrollBy(0, -90)")
    at = lambda l: (lambda x: (x['x'] + 40, x['y'] + x['height'] / 2))(l.bounding_box())

    def touch(kind, p=None):
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': p[0], 'y': p[1]}] if p else []})

    def go(a, b, hold):
        touch('touchStart', a)
        page.wait_for_timeout(hold)
        for k in range(1, 9):
            touch('touchMove', (a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8))
        held = page.locator('.dragchip').count()
        touch('touchEnd')
        return held
    a = at(card)
    top = page.evaluate('scrollY')
    assert go(a, (a[0], a[1] - 80), 0) == 0                                # a swipe scrolls and moves nothing
    page.wait_for_timeout(300)
    assert page.evaluate('scrollY') > top
    assert 'update:trade_schedule' not in app.backend.calls
    assert go(at(card), at(target), 450) == 1
    expect(page.locator('.tl-toast')).to_contain_text('Drywall moved to')
    assert moved_block(app) == {'starts_on': d(0), 'ends_on': d(9)}


def test_moving_work_offers_to_move_what_waits_on_it(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    page.get_by_role('group', name='Zoom').get_by_role('button', name='Month').click()
    a = spot(page, 'Drywall', d(4))
    drag(page, (a[0], a[1] - 18), spot(page, 'Drywall', d(24)))
    toast = page.locator('.tl-toast')
    expect(toast).to_contain_text('1 booking after it has to move too')
    toast.get_by_role('button', name='Move them too').click()
    expect(toast).to_contain_text('Moved Painting to')
    assert moved_block(app)['starts_on'] > d(20)


def test_adding_a_crew_saves_it_and_puts_them_on_the_project(open_app):
    app = office(open_app)
    app.open('/commercial/schedule')
    page = app.page
    page.get_by_role('button', name='Add crew: HVAC').click()
    form = page.get_by_role('form', name='Add crew')
    form.get_by_label('Project').select_option(label='Main St Dental build-out')
    expect(form.get_by_label('Department')).to_have_value('HVAC')
    form.get_by_role('button', name='Sam Lee').click()
    expect(form.get_by_text('Already booked those days')).to_have_count(0)     # same project, so not a clash
    form.get_by_role('button', name='Save').click()
    expect(form).to_have_count(0)
    sent = app.backend.sent['insert:trade_schedule']
    assert (sent['trade'], sent['request_id'], sent['who'], sent['employee_ids']) == ('HVAC', A, 'Sam Lee', [EMP])
    assert app.backend.sent['insert:project_crew'][0]['employee_id'] == EMP


# ---------- project page ----------
def test_project_page_has_the_commercial_tabs_and_counts_money_once(open_app):
    app = one_project(open_app)
    app.open(f'/project/{A}')
    page = app.page
    expect(page.get_by_role('heading', name='Main St Dental build-out')).to_be_visible()
    tabs = page.get_by_role('tablist', name='Project')
    for t in ('Overview', 'Schedule', 'Plans', 'Photos', 'Money', 'Subs & waivers', 'Permits & paperwork', 'Daily & safety', 'Punch & closeout', 'Contacts'):
        expect(tabs.get_by_role('tab', name=t)).to_be_visible()
    fin = page.locator('.card', has=page.get_by_role('heading', name='Project financials'))
    expect(fin.get_by_role('row', name='Subs $')).to_contain_text('$38,000.00')
    expect(fin.locator('tr', has_text='Collected')).to_contain_text('$18,000.00')
    page.get_by_role('tab', name='Money').click()
    page.get_by_role('tab', name='Budget by department').click()
    expect(page.locator('tr[data-trade="Plumbing"]')).to_contain_text('$12,000')
    expect(page.get_by_text('Lowes · $450.00')).to_be_visible()


def test_a_handyman_project_keeps_its_old_tabs(open_app):
    app = office(open_app, tables={'requests': [REQS[2]], 'commercial_projects': []})
    app.open(f'/project/{H}')
    expect(app.page.get_by_role('tab', name='Plans & docs')).to_be_visible()
    expect(app.page.get_by_role('tab', name='Subs & waivers')).to_have_count(0)


def test_new_plan_version_replaces_the_old_one(open_app):
    app = one_project(open_app)
    app.open(f'/project/{A}?tab=plans')
    page = app.page
    row = page.locator('li.plan')
    expect(row).to_have_count(1)
    expect(row).to_contain_text('Version 2')
    row.get_by_role('button', name='1 older version').click()
    expect(row).to_contain_text('Replaced · Version 1')
    page.get_by_label('New version of Architectural set').set_input_files({'name': 'a3.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4'})
    expect(page.get_by_text('Uploading…')).to_have_count(0)
    new = app.backend.sent['insert:project_documents']
    assert (new['version'], new['plan_set'], new['is_current'], new['name']) == (3, 'p1', True, 'Architectural set')
    assert app.backend.sent['update:project_documents']['is_current'] is False
    calls = app.backend.calls
    assert calls.index('insert:project_documents') < calls.index('update:project_documents')


def test_pay_application_bills_only_the_new_work(open_app):
    draft = {**APP1, 'id': 'pa2', 'number': 2, 'status': 'draft', 'sent_on': None, 'paid_on': None, 'paid_amount': None, 'previous': 18000, 'due': 0}
    app = one_project(open_app, tables={'pay_apps': [APP1, draft]})
    app.open(f'/project/{A}?tab=billing')
    page = app.page
    page.get_by_role('button', name='Application #2').click()
    page.get_by_label('Percent done: Framing').fill('100')
    page.get_by_label('Percent done: Rough plumbing').fill('50')
    expect(page.get_by_test_id('due')).to_have_text('$45,000.00')       # 70,000 done, less 7,000 held, less 18,000 billed
    page.get_by_role('button', name='Mark sent').click()
    expect(page.get_by_text('Saved.')).to_be_visible()
    sent = app.backend.sent['update:pay_apps']
    assert (sent['due'], sent['retainage'], sent['completed'], sent['status']) == (45000, 7000, 70000, 'sent')


def test_paying_a_sub_asks_for_the_lien_waiver(open_app):
    app = one_project(open_app)
    app.open(f'/project/{A}?tab=subs')
    page = app.page
    expect(page.locator('#sub-insurance')).to_contain_text('insurance expired')
    expect(page.get_by_text('No lien waiver')).to_be_visible()
    page.get_by_role('button', name='Pay this sub').click()
    page.get_by_label('Amount', exact=True).fill('24000')
    expect(page.get_by_text('Get the signed lien waiver before')).to_be_visible()
    expect(page.get_by_text("you're holding back until the end")).to_be_visible()    # 36,000 of 38,000 eats into the 10%
    page.get_by_label('I have it on paper').check()
    page.get_by_role('button', name='Save payment').click()
    expect(page.get_by_role('button', name='Pay this sub')).to_be_visible()
    sent = app.backend.sent['insert:sub_payments']
    assert sent['amount'] == 24000 and sent['waiver_on'] == d(0)


def test_records_save_with_numbers_and_status_dates(open_app):
    app = one_project(open_app)
    app.open(f'/project/{A}?tab=rfis')
    page = app.page
    page.get_by_role('button', name='+ Add RFI').click()
    page.get_by_label('Subject').fill('Door swing')
    page.get_by_role('button', name='Save').click()
    expect(page.get_by_label('Subject')).to_have_count(0)
    assert app.backend.sent['insert:rfis']['number'] == 2 and app.backend.sent['insert:rfis']['request_id'] == A
    page.get_by_label('Status of Beam size at grid B4').select_option('answered')
    page.wait_for_function('() => true')
    expect(page.locator('#log-rfis')).to_be_visible()
    assert app.backend.sent['update:rfis'] == {'status': 'answered', 'answered_on': d(0)}
    for tab, head in (('permits', 'City and county inspections'), ('submittals', 'Submittals'), ('safety', 'Jobsite safety log'), ('punch', 'Closeout'), ('contacts', 'Contacts'), ('docs', 'Other documents')):
        app.open(f'/project/{A}?tab={tab}')
        page.reload()
        expect(page.get_by_role('heading', name=head, exact=True)).to_be_visible()


# ---------- bids and new projects ----------
def test_a_won_bid_becomes_a_project(open_app):
    bid = {'id': 'b1', 'name': 'Clover Clinic', 'client': 'Clover Health', 'contact_name': 'Pat Doe', 'phone': '555-010-0199', 'email': '', 'address': '9 Oak St', 'town': 'Clover', 'state': 'SC', 'zip': '29710',
           'walk_on': None, 'due_on': d(-5), 'amount': 88000, 'status': 'won', 'submitted_on': d(-6), 'decided_on': d(-1), 'notes': 'Exam rooms', 'files': [], 'request_id': None}
    app = office(open_app, tables={'commercial_bids': [bid], 'customers': []})
    app.open('/commercial/bids')
    page = app.page
    expect(page.locator('.tiles')).to_contain_text('100%')
    page.get_by_role('link', name='Make it a project').click()
    expect(page.get_by_label('Project name')).to_have_value('Clover Clinic')
    page.get_by_label('Type of building').select_option('Medical / dental')
    page.get_by_role('button', name='Add project').click()
    app.wait_for_screen('/project/new-row-id')
    sent = app.backend.sent
    assert (sent['insert:requests']['contract_amount'], sent['insert:requests']['status'], sent['insert:requests']['property_kind']) == (88000, 'approved', 'commercial')
    assert sent['insert:commercial_projects']['request_id'] == 'new-row-id' and sent['insert:commercial_projects']['name'] == 'Clover Clinic'
    assert sent['update:commercial_bids']['request_id'] == 'new-row-id'
    assert 'insert:jobs' not in app.backend.calls        # a jobs row would email the client


def test_commercial_financials_leave_out_handyman_and_payroll(open_app):
    app = office(open_app)
    app.open('/commercial/financials?view=ytd')
    page = app.page
    expect(page.get_by_role('heading', name='Commercial financials')).to_be_visible()
    expect(page.locator('.fintable')).to_contain_text('Revenue (invoiced)')
    expect(page.locator('.fintable')).not_to_contain_text('Gross wages')
    app.wait_for_screen('/commercial/financials?view=ytd')


def test_commercial_screens_fit_a_phone(open_app):
    app = one_project(open_app, width=390, height=844)
    page = app.page
    for route in ('/commercial', '/commercial/projects', '/commercial/schedule', '/commercial/bids', '/commercial/new', f'/project/{A}', f'/project/{A}?tab=plans', f'/project/{A}?tab=billing', f'/project/{A}?tab=budget', f'/project/{A}?tab=subs'):
        app.open(route)
        page.reload()
        expect(page.locator('.wrap.owner h1, .wrap.owner h2').first).to_be_visible()
        expect(page.get_by_text('Loading…')).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth') <= 390, route
    expect(page.get_by_role('link', name='Handyman', exact=True)).to_be_visible()
