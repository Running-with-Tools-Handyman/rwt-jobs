"""Spanish trainings, questions to a trainer, hands-on checklists and the printable training record."""
import copy
import os
import sys

from playwright.sync_api import expect

from test_hr import DATA, EMP, EMPLOYEE, HR_OWNER, MY_HR, OVERDUE, TRAINING, draw_signature
from test_sub_onboarding import PORTAL, SUB, SUB_TRAININGS, wait_for

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'hr'))

ES_TEST = {'title': 'Escaleras', 'pass_pct': 80, 'lang': 'es', 'questions': [
    {'id': 'q1', 'question': '¿Cuál es el ángulo correcto?', 'choices': [{'i': 1, 't': '1 a 4'}, {'i': 0, 't': '1 a 2'}]}]}
ES_PASS = {'score': 100, 'correct': 1, 'total': 1, 'passed': True, 'pass_pct': 80, 'hands_on': True, 'missed': [], 'retry_at': None}
RECORD = {'sub': False, 'name': 'Sam Tester', 'company': None, 'title': 'Aerial lifts', 'title_es': 'Elevadores', 'osha_ref': '29 CFR 1926.453',
          'hands_on': True, 'completed_on': '2026-12-20', 'expires_on': '2027-12-20', 'trainer': 'Brad Owner', 'signoff_name': 'Brad Owner',
          'signoff_png': None, 'practical_done': ['Checks the lift before use'], 'score': 90, 'pass_pct': 80,
          'test_on': '2026-12-19T15:00:00Z', 'lang': 'es', 'acknowledged': True}


def spanish_hr(**extra):
    hr = copy.deepcopy(MY_HR)
    hr['trainings'][0].update({'title_es': 'Escaleras de mano', 'lesson_es': '## Antes de subir\n- Tres puntos de contacto.', 'asks': [],
                               'hands_on': True, 'videos': [], **extra})
    return hr


def employee(hr, **rpcs):
    return {**EMPLOYEE, 'rpcs': {**EMPLOYEE['rpcs'], 'my_hr': hr, 'set_my_training_lang': None, **rpcs}}


def test_employee_switches_to_spanish_and_takes_the_test(open_app):
    # Catches: Spanish not reaching the lesson, the test or the buttons; an English-only video blocking the Spanish test.
    app = open_app(**employee(spanish_hr(), my_test=ES_TEST, submit_test=ES_PASS))
    app.open('/')
    box = app.page.locator('#my-trainings')
    box.get_by_role('button', name='Ladders and stairways').click()
    expect(box.get_by_role('button', name='Take the test')).to_be_disabled()   # English video not watched
    box.get_by_role('button', name='Español').click()
    expect(box.get_by_role('heading', name='Mis capacitaciones de seguridad')).to_be_visible()
    assert app.backend.sent['set_my_training_lang'] == {'p_lang': 'es'}
    expect(box.get_by_role('button', name='Escaleras de mano')).to_be_visible()
    expect(box.get_by_text('Tres puntos de contacto.')).to_be_visible()
    expect(box.get_by_text('Estos videos oficiales solo existen en inglés')).to_be_visible()
    box.get_by_role('button', name='Tomar el examen').click()
    box.get_by_role('radio', name='1 a 4').check()
    box.get_by_role('checkbox', name='Leí esta lección').check()
    box.get_by_role('button', name='Enviar respuestas').click()
    expect(box.get_by_role('heading', name='Aprobado: 100% (1 de 1)')).to_be_visible()
    expect(box.get_by_text('Su supervisor todavía tiene que revisarlo en la práctica')).to_be_visible()
    assert app.backend.sent['submit_test'] == {'p_record': 'r1', 'p_answers': {'q1': 1}, 'p_ack': True}


