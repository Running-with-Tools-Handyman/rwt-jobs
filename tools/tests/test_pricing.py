"""Estimate lines worked out from the scope and the Settings price book (src/pricing.js)."""
import json
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RATES = {'hourly_rate': 75, 'trip_charge': 50, 'min_charge': 125, 'material_markup_pct': 20, 'drive_cost_per_mile': 0.7}
LAKE_WYLIE = {'lat': 35.1085, 'lng': -81.0425}


def build(scope, settings=RATES, prop=None):
    js = ("import('./src/pricing.js').then((m) => process.stdout.write(JSON.stringify(m.buildFromScope("
          f"{json.dumps(scope)}, {json.dumps(settings)}, {json.dumps(prop)}))))")
    return json.loads(subprocess.run(['node', '-e', js], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def total(items):
    return round(sum(i['qty'] * i['unit_price'] for i in items), 2)


def test_hours_and_materials_become_lines():
    out = build([{'title': 'Install pole', 'qty': 3, 'unit': 'hr', 'materials': 100}], prop={'lat': 35.2, 'lng': -81.0425})
    labor, mat, drive = out['items']
    assert (labor['kind'], labor['qty'], labor['unit_price']) == ('labor', 3, 75)
    assert (mat['kind'], mat['unit_cost'], mat['unit_price'], mat['taxable']) == ('material', 100, 120, True)
    assert drive['kind'] == 'other' and 'mi round trip' in drive['description']
    assert drive['unit_price'] > 50                     # trip charge plus miles


def test_days_count_as_eight_hours_and_per_unit_lines_spread_the_hours():
    out = build([{'title': 'Paint', 'qty': 1, 'unit': 'day'}, {'title': 'Tile', 'qty': 40, 'unit': 'sq ft', 'hours': 4}])
    paint, tile = out['items'][:2]
    assert paint['qty'] == 8 and paint['unit'] == 'hr'
    assert tile['qty'] == 40 and tile['unit'] == 'sq ft' and tile['unit_price'] == 7.5     # 4 hr x $75 / 40 sq ft


def test_small_job_is_topped_up_to_the_minimum():
    out = build([{'title': 'Swap outlet', 'qty': 0.5, 'unit': 'hr'}], prop=LAKE_WYLIE)
    assert out['items'][-1]['description'] == 'Minimum job charge'
    assert total(out['items']) == 125


def test_drive_time_is_charged_only_when_turned_on():
    far = {'lat': 35.4, 'lng': -81.0425}
    off = build([{'title': 'x', 'qty': 10, 'unit': 'hr'}], prop=far)['items'][-1]['unit_price']
    on = build([{'title': 'x', 'qty': 10, 'unit': 'hr'}], {**RATES, 'bill_drive_time': True}, far)['items'][-1]['unit_price']
    assert on > off


def test_line_without_hours_is_flagged_and_job_off_the_map_gets_plain_trip_charge():
    out = build([{'title': 'Haul away', 'qty': 2, 'unit': 'ea'}])
    assert any('Haul away' in n and 'no hours' in n for n in out['notes'])
    assert any(i['description'] == 'Trip charge' and i['unit_price'] == 50 for i in out['items'])
