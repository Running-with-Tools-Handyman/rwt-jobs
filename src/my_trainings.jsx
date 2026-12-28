// Safety trainings as the worker sees them, shared by employees (#/ and #/me) and subs (#/subtrain/<token>):
// the list, lessons, tests, questions to the trainer, English/Español, and the printable training record.
// Database side: supabase/migrations/20261228_training_osha.sql.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { sb, fmtDate, todayET } from './lib.js';
import { SignedLine } from './signature.jsx';
import { RequiredVideos, requiredVideos, employeeLog, subLog } from './training_videos.jsx';
import { words, dateIn, OFFICE_PHONE, OFFICE_TEL } from './training_text.js';

const daysUntil = (d) => Math.round((new Date(d + 'T12:00:00') - new Date(todayET() + 'T12:00:00')) / 86400000);

// Training status for one record.
export function trainingState(r) {
  if (!r.completed_on) return r.due_on && daysUntil(r.due_on) < 0 ? 'overdue' : 'assigned';
  if (r.expires_on) { const d = daysUntil(r.expires_on); if (d < 0) return 'expired'; if (d <= 30) return 'due soon'; }
  return 'current';
}
export const STATE_BADGE = { overdue: 'badge urgent', expired: 'badge urgent', 'due soon': 'badge', assigned: 'badge', current: 'badge solid' };

// Lesson text: "## " starts a heading, "- " a bullet point.
export function Lesson({ text }) {
  if (!text) return null;
  const blocks = []; let list = null;
  for (const line of String(text).split('\n')) {
    if (/^\s*##\s+/.test(line)) { list = null; blocks.push({ h: line.replace(/^\s*##\s+/, '') }); }
    else if (/^\s*-\s+/.test(line)) { if (!list) { list = []; blocks.push(list); } list.push(line.replace(/^\s*-\s+/, '')); }
    else { list = null; if (line.trim()) blocks.push(line); }
  }
  return <div className="lesson">{blocks.map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((li, j) => <li key={j}>{li}</li>)}</ul> : b.h ? <h4 key={i}>{b.h}</h4> : <p key={i}>{b}</p>))}</div>;
}
export function Links({ links, readingOnly = false, lang = 'en' }) {
  const w = words(lang);
  const list = (Array.isArray(links) ? links : []).filter((l) => !readingOnly || l.kind !== 'video' || !requiredVideos([l]).length);
  if (!list.length) return null;
  const vids = list.filter((l) => l.kind === 'video'); const rd = list.filter((l) => l.kind !== 'video');
  const Item = ({ l }) => <li><a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a>{!readingOnly && l.es && <span className="muted"> · <a href={l.es.url} target="_blank" rel="noopener noreferrer">en español</a></span>}</li>;
  return (<div className="small">
    {vids.length > 0 && <><strong>{w.osha}</strong><ul className="linklist">{vids.map((l, i) => <Item key={i} l={l} />)}</ul></>}
    {rd.length > 0 && <><strong>{w.reading}</strong><ul className="linklist">{rd.map((l, i) => <Item key={i} l={l} />)}</ul></>}
  </div>);
}

// How the page talks to the database: employees by their login, subs by their job board link.
export const employeeApi = {
  load: (id) => sb.rpc('my_test', { p_record: id }),
  submit: (id, answers, ack) => sb.rpc('submit_test', { p_record: id, p_answers: answers, p_ack: ack }),
  ask: (id, text) => sb.rpc('ask_training', { p_record: id, p_question: text }),
  setLang: (lang) => sb.rpc('set_my_training_lang', { p_lang: lang }),
  certificate: (id) => sb.rpc('my_training_certificate', { p_record: id }),
  log: employeeLog,
};
export const subApi = (token) => ({
  load: (id) => sb.rpc('sub_test', { p_token: token, p_record: id }),
  submit: (id, answers, ack) => sb.rpc('sub_submit_test', { p_token: token, p_record: id, p_answers: answers, p_ack: ack }),
  ask: (id, text) => sb.rpc('sub_ask_training', { p_token: token, p_record: id, p_question: text }),
  setLang: (lang) => sb.rpc('sub_set_training_lang', { p_token: token, p_lang: lang }),
  certificate: (id) => sb.rpc('sub_training_certificate', { p_token: token, p_record: id }),
  log: (id) => subLog(token, id),
});
export const officeCertificate = (id, sub) => () => sb.rpc('office_training_certificate', { p_record: id, p_sub: sub });

