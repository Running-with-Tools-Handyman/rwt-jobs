# Reports tab: design

Date: 2026-12-15. Agreed in chat the same day. Lines marked **My call** were decided without asking
and are easy to change.

## What it is for

The owner writes site reports from a phone: photos from the camera roll and a few rough, usually
dictated, words about each. He wants a tab where he enters that and gets a finished report: a PDF with
a cover, at-a-glance counts, overview, work completed, open items, callouts, a photo log and one page
per photo, plus every photo as its own file and one ZIP of them all. A report built by hand in chat is
the model for the look; this feature reuses that builder so the output is the same.

## Goals

- A Reports tab in the office app: past reports and a New report button.
- One phone-sized form: job name and address, photos, a note for each group of photos, materials
  needed, an RFI question, a callout switch.
- Tidy my notes: the AI turns the rough notes into report wording. His own words are kept and nothing
  prints until he has read it.
- Make report: builds the PDF, then offers the PDF, every photo and one ZIP to download or share.
- No business name anywhere on a report unless he switches it on for that report.

## Not in this version

- Reports are not tied to a customer, property or job in the app. **My call.**
- No sending from the app. He shares the files from his phone, so a report goes out from whichever
  address he picks in the share sheet.
- No reordering notes, no moving a photo between notes, no severity levels on callouts (every callout
  prints as "Watch"), no look-ahead list, no distribution list.

## What would make it a failure even if it works

- The business name, the app's name or the web addresses of either appearing on a report that was not
  switched to show the business: in the PDF text, its document properties or any file name.
- The AI adding a fact he did not give, or his words being lost when notes are tidied.
- A report's text or photos being readable by anyone but the signed-in owner. That includes the build
  logs, which are public because this repository is.
- Typed notes lost because the phone put the browser to sleep.

## How it works for him

1. **Reports** lists past reports, newest first: job name, report number, date, and whether the PDF is
   ready. **New report** opens a blank one, numbered one past the count so far (SR-004).
2. **The form**, top to bottom:
   - Job: name, an optional second line (suite or area), address, report number, date, prepared by, role.
   - Notes. **Add photos** opens the camera roll. The photos picked together become one note card:
     thumbnails, a Note box, Materials needed, RFI question, and a Callout switch. **My call:** one
     note can cover several photos, because that is how the notes were given when the model report
     was written (two photos, one sentence). A note can also have no photo.
   - Each photo is shrunk to 2000 px on the phone before it uploads (**my call**; keeps uploads quick
     on a phone signal and the ZIP small enough to email).
   - The first photo is the cover unless another is marked as the cover.
   - Summary: an Overview box.
   - "Show my business name on this report", off by default.
   - Everything saves by itself a moment after he stops typing, and when the app goes to the
     background.
3. **Tidy my notes** sends only his words (no photos) to the AI and fills four "report wording" boxes on
   each card: Title, Description, Got done, Still open. It also drafts the Overview, suggests Materials
   needed when a note says something is missing, and turns the Callout switch on when a note says
   "callout". His Note box is never changed. **Put my words back** empties the report wording.
4. **What prints where**
   - Photo page: Title (with "2 of 6" when a note has several photos), Description (his Note when the
     Description is empty), Materials needed, RFI.
   - Work completed: each card's Got done lines, under its Title.
   - Open items: each card's Still open text, with links to its photos.
   - Callouts: every card with the switch on.
   - A card with neither Got done nor Still open appears in the photo log only. Nothing is sorted into
     "work completed" or "open" by guesswork when he has not tidied or filled those boxes.
5. **Make report** needs a job name and at least one photo. It shows "Building your report" (about a
   minute or two), then **Open PDF**, **Download ZIP**, each photo with its own download, and on a
   phone **Share PDF** and **Share PDF and photos**, which hand the files to the phone's share sheet.
   If he edits the report afterwards, the page says the PDF is older than the text.
6. **Delete report** removes the report and its files.

## Approaches considered for building the PDF

