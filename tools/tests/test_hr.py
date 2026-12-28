"""The HR tab: only HR admins see it, and each employee file shows what paperwork and training is missing."""
import re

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
         'trainings': [{'record_id': 'r1', 'title': 'Ladders and stairways', 'description': None, 'topics': None,
                        'category': 'core', 'osha_ref': '29 CFR 1926 Subpart X', 'lesson': '- Set it at 4-to-1.\n- Three points of contact.',
                        'links': [{'kind': 'video', 'title': 'OSHA: 5 Things to Know about Ladder Safety', 'url': 'https://www.youtube.com/watch?v=GuPdykagKMg'}],
                        'videos': [{'id': 'GuPdykagKMg', 'duration': 95, 'pieces': list(range(10)), 'pct': 100, 'done': True, 'excused': False, 'unplayable': False}],
                        'hands_on': False, 'pass_pct': 80, 'questions': 2, 'test_passed_on': None, 'best_score': None,
                        'due_on': '2025-02-01', 'completed_on': None, 'expires_on': None}]}
MY_TEST = {'title': 'Ladders and stairways', 'pass_pct': 80, 'questions': [
    {'id': 'q1', 'question': 'The correct angle for an extension ladder is:', 'choices': ['1 to 2', '1 to 4']},
    {'id': 'q2', 'question': 'Stand on the top step?', 'choices': ['Yes', 'No']}]}
RESULT = {'score': 50, 'correct': 1, 'total': 2, 'passed': False, 'pass_pct': 80, 'hands_on': False,
          'missed': [{'question': 'Stand on the top step?', 'right': 'No', 'explain': 'Never the top step.'}]}
EMPLOYEE = {'signed_in': True, 'rpcs': {'my_hr': MY_HR, 'sign_my_paper': '2026-12-15', 'my_test': MY_TEST, 'submit_test': RESULT}}


def test_employee_sign_in_shows_their_trainings_and_handbook(open_app):
    # Catches: an employee with no office access being sent to the homeowner portal instead of their HR page.
    app = open_app(**EMPLOYEE)
    app.open('/')
    expect(app.page.get_by_role('heading', name='Hi Sam')).to_be_visible()
    expect(app.page.get_by_role('button', name='Ladders and stairways')).to_be_visible()
    expect(app.page.locator('#my-trainings').get_by_text('overdue', exact=True)).to_be_visible()
    expect(app.page.get_by_text('Please read and sign')).to_be_visible()
    expect(app.page.get_by_text('Go to my portal')).to_have_count(0)


def draw_signature(page, pad):
    """Sign the box like a person would: press, drag, let go (mouse here; a finger sends the same pointer events)."""
    pad.scroll_into_view_if_needed()
    box = pad.bounding_box()
    page.mouse.move(box['x'] + 20, box['y'] + 40)
    page.mouse.down()
    for i in range(1, 12):
        page.mouse.move(box['x'] + 20 + i * 18, box['y'] + 40 + (i % 3) * 25)
    page.mouse.up()


def wait_for_call(app, name, tries=30):
    for _ in range(tries):
        if name in app.backend.calls:
            return
        app.page.wait_for_timeout(100)


def test_employee_can_sign_the_handbook(open_app):
    # Catches: the handbook signature not being drawn, or missing the printed name.
    app = open_app(**EMPLOYEE)
    app.open('/')
    app.page.get_by_role('button', name='Read the handbook').click()
    expect(app.page.get_by_text('Welcome to the crew.')).to_be_visible()
    sign = app.page.get_by_role('button', name='Sign the handbook')
    expect(sign).to_be_disabled()                       # nothing drawn yet
    block = app.page.locator('#my-handbook .signblock')
    expect(block.locator('input')).to_have_value('Sam Tester')     # printed name starts filled in
    expect(block.get_by_text('Date')).to_be_visible()
    draw_signature(app.page, block.locator('canvas.sigpad'))
    sign.click()
    wait_for_call(app, 'sign_my_paper')
    sent = app.backend.sent['sign_my_paper']
    assert sent['p_kind'] == 'handbook_ack' and sent['p_name'] == 'Sam Tester'
    assert sent['p_sig'].startswith('data:image/png;base64,')
    for _ in range(30):
        if app.backend.calls.count('my_hr') >= 2:
            break
        app.page.wait_for_timeout(100)
    assert app.backend.calls.count('my_hr') >= 2   # the page reloads to show the new signature