// Taking a test. The questions come without answers; the database grades it.
export function TakeTest({ recordId, onDone, onCancel, api = employeeApi, lang = 'en' }) {
  const w = words(lang);
  const [test, setTest] = useState(null);
  const [ans, setAns] = useState({});
  const [ack, setAck] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.load(recordId).then(({ data, error }) => (error ? setErr(error.message) : setTest(data))); }, [recordId]);
  if (err && !test) return <div className="err">{err}</div>;
  if (!test) return <p>{w.loadingTest}</p>;
  const submit = async (ev) => {
    ev.preventDefault();
    if (Object.keys(ans).length < test.questions.length) return setErr(w.needAll);
    if (!ack) return setErr(w.needAck);
    setBusy(true); setErr('');
    const { data, error } = await api.submit(recordId, ans, true);
    setBusy(false);
    if (error) setErr(error.message); else setResult(data);
  };
  const time = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (result) return (
    <div className="card soft" role="status">
      <h3 style={{ marginTop: 0 }}>{result.passed ? w.passed : w.notPassed}: {result.score}% ({result.correct} {w.of} {result.total})</h3>
      {result.passed && result.hands_on && <p>{w.handsOn}</p>}
      {!result.passed && <p>{w.retry(result.pass_pct, result.retry_at && time(result.retry_at))}</p>}
      {result.missed?.length > 0 && <><strong>{result.passed ? w.review : w.missed}</strong><ol className="small">{result.missed.map((m, i) => <li key={i}>{m.question}{m.right && <div><strong>{w.answer}</strong> {m.right}</div>}{m.explain && <div className="muted">{m.explain}</div>}</li>)}</ol></>}
      <div className="btns"><button className="btn sm" onClick={onDone}>{w.ok}</button></div>
    </div>);
  return (
    <form className="card soft" onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>{w.test}: {test.title}</h3>
      <p className="small muted" style={{ marginTop: 0 }}>{w.rules(test.questions.length, test.pass_pct)}</p>
      {test.questions.map((x, n) => (
        <fieldset key={x.id} style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
          <legend style={{ fontWeight: 700, marginBottom: 6 }}>{n + 1}. {x.question}</legend>
          {x.choices.map((c, k) => {
            // choices come shuffled as { i: real position, t: text }; older servers send plain text
            const i = typeof c === 'object' && c ? c.i : k, label = typeof c === 'object' && c ? c.t : c;
            return (
            <label key={i} className="check" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 0' }}>
              <input type="radio" name={'q' + x.id} checked={ans[x.id] === i} onChange={() => setAns({ ...ans, [x.id]: i })} />{label}</label>); })}
        </fieldset>))}
      <label className="check testack"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{w.ack}</label>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn" disabled={busy}>{busy ? w.grading : w.submit}</button><button type="button" className="btn alt" onClick={onCancel}>{w.cancel}</button></div>
    </form>
  );
}

// Questions to a trainer. OSHA: online training needs a qualified trainer workers can reach.
function AskBox({ record, api, lang, onAsks }) {
  const w = words(lang);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (ev) => {
    ev.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setErr('');
    const { data, error } = await api.ask(record.record_id, text.trim());
    setBusy(false);
    if (error) setErr(error.message); else { setText(''); onAsks(data); }
  };
  return (
    <form className="askbox" onSubmit={send}>
      <strong>{w.askTitle}</strong>
      <p className="small muted" style={{ margin: '2px 0 6px' }}>{w.askNote} <a href={OFFICE_TEL} style={{ whiteSpace: 'nowrap' }}>{OFFICE_PHONE}</a>.</p>
      {(record.asks || []).map((a, i) => (
        <div key={i} className="small ask"><div><span className="muted">{w.asked}:</span> {a.question}</div>
          {a.answer ? <div><strong>{w.answered(a.answered_by)}:</strong> {a.answer}</div> : <div className="muted">{w.noAnswer}</div>}</div>))}
      <textarea aria-label={w.askLabel} placeholder={w.askLabel} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      {err && <div className="err">{err}</div>}
      {text.trim() && <div className="btns" style={{ marginTop: 6 }}><button className="btn sm" disabled={busy}>{w.askSend}</button></div>}
    </form>);
}

