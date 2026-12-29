# Running With Tools: Jobs

Web app for Running With Tools Handyman: quote requests, sub pricing, customer estimates with e-signature, scheduling, work orders, invoices and payments.

## Pages
| Address | Who | What |
| --- | --- | --- |
| `#/` | Owner (login) | Job list, every job's full lifecycle |
| `#/quote` | Public | Customer quote request form |
| `#/s/<token>` | Sub (private link) | See job, submit price |
| `#/e/<token>` | Customer (private link) | View estimate + agreement, sign, suggest times |
| `#/w/<token>` | Sub (private link) | Work order, mark job complete |
| `#/i/<token>` | Customer (private link) | Invoice, pay by card |

## How it's built
- **Front end:** React + Vite, hosted free on GitHub Pages (deployed automatically on every push to `main`).
- **Database, login, backend:** Supabase project **RWT Jobs** (`egjkkbgirefvpqealihs`).
  - All tables use row-level security: only emails listed in `admin_emails` can read or change data.
  - Subs and customers never log in. They reach only their own job through the `portal` edge function using a long random token.
- **Payments:** Stripe Checkout (card details never touch this app).
- **Email alerts to the owner:** Resend (optional).

## Phones, tablets and computers
One app for iPhone, iPad, Android, Windows and Mac. What differs between them is in `src/platform.jsx` (installing, opening files, taking photos, no-signal note) and the last section of `src/styles.css`. `public/sw.js` lets the installed app open without a signal; it keeps only the app's own files, never job or customer data.

## Secrets (set in Supabase → Edge Functions → Secrets, never in this repo)
- `STRIPE_SECRET_KEY` turns on "Pay by card"
- `STRIPE_WEBHOOK_SECRET` confirms payments automatically
- `RESEND_API_KEY` (and optional `RESEND_FROM`) emails you when requests, prices and signatures come in

## Develop
```
npm install
npm run dev
```


## Demo copy

`/demo/` is the same app filled with made-up people, jobs, crews and money, for showing to anyone. `npm run build` makes both; `npm run dev:demo` runs the demo while you work on it.

It never talks to the real database: `vite build --mode demo` swaps `src/demo/off.js` for `src/demo/on.js`, which answers every request from a pretend database in the browser. Dates are counted from today, so it always looks current. Changes last in that browser until the day ends or someone taps Start over. When a new table or database function is added to the app, add sample rows in `src/demo/data_*.js` and the function in `src/demo/rpc.js`.

## Checks
```
npm test
```
Builds the app, then opens every screen in Chrome against a pretend backend and a pretend website, so nothing real is read or changed. Covers the Back button and Website link on every screen (`src/nav.jsx`), and where people land after signing in. Needs Python with `pytest` and `playwright`, plus Google Chrome. The checks live in `tools/tests/`.