def test_signature_pad_works_with_a_finger_on_a_phone(open_app, browser):
    # Catches: the signature box scrolling the page instead of drawing on a touch screen.
    app = open_app(**EMPLOYEE, width=390, height=844)
    app.open('/')
    app.page.get_by_role('button', name='Read the handbook').click()
    pad = app.page.locator('#my-handbook canvas.sigpad')
    pad.scroll_into_view_if_needed()
    expect(pad).to_have_css('touch-action', 'none')
    box = pad.bounding_box()
    pts = [(box['x'] + 30 + i * 20, box['y'] + 50 + (i % 2) * 30) for i in range(10)]
    for typ, (x, y) in [('pointerdown', pts[0])] + [('pointermove', p) for p in pts[1:]] + [('pointerup', pts[-1])]:
        pad.dispatch_event(typ, {'pointerType': 'touch', 'pointerId': 7, 'isPrimary': True, 'clientX': x, 'clientY': y, 'bubbles': True})
    expect(app.page.get_by_role('button', name='Sign the handbook')).to_be_enabled()


def test_employee_reads_lesson_and_takes_test(open_app):
    # Catches: the lesson, OSHA links or test not reaching the employee, or the score not being shown.
    app = open_app(**EMPLOYEE)
    app.open('/')
    app.page.get_by_role('button', name='Ladders and stairways').click()
    expect(app.page.get_by_text('Three points of contact.')).to_be_visible()
    videos = app.page.locator('.videos')
    expect(videos).to_contain_text('OSHA: 5 Things to Know about Ladder Safety')
    expect(videos.get_by_text('Watched', exact=True)).to_be_visible()
    app.page.get_by_role('button', name='Take the test').click()
    app.page.get_by_role('radio', name='1 to 4').check()
    app.page.get_by_role('button', name='Submit answers').click()
    expect(app.page.get_by_text('Answer every question first.')).to_be_visible()
    app.page.get_by_role('radio', name='Yes').check()
    app.page.get_by_role('button', name='Submit answers').click()
    expect(app.page.get_by_text('Check the box above the button first.')).to_be_visible()
    assert 'submit_test' not in app.backend.calls
    app.page.get_by_role('checkbox', name='I had the chance to ask questions').check()
    app.page.get_by_role('button', name='Submit answers').click()
    expect(app.page.get_by_role('heading', name='Not passed yet: 50% (1 of 2)')).to_be_visible()
    expect(app.page.get_by_text('Never the top step.')).to_be_visible()
    assert app.backend.sent['submit_test']['p_ack'] is True


def test_owner_sees_training_catalog_groups_and_scores(open_app):
    data = {**DATA, 'safety_trainings': [{**TRAINING, 'category': 'equipment', 'title': 'Scissor lifts', 'osha_ref': '29 CFR 1926.451',
                                           'lesson': '- Guardrails are your fall protection.', 'links': [], 'hands_on': True, 'pass_pct': 80}],
            'training_attempts': [{'id': 'a1', 'employee_id': EMP['id'], 'training_id': TRAINING['id'], 'score': 60, 'correct': 3,
                                   'total': 5, 'passed': False, 'taken_at': '2026-12-15T15:00:00Z'}]}
    app = open_app(**HR_OWNER, tables=data)
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Test scores (1)').click()
    expect(app.page.get_by_role('row').filter(has_text='Sam Tester').get_by_text('60% fail')).to_be_visible()
    app.page.get_by_role('button', name='Training list (1)').click()
    expect(app.page.get_by_role('tab', name='Lifts and equipment (1)')).to_have_attribute('aria-selected', 'true')
    app.page.get_by_role('button', name='Scissor lifts').click()
    expect(app.page.get_by_text('Guardrails are your fall protection.')).to_be_visible()


INVITE = {'ok': True, 'first_name': 'Sam', 'used': False}
MY_INFO = {'id': EMP['id'], 'first_name': 'Sam', 'last_name': 'Tester', 'preferred_name': None, 'phone': '555-0101',
           'address': None, 'birth_date': None, 'ssn_last4': None, 'emergency_name': None, 'emergency_relation': None,
           'emergency_phone': None, 'emergency_phone2': None, 'drivers_license_no': None, 'drivers_license_state': None,
           'drivers_license_expires': None, 'uploads': []}


def make_link(app):
    app.page.get_by_role('button', name='Send an onboarding link').click()
    form = app.page.locator('form.card')
    form.locator('input').nth(0).fill('Pat')
    form.locator('input').nth(1).fill('Newhire')
    form.locator('input[type=tel]').fill('555-0199')
    app.page.get_by_role('button', name='Make the link').click()
    expect(app.page.get_by_text('Link ready for Pat')).to_be_visible()


