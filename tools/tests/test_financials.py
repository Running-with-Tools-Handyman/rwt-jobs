"""Financials (#/financials): one table of the business's numbers with Weekly, Monthly, Quarterly and YTD tabs.
The clock is fixed at Wed Dec 16, 2026 so the periods (and the numbers in them) are always the same."""
import json

from playwright.sync_api import expect

from conftest import SESSION_KEY, USER, fake_jwt

OWNER = {'signed_in': True, 'admin': True}
NOW = '2026-12-16T15:00:00'


def deck_job():
    # Contract: estimate 4,000 signed Dec 5 + change order 400 approved Dec 11.
    # Billed: deposit 1,000 (sent + paid Dec 5), final 3,400 sent Dec 15 with 400 paid Dec 16.
    # Costs (week of Dec 7): labor 8 h x $30 = 240, sub 600, materials receipt 812.50.
    return {
        'id': 'a1', 'number': 1042, 'status': 'invoiced', 'created_at': '2026-12-01T12:00:00Z', 'contract_amount': None,
        'estimates': [{'id': 'e1', 'number': 7, 'status': 'signed', 'sent_at': '2026-12-03T12:00:00Z', 'signed_at': '2026-12-05T12:00:00Z', 'created_at': '2026-12-02T12:00:00Z', 'tax_rate_pct': 0,
                       'estimate_items': [{'qty': 1, 'unit_price': 3000, 'taxable': False}, {'qty': 40, 'unit_price': 25, 'taxable': False}]}],
        'invoices': [
            {'id': 'v1', 'status': 'paid', 'kind': 'deposit', 'sent_at': '2026-12-05T13:00:00Z', 'created_at': '2026-12-05T13:00:00Z', 'due_date': '2026-12-05', 'tax_rate_pct': 0,
             'invoice_items': [{'qty': 1, 'unit_price': 1000, 'taxable': False}], 'payments': [{'amount': 1000, 'paid_at': '2026-12-05T15:00:00Z'}]},
            {'id': 'v2', 'status': 'partial', 'kind': 'final', 'sent_at': '2026-12-15T13:00:00Z', 'created_at': '2026-12-15T13:00:00Z', 'due_date': '2026-12-30', 'tax_rate_pct': 0,
             'invoice_items': [{'qty': 1, 'unit_price': 3400, 'taxable': False}], 'payments': [{'amount': 400, 'paid_at': '2026-12-16T14:00:00Z'}]},
            {'id': 'v3', 'status': 'void', 'kind': 'final', 'sent_at': '2026-12-14T13:00:00Z', 'created_at': '2026-12-14T13:00:00Z', 'due_date': None, 'tax_rate_pct': 0,
             'invoice_items': [{'qty': 1, 'unit_price': 9999, 'taxable': False}], 'payments': []},
        ],
        'jobs': [{'id': 'j1', 'status': 'completed', 'sub_id': None, 'sub_amount': None, 'scheduled_start': '2026-12-08T13:00:00Z', 'completed_at': '2026-12-14T20:00:00Z', 'created_at': '2026-12-05T12:00:00Z'}],
        'activity': [],
        'project_crew': [{'id': 'c1', 'sub_id': None, 'hourly_cost': 30, 'agreed_amount': None, 'created_at': '2026-12-08T12:00:00Z'},
                         {'id': 'c2', 'sub_id': 's1', 'hourly_cost': None, 'agreed_amount': 600, 'created_at': '2026-12-10T12:00:00Z'}],
        'change_orders': [{'amount': 400, 'status': 'approved', 'decided_at': '2026-12-11T12:00:00Z', 'created_at': '2026-12-11T12:00:00Z'},
                          {'amount': 650, 'status': 'pending', 'decided_at': None, 'created_at': '2026-12-12T12:00:00Z'}],
        'daily_reports': [{'report_date': '2026-12-12', 'hours': [{'crew_id': 'c1', 'hours': 8}]}],
        'project_receipts': [{'amount': 812.5, 'category': 'materials', 'purchased_on': '2026-12-11', 'created_at': '2026-12-11T12:00:00Z'}],
    }


