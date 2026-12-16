"""The Reports tab: list, form, photos, Tidy my notes, Make report, downloads and sharing.

Everything the app would ask Supabase for is answered by the stand-ins in conftest.py, so no report,
photo or note in here is real and nothing is sent anywhere.
"""
import datetime
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib

import pytest
from playwright.sync_api import expect

from conftest import ROOT, SUPABASE

OWNER = {'signed_in': True, 'admin': True}
TINY_JPEG = bytes.fromhex(
    'ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d'
    '1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f00000105010101'
    '01010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d0102030004110512213141061351'
    '6107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758'
    '595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5'
    'c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbfcffd9')


def content(**changes):
    """A made-up report, the shape the form saves."""
    base = {
        'v': 1,
        'job': {'name': 'Corner Cafe', 'subtitle': 'Suite 12', 'address': '100 Example Road', 'town': 'Sampletown', 'state': 'SC',
                'zip': '29000', 'lat': None, 'lng': None, 'place_id': None},
        'report_no': 'SR-001', 'date': '2026-12-15', 'prepared_by': 'Pat Sample', 'role': 'Site lead',
        'show_business': False, 'overview': '', 'cover': None,
        'entries': [
            {'id': 'e1', 'photos': [{'id': 'p1', 'w': 1500, 'h': 2000}, {'id': 'p2', 'w': 2000, 'h': 1500}],
             'note': 'cleaned up boh reorganized material', 'materials': '', 'rfi': '', 'callout': False,
             'title': '', 'description': '', 'done': '', 'open': ''},
            {'id': 'e2', 'photos': [{'id': 'p3', 'w': 2000, 'h': 1500}],
             'note': 'callout tile left in rain', 'materials': '', 'rfi': '', 'callout': False,
             'title': '', 'description': '', 'done': '', 'open': ''},
        ],
    }
    base.update(changes)
    return base