def test_owner_makes_onboarding_link(open_app):
    # Catches: the owner having no way to send a new or current employee a link to fill in their own info,
    # share buttons that do nothing on a computer, and the list not showing the new person.
    app = open_app(**HR_OWNER, tables=DATA)
    app.context.grant_permissions(['clipboard-read', 'clipboard-write'])
    lists = []
    app.page.on('request', lambda r: lists.append(1) if '/rest/v1/employees?' in r.url and r.method == 'GET' else None)
    app.open('/hr')
    make_link(app)
    expect(app.page.get_by_text('/join/new-link-token')).to_be_visible()
    assert 'insert:employees' in app.backend.calls and 'insert:employee_invites' in app.backend.calls
    expect(app.page.get_by_role('link', name='Text it')).to_have_count(0)        # sms: links do nothing on most PCs
    expect(app.page.get_by_role('link', name='Email with Gmail')).to_have_attribute('href', re.compile(r'^https://mail\.google\.com/.*join%2Fnew-link-token'))
    app.page.get_by_role('button', name='Copy message').click()
    expect(app.page.get_by_role('button', name='Message copied ✓')).to_be_visible()
    assert '/join/new-link-token' in app.page.evaluate('navigator.clipboard.readText()')
    assert len(lists) >= 2                                                        # the list reloads to show them
    app.page.get_by_role('button', name='Open their file').click()
    app.wait_for_screen('/hr/employee/new-row-id')


