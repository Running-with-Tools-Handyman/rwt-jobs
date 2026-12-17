"""Office Schedule (#/schedule): the week's jobs by day, and moving one."""
import datetime
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OWNER = {'signed_in': True, 'admin': True}


def test_schedule_is_in_the_office_menu_and_routed():
    side = open(os.path.join(ROOT, 'src/sidebar.jsx')).read()
    main = open(os.path.join(ROOT, 'src/main.jsx')).read()
    assert "href: '#/schedule', label: 'Schedule'" in side
    assert "a === 'schedule') page = <Schedule />" in main


def test_schedule_page_lists_the_weeks_jobs(open_app):
    monday = datetime.date.today() - datetime.timedelta(days=datetime.date.today().weekday())
    start = f'{(monday + datetime.timedelta(days=2)).isoformat()}T14:00:00Z'
    job = {'id': 'j1', 'request_id': 'r1', 'status': 'scheduled', 'scheduled_start': start, 'scheduled_end': None, 'sub_id': None,
           'subcontractors': None, 'requests': {'number': 41, 'work_types': ['Drywall'], 'customers': {'name': 'Pat Doe'},
                                                 'properties': {'address': '1 Main', 'town': 'Clover'}, 'project_crew': [{'name': 'Sam Tester'}]}}
    app = open_app(**OWNER, tables={'jobs': [job], 'requests': []})
    app.open('/schedule')
    page = app.page
    page.get_by_text('#41').first.wait_for()
    assert page.get_by_text('Sam Tester').count() >= 1
    assert page.get_by_role('button', name='Move').count() == 1