def png(path, width, height):
    """A plain PNG of any size, written without an image library."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    rows = (b'\x00' + bytes([70, 110, 160]) * width) * height
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(rows, 1)) + chunk(b'IEND', b''))
    return str(path)


def jpeg_size(data):
    """(width, height) read from a JPEG's start-of-frame marker."""
    assert data[:2] == b'\xff\xd8', 'not a JPEG'
    i = 2
    while i < len(data):
        marker, length = data[i + 1], struct.unpack('>H', data[i + 2:i + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack('>HH', data[i + 5:i + 9])
            return width, height
        i += 2 + length
    raise AssertionError('no size found in the JPEG')


class Office:
    """The signed-in owner with one report open."""

    def __init__(self, app, row=None):
        self.app, self.page, self.backend, self.row = app, app.page, app.backend, row

    def saved(self):
        """Wait until the form says everything is saved, then return what the table holds."""
        expect(self.page.locator('.savestate')).to_have_text('Saved')
        return self.row['content']

    def cards(self):
        return self.page.locator('.rpt-entry')

    def calls(self, to, **match):
        return [c for c in self.backend.report_calls if c['to'] == to and all(c.get(k) == v for k, v in match.items())]


@pytest.fixture
def office(open_app):
    def start(report=None, width=1280, height=900, files=True, **columns):
        app = open_app(**OWNER, width=width, height=height)
        row = None
        if report is not None:
            row = app.backend.add_report(report, **columns)
            if files:
                for entry in report.get('entries', []):
                    for photo in entry.get('photos', []):
                        app.backend.files[f"{row['id']}/{photo['id']}.jpg"] = TINY_JPEG
            app.open('/report/' + row['id'])
            expect(app.page.get_by_label('Job name')).to_be_visible()
        return Office(app, row)
    return start


# ---------- menu and list ----------

def test_reports_is_in_every_menu(open_app):
    # Catches: the tab missing from the sidebar, the top bar or the phone's bottom bar.
    desk = open_app(**OWNER)
    desk.open('/')
    link = desk.page.locator('aside.side').get_by_role('link', name='Reports', exact=True)
    expect(desk.page.locator('.owner-top .nav a[href="#/reports"]')).to_have_count(1)    # the old top bar keeps the same links
    link.click()
    desk.wait_for_screen('/reports')
    expect(desk.page.get_by_role('heading', name='Reports', exact=True)).to_be_visible()
    expect(link).to_have_attribute('aria-current', 'page')

    phone = open_app(**OWNER, width=375, height=740)
    phone.open('/')
    tab = phone.page.locator('.tabbar').get_by_role('link', name='Reports')
    expect(tab).to_be_visible()
    tab.click()
    phone.wait_for_screen('/reports')
    expect(tab).to_have_class(re.compile(r'\bon\b'))
    box = phone.page.locator('.tabbar').bounding_box()
    assert box['width'] <= 375 and phone.page.evaluate('document.documentElement.scrollWidth') <= 375


def test_owner_signing_in_on_a_report_link_lands_on_that_report(open_app):
    # Catches: a bookmarked report opening the dashboard after sign-in.
    app = open_app(admin=True)
    app.open('/report/made-up-id')
    app.page.get_by_role('button', name='Continue with Google').click()
    expect(app.page.get_by_role('link', name='Jobs', exact=True).first).to_be_visible()
    app.wait_for_screen('/report/made-up-id')


def test_empty_list_invites_a_first_report(open_app):
    app = open_app(**OWNER)
    app.open('/reports')
    expect(app.page.get_by_text('No reports yet.')).to_be_visible()
    expect(app.page.get_by_role('button', name='New report')).to_be_visible()


def test_list_shows_job_number_date_and_state_newest_first(open_app):
    app = open_app(**OWNER)
    app.backend.add_report(content(), status='ready')
    app.backend.add_report(content(job={'name': 'Harbor Dental'}, report_no='SR-002', date='2026-12-16'))
    app.backend.add_report({})
    app.open('/reports')
    rows = app.page.locator('.list a.req')
    expect(rows).to_have_count(3)
    expect(rows.nth(0)).to_contain_text('Untitled report')
    expect(rows.nth(1)).to_contain_text('Harbor Dental')
    expect(rows.nth(1)).to_contain_text('SR-002')
    expect(rows.nth(1)).to_contain_text('Dec 16, 2026')
    expect(rows.nth(1)).to_contain_text('Draft')
    expect(rows.nth(2)).to_contain_text('Corner Cafe')
    expect(rows.nth(2)).to_contain_text('PDF ready')
    asked = [c for c in app.backend.report_calls if c['to'] == 'table' and c['method'] == 'GET'][0]['query']['select']
    assert 'content->job->>name' in asked and ',content,' not in f',{asked},', 'the list should not download every note'


def test_new_report_is_numbered_one_past_the_count_and_opens(open_app):
    app = open_app(**OWNER)
    app.backend.add_report(content())
    app.backend.add_report(content())
    app.open('/reports')
    expect(app.page.locator('.list a.req')).to_have_count(2)
    app.page.get_by_role('button', name='New report').click()
    expect(app.page.get_by_label('Report number')).to_have_value('SR-003')
    new = app.backend.reports[-1]
    assert re.fullmatch(r'#/report/' + new['id'], app.page.evaluate('location.hash'))
    assert new['content']['report_no'] == 'SR-003'
    assert new['content']['date'] == datetime.date.today().isoformat()
    assert new['content']['entries'] == [] and new['content']['show_business'] is False
    expect(app.page.get_by_label('Date', exact=True)).to_have_value(datetime.date.today().isoformat())


def test_a_report_that_is_gone_says_so(open_app):
    app = open_app(**OWNER)
    app.open('/report/11111111-2222-4333-8444-555555555555')
    expect(app.page.get_by_text('This report was not found.')).to_be_visible()
    app.page.get_by_role('link', name='All reports').click()
    app.wait_for_screen('/reports')


# ---------- the form ----------

def test_job_fields_save_by_themselves(office):
    # Catches: typing that never reaches the table, or a save that sends anything but the content.
    o = office(content(job={'name': ''}, entries=[]))
    o.page.get_by_label('Job name').fill('Harbor Dental')
    o.page.get_by_label('Second line').fill('Suite 4 build-out')
    o.page.get_by_label('Prepared by').fill('Pat Sample')
    saved = o.saved()
    assert (saved['job']['name'], saved['job']['subtitle'], saved['prepared_by']) == ('Harbor Dental', 'Suite 4 build-out', 'Pat Sample')
    expect(o.page.get_by_role('heading', level=1)).to_have_text('Harbor Dental')
    patches = o.calls('table', method='PATCH')
    assert patches and all(set(p['body']) == {'content'} for p in patches)


def test_boxes_stop_at_the_length_a_page_can_hold(office):
    o = office(content())
    expect(o.page.get_by_label('Job name')).to_have_attribute('maxlength', '60')
    expect(o.cards().nth(0).get_by_label('Note', exact=True)).to_have_attribute('maxlength', '800')
    expect(o.page.get_by_label('Overview')).to_have_attribute('maxlength', '800')


def test_add_photos_makes_one_note_for_the_group(office, tmp_path):
    o = office(content(entries=[]))
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / 'a.png', 400, 300), png(tmp_path / 'b.png', 300, 400)])
    expect(o.cards()).to_have_count(1)
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(2)
    saved = o.saved()
    photos = saved['entries'][0]['photos']
    assert [(p['w'], p['h']) for p in photos] == [(400, 300), (300, 400)]
    assert sorted(o.backend.files) == sorted(f"{o.row['id']}/{p['id']}.jpg" for p in photos)
    assert all(re.fullmatch(r'[A-Za-z0-9_-]{1,40}', p['id']) for p in photos)
    # a second pick starts the next note
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / 'c.png', 200, 200)])
    expect(o.cards()).to_have_count(2)
    assert [len(e['photos']) for e in o.saved()['entries']] == [2, 1]


