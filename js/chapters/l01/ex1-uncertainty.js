/* Exercise 1: Uncertainty Narrower & Information Meter (c1s1v1 & c1s1v2) */
import { el, btn, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { createFormulaBox, createStatCards, createToggleBar, createChallengeGroup } from '../../components/ui.js';

const SUITS = [
  { key: 'S', sym: '\u2660', red: false },
  { key: 'H', sym: '\u2665', red: true },
  { key: 'D', sym: '\u2666', red: true },
  { key: 'C', sym: '\u2663', red: false }
];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const CARDS = SUITS.flatMap((s) =>
  RANKS.map((r) => ({
    id: r + s.key,
    label: r + s.sym,
    red: s.red,
    suit: s.key,
    face: r === 'J' || r === 'Q' || r === 'K',
    isAceSpades: r === 'A' && s.key === 'S',
    isSuicideKing: r === 'K' && s.key === 'H'
  }))
);

const DICE = Array.from({ length: 6 }, (_, ri) =>
  Array.from({ length: 6 }, (_, gi) => ({ id: `${ri + 1},${gi + 1}`, r: ri + 1, g: gi + 1 }))
).flat();

const CARD_CLUES = [
  { id: 'red', label: 'Red suit', fn: (c) => c.red },
  { id: 'heart', label: 'Suit is Heart', fn: (c) => c.suit === 'H' },
  { id: 'face', label: 'Face card (J/Q/K)', fn: (c) => c.face },
  { id: 'not_as', label: 'Not Ace of Spades', fn: (c) => !c.isAceSpades },
  { id: 'kh', label: 'Suicide King (K\u2665)', fn: (c) => c.isSuicideKing }
];

const DICE_CLUES = [
  { id: 'r_even', label: 'Red die is even', fn: (d) => d.r % 2 === 0 },
  { id: 'sum7', label: 'Sum is 7', fn: (d) => d.r + d.g === 7 },
  { id: 'g6', label: 'Green die is 6', fn: (d) => d.g === 6 },
  { id: 'exact', label: 'Exact roll: Red=4, Green=3', fn: (d) => d.r === 4 && d.g === 3 },
  { id: 'exact_g6', label: 'Exact roll: Red=2, Green=6', fn: (d) => d.r === 2 && d.g === 6 }
];

const CLUE_SCENARIOS = [
  { prompt: 'A card drawn from a 52-card deck is a Diamond (13 cards).', N: 52, M: 13 },
  { prompt: 'A card drawn from a 52-card deck is an Ace (4 cards).', N: 52, M: 4 },
  { prompt: 'A card drawn from a 52-card deck is a black face card (6 cards).', N: 52, M: 6 },
  { prompt: 'Rolling two 6-sided dice (36 outcomes), the sum is 7 (6 outcomes).', N: 36, M: 6 },
  { prompt: 'Rolling two 6-sided dice (36 outcomes), both dice show the same number (6 outcomes).', N: 36, M: 6 },
  { prompt: 'From a 64-card custom deck, you learn the card is NOT the Joker (63 cards remain).', N: 64, M: 63 }
];

const BATCH_SCENARIOS = [
  { desc: 'rolling two 6-sided dice (36 equally likely outcomes)', N: 36, k: 10 },
  { desc: 'picking a decimal digit (10 equally likely outcomes)', N: 10, k: 100 },
  { desc: 'rolling a fair 6-sided die (6 equally likely outcomes)', N: 6, k: 20 },
  { desc: 'choosing an uppercase English letter (26 equally likely outcomes)', N: 26, k: 12 }
];

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let mode = 'cards';
  let applied = [];
  let activeSet = new Set(CARDS.map((c) => c.id));

  const modeBar = createToggleBar(
    [
      { value: 'cards', label: '52-Card Deck' },
      { value: 'dice', label: 'Two-Dice Roll (36 outcomes)' }
    ],
    {
      initialValue: 'cards',
      size: '',
      trailing: [btn('Reset Clues', () => resetWorkbench(), { variant: 'ghost', size: '' })],
      onSelect: (m) => resetWorkbench(m)
    }
  );

  const clueBar = el('div', { className: 'toolbar' });
  const gridWrap = el('div', { className: 'panel' });
  const stats = createStatCards();
  const formulaBox = createFormulaBox();
  const barWrap = el('div', { className: 'stacked-bar' });
  const meterWrap = el('div', { className: 'panel' }, [stats.el, formulaBox.el, barWrap]);

  function resetWorkbench(newMode) {
    if (newMode) mode = newMode;
    applied = [];
    activeSet = new Set((mode === 'cards' ? CARDS : DICE).map((x) => x.id));
    renderWorkbench();
  }

  function applyClue(clue) {
    const items = mode === 'cards' ? CARDS : DICE;
    const next = new Set();
    items.forEach((item) => {
      if (activeSet.has(item.id) && clue.fn(item)) next.add(item.id);
    });
    if (next.size === 0) return;
    const prevCount = activeSet.size;
    activeSet = next;
    applied.push({ label: clue.label, prevCount, nextCount: next.size, bits: Math.log2(prevCount / next.size) });
    renderWorkbench();
  }

  function renderWorkbench() {
    const items = mode === 'cards' ? CARDS : DICE;
    const clues = mode === 'cards' ? CARD_CLUES : DICE_CLUES;

    clueBar.innerHTML = '';
    clues.forEach((clue) => {
      let wouldRemain = 0;
      items.forEach((it) => {
        if (activeSet.has(it.id) && clue.fn(it)) wouldRemain++;
      });
      clueBar.append(
        btn(`${clue.label} (${wouldRemain})`, () => applyClue(clue), {
          disabled: wouldRemain === 0 || wouldRemain === activeSet.size
        })
      );
    });

    gridWrap.innerHTML = '';
    if (mode === 'cards') {
      const grid = el('div', { className: 'outcome-grid-cards' });
      items.forEach((it) => {
        const cls = 'outcome-cell' + (it.red ? ' red-suit' : '') + (activeSet.has(it.id) ? '' : ' eliminated');
        grid.append(el('div', { className: cls, textContent: it.label }));
      });
      gridWrap.append(grid);
    } else {
      const legend = el('div', { className: 'dice-legend' }, [
        'Two distinguishable dice: ',
        el('span', { className: 'die-red', textContent: 'Red die' }),
        ' (rows) \u00d7 ',
        el('span', { className: 'die-green', textContent: 'Green die' }),
        ' (columns) \u2014 e.g., (',
        el('span', { className: 'die-red', textContent: '4' }),
        ', ',
        el('span', { className: 'die-green', textContent: '3' }),
        ') means Red = 4, Green = 3.'
      ]);
      const grid = el('div', { className: 'outcome-grid-dice' }, [
        el('div', { className: 'dice-axis' }, [
          el('span', { className: 'die-red', textContent: 'Red' }),
          ' \u00d7 ',
          el('span', { className: 'die-green', textContent: 'Green' })
        ])
      ]);
      for (let g = 1; g <= 6; g++) grid.append(el('div', { className: 'dice-axis green-axis', textContent: `G=${g}` }));
      for (let r = 1; r <= 6; r++) {
        grid.append(el('div', { className: 'dice-axis red-axis', textContent: `R=${r}` }));
        for (let g = 1; g <= 6; g++) {
          const alive = activeSet.has(`${r},${g}`);
          grid.append(
            el('div', { className: 'outcome-cell' + (alive ? '' : ' eliminated') }, [
              el('span', { className: 'die-red', textContent: String(r) }),
              ',',
              el('span', { className: 'die-green', textContent: String(g) })
            ])
          );
        }
      }
      gridWrap.append(legend, grid);
    }

    const N0 = items.length;
    const M = activeSet.size;
    const totalBits = Math.log2(N0 / M);
    const maxBits = Math.log2(N0);

    stats.update([
      { label: 'Possibilities', value: `${N0} \u2192 ${M}` },
      { label: 'Event Probability', value: `${M}/${N0} (${fmt(M / N0, 3)})` },
      { label: 'Total Info Gained', value: `${fmt(totalBits, 3)} bits` }
    ]);

    if (applied.length === 0) {
      formulaBox.update(`Apply clues above to narrow from ${N0} outcomes (max $\\log_2(${N0}) = ${fmt(maxBits, 3)}$ bits).`);
    } else if (applied.length === 1) {
      formulaBox.update(`Step sum: $\\log_2(${applied[0].prevCount}/${applied[0].nextCount}) = ${fmt(totalBits, 3)}$ bits (of ${fmt(maxBits, 3)} max)`);
    } else {
      const terms = applied.map((s) => `\\log_2(${s.prevCount}/${s.nextCount})`).join(' + ');
      formulaBox.update(`Step sum: $${terms} = \\log_2(${N0}/${M}) = ${fmt(totalBits, 3)}$ bits (of ${fmt(maxBits, 3)} max)`);
    }

    barWrap.innerHTML = '';
    applied.forEach((s, idx) => {
      const pct = (s.bits / maxBits) * 100;
      if (pct <= 0) return;
      barWrap.append(
        el('div', {
          className: 'stacked-seg',
          style: `width:${pct}%;background:${THEME.series[idx % THEME.series.length]}`,
          title: `${s.label}: ${fmt(s.bits, 3)} bits`,
          textContent: pct > 11 ? `+${fmt(s.bits, 2)}b` : ''
        })
      );
    });
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    requiredKeys: ['c1', 'c2'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const ch1 = pickRandom(CLUE_SCENARIOS);
    const ch2 = pickRandom(BATCH_SCENARIOS);
    const inp1 = el('input', { type: 'text', placeholder: 'e.g. log2(52/13) or 2' });
    const inp2a = el('input', { type: 'text', placeholder: 'Fixed bits (whole bits/trial)' });
    const inp2b = el('input', { type: 'text', placeholder: 'Batched lower bound (bits)' });

    challenges.setItems([
      {
        key: 'c1',
        prompt: `1) ${ch1.prompt} How many bits of information are received?`,
        controls: [inp1],
        check: () => {
          const expected = Math.log2(ch1.N / ch1.M);
          const res = checkNumeric(inp1.value, expected, 0.01);
          return res.ok
            ? { ok: true, msg: `Correct! log2(${ch1.N}/${ch1.M}) = ${fmt(expected, 4)} bits.` }
            : { ok: false, msg: res.error ? `Error: ${res.error}` : `Got ${fmt(res.got, 4)}. Remember I = log2(N / M).` };
        }
      },
      {
        key: 'c2',
        prompt: `2) Suppose you record ${ch2.k} independent trials of ${ch2.desc}. How many bits are needed with fixed-length per-trial encoding vs. the batched information lower bound (rounded up to whole bits)?`,
        controls: [inp2a, inp2b],
        check: () => {
          const expFixed = ch2.k * Math.ceil(Math.log2(ch2.N));
          const expBatch = Math.ceil(ch2.k * Math.log2(ch2.N));
          const r1 = checkNumeric(inp2a.value, expFixed, 0);
          const r2 = checkNumeric(inp2b.value, expBatch, 0);
          return r1.ok && r2.ok
            ? { ok: true, msg: `Correct! Encoding individually needs ${expFixed} bits, while batching ${ch2.k} trials needs at least ceil(${ch2.k} * log2(${ch2.N})) = ${expBatch} bits.` }
            : { ok: false, msg: `Check both fields: single-trial fixed width is ceil(log2(${ch2.N})) bits/trial, and batched bound is ceil(${ch2.k} * log2(${ch2.N})).` };
        }
      }
    ]);
  }

  root.append(modeBar.el, clueBar, gridWrap, meterWrap, challenges.el);
  resetWorkbench('cards');
  pickChallenges();
}
