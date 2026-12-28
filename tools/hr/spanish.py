"""Spanish versions of every training, kept in tools/hr/es/*.txt and merged by trainings.py.

File format, one block per training:
  @@ English title
  T: Spanish title
  D: Spanish description
  lesson lines, one for one with the English lesson
  Q:
  question || choice | choice | choice || why      (same question order and same choice order as English)

check() refuses a block whose shape or numbers do not match the English, so a translation cannot drift from
the lesson or point at the wrong answer.
"""
import glob
import os
import re

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'es')
MONTHS = 'January February March April May June July August September October November December'.split()


def load():
    out = {}
    for path in sorted(glob.glob(os.path.join(HERE, '*.txt'))):
        with open(path, encoding='utf-8') as f:
            text = f.read()
        for block in re.split(r'^@@ ', text, flags=re.M)[1:]:
            lines = block.rstrip('\n').split('\n')
            title = lines[0].strip()
            assert title not in out, ('translated twice', title)
            assert lines[1].startswith('T: ') and lines[2].startswith('D: '), title
            cut = lines.index('Q:') if 'Q:' in lines else len(lines)
            qs = []
            for l in lines[cut + 1:]:
                if not l.strip():
                    continue
                parts = [p.strip() for p in l.split(' || ')]
                assert len(parts) == 3, (title, l)
                qs.append((parts[0], [c.strip() for c in parts[1].split(' | ')], parts[2]))
            out[title] = dict(title=lines[1][3:].strip(), description=lines[2][3:].strip(),
                              lesson='\n'.join(x for x in lines[3:cut] if x.strip()), questions=qs)
    return out


def numbers(s):
    return sorted(re.findall(r'\d+(?:[.,]\d+)*', s))


def check(t, es):
    """Problems with one Spanish block (empty list when it matches the English training)."""
    bad = []
    a, b = t['lesson'].split('\n'), es['lesson'].split('\n')
    if len(a) != len(b):
        bad.append(f'lesson has {len(b)} lines, English has {len(a)}')
    for x, y in zip(a, b):
        if x[:2] != y[:2]:
            bad.append(f'line kind differs: {x[:60]} / {y[:60]}')
            break
        if numbers(x) != numbers(y):
            bad.append(f'numbers differ: {x} / {y}')
    if len(t['questions']) != len(es['questions']):
        bad.append(f"{len(es['questions'])} questions, English has {len(t['questions'])}")
    for (qq, ch, _, ex), (q2, c2, e2) in zip(t['questions'], es['questions']):
        if len(ch) != len(c2):
            bad.append(f'choice count differs: {qq}')
        elif any(numbers(m) != numbers(n) for m, n in zip([qq, ex] + list(ch), [q2, e2] + c2)):
            bad.append(f'numbers differ in question: {qq} / {q2}')
        if len(set(c2)) != len(c2):
            bad.append(f'repeated choice: {q2}')
    return bad
