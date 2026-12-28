// Financials (#/financials?view=weekly|monthly|quarterly|ytd): the business's numbers in one table,
// worked out from jobs, invoices, payments, project dashboards and payroll. Math is in financials_calc.js.
import React, { useEffect, useMemo, useState } from 'react';
import { sb } from './lib.js';
import { Page, q } from './owner.jsx';
import { withCommercial } from './commercial_calc.js';
import { bigProjects } from './division.js';
import { VIEWS, ROWS, buildTable, fmtCell, change, toCsv } from './financials_calc.js';

const viewFromHash = () => {
  const v = new URLSearchParams(window.location.hash.split('?')[1] || '').get('view');
  return VIEWS.some(([k]) => k === v) ? v : 'monthly';
};

// Company-wide lines that can't be split by project, left off the Commercial side's table.
const COMPANY_ONLY = new Set(['wages', 'er_taxes', 'payroll', 'Payroll', 'new_requests', 'est_sent', 'est_signed', 'close_rate']);

function useFinancialData(commercial) {
  const [d, setD] = useState({ loading: true });
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const safe = (t) => sb.from(t).select('*').limit(5000).then(({ data, error }) => (error ? [] : data || []));
        const [requests, runs, hr, assets, big, apps, contracts] = await Promise.all([
          q(sb.from('requests').select(`id, number, status, created_at, contract_amount,
            estimates(id, number, status, sent_at, signed_at, created_at, tax_rate_pct, estimate_items(qty, unit_price, taxable)),
            invoices(id, status, kind, sent_at, created_at, due_date, tax_rate_pct, invoice_items(qty, unit_price, taxable), payments(amount, paid_at)),
            jobs(id, status, sub_id, sub_amount, scheduled_start, completed_at, created_at),
            activity(event, detail, created_at),
            project_crew(id, sub_id, hourly_cost, agreed_amount, created_at),
            change_orders(amount, status, decided_at, created_at),
            daily_reports(report_date, hours),
            project_receipts(amount, category, purchased_on, created_at)`)
            .eq('activity.event', 'Project added by office').limit(5000)),
          // Pay runs are private to HR admins; anyone else simply gets none back.
          sb.from('pay_runs').select('id, pay_date, status, pay_stubs(gross, employer_ss, employer_medicare, futa, suta)').neq('status', 'draft').limit(2000)
            .then(({ data, error }) => (error ? [] : data || [])),
          sb.rpc('is_hr_admin').then(({ data, error }) => !error && !!data),
          // Equipment and vehicles (Assets tab). If that setup hasn't been run, the lines are left out.
          Promise.all([
            sb.from('assets').select('id, purchased_on, purchase_cost, salvage_value, useful_life_years, sold_on, sold_amount').limit(5000),
            sb.from('asset_service').select('done_on, cost').limit(10000),
            sb.from('mileage_logs').select('trip_date, amount, status').eq('status', 'approved').limit(20000),
          ]).then(([a, s, m]) => (a.error ? null : { assets: a.data || [], service: s.data || [], mileage: m.data || [] })),
          bigProjects(), safe('pay_apps'), safe('sub_contracts'),
        ]);
        // Pay applications and sub contracts count like invoices and agreed sub amounts. The handyman side's page stays the whole company.
        const mine = (list, id) => list.filter((x) => x.request_id === id);
        const all = (requests || []).map((r) => (big[r.id] ? withCommercial(r, { pay_apps: mine(apps, r.id), sub_contracts: mine(contracts, r.id) }) : r));
        if (alive) setD(commercial ? { requests: all.filter((r) => big[r.id]), runs: [], hr: true, assets: null } : { requests: all, runs, hr, assets });
      } catch (e) { if (alive) setD({ error: e.message }); }
    })();
    return () => { alive = false; };
  }, []);
  return d;
}