def test_photos_can_be_added_to_a_note_that_is_already_there(office, tmp_path):
    o = office(content())
    o.cards().nth(1).get_by_label('Add photos to this note').set_input_files([png(tmp_path / 'a.png', 200, 200)])
    expect(o.cards().nth(1).locator('.ph img')).to_have_count(2)
    assert [len(e['photos']) for e in o.saved()['entries']] == [2, 2]


def test_large_photo_is_shrunk_before_upload(office, tmp_path):
    # Catches: full-size phone photos going up as they are (slow on a phone signal, and a ZIP too big to email).
    o = office(content(entries=[]))
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / 'big.png', 5000, 3000)])
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(1)
    photo = o.saved()['entries'][0]['photos'][0]
    assert (photo['w'], photo['h']) == (2000, 1200)
    assert jpeg_size(o.backend.files[f"{o.row['id']}/{photo['id']}.jpg"]) == (2000, 1200)
    assert o.calls('bucket', method='upload')[0]['type'] == 'image/jpeg'


def test_a_photo_taken_sideways_goes_up_the_right_way_round(office, tmp_path):
    # Catches: a phone photo whose rotation is only a note inside the file (EXIF) landing on its side in the report.
    image = pytest.importorskip('PIL.Image')
    picture = image.new('RGB', (400, 200), (70, 110, 160))
    exif = picture.getexif()
    exif[0x0112] = 6        # "turn a quarter turn to show": how a phone held upright stores a photo
    picture.save(tmp_path / 'sideways.jpg', exif=exif)
    o = office(content(entries=[]))
    o.page.get_by_label('Add photos', exact=True).set_input_files([str(tmp_path / 'sideways.jpg')])
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(1)
    photo = o.saved()['entries'][0]['photos'][0]
    assert (photo['w'], photo['h']) == (200, 400)
    assert jpeg_size(o.backend.files[f"{o.row['id']}/{photo['id']}.jpg"]) == (200, 400)


def test_typing_during_upload_is_kept(office, tmp_path):
    # Catches: a photo finishing its upload and putting back the form as it was when the upload began.
    o = office(content())
    o.backend.upload_delay = 0.5
    o.cards().nth(0).get_by_label('Add photos to this note').set_input_files(
        [png(tmp_path / 'a.png', 300, 300), png(tmp_path / 'b.png', 300, 300)])
    o.page.get_by_label('Overview').fill('Typed while the photos were still going up.')
    o.cards().nth(1).get_by_label('Note', exact=True).fill('second note, also typed meanwhile')
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(4)
    saved = o.saved()
    assert saved['overview'] == 'Typed while the photos were still going up.'
    assert saved['entries'][1]['note'] == 'second note, also typed meanwhile'
    assert len(saved['entries'][0]['photos']) == 4


def test_a_photo_that_will_not_upload_is_named_and_the_rest_are_kept(office, tmp_path):
    o = office(content(entries=[]))
    o.backend.fail_uploads = 1
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / 'first.png', 300, 300), png(tmp_path / 'second.png', 300, 300)])
    expect(o.page.get_by_text('1 photo did not upload: first.png. Try adding it again.')).to_be_visible()
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(1)
    assert len(o.saved()['entries'][0]['photos']) == 1


def test_note_materials_rfi_and_callout_are_saved(office):
    o = office(content())
    card = o.cards().nth(1)
    card.get_by_label('Note', exact=True).fill('tile left out in the rain by the back door')
    card.get_by_label('Materials needed').fill('2 boxes of floor tile')
    card.get_by_label('RFI question').fill('Who replaces the wet tile?')
    card.get_by_label('Callout').check()
    entry = o.saved()['entries'][1]
    assert (entry['note'], entry['materials'], entry['rfi'], entry['callout']) == (
        'tile left out in the rain by the back door', '2 boxes of floor tile', 'Who replaces the wet tile?', True)


def test_photos_are_numbered_across_notes_in_report_order(office):
    o = office(content())
    expect(o.cards().nth(0)).to_contain_text('Note 1')
    expect(o.cards().nth(0)).to_contain_text('Photos 1 to 2')
    expect(o.cards().nth(1)).to_contain_text('Photo 3')
    expect(o.cards().nth(1).get_by_role('img', name='Photo 3')).to_be_visible()