1. **Run the existing builder on GitHub Actions (chosen).** The app queues the report; a workflow in
   this repository runs the Python builder with headless Chrome and uploads the PDF and ZIP. Same
   output as the model report, free for a public repository, no new service. Costs: a wait of about a
   minute or two, one GitHub token to start the workflow, and care that the public logs say nothing.
2. Print to PDF from the phone's browser. No server work, but page size, fonts and page breaks depend on
   the phone, and iPhone printing does not hold a fixed page size. Not the same report.
3. Draw the PDF inside an edge function with a JavaScript PDF library. Fast, but a full rewrite of the
   layout, and it would drift from the model.

## How it is built

```
phone ──save──▶ site_reports row (content JSON)        photos ──▶ private bucket "reports"
phone ──"build"──▶ edge function "reports" ──▶ marks the row queued, starts the workflow
GitHub Actions: tools/reports/run_queue.py
    asks the function for the next queued report   (proved by GitHub's identity token)
    downloads its photos through short-lived links
    builds report.pdf and photos.zip               (tools/reports/package.py)
    uploads both through short-lived links, reports done
phone polls the row ──▶ ready: shows downloads
```

- **Table `site_reports`**: `content` (the form, as JSON), `status` (draft, queued, building, ready,
  error), `build_id`, `build_requested_at`, `build_error`, `output` (paths, file names, page count),
  timestamps. Row-level security: the owner only, same rule as the other office tables.
- **Bucket `reports`** (private, new): `<report id>/<photo id>.jpg` and
  `<report id>/out/<build id>/report.pdf`, `photos.zip`. One policy: the owner only. **My call:** a
  bucket of its own instead of the existing `docs` bucket, whose rules key every path to a property.
- **Edge function `reports`** (JWT check done in code, because the workflow is not a signed-in user):
  - `tidy` and `build`: signed-in owner only.
  - `builder_next` and `builder_done`: the workflow only. The job sends the identity token GitHub Actions
    gives it (OpenID Connect), and the function checks GitHub's signature and that the token names this
    repository (by its number), the main branch, the `reports.yml` workflow and a run it started.
    There is no shared key to copy, leak or rotate.
  - Logic lives in `core.js` with tests; `index.ts` only wires it to Supabase, GitHub and the AI.
- **Workflow `.github/workflows/reports.yml`**: started by the function; drains the queue. It takes no
  inputs and prints only counts, so a public run shows nothing about any report. On pull requests it
  runs the builder's tests instead, which proves the runner has what the builder needs.
- **Builder `tools/reports/`**: the model report's builder, plus `from_app.py` (form content to report
  data) and `package.py` (photos in, PDF and ZIP out). Fonts are committed with their licence.

## Security

- Every function action checks who is calling before doing anything. Owner actions verify the session
  and `is_admin()`. Builder actions verify GitHub's signed identity token, so a run on another branch, a
  pull request, another workflow or another repository gets nothing.
- Photo paths handed to the builder are rebuilt from the report id and photo ids; anything that does
  not match `<report id>/<letters, digits, - or _>.jpg` is refused.
- Download links given to the workflow last ten minutes. Each upload link works for one file at one path, once, and
  expires by itself (Supabase sets that at two hours).
- All text from the form is escaped before it reaches the page the PDF is printed from, and that
  browser runs with the network turned off.
- The workflow's log lines are fixed strings and counts. Errors are reported back to the row, not
  printed.

## Going live needs these, each with the owner's say-so

1. Apply `supabase/migrations/20261216_site_reports.sql` to the project.
2. Deploy the `reports` edge function (JWT verification off) and set its one secret:
   `GITHUB_DISPATCH_TOKEN`, a fine-grained GitHub token for this repository with Actions read and write.
   GitHub tokens expire. When this one does, or loses its access, Make report says that GitHub did
   not accept the builder's token: make a new token and set the secret again. Nothing else changes.
3. Merge to `main`. That deploys the app and makes the workflow startable.
4. Build one real report from a phone and open the PDF.

## Left open

- Whether reports should later attach to a job or customer.
- Reordering notes and choosing callout severity, if he asks.
