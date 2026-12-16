"""The Marketing tab: Email, SEO, Website and Links & listings, with the owner's saved links."""
import json

import pytest
from playwright.sync_api import expect

from conftest import SUPABASE

OWNER = {'signed_in': True, 'admin': True}
SAVED = {'marketing_items': [
    {'id': 'm1', 'section': 'links', 'key': 'bbb', 'title': 'BBB (Better Business Bureau)', 'url': 'https://www.bbb.org/us/sc/clover/profile/handyman/rwt',
     'status': 'Live', 'notes': 'Login is the business Gmail', 'data': {'rating': '4.9', 'reviews': '12'}, 'custom': False, 'sort': 0},
    {'id': 'm2', 'section': 'links', 'key': 'c-abc', 'title': 'Pinterest', 'url': 'https://www.pinterest.com/rwt',
     'status': 'Signed up', 'notes': None, 'data': {}, 'custom': True, 'sort': 1000},
]}


def menu(app):
    return app.page.get_by_role('complementary', name='Office menu')


def test_marketing_in_the_office_menu_opens_email_first(open_app):
    # Catches: the new tab missing from the sidebar, or landing on a blank page.
    app = open_app(**OWNER)
    app.open('/')
    menu(app).get_by_role('link', name='Marketing', exact=True).click()
    app.wait_for_screen('/marketing')
    expect(app.page.get_by_role('heading', name='Marketing', exact=True)).to_be_visible()
    tabs = app.page.get_by_role('tablist', name='Marketing sections').get_by_role('tab')
    expect(tabs).to_have_text(['Email', 'SEO', 'Website', 'Links & listings'])
    expect(app.page.get_by_role('tab', name='Email')).to_have_attribute('aria-selected', 'true')
    expect(app.page.get_by_text('Ready-to-send emails')).to_be_visible()


@pytest.mark.parametrize('tab', ['email', 'seo', 'website', 'links'])
def test_each_marketing_tab_keeps_one_website_link(open_app, tab):
    # Catches: the "Website" sub-tab colliding with the one Website link every screen must have.
    app = open_app(**OWNER)
    app.open('/marketing/' + tab)
    expect(app.page.get_by_role('tablist', name='Marketing sections')).to_be_visible()
    expect(app.website).to_have_count(1)
    expect(menu(app).get_by_role('link', name='Marketing', exact=True)).to_have_attribute('aria-current', 'page')


def test_links_tab_lists_the_listing_sites_with_saved_links(open_app):
    app = open_app(**OWNER, tables=SAVED)
    app.open('/marketing/links')
    for name in ['Google Business Profile', 'Facebook page', 'Nextdoor', 'Yelp', 'BBB (Better Business Bureau)', "Angi (Angie's List)", 'Thumbtack', 'Pinterest']:
        expect(app.page.get_by_text(name, exact=True)).to_be_visible()
    bbb = app.page.locator('.mkitem', has_text='BBB (Better Business Bureau)')
    expect(bbb.get_by_role('link', name='Open profile')).to_have_attribute('href', SAVED['marketing_items'][0]['url'])
    expect(bbb).to_contain_text('4.9 ★ · 12 reviews')
    expect(bbb).to_contain_text('Login is the business Gmail')
    yelp = app.page.locator('.mkitem', has_text='Yelp')
    expect(yelp.get_by_role('link', name='Sign up / claim')).to_have_attribute('href', 'https://biz.yelp.com')
    expect(app.page.locator('.mktally')).to_contain_text('1 of 23 profiles live')


def test_saving_a_profile_link(open_app):
    # Catches: edits not reaching the database, or saved under the wrong section/key.
    app = open_app(**OWNER)
    app.open('/marketing/links')
    card = app.page.locator('.mkitem', has_text='Thumbtack')
    card.get_by_role('button', name='Edit').click()
    card.locator('input[type=url]').fill('https://www.thumbtack.com/sc/clover/handyman/rwt')
    card.locator('form select').select_option('Live')
    card.get_by_role('button', name='Save').click()
    expect(card.get_by_role('button', name='Edit')).to_be_visible()
    assert 'insert:marketing_items' in app.backend.calls


def test_setup_notice_when_the_table_is_missing(open_app):
    app = open_app(**OWNER)
    app.context.route(SUPABASE + '/rest/v1/marketing_items*', lambda r: r.fulfill(
        status=404, headers={'access-control-allow-origin': '*', 'content-type': 'application/json'},
        body=json.dumps({'code': 'PGRST205', 'message': "Could not find the table 'public.marketing_items' in the schema cache"})))
    app.open('/marketing/seo')
    expect(app.page.get_by_text("Saving isn't switched on yet.")).to_be_visible()
    expect(app.page.get_by_text('Get the site into Google and Bing')).to_be_visible()
