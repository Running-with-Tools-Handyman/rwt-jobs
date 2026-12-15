"""The HR tab: only HR admins see it, and each employee file shows what paperwork and training is missing."""
from playwright.sync_api import expect

EMP = {'id': '22222222-2222-4222-8222-222222222222', 'first_name': 'Sam', 'last_name': 'Tester', 'preferred_name': None,
       'email': 'sam@example.com', 'phone': '555-0101', 'status': 'active', 'job_title': 'Handyman', 'hire_date': '2026-12-01',
       'work_state': 'SC', 'drives_company_vehicle': True, 'dashboard_access': 'office', 'pay_type': 'hourly', 'pay_rate': 24,
       'employment_type': 'full_time', 'pay_schedule': 'weekly', 'overtime_exempt': False, 'handbook_signed_on': None}
TRAINING = {'id': '33333333-3333-4333-8333-333333333333', 'sort': 1, 'title': 'Ladders and fall protection', 'renew_months': 12,
            'required_for_all': True, 'active': True, 'description': None, 'topics': None}
OVERDUE = {'id': '44444444-4444-4444-8444-444444444444', 'employee_id': EMP['id'], 'training_id': TRAINING['id'],
           'assigned_on': '2025-01-01', 'due_on': '2025-02-01', 'completed_on': None, 'expires_on': None, 'file_path': None}
HR_OWNER = {'signed_in': True, 'admin': True, 'hr': True}
DATA = {'employees': [EMP], 'employee_documents': [{'id': 'd1', 'employee_id': EMP['id'], 'kind': 'w4', 'title': None,
        'file_path': 'x/w4.pdf', 'signed_on': '2026-12-01', 'expires_on': None, 'notes': None, 'created_at': '2026-12-01T00:00:00Z'}],
        'safety_trainings': [TRAINING], 'training_records': [OVERDUE],
        'handbook_sections': [{'id': 'h1', 'sort': 1, 'title': 'Welcome', 'body': 'STARTER TEMPLATE: review.', 'updated_at': '2026-12-15T00:00:00Z'}]}


def office_menu(app):
    return app.page.get_by_role('complementary', name='Office menu')


def test_hr_link_only_for_hr_admins(open_app):
    # Catches: the HR tab showing up for office users who were not given HR access.
    app = open_app(signed_in=True, admin=True)
    app.open('/')
    expect(office_menu(app).get_by_role('link', name='Jobs', exact=True)).to_be_visible()
    expect(office_menu(app).get_by_role('link', name='HR', exact=True)).to_have_count(0)
    app = open_app(**HR_OWNER)
    app.open('/')
    expect(office_menu(app).get_by_role('link', name='HR', exact=True)).to_be_visible()


def test_hr_page_says_private_without_hr_access(open_app):
    app = open_app(signed_in=True, admin=True, tables=DATA)
    app.open('/hr')
    expect(app.page.get_by_text('Employee files are private')).to_be_visible()
    expect(app.page.get_by_text('Sam Tester')).to_have_count(0)


def test_hr_page_explains_setup_when_database_not_ready(open_app):
    app = open_app(signed_in=True, admin=True, hr=None)
    app.open('/hr')
    expect(app.page.get_by_text("HR isn't switched on yet.")).to_be_visible()


def test_employee_list_flags_missing_papers_and_overdue_training(open_app):
    app = open_app(**HR_OWNER, tables=DATA)
    app.open('/hr')
    row = app.page.get_by_role('row').filter(has_text='Sam Tester')
    # needs W-4 (on file), state W-4, I-9, E-Verify (SC), handbook, driver's license (drives) -> 5 missing
    expect(row.get_by_text('5 missing')).to_be_visible()
    expect(row.get_by_text('1 overdue')).to_be_visible()


def test_employee_file_hides_pay_until_asked(open_app):
    app = open_app(**HR_OWNER, tables=DATA)
    app.open('/hr/employee/' + EMP['id'])
    expect(app.page.get_by_role('heading', name='Sam Tester')).to_be_visible()
    expect(app.page.get_by_text('Rate per hour $')).to_have_count(0)
    app.page.get_by_role('button', name='Show', exact=True).click()
    expect(app.page.get_by_text('Rate per hour $')).to_be_visible()
    expect(app.page.locator('input[type=number][step="0.01"]')).to_have_value('24')
    expect(app.page.get_by_role('radio', name='Office', exact=True)).to_have_attribute('aria-checked', 'true')
    expect(app.page.get_by_text('Form I-9 and ID copies')).to_be_visible()
    expect(app.page.get_by_text('overdue', exact=True)).to_be_visible()


def test_handbook_shows_starter_warning(open_app):
    app = open_app(**HR_OWNER, tables=DATA)
    app.open('/hr/handbook')
    expect(app.page.get_by_text('Starter template: needs your review.')).to_be_visible()
    expect(app.page.get_by_text('not signed')).to_be_visible()


def test_safety_lists_overdue_training(open_app):
    app = open_app(**HR_OWNER, tables=DATA)
    app.open('/hr/safety')
    expect(app.page.get_by_role('button', name='Needs attention (1)')).to_be_visible()
    expect(app.page.get_by_role('row').filter(has_text='Ladders and fall protection').get_by_text('overdue')).to_be_visible()


MY_HR = {'employee': {'first_name': 'Sam', 'preferred_name': None, 'last_name': 'Tester', 'job_title': 'Handyman', 'handbook_signed_on': None},
         'handbook': [{'title': 'Welcome', 'body': 'Welcome to the crew.'}], 'handbook_updated': '2026-12-15T00:00:00Z',
         'trainings': [{'title': 'Ladders and fall protection', 'description': None, 'topics': None,
                        'due_on': '2025-02-01', 'completed_on': None, 'expires_on': None}]}
EMPLOYEE = {'signed_in': True, 'rpcs': {'my_hr': MY_HR, 'sign_handbook': '2026-12-15'}}


def test_employee_sign_in_shows_their_trainings_and_handbook(open_app):
    # Catches: an employee with no office access being sent to the homeowner portal instead of their HR page.
    app = open_app(**EMPLOYEE)
    app.open('/')
    expect(app.page.get_by_role('heading', name='Hi Sam')).to_be_visible()
    expect(app.page.get_by_role('row').filter(has_text='Ladders and fall protection').get_by_text('overdue')).to_be_visible()
    expect(app.page.get_by_text('Please read and sign')).to_be_visible()
    expect(app.page.get_by_text('Go to my portal')).to_have_count(0)


def test_employee_can_sign_the_handbook(open_app):
    app = open_app(**EMPLOYEE)
    app.open('/')
    app.page.get_by_role('button', name='Read the handbook').click()
    expect(app.page.get_by_text('Welcome to the crew.')).to_be_visible()
    app.page.once('dialog', lambda d: d.accept())
    app.page.get_by_role('button', name='I have read it: sign').click()
    for _ in range(30):     # the call goes out a moment after the confirm box is accepted
        if 'sign_handbook' in app.backend.calls and app.backend.calls.count('my_hr') >= 2:
            break
        app.page.wait_for_timeout(100)
    assert 'sign_handbook' in app.backend.calls
    assert app.backend.calls.count('my_hr') >= 2   # the page reloads to show the new signature
