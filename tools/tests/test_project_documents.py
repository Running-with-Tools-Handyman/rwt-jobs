"""Project dashboard "Plans & docs" tab: upload plans/permits/contracts, grouped by type, open and delete."""
import json

from playwright.sync_api import expect

from conftest import CORS, SUPABASE
from test_project_dashboard import RID, open_project

DOCS = [
    {'id': 'd1', 'request_id': RID, 'kind': 'plans', 'name': 'Deck plan rev B', 'note': 'Approved by the county', 'storage_path': f'{RID}/doc-1-deck.pdf',
     'file_name': 'deck.pdf', 'mime_type': 'application/pdf', 'size_bytes': 2_400_000, 'created_at': '2026-12-12T12:00:00Z'},
    {'id': 'd2', 'request_id': RID, 'kind': 'permit', 'name': 'Building permit', 'note': None, 'storage_path': f'{RID}/doc-2-permit.pdf',
     'file_name': 'permit.pdf', 'mime_type': 'application/pdf', 'size_bytes': 120_000, 'created_at': '2026-12-11T12:00:00Z'},
]


def test_docs_tab_groups_files_by_type(open_app):
    app = open_project(open_app)
    app.backend.tables['project_documents'] = DOCS
    app.open(f'/project/{RID}?tab=docs')
    page = app.page
    expect(page.get_by_role('tab', name='Plans & docs')).to_have_attribute('aria-selected', 'true')
    expect(page.get_by_role('heading', name='Plans & drawings (1)')).to_be_visible()
    expect(page.get_by_role('heading', name='Permits & inspections (1)')).to_be_visible()
    expect(page.get_by_text('Approved by the county')).to_be_visible()
    expect(page.get_by_text('2.3 MB', exact=False)).to_be_visible()


def test_upload_saves_file_then_row(open_app):
    app = open_project(open_app)
    sent = []

    def grab(route):
        if route.request.method == 'POST':
            sent.append(route.request.post_data_json)
            return route.fulfill(status=201, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps([{'id': 'new'}]))
        route.fallback()
    app.page.route(SUPABASE + '/rest/v1/project_documents**', grab)
    app.open(f'/project/{RID}?tab=docs')
    page = app.page
    expect(page.get_by_text('No plans or documents yet.')).to_be_visible()
    page.get_by_label('Type').select_option('permit')
    page.get_by_label('Name (optional)').fill('County permit')
    page.get_by_label('Upload documents').set_input_files({'name': 'permit scan.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4 test'})
    expect(page.get_by_text('Uploading…')).to_have_count(0)
    assert any(c.startswith(f'upload:project/{RID}/doc-') and c.endswith('permit_scan.pdf') for c in app.backend.calls), app.backend.calls
    assert sent and sent[0]['kind'] == 'permit' and sent[0]['name'] == 'County permit' and sent[0]['request_id'] == RID
    assert sent[0]['file_name'] == 'permit scan.pdf' and sent[0]['size_bytes'] == len(b'%PDF-1.4 test')


def test_rest_of_dashboard_works_before_the_database_step(open_app):
    # Catches: a missing project_documents table breaking the whole dashboard.
    app = open_project(open_app)

    def missing(route):
        route.fulfill(status=404, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(
            {'code': 'PGRST205', 'message': "Could not find the table 'public.project_documents' in the schema cache"}))
    app.page.route(SUPABASE + '/rest/v1/project_documents**', missing)
    app.open(f'/project/{RID}?tab=docs')
    expect(app.page.get_by_text("database setup for project documents hasn't been run yet")).to_be_visible()
    app.page.get_by_role('tab', name='Overview').click()
    expect(app.page.get_by_text('Joe Worker').first).to_be_visible()


def test_docs_fit_a_phone(open_app):
    app = open_project(open_app, width=390, height=844)
    app.backend.tables['project_documents'] = DOCS
    app.open(f'/project/{RID}?tab=docs')
    expect(app.page.get_by_role('heading', name='Plans & drawings (1)')).to_be_visible()
    assert app.page.evaluate('document.documentElement.scrollWidth') <= 390