def test_removing_a_photo_deletes_its_file(office):
    o = office(content())
    path = f"{o.row['id']}/p1.jpg"
    assert path in o.backend.files
    o.cards().nth(0).get_by_role('button', name='Remove photo 1').click()
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(1)
    assert [p['id'] for p in o.saved()['entries'][0]['photos']] == ['p2']
    expect(o.cards().nth(1).get_by_role('img', name='Photo 2')).to_be_visible()      # the rest move up a number
    o.page.wait_for_function('() => true')
    assert path not in o.backend.files and o.calls('bucket', method='remove')[0]['paths'] == [path]


def test_removing_a_note_asks_first_and_takes_its_photos_with_it(office):
    o = office(content())
    card = o.cards().nth(0)
    card.get_by_role('button', name='Remove note').click()
    expect(card.get_by_text('Remove this note and its 2 photos?')).to_be_visible()
    card.get_by_role('button', name='Keep it').click()
    expect(o.cards()).to_have_count(2)
    card.get_by_role('button', name='Remove note').click()
    card.get_by_role('button', name='Yes, remove').click()
    expect(o.cards()).to_have_count(1)
    assert [e['id'] for e in o.saved()['entries']] == ['e2']
    assert sorted(o.backend.files) == [f"{o.row['id']}/p3.jpg"]


def test_note_without_photos(office):
    o = office(content(entries=[]))
    o.page.get_by_role('button', name='Add a note without photos').click()
    o.cards().nth(0).get_by_label('Note', exact=True).fill('walked the punch list with the owner')
    entry = o.saved()['entries'][0]
    assert (entry['photos'], entry['note']) == ([], 'walked the punch list with the owner')


def test_cover_can_be_moved_to_another_photo(office):
    o = office(content())
    first = o.page.get_by_role('button', name='Use photo 1 on the cover')
    third = o.page.get_by_role('button', name='Use photo 3 on the cover')
    expect(first).to_have_attribute('aria-pressed', 'true')
    expect(third).to_have_attribute('aria-pressed', 'false')
    third.click()
    expect(third).to_have_attribute('aria-pressed', 'true')
    expect(first).to_have_attribute('aria-pressed', 'false')
    assert o.saved()['cover'] == 'p3'


def test_photo_cap_is_40(office, tmp_path):
    many = content(entries=[{'id': 'e1', 'photos': [{'id': f'p{i}', 'w': 10, 'h': 10} for i in range(39)], 'note': ''}])
    o = office(many, files=False)
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / f'{n}.png', 50, 50) for n in 'abc'])
    expect(o.page.get_by_text('Only 1 of 3 photos was added: a report can hold up to 40.')).to_be_visible()
    assert sum(len(e['photos']) for e in o.saved()['entries']) == 40


def test_business_switch_is_off_by_default(office):
    o = office(content())
    switch = o.page.get_by_label('Show my business name on this report')
    expect(switch).not_to_be_checked()
    switch.check()
    assert o.saved()['show_business'] is True


def test_unsaved_typing_survives_a_reload(office):
    # Catches: words lost when the phone puts the browser to sleep before the save went out.
    o = office(content())
    o.page.get_by_label('Overview').fill('Typed a moment before the phone slept.')
    o.page.reload()
    expect(o.page.get_by_label('Overview')).to_have_value('Typed a moment before the phone slept.')
    assert o.saved()['overview'] == 'Typed a moment before the phone slept.'


def test_a_kept_draft_does_not_overwrite_newer_saved_work(office):
    # Catches: an old draft left in one browser replacing what was saved since from another.
    o = office(content(overview='Saved later from somewhere else.'))
    stale = {'base': 'an-earlier-save', 'content': content(overview='Draft left behind in this browser.')}
    o.page.evaluate('([k, v]) => localStorage.setItem(k, v)', ['rwt_report_draft_' + o.row['id'], json.dumps(stale)])
    o.page.reload()
    expect(o.page.get_by_label('Overview')).to_have_value('Saved later from somewhere else.')
    expect(o.page.locator('.savestate')).to_have_text('Saved')
    assert o.page.evaluate('k => localStorage.getItem(k)', 'rwt_report_draft_' + o.row['id']) is None
    assert o.calls('table', method='PATCH') == []


def test_a_save_that_fails_is_tried_again(office):
    # Catches: words typed with no signal staying unsaved until something else is typed.
    o = office(content())
    o.backend.fail_saves = 1
    o.page.get_by_label('Overview').fill('Typed in a basement with no signal.')
    expect(o.page.locator('.savestate')).to_have_text('Not saved. Check your signal.')
    assert o.row['content']['overview'] == ''
    expect(o.page.locator('.savestate')).to_have_text('Saved', timeout=9000)      # by itself, a few seconds later
    assert o.row['content']['overview'] == 'Typed in a basement with no signal.'

    o.backend.fail_saves = 1
    o.page.get_by_label('Overview').fill('Typed again, still no signal.')
    expect(o.page.locator('.savestate')).to_have_text('Not saved. Check your signal.')
    o.page.evaluate("window.dispatchEvent(new Event('online'))")                   # and at once when the signal is back
    expect(o.page.locator('.savestate')).to_have_text('Saved', timeout=2000)
    assert o.row['content']['overview'] == 'Typed again, still no signal.'


