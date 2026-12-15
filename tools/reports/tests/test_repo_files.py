"""Checks on files that only run somewhere else: the workflow, the database change, and the
text limits that three languages have to agree on.

Run: python3 -m pytest tools/reports/tests/test_repo_files.py -q
"""
import os
import re
import sys

import pytest
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.dirname(HERE))

import from_app  # noqa: E402

WORKFLOW = ".github/workflows/reports.yml"
MIGRATION = "supabase/migrations/20261215120000_site_reports.sql"
CHECK = "supabase/migrations/20261215120000_site_reports.check.sql"


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def without_comments(sql):
    return re.sub(r"--[^\n]*", "", sql)


# ---------- the workflow ----------

@pytest.fixture(scope="module")
def workflow():
    doc = yaml.safe_load(read(WORKFLOW))
    doc["on"] = doc.pop(True) if True in doc else doc["on"]     # YAML reads a bare `on` as true
    return doc


def test_workflow_is_started_without_inputs_and_tests_pull_requests(workflow):
    assert set(workflow["on"]) == {"workflow_dispatch", "pull_request"}
    assert not workflow["on"]["workflow_dispatch"], "inputs would show in the public run; the job asks the function instead"
    assert "tools/reports/**" in workflow["on"]["pull_request"]["paths"]


def test_workflow_can_only_read_the_repository(workflow):
    assert workflow["permissions"] == {"contents": "read"}
    assert all("permissions" not in job for job in workflow["jobs"].values())


def test_build_runs_only_when_started_and_tests_only_on_pull_requests(workflow):
    assert workflow["jobs"]["build"]["if"] == "github.event_name == 'workflow_dispatch'"
    assert workflow["jobs"]["test"]["if"] == "github.event_name == 'pull_request'"
    assert all(job.get("timeout-minutes", 999) <= 20 for job in workflow["jobs"].values())


def test_the_builder_key_is_the_only_secret_and_only_the_build_sees_it(workflow):
    text = read(WORKFLOW)
    assert set(re.findall(r"secrets\.(\w+)", text)) == {"REPORTS_BUILDER_KEY"}
    assert "secrets." not in yaml.safe_dump(workflow["jobs"]["test"])
    for job in workflow["jobs"].values():
        for step in job["steps"]:
            assert "secrets." not in str(step.get("run", "")), "a secret belongs in env, never on a command line"


def test_nothing_from_a_report_can_leave_through_the_run(workflow):
    steps = [step for job in workflow["jobs"].values() for step in job["steps"]]
    assert not [s["uses"] for s in steps if "upload-artifact" in s.get("uses", "")], "artifacts of a public repository are public"
    runs = " ".join(str(s.get("run", "")) for s in steps)
    assert "set -x" not in runs and "cat " not in runs and "--verbose" not in runs
    assert all(re.search(r"@v\d+$", s["uses"]) for s in steps if "uses" in s)


def test_build_job_installs_what_the_builder_needs_then_runs_the_queue(workflow):
    runs = [str(s.get("run", "")) for s in workflow["jobs"]["build"]["steps"]]
    assert any("tools/reports/requirements.txt" in r for r in runs)
    assert any("install_fonts.sh" in r for r in runs)
    last = workflow["jobs"]["build"]["steps"][-1]
    assert last["run"].strip() == "python tools/reports/run_queue.py"
    assert last["env"]["REPORTS_FN_URL"].endswith("/functions/v1/reports")


# ---------- the database change ----------

def test_site_reports_is_locked_to_the_owner():
    sql = without_comments(read(MIGRATION)).lower()
    assert "alter table public.site_reports enable row level security" in sql
    policies = re.findall(r"create policy.*?;", sql, flags=re.S)
    assert len(policies) == 2
    for policy in policies:
        assert "to authenticated" in policy and policy.count("is_admin()") == 2, policy
    for forbidden in ("to anon", "to public", "grant ", "disable row level security", "security definer"):
        assert forbidden not in sql


def test_reports_bucket_is_private_and_its_policy_names_the_bucket():
    sql = without_comments(read(MIGRATION)).lower()
    assert re.search(r"insert into storage\.buckets \(id, name, public[^)]*\)\s*values \('reports', 'reports', false", sql)
    storage_policy = next(p for p in re.findall(r"create policy.*?;", sql, flags=re.S) if "storage.objects" in p)
    assert storage_policy.count("bucket_id = 'reports'") == 2


def test_status_can_only_be_one_of_the_five():
    sql = without_comments(read(MIGRATION))
    assert "check (status in ('draft', 'queued', 'building', 'ready', 'error'))" in sql


def test_check_script_leaves_nothing_behind():
    sql = without_comments(read(CHECK)).strip().lower()
    assert sql.startswith("begin;")
    assert "commit" not in sql
    assert re.search(r"rollback;\s*select '[^']+' as result;$", sql)


@pytest.mark.parametrize("path", [MIGRATION, CHECK])
def test_sql_parses_as_postgres(path):
    pglast = pytest.importorskip("pglast")
    statements = pglast.parse_sql(read(path))
    assert len(statements) >= 5
    for body in re.findall(r"\$\$(.*?)\$\$", read(path), flags=re.S):
        if "begin" in body.lower():
            pglast.parse_plpgsql(f"create function f() returns trigger language plpgsql as $x${body}$x$" if "new." in body
                                 else f"do $x${body}$x$")


# ---------- limits shared by the builder, the function and the form ----------

def js_limits(path):
    block = re.search(r"export const LIMITS = \{(.*?)\};", read(path), flags=re.S).group(1)
    return {key: int(value) for key, value in re.findall(r"(\w+): (\d+)", block)}


@pytest.mark.parametrize("path", ["supabase/functions/reports/core.js", "src/report_content.js"])
def test_function_form_and_builder_agree_on_text_limits(path):
    assert js_limits(path) == from_app.LIMITS
    assert f"export const MAX_PHOTOS = {from_app.MAX_PHOTOS};" in read(path)