def test_spanish_video_is_the_one_required_in_spanish(open_app):
    # Catches: a Spanish speaker made to watch the English video when an official Spanish one exists.
    hr = spanish_hr()
    hr['lang'] = 'es'
    hr['trainings'][0]['links'][0]['es'] = {'title': 'OSHA: 5 cosas sobre escaleras', 'url': 'https://www.youtube.com/watch?v=AAAAAAAAAAA'}
    app = open_app(**employee(hr))
    app.open('/')
    app.page.get_by_role('button', name='Escaleras de mano').click()
    expect(app.page.locator('.videos')).to_contain_text('OSHA: 5 cosas sobre escaleras')
    expect(app.page.locator('.videos')).not_to_contain_text('5 Things to Know')
    expect(app.page.get_by_role('button', name='Tomar el examen')).to_be_disabled()


def test_employee_asks_a_trainer_from_the_lesson(open_app):
    # Catches: no way to ask a trainer (OSHA expects one for online training), or the answer not showing up.
    asks = [{'question': 'How far past the roof?', 'asked_at': '2026-12-28T15:00:00Z', 'answer': '3 feet', 'answered_by': 'Brad', 'answered_at': '2026-12-28T16:00:00Z'},
            {'question': 'What about metal ones?', 'asked_at': '2026-12-28T17:00:00Z', 'answer': None, 'answered_by': None, 'answered_at': None}]
    app = open_app(**employee(spanish_hr(asks=asks[:1]), ask_training=asks))
    app.open('/')
    app.page.get_by_role('button', name='Ladders and stairways').click()
    ask = app.page.locator('.askbox')
    expect(ask).to_contain_text('Answer from Brad: 3 feet')
    expect(ask.get_by_role('link', name='(314) 941-4573')).to_have_attribute('href', 'tel:+13149414573')
    ask.get_by_label('Your question').fill('What about metal ones?')
    ask.get_by_role('button', name='Send question').click()
    expect(ask).to_contain_text('Waiting for an answer.')
    assert app.backend.sent['ask_training'] == {'p_record': 'r1', 'p_question': 'What about metal ones?'}


def test_office_answers_a_question(open_app):
    # Catches: workers' questions having nowhere to be answered.
    ask = {'id': 'k1', 'record_id': OVERDUE['id'], 'sub_record_id': None, 'employee_id': EMP['id'], 'sub_id': None, 'training_id': TRAINING['id'],
           'question': '¿Y las de metal?', 'lang': 'es', 'asked_at': '2026-12-28T17:00:00Z', 'answer': None, 'answered_by': None, 'answered_at': None}
    app = open_app(**HR_OWNER, tables={**DATA, 'training_asks': [ask]})
    app.open('/hr/safety')
    app.page.get_by_role('button', name='Questions (1)').click()
    box = app.page.locator('#training-asks')
    expect(box).to_contain_text('Sam Tester')
    box.get_by_label('Your name').fill('Brad')
    box.get_by_label('Your answer').fill('No cerca de cables.')
    box.get_by_role('button', name='Send answer').click()
    wait_for(app, 'update:training_asks')
    sent = app.backend.sent['update:training_asks']
    assert sent['answer'] == 'No cerca de cables.' and sent['answered_by'] == 'Brad' and sent['answered_at']


def test_hands_on_signoff_needs_every_item_checked(open_app):
    # Catches: a hands-on training signed off without the trainer confirming each thing they watched.
    lift = {**TRAINING, 'id': '55555555-5555-4555-8555-555555555555', 'title': 'Aerial lifts', 'hands_on': True,
            'practical': ['Checks the lift before use', 'Ties off to the anchor']}
    app = open_app(**HR_OWNER, tables={**DATA, 'safety_trainings': [lift], 'training_records': [{**OVERDUE, 'training_id': lift['id']}],
                                      'training_questions': [{'id': 'q1', 'training_id': lift['id']}]})
    app.open(f"/hr/employee/{EMP['id']}")
    app.page.get_by_role('button', name='Sign off').click()
    form = app.page.locator('form.card.soft')
    expect(form).to_contain_text("They haven't passed the written test yet.")
    form.locator('.signblock input').fill('Brad Owner')
    draw_signature(app.page, form.locator('canvas.sigpad'))
    form.get_by_label('Checks the lift before use').check()
    form.get_by_role('button', name='Save').click()
    expect(app.page.get_by_text('Check off every hands-on item.')).to_be_visible()
    form.get_by_label('Ties off to the anchor').check()
    form.get_by_role('button', name='Save').click()
    wait_for(app, 'update:training_records')
    assert app.backend.sent['update:training_records']['practical_done'] == lift['practical']