def test_delete_report_removes_files_and_row(office):
    o = office(content())
    o.backend.finish_build(o.row)
    o.page.reload()
    o.page.get_by_role('button', name='Delete report').click()
    expect(o.page.get_by_text('Delete this report, its photos and its PDF?')).to_be_visible()
    o.page.get_by_role('button', name='Yes, delete it').click()
    o.app.wait_for_screen('/reports')
    assert o.backend.reports == [] and o.backend.files == {}


@pytest.mark.parametrize('width', [320, 375])
def test_form_fits_a_phone_screen(office, width):
    o = office(content(), width=width, height=740)
    expect(o.cards()).to_have_count(2)
    assert o.page.evaluate('document.documentElement.scrollWidth') <= width
    for box in o.page.locator('.rpt-entry .ph').evaluate_all('els => els.map(e => e.getBoundingClientRect().right)'):
        assert box <= width


# ---------- Tidy my notes ----------

WORDING = {
    'overview': 'Back of house was cleaned up. One callout follows.',
    'entries': [
        {'id': 'e1', 'title': 'Back of house', 'description': 'Back of house was cleaned up and material reorganized.',
         'done': 'Cleaned up\nMaterial reorganized', 'open': '', 'materials': '', 'callout': False},
        {'id': 'e2', 'title': 'Tile left in the rain', 'description': 'Tile was left out in the rain.',
         'done': '', 'open': 'Tile needs to be checked', 'materials': 'Floor tile', 'callout': True},
    ],
}


def tidy(o, answer=WORDING):
    o.backend.fn['tidy'] = answer
    o.page.get_by_role('button', name='Tidy my notes').click()


def test_tidy_sends_words_only(office):
    # Catches: photos, photo ids or links leaving with the notes.
    o = office(content())
    tidy(o)
    expect(o.page.get_by_text('Notes tidied.')).to_be_visible()
    sent = o.calls('fn', action='tidy')[0]['body']
    assert sent == {'action': 'tidy', 'job_name': 'Corner Cafe', 'entries': [
        {'id': 'e1', 'note': 'cleaned up boh reorganized material', 'materials': '', 'rfi': '', 'photos': 2},
        {'id': 'e2', 'note': 'callout tile left in rain', 'materials': '', 'rfi': '', 'photos': 1}]}


def test_tidy_fills_wording_and_keeps_the_note(office):
    o = office(content())
    tidy(o)
    first, second = o.cards().nth(0), o.cards().nth(1)
    expect(first.get_by_label('Title')).to_have_value('Back of house')
    expect(first.get_by_label('Description')).to_have_value('Back of house was cleaned up and material reorganized.')
    expect(first.get_by_label('Got done')).to_have_value('Cleaned up\nMaterial reorganized')
    expect(first.get_by_label('Note', exact=True)).to_have_value('cleaned up boh reorganized material')
    expect(second.get_by_label('Still open')).to_have_value('Tile needs to be checked')
    expect(second.get_by_label('Callout')).to_be_checked()
    expect(second.get_by_label('Materials needed')).to_have_value('Floor tile')
    expect(o.page.get_by_label('Overview')).to_have_value('Back of house was cleaned up. One callout follows.')
    saved = o.saved()
    assert [e['note'] for e in saved['entries']] == ['cleaned up boh reorganized material', 'callout tile left in rain']
    assert (saved['entries'][0]['title'], saved['entries'][1]['open'], saved['entries'][1]['callout']) == (
        'Back of house', 'Tile needs to be checked', True)


def test_tidy_leaves_his_materials_callout_and_overview_alone(office):
    data = content(overview='My own overview.')
    data['entries'][1].update(materials='Two boxes of tile', callout=True)
    o = office(data)
    answer = json.loads(json.dumps(WORDING))
    answer['entries'][1].update(materials='Floor tile', callout=False)
    tidy(o, answer)
    expect(o.cards().nth(1).get_by_label('Title')).to_have_value('Tile left in the rain')
    expect(o.cards().nth(1).get_by_label('Materials needed')).to_have_value('Two boxes of tile')
    expect(o.cards().nth(1).get_by_label('Callout')).to_be_checked()
    expect(o.page.get_by_label('Overview')).to_have_value('My own overview.')


