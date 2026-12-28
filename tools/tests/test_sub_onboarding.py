"""Subcontractor onboarding packet: the sub fills it in from a link, and the office sends and reviews it."""
import re

from playwright.sync_api import expect

from test_hr import draw_signature, wait_for_call

TOKEN = 'a' * 48
SUB = {'name': 'Joe Pipes', 'company': None, 'phone': '555-0199', 'email': 'joe@example.com', 'trades': 'Plumbing',
       'home_address': None, 'sc_registration': None, 'insurance_expires': None, 'business_type': None, 'ein_last4': None,
       'website': None, 'years_in_business': None, 'nc_license': None, 'license_expires': None, 'has_gl_insurance': None,
       'insurance_carrier': None, 'insurance_policy': None, 'has_workers_comp': None, 'wc_expires': None,
       'payment_method': None, 'payment_note': None, 'emergency_name': None, 'emergency_phone': None, 'agreement_signed_on': None}
INFO = {'ok': True, 'submitted': False, 'sub': SUB, 'docs': []}
REFERRAL = 'https://refer.nextinsurance.com/swbkYix'


def wait_for(app, name):
    wait_for_call(app, name)
    assert name in app.backend.calls, name


def test_sub_without_insurance_gets_the_referral_link_and_can_sign(open_app):
    # Catches: no "Get insurance" link for subs without insurance, or the packet not being sent with a signature.
    app = open_app(rpcs={'sub_invite_info': INFO, 'sub_save_onboarding': 'saved'})
    app.open('/subjoin/' + TOKEN)
    expect(app.page.get_by_role('heading', name='Subcontractor packet')).to_be_visible()
    expect(app.page.get_by_role('link', name='Get insurance')).to_have_count(0)
    app.page.get_by_role('radiogroup', name='General liability insurance').get_by_role('radio', name='No').click()
    get = app.page.get_by_role('link', name='Get insurance')
    expect(get).to_be_visible()
    expect(get).to_have_attribute('href', REFERRAL)
    expect(get).to_have_attribute('target', '_blank')
    app.page.get_by_label('Business type').select_option('llc')
    app.page.get_by_label("Workers' comp").select_option('exempt')
    draw_signature(app.page, app.page.locator('canvas.sigpad'))
    app.page.get_by_role('button', name='Sign and send my packet').click()
    wait_for(app, 'sub_save_onboarding')
    sent = app.backend.sent['sub_save_onboarding']
    assert sent['p_token'] == TOKEN and sent['p_signer'] == 'Joe Pipes' and sent['p_sig'].startswith('data:image/png')
    assert sent['p']['has_gl_insurance'] == 'false' and sent['p']['business_type'] == 'llc' and sent['p']['has_workers_comp'] == 'exempt'
    expect(app.page.get_by_text('Your packet is in.', exact=False)).to_be_visible()


def test_sub_with_insurance_uploads_certificate_into_their_folder(open_app):
    app = open_app(rpcs={'sub_invite_info': INFO, 'sub_add_document': 'doc-1'})
    app.open('/subjoin/' + TOKEN)
    app.page.get_by_role('radio', name='Yes').click()
    expect(app.page.get_by_role('link', name='Get insurance')).to_have_count(0)
    app.page.get_by_label('Upload Certificate of insurance (COI)').set_input_files(
        files=[{'name': 'coi.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4 test'}])
    wait_for(app, 'sub_add_document')
    sent = app.backend.sent['sub_add_document']
    assert sent['p_kind'] == 'coi' and sent['p_path'].startswith(TOKEN + '/')
    assert any(c.startswith('upload:subs/' + TOKEN + '/') for c in app.backend.calls)


def test_expired_packet_link_says_so(open_app):
    app = open_app(rpcs={'sub_invite_info': {'ok': False, 'reason': 'This link has expired. Ask the office for a new one.'}})
    app.open('/subjoin/' + TOKEN)
    expect(app.page.get_by_text('This link has expired.', exact=False)).to_be_visible()


def test_office_sends_a_packet_to_a_new_sub(open_app):
    # Catches: a new sub from a packet going straight onto the active list, or no link to send.
    app = open_app(signed_in=True, admin=True)
    app.open('/subs')
    app.page.get_by_role('button', name='Send onboarding packet').click()
    app.page.locator('form.card input').first.fill('Joe Pipes')
    app.page.get_by_role('button', name='Make the link').click()
    wait_for(app, 'insert:sub_invites')
    made = app.backend.sent['insert:subcontractors']
    assert made['name'] == 'Joe Pipes' and made['active'] is False and made['onboarding_status'] == 'sent'
    expect(app.page.locator('.linkbox')).to_contain_text('/subjoin/new-link-token')