export function LangSwitch({ lang, onChange }) {
  return (<div className="langswitch" role="group" aria-label="Language / Idioma">
    {[['en', 'English'], ['es', 'Español']].map(([k, l]) => <button key={k} type="button" lang={k} className={'btn sm' + (lang === k ? '' : ' alt')} aria-pressed={lang === k} onClick={() => onChange(k)}>{l}</button>)}
  </div>);
}

// The worker's own list. heading: the h2 inside the card (employees) or nothing (subs have a page title).
export function TrainingList({ id, trainings, lang: savedLang, api, reload, heading = false, onLang }) {
  const [lang, setLang] = useState(savedLang === 'es' ? 'es' : 'en');
  const [openT, setOpenT] = useState(null);
  const [testing, setTesting] = useState(null);
  const [left, setLeft] = useState({});
  const [asks, setAsks] = useState({});
  const [cert, setCert] = useState(null);
  const [err, setErr] = useState('');
  const w = words(lang);
  const videosLeft = (t) => left[t.record_id + lang] ?? requiredVideos(t.links, t.videos, lang).filter((v) => !v.done).length;
  const pickLang = async (k) => {
    if (k === lang) return;
    setErr(''); setTesting(null);
    const { error } = await api.setLang(k);   // saved first: the database picks the test's language from it
    if (error) return setErr(error.message);
    setLang(k); onLang?.(k); reload();
  };
  const due = trainings.filter((t) => trainingState(t) !== 'current');
  return (
    <div className="card" id={id} lang={lang}>
      <div className="spread">{heading ? <h2 style={{ margin: 0 }}>{w.mine}</h2> : <span />}{trainings.length > 0 && <LangSwitch lang={lang} onChange={pickLang} />}</div>
      {err && <div className="err">{err}</div>}
      {!trainings.length ? <p className="small muted" style={{ margin: 0 }}>{w.none}</p> : (<>
        {due.length > 0 && <p className="small"><strong>{w.todo(due.length)}</strong> {w.how}</p>}
        {trainings.map((t0) => {
          const t = { ...t0, asks: asks[t0.record_id] || t0.asks };
          const st = trainingState(t); const isOpen = openT === t.record_id; const n = videosLeft(t);
          const spanish = lang === 'es' && t.lesson_es;
          return (
          <div key={t.record_id} className="trow">
            <div className="spread">
              <button type="button" className="link" style={{ fontWeight: 700, textAlign: 'left' }} aria-expanded={isOpen} onClick={() => { setOpenT(isOpen ? null : t.record_id); setTesting(null); }}>{(lang === 'es' && t.title_es) || t.title}</button>
              <span className={STATE_BADGE[st]}>{w.state[st]}</span></div>
            <div className="small muted">
              {t.completed_on ? w.done(dateIn(lang, t.completed_on)) + (t.expires_on ? w.nextDue(dateIn(lang, t.expires_on)) : '') : (t.due_on ? w.due(dateIn(lang, t.due_on)) : '')}
              {t.best_score != null ? w.best(t.best_score) : ''}
              {t.test_passed_on && t.hands_on && !t.completed_on ? w.waiting : ''}</div>
            {t.completed_on && <button type="button" className="link small" onClick={() => setCert(t.record_id)}>{w.record}</button>}
            {isOpen && (<div style={{ marginTop: 10 }}>
              {t.osha_ref && <div className="small muted">{t.osha_ref}</div>}
              {lang === 'es' && !t.lesson_es && <div className="card soft small">{w.noSpanish} <a href={OFFICE_TEL}>{OFFICE_PHONE}</a></div>}
              <div lang={spanish ? 'es' : 'en'}><Lesson text={spanish ? t.lesson_es : t.lesson} /></div>
              <RequiredVideos key={lang} lang={lang} recordId={t.record_id} links={t.links} progress={t.videos} log={api.log(t.record_id)} onChange={(v) => setLeft((m) => ({ ...m, [t.record_id + lang]: v.filter((x) => !x.done).length }))} />
              <Links links={t.links} readingOnly lang={lang} />
              <AskBox record={t} api={api} lang={lang} onAsks={(list) => setAsks((m) => ({ ...m, [t.record_id]: list }))} />
              {testing === t.record_id
                ? <TakeTest recordId={t.record_id} api={api} lang={lang} onCancel={() => setTesting(null)} onDone={() => { setTesting(null); reload(); }} />
                : Number(t.questions) > 0
                  ? (n > 0
                    ? <div className="btns"><button className="btn sm" disabled title={w.firstVideos}>{w.take}</button><span className="small muted" style={{ alignSelf: 'center' }}>{w.locked(n)}</span></div>
                    : <div className="btns"><button className="btn sm" onClick={() => setTesting(t.record_id)}>{t.test_passed_on ? w.retake : w.take}</button></div>)
                  : <p className="small muted">{w.noTest}</p>}
            </div>)}
          </div>); })}
      </>)}
      {cert && <TrainingCertificate load={() => api.certificate(cert)} onClose={() => setCert(null)} />}
    </div>);
}