def test_tidy_again_refreshes_an_overview_it_wrote(office):
    o = office(content())
    tidy(o)
    expect(o.page.get_by_label('Overview')).to_have_value('Back of house was cleaned up. One callout follows.')
    again = {**WORDING, 'overview': 'A second, better overview.'}
    tidy(o, again)
    expect(o.page.get_by_label('Overview')).to_have_value('A second, better overview.')


def test_put_my_words_back_clears_wording(office):
    o = office(content())
    tidy(o)
    expect(o.cards().nth(0).get_by_label('Title')).to_have_value('Back of house')
    o.page.get_by_role('button', name='Put my words back').click()
    expect(o.page.get_by_text('Notes tidied.')).to_have_count(0)
    expect(o.page.get_by_role('button', name='Put my words back')).to_have_count(0)
    expect(o.page.get_by_label('Overview')).to_have_value('')
    saved = o.saved()
    assert all(e[k] == '' for e in saved['entries'] for k in ('title', 'description', 'done', 'open'))
    assert saved['entries'][0]['note'] == 'cleaned up boh reorganized material'


def test_tidy_failure_changes_nothing_and_says_why(office):
    o = office(content())
    tidy(o, (502, {'error': 'The AI did not answer. Try again in a minute.'}))
    expect(o.page.get_by_text('The AI did not answer. Try again in a minute.')).to_be_visible()
    expect(o.page.locator('.savestate')).to_have_text('Saved')
    assert o.calls('table', method='PATCH') == []
    assert o.row['content']['entries'][0]['title'] == ''


def test_tidy_needs_a_note(office):
    data = content()
    for entry in data['entries']:
        entry['note'] = ''
    o = office(data)
    expect(o.page.get_by_role('button', name='Tidy my notes')).to_be_disabled()
    o.cards().nth(0).get_by_label('Note', exact=True).fill('framing done')
    expect(o.page.get_by_role('button', name='Tidy my notes')).to_be_enabled()


def test_report_wording_can_be_typed_by_hand(office):
    o = office(content())
    card = o.cards().nth(0)
    expect(card.get_by_label('Title')).to_have_count(0)
    card.get_by_role('button', name='Report wording').click()
    card.get_by_label('Title').fill('Back of house')
    card.get_by_label('Got done').fill('Cleaned up')
    entry = o.saved()['entries'][0]
    assert (entry['title'], entry['done'], entry['note']) == ('Back of house', 'Cleaned up', 'cleaned up boh reorganized material')
    expect(card.get_by_label('Title')).to_have_attribute('maxlength', '60')


# ---------- Make report, downloads, share ----------

def make(o):
    o.page.get_by_role('button', name='Make report', exact=True).click()
    expect(o.page.get_by_text('Building your report.')).to_be_visible()


def test_make_report_needs_a_job_name_and_a_photo(office):
    o = office(content(job={'name': ''}, entries=[]))
    button = o.page.get_by_role('button', name='Make report', exact=True)
    expect(button).to_be_disabled()
    expect(o.page.get_by_text('Add a job name and at least one photo to make the report.')).to_be_visible()
    o.page.get_by_label('Job name').fill('Corner Cafe')
    expect(o.page.get_by_text('Add at least one photo to make the report.')).to_be_visible()
    expect(button).to_be_disabled()


def test_make_report_saves_first(office):
    # Catches: a report built from the form as it was before the last words were typed.
    o = office(content())
    o.cards().nth(0).get_by_label('Note', exact=True).fill('typed right before making the report')
    make(o)
    order = [(c['to'], c.get('method') or c.get('action')) for c in o.backend.report_calls if (c['to'], c.get('method')) == ('table', 'PATCH') or c['to'] == 'fn']
    assert order == [('table', 'PATCH'), ('fn', 'build')]
    assert o.row['content']['entries'][0]['note'] == 'typed right before making the report'
    assert o.calls('fn', action='build')[0]['body'] == {'action': 'build', 'id': o.row['id']}
    assert o.row['status'] == 'queued'


def test_building_then_ready_shows_downloads(office):
    o = office(content())
    make(o)
    expect(o.page.get_by_role('button', name='Make report', exact=True)).to_have_count(0)     # no second build while one runs
    o.backend.finish_build(o.row)
    expect(o.page.get_by_text('Your report is ready: 10 pages.')).to_be_visible(timeout=9000)
    base = f"{SUPABASE}/storage/v1/object/sign/reports/{o.row['id']}"
    pdf = o.page.get_by_role('link', name='Open PDF')
    assert pdf.get_attribute('href').startswith(f'{base}/out/build-1/report.pdf?') and 'download=' not in pdf.get_attribute('href')
    save_pdf = o.page.get_by_role('link', name='Download PDF')
    assert save_pdf.get_attribute('href').endswith('&download=Corner%20Cafe%20-%20Site%20Report%20SR-001.pdf')
    assert save_pdf.get_attribute('download') == 'Corner Cafe - Site Report SR-001.pdf'
    bundle = o.page.get_by_role('link', name='Download all photos (ZIP)')
    assert f'{base}/out/build-1/photos.zip?' in bundle.get_attribute('href')
    assert bundle.get_attribute('href').endswith('&download=Corner%20Cafe%20-%20Photos%20SR-001.zip')
    photo_links = o.page.locator('.rpt-files a')
    expect(photo_links).to_have_count(3)
    assert [a.get_attribute('download') for a in photo_links.all()] == ['01_Photo.jpg', '02_Photo.jpg', '03_Photo.jpg']
    assert photo_links.nth(2).get_attribute('href').startswith(f'{base}/p3.jpg?') and photo_links.nth(2).get_attribute('href').endswith('&download=03_Photo.jpg')
    expect(o.page.get_by_role('button', name='Make report again')).to_be_enabled()
    expect(o.page.get_by_text('You changed this report after the PDF was made.')).to_have_count(0)


