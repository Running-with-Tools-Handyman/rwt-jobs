# Reports tab implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Reports tab in the office app where the owner enters job details, photos and rough notes and gets a finished site report: PDF, every photo, and one ZIP.

**Architecture:** The React app saves a report as one JSON document in a new `site_reports` table and its photos in a new private `reports` bucket. A new `reports` edge function tidies notes with the AI and queues builds. A GitHub Actions workflow runs the Python builder in `tools/reports/` against the queue and uploads the PDF and ZIP; the app polls the row and shows the downloads.

**Tech Stack:** React 18 + Vite (existing), Supabase Postgres/Storage/Edge Functions (existing), Python 3.12+ with Playwright, OpenCV, pikepdf and segno driving the runner's Google Chrome, GitHub Actions. Tests: pytest + Playwright (existing harness), `node --test` for the function's logic.

**Spec:** `docs/superpowers/specs/2026-12-15-reports-tab-design.md`

## Global Constraints

- This repository is public. No real names, addresses, job names or photos in code, tests, fixtures, docs or logs. Fixture text is made up ("Corner Cafe"); test images are generated.
- Nothing leaves the working tree in this plan: no commit, push, database change, function deploy or secret. Those are the go-live steps in the spec and each needs the owner's say-so.
- A report shows no business name unless `business_name` is passed to the builder. The builder never adds the app's name or address. PDF Creator and Producer are `Site report builder`.
- The builder's look does not change. Only additions that let an empty part drop out.
- All form text is escaped with `reportlib.esc` before it enters HTML.
- The workflow and `run_queue.py` print fixed strings and counts only: never report text, ids, file names or URLs.
- Page size 5.5 x 8.5 in. Photo cap per report: 40. Photos shrink to 2000 px on the long edge, JPEG quality 0.85, before upload.
- App copy: plain, sentence case, the app's existing classes (`card`, `btn`, `row`, `err`, `ok`, `small muted`, `photogrid`, `check`).
- Chrome path comes from the `CHROME` environment variable, default `/usr/bin/google-chrome`.

## Review Focus

1. Form text with markup or odd characters (`<b>`, `&`, quotes, emoji) prints literally and never breaks a build. Pinned in Task 1 (`test_markup_in_notes_prints_as_text`).
2. A nearly empty report (one photo, no address, no overview, no prepared-by, no report wording) still builds, and the empty parts are left out instead of printed blank. Pinned in Task 1 (`test_bare_report_builds_and_leaves_out_empty_parts`).
3. Text typed while photos upload, or just before Make report, is not lost. Pinned in Task 6 (`test_typing_during_upload_is_kept`) and Task 8 (`test_make_report_saves_first`).
4. A build that fails on the runner reports back and prints nothing private; a late or repeated "done" cannot overwrite a newer build. Pinned in Task 2 (`test_failure_is_reported_and_log_stays_clean`) and Task 3 (`builder_done ignores a build id that is not current`).
5. Large or odd photos (very large, PNG, extreme panorama, grayscale) get through the shrink step and the builder. Pinned in Task 6 (`test_large_photo_is_shrunk_before_upload`) and Task 1 (`test_odd_photos_build`).

---

## File map

```
tools/reports/reportlib.py        escaping, map links, data checks (ported)
tools/reports/build_report.py     HTML + PDF (ported; optional parts drop out)
tools/reports/from_app.py         form content -> report data, file names
tools/reports/package.py          photos + content -> report.pdf, photos.zip
tools/reports/run_queue.py        workflow entry: claim, build, upload, report back
tools/reports/templates/          report.css, paginate.js (ported)
tools/reports/fonts/              12 Barlow faces + OFL.txt; install_fonts.sh
tools/reports/requirements.txt
tools/reports/tests/              samples.py, test_from_app.py, test_package.py, test_run_queue.py, test_repo_files.py
supabase/functions/reports/       core.js, core.test.js, index.ts
supabase/migrations/20261216_site_reports.sql  (+ supabase/checks/site_reports.sql to run after applying)
.github/workflows/reports.yml
src/report_content.js             pure helpers for the form's content
src/reports.jsx                   Reports (list), ReportEdit (form, tidy, build, downloads)
src/main.jsx, sidebar.jsx, owner.jsx, nav.jsx, styles.css   route and menu entries, a few styles
tools/tests/conftest.py           stand-ins for the table, bucket and function
tools/tests/test_reports.py, test_navigation.py
```