// The record to show on a jobsite or print. Bilingual labels: inspectors read English, workers may read Spanish.
export function TrainingCertificate({ load, onClose }) {
  const [c, setC] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    load().then(({ data, error }) => (error || !data ? setErr(error?.message || 'This training is not finished yet.') : setC(data)));
    document.body.classList.add('certopen');
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { document.body.classList.remove('certopen'); window.removeEventListener('keydown', esc); };
  }, []);
  const Row = ({ k, k2, v }) => (v ? <tr><th>{k}{k2 && <span className="muted"> / {k2}</span>}</th><td>{v}</td></tr> : null);
  const lines = c && Array.isArray(c.practical_done) ? c.practical_done : [];
  return createPortal(
    <div className="certwrap" role="dialog" aria-modal="true" aria-label="Training record">
      <div className="certbar noprint"><button type="button" className="btn sm" disabled={!c} onClick={() => window.print()}>Print / Imprimir</button><button type="button" className="btn sm alt" onClick={onClose}>Close / Cerrar</button></div>
      {err ? <div className="err">{err}</div> : !c ? <p>Loading…</p> : (
        <article className="cert">
          <div className="small">Running With Tools Handyman · {OFFICE_PHONE}</div>
          <h1>Safety training record</h1>
          <h2>{c.name}{c.company ? `, ${c.company}` : ''}</h2>
          <p><strong>{c.title}</strong>{c.title_es ? <><br /><span className="muted">{c.title_es}</span></> : null}</p>
          <table className="pf"><tbody>
            <Row k="OSHA rule" k2="Regla" v={c.osha_ref} />
            <Row k="Completed" k2="Terminada" v={fmtDate(c.completed_on)} />
            <Row k="Repeat by" k2="Repetir antes de" v={c.expires_on && fmtDate(c.expires_on)} />
            <Row k="Written test" k2="Examen" v={c.score != null && `${c.score}% on ${fmtDate(c.test_on)} (pass is ${c.pass_pct}%), taken in ${c.lang === 'es' ? 'Spanish / español' : 'English / inglés'}`} />
            <Row k="Worker confirmed" k2="Confirmado" v={c.acknowledged && 'Understood the lesson and could ask questions'} />
            <Row k="Trainer" k2="Capacitador" v={[...new Set([c.trainer, c.signoff_name].filter(Boolean))].join(', ')} />
          </tbody></table>
          {lines.length > 0 && <><h3>Shown to the trainer, hands-on</h3><ul>{lines.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {c.signoff_png && <><h3>Trainer's signature</h3><SignedLine png={c.signoff_png} name={c.signoff_name} date={c.completed_on} /></>}
          <p className="small muted">{c.sub ? "This shows a training taken through Running With Tools. The worker's own employer is still responsible for their OSHA training." : 'Kept on file by Running With Tools Handyman.'} This is a company training record, not a card issued by OSHA.</p>
        </article>)}
    </div>, document.body);
}

// The hands-on checklist at sign-off: every line has to be checked. value: array of booleans.
export function PracticalChecklist({ lines, value, onChange }) {
  if (!lines?.length) return null;
  return (<fieldset className="practical"><legend>What you watched them do</legend>
    {lines.map((x, i) => <label key={i} className="check"><input type="checkbox" checked={!!value[i]} onChange={(e) => onChange(lines.map((_, j) => (j === i ? e.target.checked : !!value[j])))} />{x}</label>)}
  </fieldset>);
}