def test_a_ready_report_shows_its_downloads_when_opened(office):
    data = content()
    o = office(data)
    o.row['build_requested_at'] = o.backend.now()
    o.backend.finish_build(o.row, pages=7)
    o.page.reload()
    expect(o.page.get_by_text('Your report is ready: 7 pages.')).to_be_visible()
    expect(o.page.get_by_role('link', name='Open PDF')).to_be_visible()


def test_build_error_shows_the_reason_and_a_retry(office):
    o = office(content(), status='error', build_error='Photo 3 did not upload. Remove it and add it again.')
    expect(o.page.get_by_text('Photo 3 did not upload. Remove it and add it again.')).to_be_visible()
    o.page.get_by_role('button', name='Try again').click()
    expect(o.page.get_by_text('Building your report.')).to_be_visible()
    expect(o.page.get_by_text('Photo 3 did not upload.')).to_have_count(0)
    assert len(o.calls('fn', action='build')) == 1


def test_a_builder_that_cannot_start_says_so(office):
    o = office(content())

    def refuse(body):
        o.row.update(status='error', build_error='Could not start the report builder. Try again in a minute.')
        return (502, {'error': 'Could not start the report builder. Try again in a minute.'})
    o.backend.fn['build'] = refuse
    o.page.get_by_role('button', name='Make report', exact=True).click()
    expect(o.page.get_by_text('Could not start the report builder. Try again in a minute.')).to_have_count(1)
    expect(o.page.get_by_role('button', name='Try again')).to_be_enabled()


def test_stuck_build_offers_a_retry_after_five_minutes(office):
    long_ago = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=9)).isoformat()
    o = office(content(), status='building', build_requested_at=long_ago)
    expect(o.page.get_by_text('This is taking longer than usual.')).to_be_visible()
    o.page.get_by_role('button', name='Try again').click()
    expect(o.page.get_by_text('This is taking longer than usual.')).to_have_count(0)      # asked again: the wait starts over
    expect(o.page.get_by_text('Building your report.')).to_be_visible()
    assert len(o.calls('fn', action='build')) == 1

    just_now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    fresh = office(content(), status='building', build_requested_at=just_now)
    expect(fresh.page.get_by_text('Building your report.')).to_be_visible()
    expect(fresh.page.get_by_text('This is taking longer than usual.')).to_have_count(0)
    expect(fresh.page.get_by_role('button', name='Try again')).to_have_count(0)


def test_changed_since_the_pdf_was_made(office):
    o = office(content())
    make(o)
    o.backend.finish_build(o.row)
    expect(o.page.get_by_text('Your report is ready')).to_be_visible(timeout=9000)
    o.page.get_by_label('Overview').fill('Added after the PDF was made.')
    expect(o.page.get_by_text('You changed this report after the PDF was made.')).to_be_visible()
    o.saved()
    o.page.reload()
    expect(o.page.get_by_text('You changed this report after the PDF was made.')).to_be_visible()


SHARE_STUB = """
window.__shared = [];
navigator.canShare = (data) => !!(data && data.files && data.files.length);
navigator.share = async (data) => { window.__shared.push({title: data.title, files: data.files.map((f) => [f.name, f.type, f.size])}); };
"""


def ready_report(office, script=None):
    o = office(content())
    if script is not None:
        o.app.context.add_init_script(script)
    o.row['build_requested_at'] = o.backend.now()
    o.backend.finish_build(o.row)
    o.page.reload()
    expect(o.page.get_by_text('Your report is ready')).to_be_visible()
    return o


