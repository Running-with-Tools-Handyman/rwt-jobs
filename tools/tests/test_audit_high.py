"""Guards for the high-severity fixes from the Dec 16, 2026 audit."""
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
read = lambda p: open(os.path.join(ROOT, p)).read()


def intake():
    s = read('supabase/functions/portal/index.ts')
    return s[s.index('async function intake'):s.index('async function getAssignment')]


def test_quote_form_never_replaces_an_email_on_file():
    s = intake()
    assert 'limit(500)' not in s                      # matched in the database, not a capped list
    assert 'email && !storedEmail ? { email }' in s   # only fills an empty email
    assert not re.search(r'\.\.\.\(email \? \{ email \} : \{\}\)', s)


def test_signing_claims_the_estimate_before_saving_a_signature():
    s = read('supabase/functions/portal/index.ts')
    sign = s[s.index('async function estimateSign'):]
    claim = sign.index('.in("status", ["sent", "viewed"])')
    assert claim < sign.index('from("signatures").insert')
    assert claim < sign.index('kind: "deposit"')


def test_failed_tests_hide_answers_and_wait_an_hour():
    sql = read('supabase/migrations/20261217_test_integrity.sql')
    for fn in ('submit_test', 'sub_submit_test', 'my_test', 'sub_test'):
        assert f'function public.{fn}(' in sql
    assert "case when ok then jsonb_build_object('question', q.question, 'right'" in sql
    assert "interval '1 hour'" in sql and 'order by random()' in sql
    new = read('supabase/migrations/20261228_training_osha.sql')   # replaces those functions, same rules
    assert 'check_test_open' in new and 'test_retry_at' in new and 'order by random()' in new
    ui = read('src/my_trainings.jsx')
    assert '{m.right && <div><strong>{w.answer}</strong>' in ui


def test_portal_requests_email_the_owner():
    sql = read('supabase/migrations/20261217_owner_alerts.sql')
    assert 'create trigger requests_alert_owner after insert on public.requests' in sql
    assert 'create trigger inspections_alert_owner after insert on public.inspections' in sql