def test_onboarding_link_can_be_texted_from_a_phone(open_app):
    app = open_app(**HR_OWNER, tables=DATA, width=390, height=844,
                   user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')
    app.open('/hr')
    make_link(app)
    expect(app.page.get_by_role('link', name='Text it')).to_have_attribute('href', re.compile(r'^sms:5550199'))
    expect(app.page.get_by_role('link', name='Email it')).to_have_attribute('href', re.compile(r'^mailto:'))


def test_join_link_asks_to_make_a_login(open_app):
    # Catches: a new employee opening their link and not being able to sign up with their own email.
    app = open_app(rpcs={'invite_info': INVITE})
    app.open('/join/some-token')
    expect(app.page.get_by_role('heading', name='Welcome, Sam')).to_be_visible()
    expect(app.page.get_by_role('button', name='Continue with Google')).to_be_visible()
    expect(app.page.get_by_role('button', name='Create my login')).to_be_visible()


def test_expired_join_link_says_so(open_app):
    app = open_app(rpcs={'invite_info': {'ok': False, 'reason': 'This link has expired. Ask the office for a new one.', 'used': False}})
    app.open('/join/old-token')
    expect(app.page.get_by_text('This link has expired')).to_be_visible()
    expect(app.page.get_by_role('button', name='Create my login')).to_have_count(0)


def test_signed_in_employee_fills_info_and_uploads_license(open_app):
    # Catches: the info form not saving, or license photos not reaching their file.
    app = open_app(signed_in=True, rpcs={'invite_info': INVITE, 'claim_invite': True, 'my_onboarding': MY_INFO,
                                         'add_my_document': True, 'save_my_onboarding': True, 'sign_my_paper': '2026-12-15'})
    app.open('/join/some-token')
    expect(app.page.get_by_role('heading', name='Your employee info')).to_be_visible()
    assert 'claim_invite' in app.backend.calls
    app.page.get_by_label("Upload Driver's license: front").set_input_files(
        files=[{'name': 'front.jpg', 'mimeType': 'image/jpeg', 'buffer': b'\xff\xd8\xff'}])
    for _ in range(50):
        if 'add_my_document' in app.backend.calls:
            break
        app.page.wait_for_timeout(100)
    assert any(c.startswith('upload:hr/' + EMP['id'] + '/') and c.endswith('-dl_front.jpg') for c in app.backend.calls)
    assert 'add_my_document' in app.backend.calls
    form = app.page.locator('form.narrow')
    form.locator('input[autocomplete=street-address]').fill('1 Main St, Lake Wylie, SC 29710')
    form.locator('input[type=date]').first.fill('1990-05-01')
    form.locator('.card').nth(1).locator('input').nth(0).fill('Jo Tester')
    form.locator('.card').nth(1).locator('input[type=tel]').first.fill('555-0102')
    draw_signature(app.page, form.locator('canvas.sigpad'))
    app.page.get_by_role('button', name='Sign and save my info').click()
    expect(app.page.get_by_text('Saved. Thank you!')).to_be_visible()
    assert app.backend.sent['sign_my_paper']['p_kind'] == 'info_cert'
    assert app.backend.sent['sign_my_paper']['p_name'] == 'Sam Tester'


def test_print_all_files(open_app):
    # Catches: no paper backup of employee files.
    app = open_app(**HR_OWNER, tables=DATA)
    app.open('/hr')
    app.page.get_by_role('link', name='Print all files').click()
    expect(app.page.get_by_role('heading', name='Print all employee files')).to_be_visible()
    expect(app.page.locator('article.printfile')).to_have_count(1)
    expect(app.page.locator('article.printfile').get_by_text('Sam Tester')).to_be_visible()
    expect(app.page.get_by_role('button', name='Print')).to_be_visible()


def test_supervisor_signs_off_hands_on_training(open_app):
    # Catches: a hands-on training (lifts, forklifts) being marked done without a supervisor's name and signature.
    lift = {**TRAINING, 'id': '55555555-5555-4555-8555-555555555555', 'title': 'Aerial lifts', 'hands_on': True}
    rec = {**OVERDUE, 'training_id': lift['id'], 'best_score': 90, 'test_passed_on': '2026-12-10'}
    app = open_app(**HR_OWNER, tables={**DATA, 'safety_trainings': [lift], 'training_records': [rec]})
    app.open(f"/hr/employee/{EMP['id']}")
    app.page.get_by_role('button', name='Sign off').click()
    form = app.page.locator('form.card.soft')
    expect(form.get_by_text('Supervisor sign-off')).to_be_visible()
    form.get_by_role('button', name='Save').click()
    expect(app.page.get_by_text('The supervisor prints their name and signs')).to_be_visible()
    form.locator('.signblock input').fill('Brad Owner')
    draw_signature(app.page, form.locator('canvas.sigpad'))
    with app.page.expect_request(lambda r: '/rest/v1/training_records' in r.url and r.method == 'PATCH') as req:
        form.get_by_role('button', name='Save').click()
    body = req.value.post_data_json
    assert body['signoff_name'] == 'Brad Owner' and body['signoff_png'].startswith('data:image/png;base64,')


def test_owner_assigns_many_trainings_to_chosen_employees(open_app):
    # Catches: no way to hand out several (or all) trainings to everyone or to picked employees in one go.
    pat = {**EMP, 'id': '66666666-6666-4666-8666-666666666666', 'first_name': 'Pat', 'last_name': 'Helper'}
    lift = {**TRAINING, 'id': '55555555-5555-4555-8555-555555555555', 'title': 'Aerial lifts', 'category': 'equipment'}
    app = open_app(**HR_OWNER, tables={**DATA, 'employees': [EMP, pat], 'safety_trainings': [TRAINING, lift], 'training_records': [OVERDUE]})
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Assign trainings').click()
    box = app.page.locator('#bulk-assign')
    box.get_by_label('All trainings').check()
    box.get_by_text('Sam Tester').click()             # untick Sam: only Pat
    with app.page.expect_request(lambda r: '/rest/v1/training_records' in r.url and r.method == 'POST') as req:
        box.get_by_role('button', name='Assign 2 trainings to 1 employee').click()
    rows = req.value.post_data_json
    assert sorted(r['training_id'] for r in rows) == sorted([TRAINING['id'], lift['id']])
    assert all(r['employee_id'] == pat['id'] for r in rows)
    expect(box.get_by_text('Assigned 2 trainings.')).to_be_visible()


def test_bulk_assign_skips_trainings_someone_already_has(open_app):
    app = open_app(**HR_OWNER, tables=DATA)    # Sam already has the ladder training (overdue, not expired)
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Assign trainings').click()
    box = app.page.locator('#bulk-assign')
    box.get_by_label('All trainings').check()
    expect(box.get_by_role('button', name='Assign 1 training to 1 employee')).to_be_disabled()
    expect(box.get_by_text('1 already assigned or up to date')).to_be_visible()


def test_training_list_has_a_tab_per_group_and_trade(open_app):
    # Catches: everyone/equipment/trade trainings piled on one long page instead of separate tabs.
    def t(i, title, cat):
        return {**TRAINING, 'id': f'77777777-7777-4777-8777-77777777777{i}', 'title': title, 'category': cat, 'sort': i, 'links': []}
    trainings = [t(1, 'Fall protection', 'core'), t(2, 'Scissor lifts', 'equipment'), t(3, 'Electrical trade work', 'trade'),
                 t(4, 'Plumbing', 'trade'), t(5, 'Framing: wood', 'trade'), t(6, 'Framing: steel (light-gauge and structural)', 'trade')]
    app = open_app(**HR_OWNER, tables={**DATA, 'safety_trainings': trainings})
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Training list (6)').click()
    tabs = app.page.get_by_role('tablist', name='Training groups').get_by_role('tab')
    expect(tabs).to_have_text(['Everyone (1)', 'Lifts and equipment (1)', 'Electrical (1)', 'Plumbing (1)', 'Framing (2)'])
    expect(app.page.get_by_role('button', name='Fall protection')).to_be_visible()
    expect(app.page.get_by_role('button', name='Plumbing', exact=True)).to_have_count(0)
    app.page.get_by_role('tab', name='Framing (2)').click()
    expect(app.page.get_by_role('button', name='Framing: wood')).to_be_visible()
    expect(app.page.get_by_role('button', name='Framing: steel (light-gauge and structural)')).to_be_visible()
    expect(app.page.get_by_role('button', name='Fall protection')).to_have_count(0)


FORMER = {**EMP, 'id': '77777777-7777-4777-8777-777777777777', 'first_name': 'Pat', 'last_name': 'Gone', 'email': 'pat@example.com',
          'status': 'terminated', 'hire_date': '2024-03-04', 'end_date': '2025-06-30', 'end_reason': 'Moved away', 'dashboard_access': 'none'}
PROSPECT = {**EMP, 'id': '88888888-8888-4888-8888-888888888888', 'first_name': 'Lee', 'last_name': 'New', 'email': 'lee@example.com',
            'status': 'candidate', 'hire_date': None, 'dashboard_access': 'none'}


def test_hire_a_prospective_employee_from_the_list(open_app):
    # Catches: no quick way to turn a prospective employee into an employee.
    app = open_app(**HR_OWNER, tables={**DATA, 'employees': [EMP, PROSPECT]})
    app.open('/hr')
    app.page.on('dialog', lambda d: d.accept())
    app.page.get_by_role('row').filter(has_text='Lee New').get_by_role('button', name='Hire').click()
    wait_for_call(app, 'update:employees')
    assert app.backend.sent['update:employees']['status'] == 'active'


def test_hire_from_the_employee_file(open_app):
    app = open_app(**HR_OWNER, tables={**DATA, 'employees': [PROSPECT]})
    app.open('/hr/employee/' + PROSPECT['id'])
    app.page.get_by_label('Start date').fill('2026-12-21')
    app.page.get_by_role('button', name='Hire as employee').click()
    wait_for_call(app, 'update:employees')
    sent = app.backend.sent['update:employees']
    assert sent['status'] == 'active' and sent['hire_date'] == '2026-12-21'
    assert 'insert:employee_documents' not in app.backend.calls


def test_previous_employees_dropdown_opens_their_file(open_app):
    app = open_app(**HR_OWNER, tables={**DATA, 'employees': [EMP, FORMER]})
    app.open('/hr')
    expect(app.page.get_by_role('row').filter(has_text='Pat Gone')).to_have_count(0)
    app.page.get_by_label('Previous employees').select_option(FORMER['id'])
    expect(app.page).to_have_url(re.compile(FORMER['id']))


def test_rehire_keeps_a_record_of_earlier_employment(open_app):
    # Catches: rehiring wiping out the old hire date, last day and reason without a record.
    app = open_app(**HR_OWNER, tables={**DATA, 'employees': [FORMER]})
    app.open('/hr/employee/' + FORMER['id'])
    expect(app.page.get_by_text('Rehire Pat Gone')).to_be_visible()
    app.page.get_by_label('Start date').fill('2027-01-04')
    app.page.get_by_role('button', name='Make active employee again').click()
    wait_for_call(app, 'update:employees')
    doc = app.backend.sent['insert:employee_documents']
    assert doc['kind'] == 'prior_employment' and doc['employee_id'] == FORMER['id']
    assert '2024' in doc['title'] and '2025' in doc['title'] and 'Moved away' in doc['notes']
    sent = app.backend.sent['update:employees']
    assert sent['status'] == 'active' and sent['hire_date'] == '2027-01-04' and sent['end_date'] is None
    assert app.backend.calls.index('insert:employee_documents') < app.backend.calls.index('update:employees')