export function Financials({ commercial = false }) {
  const [view, setView] = useState(viewFromHash);
  const [open, setOpen] = useState('');
  const d = useFinancialData(commercial);
  useEffect(() => { // keep the tab in the address so Back and a refresh land on the same tab
    const want = `#/${commercial ? 'commercial/' : ''}financials?view=${view}`;
    if (window.location.hash !== want) window.history.replaceState(null, '', want);
  }, [view]);
  const table = useMemo(() => (d.requests ? buildTable(view, d.requests, d.runs, new Date(), d.assets) : null), [d, view]);

  const download = () => {
    const blob = new Blob([toCsv(view, table, !!d.assets, commercial ? COMPANY_ONLY : null)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rwt-${commercial ? 'commercial-' : ''}financials-${view}-${new Date().toLocaleDateString('en-CA')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const now = table?.cols[0];
  const tileLabel = { weekly: 'this week', monthly: 'this month', quarterly: 'this quarter', ytd: 'this year' }[view];
  const short = (n) => fmtCell({ kind: '$' }, n).replace('.00', '');
  const rows = table ? ROWS.filter((r) => !(commercial && COMPANY_ONLY.has(r.k || r.section)) && !(r.assets && !d.assets)).filter((r) => !r.hideZero || [...table.cols, ...(table.total ? [table.total] : [])].some((c) => c.v[r.k])) : [];
  const ncol = table ? table.cols.length + 2 : 0;

  return (
    <Page>
      <div className="spread">
        <h1 style={{ margin: 0 }}>{commercial ? 'Commercial financials' : 'Financials'}</h1>
        {table && <div className="btns noprint" style={{ margin: 0 }}>
          <button className="btn sm alt" onClick={download}>Download CSV</button>
          <button className="btn sm alt" onClick={() => window.print()}>Print</button>
        </div>}
      </div>
      <div className="tabs noprint" role="tablist" aria-label="Time period">
        {VIEWS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={view === k} className={'btn sm' + (view === k ? '' : ' alt')} onClick={() => setView(k)}>{label}</button>
        ))}
      </div>

      {d.loading && <p>Loading…</p>}
      {d.error && <div className="err">{d.error}</div>}
      {table && (<>
        <div className="tiles fintiles">
          <div className="tile"><span className="tnum">{short(now.v.revenue)}</span><span className="tcap">Revenue {tileLabel}</span></div>
          <div className="tile"><span className="tnum">{short(now.v.collected)}</span><span className="tcap">Collected {tileLabel}</span></div>
          <div className="tile dark"><span className="tnum">{short(now.v.gross)}</span><span className="tcap">Gross profit{now.v.margin != null ? ` · ${Math.round(now.v.margin * 100)}%` : ''}</span></div>
          <div className="tile"><span className="tnum">{short(now.v.ar)}</span><span className="tcap">Owed to you now</span></div>
        </div>

        <div className="card finwrap">
          <table className="items fintable">
            <thead>
              <tr>
                <th className="fl">{VIEWS.find(([k]) => k === view)[1]}</th>
                {table.cols.map((c, i) => <th key={c.key} className={'num' + (i === 0 ? ' cur' : '')}>{c.label}{c.sub ? <div className="small muted">{c.sub}</div> : null}</th>)}
                {table.total && <th className="num tot">Total<div className="small muted">{table.cols.length} {view === 'weekly' ? 'weeks' : view === 'monthly' ? 'months' : 'quarters'}</div></th>}
                {view === 'ytd' && <th className="num tot">Change</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                if (r.section) return <tr key={r.section} className="finsec"><th colSpan={ncol} scope="colgroup">{r.section}</th></tr>;
                const vals = table.cols.map((c) => c.v[r.k]);
                const tot = table.total ? (r.point || r.noTotal ? null : table.total.v[r.k]) : null;
                const neg = (v) => (r.kind === '$' && v < 0 ? ' neg' : !v && r.kind !== '%' ? ' zero' : '');
                return (
                  <React.Fragment key={r.k}>
                    <tr className={(r.strong ? 'strong' : '') + (r.dark ? ' darkrow' : '')} data-row={r.k}>
                      <th scope="row" className="fl">
                        {r.note ? <button className="linkish" aria-expanded={open === r.k} onClick={() => setOpen(open === r.k ? '' : r.k)}>{r.label} <span className="muted" aria-hidden="true">ⓘ</span></button> : r.label}
                      </th>
                      {vals.map((v, i) => <td key={i} className={'num' + (i === 0 ? ' cur' : '') + neg(v)}>{fmtCell(r, v)}</td>)}
                      {table.total && <td className={'num tot' + neg(tot)}>{r.point || r.noTotal ? '' : fmtCell(r, tot)}</td>}
                      {view === 'ytd' && <td className="num tot">{change(r, vals[0], vals[1])}</td>}
                    </tr>
                    {open === r.k && <tr className="finnote"><td colSpan={ncol} className="small muted">{r.note}</td></tr>}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          Each amount counts in the period of its own date: invoices on the day they were sent, payments on the day they were paid, costs on the receipt or daily report date, payroll on the pay date.
          Tap a line with ⓘ to see how it is worked out. Labor and gross profit are only as good as the cost per hour set for each crew member on the project dashboards.
          {commercial && ' This page is commercial projects only. Payroll and equipment are company-wide, so they are on the handyman side\'s Financials, which covers the whole business.'}
          {!d.hr && ' Payroll lines show for HR admins only.'} These are management numbers from the app, not your accountant's books.
        </p>
      </>)}
    </Page>
  );
}