def test_training_record_opens_and_prints_alone(open_app):
    # Catches: no proof of training to show an inspector, or the rest of the page printing with it.
    app = open_app(**employee(spanish_hr(completed_on='2026-12-20', expires_on='2027-12-20'), my_training_certificate=RECORD))
    app.open('/')
    app.page.get_by_role('button', name='See my record').click()
    cert = app.page.get_by_role('dialog', name='Training record')
    for text in ('Sam Tester', '29 CFR 1926.453', '90% on', 'taken in Spanish', 'Checks the lift before use', 'not a card issued by OSHA'):
        expect(cert).to_contain_text(text)
    app.page.emulate_media(media='print')
    expect(app.page.locator('#root')).to_be_hidden()
    expect(cert.locator('.cert')).to_be_visible()
    app.page.emulate_media(media='screen')
    cert.get_by_role('button', name='Close').click()
    expect(app.page.locator('#root')).to_be_visible()


def test_sub_link_in_spanish(open_app):
    # Catches: subs stuck in English.
    d = copy.deepcopy(SUB_TRAININGS)
    d['lang'] = 'es'
    d['trainings'][0].update({'title_es': 'Escaleras de mano', 'lesson_es': '- Tres puntos de contacto.', 'asks': []})
    app = open_app(rpcs={'sub_trainings': d})
    app.open('/subtrain/' + PORTAL)
    expect(app.page.get_by_role('heading', name='Capacitaciones de seguridad')).to_be_visible()
    app.page.get_by_role('button', name='Escaleras de mano').click()
    expect(app.page.get_by_text('Tres puntos de contacto.')).to_be_visible()


def test_office_signs_off_a_sub(open_app):
    # Catches: a sub's training marked done with no trainer name, signature or hands-on check.
    row = {'id': 's1', **SUB, 'active': True, 'portal_token': PORTAL, 'removed_at': None, 'cost_per_mile': 0.7, 'notes': None,
           'created_at': '2026-12-16T00:00:00Z', 'onboarding_status': 'approved'}
    lift = {**TRAINING, 'hands_on': True, 'practical': ['Checks the lift before use']}
    rec = {'id': 'sr1', 'sub_id': 's1', 'training_id': lift['id'], 'assigned_on': '2026-12-16', 'due_on': None, 'completed_on': None,
           'expires_on': None, 'best_score': 90, 'test_passed_on': '2026-12-20'}
    app = open_app(signed_in=True, admin=True, hr=True, tables={'subcontractors': [row], 'safety_trainings': [lift], 'sub_training_records': [rec]})
    app.open('/subs')
    app.page.get_by_role('row').filter(has_text='Joe Pipes').get_by_role('button', name='Edit').click()
    panel = app.page.locator('#sub-training-panel')
    panel.get_by_role('button', name='Sign off', exact=True).click()
    form = panel.locator('#sub-signoff')
    form.get_by_role('button', name='Save sign-off').click()
    expect(panel).to_contain_text('Check off every hands-on item.')
    form.get_by_label('Checks the lift before use').check()
    form.locator('.signblock input').fill('Brad Owner')
    draw_signature(app.page, form.locator('canvas.sigpad'))
    form.get_by_role('button', name='Save sign-off').click()
    wait_for(app, 'update:sub_training_records')
    sent = app.backend.sent['update:sub_training_records']
    assert sent['signoff_name'] == 'Brad Owner' and sent['practical_done'] == ['Checks the lift before use'] and sent['signoff_png']


def test_every_training_has_matching_spanish():
    # Catches: a lesson, question or answer left out of the Spanish version, or answers that no longer line up.
    import trainings
    from spanish import check, load
    es = load()
    for t in trainings.merged():
        assert check(t, es[t['title']]) == [], t['title']
        assert not t['hands_on'] or t['practical'], t['title']