## Form content (the `content` column) — used by Tasks 1, 3, 5-8

```json
{ "v": 1,
  "job": { "name": "", "subtitle": "", "address": "", "town": "", "state": "", "zip": "", "lat": null, "lng": null, "place_id": null },
  "report_no": "SR-001", "date": "2026-12-15", "prepared_by": "", "role": "",
  "show_business": false, "overview": "", "cover": null,
  "entries": [ { "id": "e1", "photos": [ { "id": "p1", "w": 1500, "h": 2000 } ],
                 "note": "", "materials": "", "rfi": "", "callout": false,
                 "title": "", "description": "", "done": "", "open": "" } ] }
```

Photo storage path is always `<report id>/<photo id>.jpg`. Ids match `[A-Za-z0-9_-]{1,40}`. `cover` is a photo id or null (first photo).

---

### Task 1: Builder in the repository, driven by form content

**Files:** Create everything under `tools/reports/` except `run_queue.py` and its test.

**Interfaces (produces):**
- `from_app.ReportError(ValueError)`: a problem the owner can fix; its message is safe to show.
- `from_app.report_from_content(content: dict, business_name: str = "") -> tuple[dict, list[dict]]`: report data for `build_report`, and photos in report order as `{"n", "id", "file", "title"}`.
- `from_app.output_names(content) -> {"pdf": str, "zip": str}`: `"<job> - Site Report <no>.pdf"`, `"<job> - Photos <no>.zip"`, letters, digits, space, `._-` only.
- `package.build_package(content: dict, photo_files: dict[str, str], work_dir: str, business_name: str = "") -> dict` with keys `pdf`, `zip`, `pdf_name`, `zip_name`, `pages`, `photo_names` (`{photo id: file name}`).
- CLI: `python3 tools/reports/package.py <content.json> <photos dir> <out dir>` (photos named `<photo id>.jpg`).

Mapping rules for `report_from_content` (each has a test in `test_from_app.py`):
- Photos numbered from 1 in entry order. Title = entry title, plus `", i of m"` when the entry has m > 1 photos; `"Site photo"` when the entry has no title. Description = entry description, else its note.
- File = `NN_<Title-slug>[_i-of-m].jpg`; slug keeps letters and digits, joins words with `-`, at most 40 characters, `Photo` when empty.
- Work completed: one group per distinct title in first-seen order, items = non-empty lines of `done`. Entries with no `done` add nothing.
- Open items: `{"text": open, "photos": [numbers]}` for entries with `open`.
- Callouts: entries with `callout`: title = entry title or `"Callout"`, severity `warning`, body = description, else note, else open.
- Materials: non-empty lines of `materials` on the entry's first photo; on the report's own list when the entry has no photo.
- RFIs: `RFI-01`, `RFI-02`… in order, status `open`, subject = title or `"RFI"`, photos = the entry's numbers.
- Meta: `report_kind` `"Site report"`, `report_no` (default `SR-001`), date `2026-12-15` -> `Dec 15, 2026` (other text kept as typed), `company` only when `show_business` and `business_name`, `cover_photo` from `cover` (default 1), `cover_crop` `[0, 0, 1, 1]`, `pdf_title` `"<job> Site Report <no>"`.
- Location: `None` when there is no street and no town; else address lines, `query`, and `lat`/`lng`/`place_id` only when present.
- Sign-off note: `"N photo files travel with this report. Each file name starts with its photo number."` (singular for one).
- Raises `ReportError` for: no job name; no photos; more than 40 photos; a photo id that does not match the pattern; text longer than its box allows (`from_app.LIMITS`, sized so a full box still fits a page).
- The builder never prints clipped text: if a page still overflows after layout, `print_pdf` raises `ReportError` naming the cover, the summary or the photo.

Builder changes from the model (each has a test in `test_package.py`):
- No location: the cover's location block is left out. No `lat`/`lng`: no coordinates line, and the map link and QR use the address. No `place_id`: plain address search.
- Empty prepared-by: the cell and the sign-off row are left out; role alone never prints a dangling comma.
- Empty overview: the Overview section is left out. No work-completed groups: that section is left out. A group with an empty area prints its list with no tag.
- Photo with empty area: no tag on its page; the index caption is its title.
- `validate_data` no longer scans for sender strings.

