"""Agreements are tailored to the property (homeowner or commercial type) and the client."""
import json
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SETTINGS = {'agreement_text': 'RESIDENTIAL SERVICE AGREEMENT\n\n3. You may cancel within three (3) business days.'}


def agreement(req, settings=SETTINGS):
    js = ("import('./src/agreements.js').then((m) => process.stdout.write(m.agreementFor("
          f"{json.dumps(req)}, {json.dumps(settings)})))")
    return subprocess.run(['node', '-e', js], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def test_plain_homeowner_gets_the_settings_agreement_only():
    text = agreement({'property_kind': 'homeowner', 'client_role': 'homeowner'})
    assert text.startswith('RESIDENTIAL SERVICE AGREEMENT')
    assert 'ADDITIONAL TERMS' not in text


def test_landlord_and_realtor_jobs_get_their_terms():
    assert 'ADDITIONAL TERMS: RENTAL PROPERTY' in agreement({'client_role': 'landlord'})
    assert 'ADDITIONAL TERMS: RENTAL PROPERTY' in agreement({'source': 'tenant report'})          # older jobs are worked out
    assert 'ADDITIONAL TERMS: HOME SALE REPAIRS' in agreement({'realtor_user_id': 'x'})


def test_commercial_uses_commercial_agreement_plus_building_and_client_terms():
    text = agreement({'property_kind': 'commercial', 'commercial_type': 'Restaurant / food service', 'client_role': 'business_tenant'})
    assert text.startswith('COMMERCIAL SERVICE AGREEMENT')
    assert 'three (3) business days' not in text          # the homeowner 3-day cancel clause is residential only
    assert 'ADDITIONAL TERMS: RESTAURANT / FOOD SERVICE PROPERTY' in text
    assert 'food-contact surfaces' in text
    assert 'ADDITIONAL TERMS: LEASED SPACE' in text


def test_every_commercial_type_has_terms_except_other():
    src = open(os.path.join(ROOT, 'src', 'owner.jsx')).read()
    types = json.loads('[' + src.split('COMMERCIAL_TYPES = [')[1].split(']')[0].replace("'", '"') + ']')
    for t in types:
        text = agreement({'property_kind': 'commercial', 'commercial_type': t, 'client_role': 'building_owner'})
        assert ('ADDITIONAL TERMS' in text) == (t != 'Other'), t


def test_owner_edited_commercial_agreement_is_used():
    text = agreement({'property_kind': 'commercial', 'commercial_type': 'Office'}, {'commercial_agreement_text': 'MY COMMERCIAL TERMS'})
    assert text.startswith('MY COMMERCIAL TERMS')
    assert 'ADDITIONAL TERMS: OFFICE PROPERTY' in text