def test_share_hands_over_the_pdf_and_photos(office):
    # Catches: a share sheet opened with the wrong files, or with names the owner would not recognise.
    o = ready_report(office, SHARE_STUB)
    o.page.get_by_role('button', name='Share PDF and photos').click()
    o.page.get_by_role('button', name='Share now (4 files)').click()
    shared = o.page.evaluate('window.__shared')
    assert shared == [{'title': 'Corner Cafe - Site Report SR-001', 'files': [
        ['Corner Cafe - Site Report SR-001.pdf', 'application/pdf', len(b'%PDF-1.7 pretend report')],
        ['01_Photo.jpg', 'image/jpeg', len(TINY_JPEG)], ['02_Photo.jpg', 'image/jpeg', len(TINY_JPEG)],
        ['03_Photo.jpg', 'image/jpeg', len(TINY_JPEG)]]}]
    o.page.get_by_role('button', name='Share PDF', exact=True).click()
    o.page.get_by_role('button', name='Share now (1 file)').click()
    assert [f[0] for f in o.page.evaluate('window.__shared')[1]['files']] == ['Corner Cafe - Site Report SR-001.pdf']


def test_no_share_buttons_where_sharing_is_missing(office):
    o = ready_report(office, 'navigator.canShare = undefined; navigator.share = undefined;')
    expect(o.page.get_by_role('link', name='Download PDF')).to_be_visible()
    expect(o.page.get_by_role('button', name='Share PDF', exact=True)).to_have_count(0)
    expect(o.page.get_by_role('button', name='Share PDF and photos')).to_have_count(0)


def test_downloads_fit_a_phone_screen(office):
    o = office(content(), width=375, height=740)
    o.row['build_requested_at'] = o.backend.now()
    o.backend.finish_build(o.row)
    o.page.reload()
    expect(o.page.get_by_text('Your report is ready')).to_be_visible()
    assert o.page.evaluate('document.documentElement.scrollWidth') <= 375


# ---------- the whole way through, on this machine ----------

def test_what_the_form_saves_builds_into_a_report(office, tmp_path):
    # The real form, the photos as the browser shrank them, and the real builder (tools/reports), with only
    # the cloud in between left out. Catches: the form saving something the builder cannot print.
    for module in ('cv2', 'pikepdf', 'segno'):
        pytest.importorskip(module)
    if not shutil.which('pdftotext'):
        pytest.skip('needs pdftotext to read the PDF back')
    o = office(content(job={'name': ''}, entries=[]))
    o.page.get_by_label('Job name').fill('Corner Cafe')
    o.page.get_by_label('Add photos', exact=True).set_input_files([png(tmp_path / 'a.png', 1600, 1200), png(tmp_path / 'b.png', 900, 1200)])
    expect(o.cards().nth(0).locator('.ph img')).to_have_count(2)
    o.cards().nth(0).get_by_label('Note', exact=True).fill('cleaned up boh reorganized material')
    o.page.get_by_role('button', name='Add a note without photos').click()
    o.cards().nth(1).get_by_label('Note', exact=True).fill('door closer still on order')

    def wording(body):
        first, second = [e['id'] for e in body['entries']]
        return {'overview': 'Back of house was cleaned up. One item is open.', 'entries': [
            {'id': first, 'title': 'Back of house', 'description': 'Back of house was cleaned up and material reorganized.',
             'done': 'Cleaned up\nMaterial reorganized', 'open': '', 'materials': '', 'callout': False},
            {'id': second, 'title': 'Front door', 'description': '', 'done': '', 'open': 'Door closer is still on order',
             'materials': 'Door closer', 'callout': False}]}
    tidy(o, wording)
    expect(o.page.get_by_text('Notes tidied.')).to_be_visible()
    saved = o.saved()

    photos = tmp_path / 'photos'
    photos.mkdir()
    for path, data in o.backend.files.items():
        (photos / path.split('/')[-1]).write_bytes(data)
    (tmp_path / 'content.json').write_text(json.dumps(saved), encoding='utf-8')
    run = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'reports', 'package.py'), str(tmp_path / 'content.json'),
                          str(photos), str(tmp_path / 'out')], capture_output=True, text=True)
    assert run.returncode == 0, run.stdout + run.stderr
    assert sorted(os.listdir(tmp_path / 'out')) == ['Corner Cafe - Photos SR-001.zip', 'Corner Cafe - Site Report SR-001.pdf']
    pdf = str(tmp_path / 'out' / 'Corner Cafe - Site Report SR-001.pdf')
    text = ' '.join(subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True, check=True).stdout.split())
    for expected in ('Corner Cafe', 'Pat Sample, Site lead', 'Back of house was cleaned up. One item is open.',
                     'Back of house, 1 of 2', 'Material reorganized', 'Door closer is still on order', 'Front door',
                     'Back of house was cleaned up and material reorganized.', '2 photo files travel with this report.'):
        assert expected in text, f'missing from the PDF: {expected}'
    for absent in ('Handyman', 'Running With Tools', 'cleaned up boh'):
        assert absent not in text, f'should not be in the PDF: {absent}'