- [ ] **Step 1:** Write `tests/samples.py`: `content(**changes)` returning a made-up report ("Corner Cafe", 3 entries, 5 photos) and `make_photos(dir, content, sizes=None)` that draws JPEGs with OpenCV (default 1500x2000 and 2000x1500).
- [ ] **Step 2:** Write `tests/test_from_app.py` covering every mapping rule above with exact expected values. Run `python3 -m pytest tools/reports/tests/test_from_app.py -q`. Expected: fails, `No module named 'from_app'`.
- [ ] **Step 3:** Write `from_app.py`. Run the same command. Expected: all pass.
- [ ] **Step 4:** Write `tests/test_package.py`. Tests, each on a real build:
  - `test_package_has_pdf_zip_and_names`: half-letter pages, page count equals pages laid out, ZIP holds the photos byte for byte under `photo_names`, names from `output_names`.
  - `test_nothing_overflows_its_page` (DOM check from the model's tests) on the sample and on `test_long_notes_keep_every_word` (a 900-character note, 12 materials lines).
  - `test_unbranded_by_default`: with the app's stand-in business name passed as `""`, PDF text, `pdfinfo` and `strings` contain none of the business name; Creator and Producer are `Site report builder`.
  - `test_business_name_prints_when_switched_on`.
  - `test_markup_in_notes_prints_as_text`: note `<b>bold</b> & "quotes" <script>x</script>` appears literally in the PDF text.
  - `test_bare_report_builds_and_leaves_out_empty_parts`: one photo, nothing else: no "Project location", "Overview", "Work completed", "Prepared by", "Not set" or `, ,` in the text.
  - `test_address_without_coordinates_links_by_address`.
  - `test_odd_photos_build`: 6000x4000 JPEG, PNG, 4000x400 panorama, grayscale.
  - `test_forty_photos_index_runs_to_two_pages`.
  - `test_fonts_are_embedded_and_nothing_falls_back` (pdffonts: only Barlow families).
  - `test_pdf_passes_a_structural_check` (`qpdf --check`).
  Run: fails, `No module named 'package'`.
- [ ] **Step 5:** Port `reportlib.py`, `build_report.py`, templates and fonts; write `package.py`, `install_fonts.sh`, `requirements.txt`. Run `python3 -m pytest tools/reports/tests -q`. Expected: all pass.
- [ ] **Step 6:** Build the sample with the CLI and look at every page.

### Task 2: Queue runner

**Files:** Create `tools/reports/run_queue.py`, `tools/reports/tests/test_run_queue.py`.

**Interfaces:** Consumes `package.build_package`, `from_app.ReportError`. Produces `run_queue.builder_token(audience, request_url, request_token) -> str` (the job's GitHub identity token), `run_queue.run(fn_url: str, token: Callable[[], str], log=print) -> int` (number of failed reports) and `main()` reading `REPORTS_FN_URL` plus the two `ACTIONS_ID_TOKEN_*` variables GitHub sets; exit status 1 when any report failed or it is not running as such a job. (First built with a shared key; changed to the identity token before going live, so no secret has to be copied anywhere.)

Protocol (the function side is Task 3): POST JSON `{"action": ...}` with header `x-builder-token` (a fresh identity token per call).
- `builder_next` -> `{"report": null}` or `{"report": {"id", "build_id", "content", "business_name", "photos": [{"id", "url"}], "upload": {"pdf": url, "zip": url}}}`.
- Upload: `PUT <url>` with the file bytes and `content-type`.
- `builder_done` with `{"id", "build_id", "ok", "pages", "pdf_name", "zip_name", "photo_names", "error"}`.
- At most 20 reports per run. Log lines: `report built`, `report failed`, `done: N built, M failed`.
- Error text sent back: the message for `ReportError`, otherwise the exception's class name only.

- [ ] **Step 1:** Write the tests against a local `http.server` stand-in that plays the function and the storage links:
  - `test_builds_and_uploads_the_queued_report`: PDF starts `%PDF`, ZIP opens, `builder_done` has `ok` true and the names.
  - `test_empty_queue_does_nothing`.
  - `test_failure_is_reported_and_log_stays_clean`: a photo link answers 500; `builder_done` has `ok` false and error `HTTPError`; captured output contains no `http`, no report id, no note text; return value 1.
  - `test_owner_fixable_problem_sends_its_message` (content with no job name).
  - `test_missing_settings_exit_1_without_printing_values`.
  Run `python3 -m pytest tools/reports/tests/test_run_queue.py -q`. Expected: fails, `No module named 'run_queue'`.
- [ ] **Step 2:** Write `run_queue.py`. Run again. Expected: all pass.

### Task 3: Edge function

**Files:** Create `supabase/functions/reports/core.js`, `core.test.js`, `index.ts`.

**Interfaces (produces):** `makeHandler(deps) -> (Request) => Promise<Response>`, `verifyBuilder(token, trust, nowSeconds)`, `tidyRequest(input, model)`, `tidyResult(apiJson, input)`, `photoPaths(reportId, content)`. `deps`: `builder` (`{issuer, audience, repositoryId, ref, workflow, keys(refresh)}`), `log(line)`, `isAdmin(authHeader)`, `db.get(id)`, `db.update(id, patch, whenStatus?)` (returns the row or null), `db.oldestQueued()`, `db.businessName()`, `storage.signDownload(paths)`, `storage.signUpload(path)`, `storage.remove(paths)`, `dispatch()`, `ai(body)`, `newId()`, `now()`.

Actions and answers (`{"error": message}` with the status shown on failure):
- No or unknown action: 400. `tidy`, `build` without an owner session: 401. Builder actions without a valid identity token from the `reports.yml` workflow on main of the trusted repository: 401 (503 when GitHub's keys cannot be fetched).
- `tidy {job_name, entries:[{id, note, materials, rfi, photos}]}`: at most 60 entries and 20,000 characters of notes (400 beyond). Answers `{overview, entries:[{id, title, description, done, open, materials, callout}]}`; entries the AI invents ids for are dropped; every string trimmed and cut to the form's limit for its box (`LIMITS`, the same numbers as `from_app.LIMITS`).
- `build {id}`: 404 unknown; 400 with the owner-fixable message when there is no job name or no photo; else row -> `queued`, `build_requested_at`, `build_error` null, then `dispatch()`. A dispatch failure sets `error` with `Could not start the report builder.` and answers 502.
- `builder_next`: oldest queued row -> `building` with a new `build_id` (only if still queued; otherwise look again). Answers as in Task 2. A database trigger stamps `updated_at` (only when the content changes) and `build_requested_at`, so both clocks the app compares are the database's.
- `builder_done`: ignored (answers `{"ok": false}`) unless the row is `building` with that `build_id`. `ok` -> `ready` with `output` `{pdf_path, zip_path, pdf_name, zip_name, pages, photo_names, built_at, content_at}` (`content_at` = the row's `build_requested_at`), and the previous build's two files removed. Not ok -> `error` with `build_error`.

- [ ] **Step 1:** Write `core.test.js` (`node:test`), one test per line above plus `tidyRequest` (prompt includes every note, asks for the `report_wording` tool, says to add no facts) and `photoPaths` (rejects `../x`, other reports' ids, non-jpg). Run `node --test supabase/functions/reports/`. Expected: fails, cannot find `core.js`.
- [ ] **Step 2:** Write `core.js`. Run again. Expected: all pass.
- [ ] **Step 3:** Write `index.ts`: Supabase clients, `is_admin` via the caller's token, GitHub `workflow_dispatch` on `reports.yml`, the Anthropic call (same shape as `inspection-ai`), CORS. Read it against `inspection-ai/index.ts` for the conventions.

### Task 4: Database change and workflow

**Files:** Create `supabase/migrations/20261216_site_reports.sql`, `supabase/checks/site_reports.sql`, `.github/workflows/reports.yml`, `tools/reports/tests/test_repo_files.py`.

- [ ] **Step 1:** Write `test_repo_files.py`: the workflow parses as YAML; `workflow_dispatch` has no inputs; top-level permissions are `contents: read` only; the build job runs only on `workflow_dispatch` and the test job only on `pull_request`; no step uploads an artifact; the workflow uses no secret, and only the build job may ask for an identity token; the SQL enables row-level security on `site_reports`, every policy in it mentions `is_admin()`, and the bucket is created private. Run. Expected: fails, files missing.
- [ ] **Step 2:** Write the three files. The check file is a read-only script that switches role (`anon`, `authenticated` with a non-owner email, `authenticated` with an owner email) and counts visible rows and objects. Run the test. Expected: pass.

### Task 5: Menu, routes, list, new report

**Files:** Modify `src/main.jsx`, `src/sidebar.jsx`, `src/owner.jsx`, `src/nav.jsx`, `tools/tests/conftest.py`, `tools/tests/test_navigation.py`. Create `src/reports.jsx`, `src/report_content.js`, `tools/tests/test_reports.py`.

**Interfaces (produces):** `Reports()`, `ReportEdit({ id })`; `report_content.js`: `blankContent(reportNo, by)`, `numberedPhotos(content)`, `canBuild(content)`, `applyTidy(content, result)`, `clearWording(content)`, `hasWording(content)`, `photoPath(reportId, photoId)`, `newId(prefix)`. Test stand-in: `backend.reports` (list of rows), `backend.files` (`{path: bytes}`), `backend.fn` (callable or dict per action), `backend.calls` (every request the app made to the table, bucket and function).

- [ ] **Step 1:** Extend `Backend` for `site_reports` (select with filters, insert, update, delete), storage (upload, sign, signed download, remove) and the `reports` function.
- [ ] **Step 2:** Tests: the two new screens in `SCREENS`; `test_reports_is_in_every_menu` (sidebar, top bar, phone tab bar); `test_back_from_a_report_goes_to_the_list`; `test_empty_list_invites_a_first_report`; `test_list_shows_job_number_date_and_state`; `test_new_report_is_numbered_one_past_the_count_and_opens`. Run `npm test`. Expected: the new tests fail (no Reports link, unknown route shows the dashboard).
- [ ] **Step 3:** Implement the menu entries, routes, `Reports` and a `ReportEdit` that loads the row. Run `npm test`. Expected: all pass.

### Task 6: The form

- [ ] **Step 1:** Tests in `test_reports.py`: `test_job_fields_save_by_themselves`; `test_add_photos_makes_one_note_for_the_group`; `test_large_photo_is_shrunk_before_upload` (5000x3000 PNG in, JPEG no larger than 2000 px out); `test_typing_during_upload_is_kept`; `test_note_materials_rfi_and_callout_are_saved`; `test_removing_a_photo_deletes_its_file`; `test_note_without_photos`; `test_cover_can_be_moved_to_another_photo`; `test_photo_cap_is_40`; `test_business_switch_is_off_by_default`; `test_delete_report_removes_files_and_row`; `test_form_fits_a_phone_screen` (375 px wide: no sideways scroll). Run. Expected: fail.
- [ ] **Step 2:** Implement. Autosave 1.2 s after the last change, and at once when the page is hidden. Run `npm test`. Expected: pass.

### Task 7: Tidy my notes

- [ ] **Step 1:** Tests: `test_tidy_sends_words_only` (the request holds notes, no photo ids or links); `test_tidy_fills_wording_and_keeps_the_note`; `test_tidy_turns_on_callout_and_fills_empty_materials_only`; `test_put_my_words_back_clears_wording`; `test_tidy_failure_changes_nothing_and_says_why`. Run. Expected: fail.
- [ ] **Step 2:** Implement. Run `npm test`. Expected: pass.

### Task 8: Make report, downloads, share

- [ ] **Step 1:** Tests: `test_make_report_needs_a_job_name_and_a_photo`; `test_make_report_saves_first`; `test_building_then_ready_shows_downloads` (PDF, ZIP and each photo link carry the file names from `output`); `test_build_error_shows_the_reason_and_a_retry`; `test_stuck_build_offers_a_retry_after_five_minutes`; `test_changed_since_the_pdf_was_made`; `test_share_hands_over_the_pdf_and_photos` (share stubbed); `test_no_share_buttons_where_sharing_is_missing`. Run. Expected: fail.
- [ ] **Step 2:** Implement. Poll every 4 s while queued or building. Run `npm test`. Expected: pass.

### Task 9: Wrap up

- [ ] `package.json` `test` runs the three suites. Add a Reports section to `docs/system-overview.md`.
- [ ] Run everything: `npm test`. Build the sample PDF from a content file saved by the form's test and look at it. Look at the list, the form and the downloads at 375 px and 1280 px.
- [ ] Whole-branch review against the spec and this plan's Review Focus.