def test_office_reviews_and_approves_a_packet(open_app):
    row = {'id': 's1', **SUB, 'active': False, 'portal_token': None, 'removed_at': None, 'cost_per_mile': 0.7, 'notes': None,
           'created_at': '2026-12-16T00:00:00Z', 'onboarding_status': 'submitted', 'has_gl_insurance': False,
           'business_type': 'llc', 'agreement_signer': 'Joe Pipes', 'agreement_sig_png': None, 'agreement_signed_on': '2026-12-16'}
    app = open_app(signed_in=True, admin=True, tables={'subcontractors': [row]})
    app.open('/subs')
    tr = app.page.get_by_role('row').filter(has_text='Joe Pipes')
    expect(tr.get_by_text('No insurance')).to_be_visible()
    tr.get_by_role('button', name='Packet in, review it').click()
    panel = app.page.locator('.card.soft').filter(has_text='Onboarding packet')
    expect(panel).to_contain_text('No general liability insurance')
    expect(panel).to_contain_text('LLC')
    panel.get_by_role('button', name='Approve and make active').click()
    wait_for(app, 'update:subcontractors')
    sent = app.backend.sent['update:subcontractors']
    assert sent['onboarding_status'] == 'approved' and sent['active'] is True


from test_hr import DATA, EMP, HR_OWNER, MY_TEST, RESULT, TRAINING

PORTAL = 'p' * 32
SUB_TRAININGS = {'name': 'Joe Pipes', 'trainings': [{
    'record_id': 'r1', 'title': 'Ladders and stairways', 'description': None, 'category': 'core', 'osha_ref': '29 CFR 1926 Subpart X',
    'lesson': '- Keep three points of contact.', 'links': [], 'hands_on': False, 'pass_pct': 80, 'questions': 2,
    'test_passed_on': None, 'best_score': None, 'due_on': '2027-01-15', 'completed_on': None, 'expires_on': None}]}


def test_sub_takes_a_training_test_from_their_link(open_app):
    # Catches: subs having no way to take assigned trainings, or the test going to the employee grader.
    app = open_app(rpcs={'sub_trainings': SUB_TRAININGS, 'sub_test': MY_TEST, 'sub_submit_test': RESULT})
    app.open('/subtrain/' + PORTAL)
    box = app.page.locator('#sub-trainings')
    expect(box).to_contain_text('1 to do')
    box.get_by_role('button', name='Ladders and stairways').click()
    expect(box).to_contain_text('Keep three points of contact.')
    box.get_by_role('button', name='Take the test').click()
    box.get_by_role('radio', name='1 to 4').check()
    box.get_by_role('radio', name='Yes').check()
    box.get_by_role('checkbox', name='I had the chance to ask questions').check()
    box.get_by_role('button', name='Submit answers').click()
    wait_for(app, 'sub_submit_test')
    sent = app.backend.sent['sub_submit_test']
    assert sent['p_token'] == PORTAL and sent['p_record'] == 'r1' and sent['p_ack'] is True
    assert app.backend.sent['sub_test']['p_token'] == PORTAL
    expect(box).to_contain_text('Not passed yet: 50%')


def test_bulk_assign_includes_subs(open_app):
    sub = {'id': 's1', 'name': 'Joe Pipes', 'company': 'JP Plumbing'}
    app = open_app(**HR_OWNER, tables={**DATA, 'training_records': [], 'subcontractors': [sub], 'sub_training_records': []})
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Assign trainings').click()
    box = app.page.locator('#bulk-assign')
    box.get_by_label('All trainings').check()
    box.get_by_label('All subs').check()
    box.get_by_role('button', name='Assign 1 training to 1 employee and 1 sub').click()
    wait_for(app, 'insert:sub_training_records')
    rows = app.backend.sent['insert:sub_training_records']
    assert rows == [{'sub_id': 's1', 'training_id': TRAINING['id'], 'due_on': rows[0]['due_on']}]
    assert 'insert:training_records' in app.backend.calls


def test_office_assigns_one_training_on_the_sub_card(open_app):
    row = {'id': 's1', **SUB, 'active': True, 'portal_token': PORTAL, 'removed_at': None, 'cost_per_mile': 0.7, 'notes': None,
           'created_at': '2026-12-16T00:00:00Z', 'onboarding_status': 'approved'}
    app = open_app(signed_in=True, admin=True, hr=True, tables={'subcontractors': [row], 'safety_trainings': [TRAINING], 'sub_training_records': []})
    app.open('/subs')
    app.page.get_by_role('row').filter(has_text='Joe Pipes').get_by_role('button', name='Edit').click()
    panel = app.page.locator('#sub-training-panel')
    panel.get_by_label('Assign a training').select_option(TRAINING['id'])
    panel.get_by_role('button', name='Assign', exact=True).click()
    wait_for(app, 'insert:sub_training_records')
    assert app.backend.sent['insert:sub_training_records']['sub_id'] == 's1'
