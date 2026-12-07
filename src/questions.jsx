// Quick questions by type of work. The answers go to the sub so they can price
// without guessing. Matching is by keyword so it works with any job-type label.
export const QUESTION_SETS = [
  { group: 'Plumbing', match: /plumb|faucet|toilet|sink|leak|drain|disposal|water heater/i, qs: [
    { q: 'Is water leaking right now?', o: ['Yes, actively', 'Slow drip', 'No'] },
    { q: 'Does the shutoff valve for it work?', o: ['Yes', 'No', 'Not sure'] },
    { q: 'Which fixture is it?', t: 'e.g. kitchen faucet, upstairs toilet' },
  ] },
  { group: 'Electrical', match: /electric|light|fan|outlet|switch/i, qs: [
    { q: 'What are we working on?', o: ['Light fixture', 'Ceiling fan', 'Outlet or switch', 'Other'] },
    { q: 'Is there a fixture or box there already?', o: ['Yes, replacing one', 'No, new spot', 'Not sure'] },
    { q: 'Ceiling height where the work is?', o: ['8 ft', '9–10 ft', 'Vaulted / 12 ft+', 'Not a ceiling job'] },
  ] },
  { group: 'Drywall', match: /drywall|sheetrock|hole|crack/i, qs: [
    { q: 'How big is the damage?', o: ['Nail holes / dings', 'Fist-sized or smaller', 'Bigger than a fist', 'Cracks'] },
    { q: 'Was water involved?', o: ['Yes', 'No', 'Not sure'] },
    { q: 'Paint after the repair?', o: ['Yes, I have the paint', 'Yes, need it color-matched', 'No painting needed'] },
  ] },
  { group: 'Painting', match: /paint|stain/i, qs: [
    { q: 'How many rooms or areas?', t: 'e.g. 2 bedrooms and a hallway' },
    { q: 'What gets painted?', o: ['Walls', 'Ceilings', 'Trim and doors', 'A mix'] },
    { q: 'Do you have the paint?', o: ['Yes', 'No, please pick it up', 'Not sure yet'] },
  ] },
  { group: 'Carpentry', match: /carpent|trim|shelf|shelv|cabinet|wood/i, qs: [
    { q: 'Inside or outside?', o: ['Inside', 'Outside', 'Both'] },
    { q: 'Any soft or rotted wood?', o: ['Yes', 'No', 'Not sure'] },
    { q: 'Rough size of the job?', t: 'e.g. 12 ft of baseboard, one shelf' },
  ] },
  { group: 'Doors / windows', match: /door|window/i, qs: [
    { q: "What's the problem?", o: ['Sticks or rubs', "Won't latch or lock", 'Drafty', 'Broken glass or screen', 'Replace it'] },
    { q: 'Interior or exterior?', o: ['Interior', 'Exterior'] },
  ] },
  { group: 'Outdoor', match: /deck|fence|outdoor|porch|stair|rail|pressure/i, qs: [
    { q: 'What is it?', o: ['Deck', 'Fence', 'Stairs or railing', 'Other'] },
    { q: 'Any loose or soft boards?', o: ['Yes', 'No', 'Not sure'] },
    { q: 'Rough size?', t: 'e.g. 12x16 deck, 40 ft of fence' },
  ] },
  { group: 'General', match: /general|to-do|other|tenant|assembl|mount|repair/i, qs: [
    { q: 'How many items on the list?', o: ['1', '2–3', '4 or more'] },
    { q: 'Is anything unsafe or urgent?', o: ['Yes', 'No'] },
  ] },
];

// Sets that apply to the chosen job types (falls back to the General set).
export function questionsFor(workTypes = [], description = '') {
  const hay = `${(workTypes || []).join(' ')}`;
  let sets = QUESTION_SETS.filter((s) => s.match.test(hay));
  if (!sets.length && description) sets = QUESTION_SETS.filter((s) => s.group !== 'General' && s.match.test(description)).slice(0, 1);
  if (!sets.length) sets = QUESTION_SETS.filter((s) => s.group === 'General');
  return sets.slice(0, 3);
}
export const answerKey = (group, q) => `${group}: ${q}`;

// One question set, rendered as tap-to-answer chips or a short text box.
export function QuestionBlock({ sets, answers, onChange }) {
  const set = (k, v) => onChange({ ...answers, [k]: v });
  return sets.map((s) => (
    <div key={s.group} style={{ marginTop: 10 }}>
      {sets.length > 1 && <div className="small" style={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.5px' }}>{s.group}</div>}
      {s.qs.map((x) => {
        const k = answerKey(s.group, x.q);
        return (
          <div key={k} style={{ marginBottom: 8 }}>
            <label>{x.q}</label>
            {x.o ? <div className="chips">{x.o.map((o) => <button type="button" key={o} className={'chip' + (answers[k] === o ? ' on' : '')} aria-pressed={answers[k] === o} onClick={() => set(k, answers[k] === o ? '' : o)}>{o}</button>)}</div>
              : <input value={answers[k] || ''} placeholder={x.t} onChange={(e) => set(k, e.target.value)} />}
          </div>);
      })}
    </div>));
}

// Read-only list of answers for the office and the sub.
export function AnswerList({ answers }) {
  const rows = Object.entries(answers || {}).filter(([, v]) => v);
  if (!rows.length) return null;
  return (
    <table className="small" style={{ marginTop: 6 }}><tbody>{rows.map(([k, v]) => <tr key={k}><td className="muted" style={{ width: '55%' }}>{k.replace(/^[^:]+: /, '')}</td><td><strong>{v}</strong></td></tr>)}</tbody></table>
  );
}