def june_job():
    # 1,500 invoiced Jun 2, due Jun 16, never paid: still owed and past due. Permit receipt 100.
    return {
        'id': 'b1', 'number': 1001, 'status': 'invoiced', 'created_at': '2026-05-20T12:00:00Z', 'contract_amount': 1500,
        'estimates': [], 'jobs': [], 'activity': [], 'project_crew': [], 'change_orders': [], 'daily_reports': [],
        'invoices': [{'id': 'v9', 'status': 'sent', 'kind': 'final', 'sent_at': '2026-06-02T12:00:00Z', 'created_at': '2026-06-02T12:00:00Z', 'due_date': '2026-06-16', 'tax_rate_pct': 0,
                      'invoice_items': [{'qty': 1, 'unit_price': 1500, 'taxable': False}], 'payments': []}],
        'project_receipts': [{'amount': 100, 'category': 'permit', 'purchased_on': '2026-06-01', 'created_at': '2026-06-01T12:00:00Z'}],
    }


def last_year_job():
    return {
        'id': 'c9', 'number': 900, 'status': 'paid', 'created_at': '2025-02-20T12:00:00Z', 'contract_amount': None,
        'estimates': [{'id': 'e9', 'number': 1, 'status': 'signed', 'sent_at': '2025-02-25T12:00:00Z', 'signed_at': '2025-03-01T12:00:00Z', 'created_at': '2025-02-25T12:00:00Z', 'tax_rate_pct': 0,
                       'estimate_items': [{'qty': 1, 'unit_price': 2000, 'taxable': False}]}],
        'invoices': [{'id': 'v8', 'status': 'paid', 'kind': 'final', 'sent_at': '2025-03-10T12:00:00Z', 'created_at': '2025-03-10T12:00:00Z', 'due_date': '2025-03-24', 'tax_rate_pct': 0,
                      'invoice_items': [{'qty': 1, 'unit_price': 2000, 'taxable': False}], 'payments': [{'amount': 2000, 'paid_at': '2025-03-20T12:00:00Z'}]}],
        'jobs': [], 'activity': [], 'project_crew': [], 'change_orders': [], 'daily_reports': [], 'project_receipts': [],
    }


RUNS = [{'id': 'r1', 'pay_date': '2026-12-11', 'status': 'approved',
         'pay_stubs': [{'gross': 1000, 'employer_ss': 62, 'employer_medicare': 14.5, 'futa': 6, 'suta': 10}]}]


def open_fin(open_app, route='/financials', hr=True, **kw):
    app = open_app(**OWNER, hr=hr, tables={'requests': [deck_job(), june_job(), last_year_job()], 'pay_runs': RUNS if hr else []}, **kw)
    # The page's clock is pinned to NOW, so give it a sign-in that is still good then, whenever the checks run.
    session = {'access_token': fake_jwt(), 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'pretend', 'user': USER}
    app.context.add_init_script(f'localStorage.setItem({json.dumps(SESSION_KEY)}, {json.dumps(json.dumps(session))});')
    app.page.clock.set_fixed_time(NOW)
    app.open(route)
    return app


def cell(page, row, col=0):
    """Text of one cell: row key, column index (0 = the newest period)."""
    return page.locator(f'tr[data-row="{row}"] td').nth(col)


def test_financials_is_in_the_office_menu(open_app):
    app = open_fin(open_app, route='/')
    page = app.page
    page.locator('.side').get_by_role('link', name='Financials').click()
    app.wait_for_screen('/financials?view=monthly')
    expect(page.get_by_role('heading', name='Financials')).to_be_visible()
    expect(page.get_by_role('link', name='Website', exact=True)).to_have_count(1)


