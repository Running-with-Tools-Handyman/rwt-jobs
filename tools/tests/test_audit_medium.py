"""Guards for the medium fixes from the Dec 16, 2026 audit."""
import json
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
read = lambda p: open(os.path.join(ROOT, p)).read()


def window(start, end, schedule, ws=1):
    js = (f"import('./src/payroll_calc.js').then((m) => process.stdout.write(JSON.stringify(m.hoursWindow("
          f"{json.dumps(start)}, {json.dumps(end)}, {json.dumps(schedule)}, {ws}))))")
    return json.loads(subprocess.run(['node', '-e', js], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def test_weekly_runs_pay_their_own_dates():
    assert window('2026-12-07', '2026-12-13', 'weekly') == {'from': '2026-12-07', 'to': '2026-12-13'}


def test_semimonthly_runs_pay_whole_workweeks():
    # Dec 1-15, 2026, weeks start Monday. Dec 1 is a Tuesday: its week (Nov 30 - Dec 6) ends in this period.
    # Dec 15 is a Tuesday: its week (Dec 14-20) ends next period, so this run stops at Sunday Dec 13.
    assert window('2026-12-01', '2026-12-15', 'semimonthly') == {'from': '2026-11-30', 'to': '2026-12-13'}
    assert window('2026-12-16', '2026-12-31', 'semimonthly') == {'from': '2026-12-14', 'to': '2026-12-27'}


def test_today_is_eastern_not_utc():
    for p in ('src/hr.jsx', 'src/payroll.jsx', 'src/public.jsx', 'src/subs_onboard.jsx'):
        assert 'new Date().toISOString().slice(0, 10)' not in read(p), p
    assert "timeZone: 'America/New_York'" in read('src/lib.js')


def test_sub_work_order_only_moves_forward():
    s = read('supabase/functions/portal/index.ts')
    fn = s[s.index('async function jobUpdate'):s.index('// ---------- job photos')]
    assert 'This job is already marked complete' in fn
    assert '.not("status", "in"' in fn


def test_review_requests_go_by_email():
    s = read('supabase/functions/review-requests/index.ts')
    assert 'api.resend.com/emails' in s and 'method: "auto email"' in s


def test_no_promised_texts_that_never_come():
    s = read('src/public.jsx')
    assert "You'll get a text when it's set" not in s
    assert "We'll text you about this request" not in s


def test_long_shifts_are_flagged_and_emailed():
    assert 'LONG_SHIFT' in read('src/payroll.jsx')
    assert "cron.schedule('long-shift-alerts'" in read('supabase/migrations/20261217_audit_medium.sql')
    assert 'kind === "long_shift"' in read('supabase/functions/notify/index.ts')
