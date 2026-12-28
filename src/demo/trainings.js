// The real safety training catalog, read out of the database step that installs it, so the demo has every lesson and test.
import part1 from '../../supabase/migrations/20261228_training_catalog_v3_1.sql?raw';
import part2 from '../../supabase/migrations/20261228_training_catalog_v3_2.sql?raw';
import { trainingId } from './data_team.js';

// Reads "(1, 'it''s', null::int, true, array['a', 'b'], '[..]'::jsonb), (...)" starting at text[i]. Returns [rows, next position].
function rows(text, i) {
  const space = () => { while (/[\s,]/.test(text[i])) i++; };
  const value = () => {
    let v;
    if (text[i] === "'") {
      let s = ''; i++;
      for (;;) { const e = text.indexOf("'", i); s += text.slice(i, e); i = e + 1; if (text[i] !== "'") break; s += "'"; i++; }
      v = s;
    } else if (text.startsWith('array[', i)) {
      v = []; i += 6;
      for (space(); text[i] !== ']'; space()) v.push(value());
      i++;
    } else {
      const m = /^[\w.-]+/.exec(text.slice(i, i + 40))[0]; i += m.length;
      v = m === 'null' ? null : m === 'true' ? true : m === 'false' ? false : Number(m);
    }
    const cast = /^::(\w+)(\[\])?/.exec(text.slice(i, i + 20));
    if (cast) { i += cast[0].length; if (cast[1] === 'jsonb') v = JSON.parse(v); }
    return v;
  };
  const out = [];
  for (space(); text[i] === '('; space()) {
    const row = []; i++;
    for (space(); text[i] !== ')'; space()) row.push(value());
    i++; out.push(row);
  }
  return [out, i];
}

export function fillTrainings(db) {
  const list = [], questions = [];
  for (const text of [part1, part2]) {
    let i = 0;
    for (;;) {
      const t = text.indexOf('with v(', i);
      if (t < 0) break;
      const cols = text.slice(t + 7, text.indexOf(')', t)).split(', ');
      const [[row], end] = rows(text, text.indexOf('(values (', t) + 8);
      const training = { id: trainingId(row[0]), active: true, pass_pct: 80, topics: null, ...Object.fromEntries(cols.map((c, k) => [c, row[k]])) };
      list.push(training);
      i = end;
      const next = text.indexOf('with v(', i), q = text.indexOf('(values\n', i);
      if (q > 0 && (next < 0 || q < next)) {
        const [qs, stop] = rows(text, q + 7);
        for (const [sort, question, choices, answer, explain, question_es, choices_es, explain_es] of qs) questions.push({ id: `${training.id.slice(0, -4)}${String(1000 + sort)}`, training_id: training.id, sort, question, choices, answer, explain, question_es, choices_es, explain_es });
        i = stop;
      }
    }
  }
  db.tables.safety_trainings = list;
  db.tables.training_questions = questions;
}