def test_monthly_adds_up_december(open_app):
    app = open_fin(open_app)
    page = app.page
    expect(page.get_by_role('tab', name='Monthly')).to_have_attribute('aria-selected', 'true')
    expect(page.locator('thead th').nth(1)).to_contain_text('Dec 2026')
    expect(cell(page, 'revenue')).to_have_text('$4,400.00')       # 1,000 + 3,400; the void invoice is left out
    expect(cell(page, 'collected')).to_have_text('$1,400.00')
    expect(cell(page, 'sold')).to_have_text('$4,000.00')
    expect(cell(page, 'change_orders')).to_have_text('$400.00')  # the pending one is not counted
    expect(cell(page, 'labor')).to_have_text('$240.00')
    expect(cell(page, 'subs')).to_have_text('$600.00')
    expect(cell(page, 'cost:materials')).to_have_text('$812.50')
    expect(cell(page, 'costs')).to_have_text('$1,652.50')
    expect(cell(page, 'gross')).to_have_text('$2,747.50')
    expect(cell(page, 'margin')).to_have_text('62%')
    expect(cell(page, 'wages')).to_have_text('$1,000.00')
    expect(cell(page, 'er_taxes')).to_have_text('$92.50')
    expect(cell(page, 'ar')).to_have_text('$4,500.00')             # 3,000 left on the final + 1,500 from June, as of today
    expect(cell(page, 'overdue')).to_have_text('$1,500.00')
    expect(cell(page, 'avg_job')).to_have_text('$4,400.00')
    expect(cell(page, 'close_rate')).to_have_text('100%')
    # June shows its own invoice and permit receipt
    expect(cell(page, 'revenue', 6)).to_have_text('$1,500.00')
    expect(cell(page, 'cost:permit', 6)).to_have_text('$100.00')
    tiles = page.locator('.fintiles')
    expect(tiles).to_contain_text('$4,400')
    expect(tiles).to_contain_text('$2,747.50')


def test_weekly_puts_each_amount_in_its_own_week(open_app):
    app = open_fin(open_app)
    page = app.page
    page.get_by_role('tab', name='Weekly').click()
    app.wait_for_screen('/financials?view=weekly')
    expect(page.locator('thead th').nth(1)).to_contain_text('This week')
    expect(cell(page, 'revenue', 0)).to_have_text('$3,400.00')     # final sent Dec 15
    expect(cell(page, 'collected', 0)).to_have_text('$400.00')
    expect(cell(page, 'labor', 1)).to_have_text('$240.00')      # report on Sat Dec 12 = last week
    expect(cell(page, 'wages', 1)).to_have_text('$1,000.00')
    expect(cell(page, 'gross', 1)).to_have_text('($1,652.50)')  # costs that week, no invoice that week
    expect(cell(page, 'revenue', 8)).to_have_text('$4,400.00')     # Total over the 8 weeks


def test_quarterly_and_ytd(open_app):
    app = open_fin(open_app, route='/financials?view=quarterly')
    page = app.page
    expect(page.locator('thead th').nth(1)).to_contain_text('Q4 2026')
    expect(cell(page, 'revenue', 0)).to_have_text('$4,400.00')
    expect(cell(page, 'revenue', 2)).to_have_text('$1,500.00')     # Q2
    page.get_by_role('tab', name='YTD').click()
    expect(page.locator('thead th').nth(1)).to_contain_text('2026 YTD')
    expect(page.locator('thead th').nth(2)).to_contain_text('2025 same time')
    expect(cell(page, 'revenue', 0)).to_have_text('$5,900.00')
    expect(cell(page, 'revenue', 1)).to_have_text('$2,000.00')
    expect(cell(page, 'revenue', 2)).to_have_text('+195%')


def test_line_explains_itself_and_payroll_note_for_non_hr(open_app):
    app = open_fin(open_app, hr=False)
    page = app.page
    page.get_by_role('button', name='Revenue (invoiced)').click()
    expect(page.locator('tr.finnote')).to_contain_text('before sales tax')
    expect(page.get_by_text('Payroll lines show for HR admins only.', exact=False)).to_be_visible()
    expect(cell(page, 'wages')).to_have_text('$0.00')


def test_download_csv(open_app):
    app = open_fin(open_app)
    page = app.page
    expect(cell(page, 'revenue')).to_have_text('$4,400.00')
    with page.expect_download() as dl:
        page.get_by_role('button', name='Download CSV').click()
    text = open(dl.value.path()).read()
    assert text.splitlines()[0].startswith('Line,Dec 2026,Nov 2026')
    assert 'Revenue (invoiced),4400,' in text


def test_phone_table_scrolls_sideways(open_app):
    app = open_fin(open_app, width=390, height=844)
    page = app.page
    expect(cell(page, 'revenue')).to_have_text('$4,400.00')
    width = page.evaluate('document.documentElement.scrollWidth')
    assert width <= 391, f'page is {width}px wide on a phone; only the table should scroll'
