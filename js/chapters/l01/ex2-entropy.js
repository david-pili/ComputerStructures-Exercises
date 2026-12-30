/* Exercise 2: Entropy Slider & Distribution Lab (c1s1v3) */
import { el, btn } from '../../core/dom.js';
import { fmt, entropy, normalizeWeights, decomposeEntropySum, checkNumeric, pickRandom } from '../../core/math.js';
import { createFormulaBox, createDataTable, createChallengeGroup } from '../../components/ui.js';

const LABELS = ['A', 'B', 'C', 'D'];
const DIST_POOL = [
  [1 / 2, 1 / 4, 1 / 4],
  [1 / 2, 1 / 4, 1 / 8, 1 / 8],
  [1 / 4, 1 / 4, 1 / 4, 1 / 4],
  [3 / 4, 1 / 8, 1 / 8],
  [2 / 3, 1 / 6, 1 / 6]
];

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  let weights = [1 / 3, 1 / 2, 1 / 12, 1 / 12];

  const sliderWrap = el('div', { className: 'panel' });
  const tableHolder = el('div');
  const formulaBox = createFormulaBox();
  const gaugeFill = el('div', { className: 'progress-fill progress-fill-accent' });
  const tableWrap = el('div', { className: 'panel' }, [
    tableHolder,
    formulaBox.el,
    el('div', { className: 'progress-track progress-track-lg' }, [gaugeFill])
  ]);

  const sliderEls = [];
  const pctEls = [];

  LABELS.forEach((lbl, idx) => {
    const range = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(weights[idx] * 100)) });
    const valSpan = el('span', { className: 'mono text-right' });
    range.addEventListener('input', () => {
      weights[idx] = Number(range.value);
      renderStats();
    });
    sliderEls.push(range);
    pctEls.push(valSpan);
    sliderWrap.append(el('div', { className: 'slider-row' }, [el('strong', { textContent: lbl }), range, valSpan]));
  });

  function applyPreset(arr) {
    weights = arr.slice();
    weights.forEach((w, i) => {
      sliderEls[i].value = String(Math.round(w * 100));
    });
    renderStats();
  }

  function renderStats() {
    const probs = normalizeWeights(weights);
    const { terms, H, expr } = decomposeEntropySum(probs);
    probs.forEach((p, i) => {
      pctEls[i].textContent = fmt(p, 3);
    });

    tableHolder.innerHTML = '';
    tableHolder.append(
      createDataTable({
        headers: ['Symbol', 'p_i', 'I(x_i) = log2(1/p_i)', 'p_i * I(x_i)'],
        rows: probs.map((p, i) => {
          const info = p > 0 ? Math.log2(1 / p) : 0;
          return [
            LABELS[i],
            { className: 'mono', text: fmt(p, 4) },
            { className: 'mono', text: p > 0 ? fmt(info, 3) + ' bits' : '\u2014' },
            { className: 'mono', text: fmt(p * info, 4) + ' bits' }
          ];
        })
      })
    );

    formulaBox.update(
      terms.length === 0 || H === 0
        ? 'Entropy sum: $H(X) = 0$ bits (Fixed ceiling: $\\log_2(4) = 2$ bits)'
        : `Entropy sum: $H(X) = ${expr} = ${fmt(H, 4)}$ bits (Fixed ceiling: $\\log_2(4) = 2$ bits)`
    );

    gaugeFill.style.width = `${Math.min(100, (H / 2) * 100)}%`;
  }

  const presetBar = el('div', { className: 'toolbar' }, [
    btn('Lecture (1/3, 1/2, 1/12, 1/12)', () => applyPreset([1 / 3, 1 / 2, 1 / 12, 1 / 12])),
    btn('Uniform (1/4 each)', () => applyPreset([0.25, 0.25, 0.25, 0.25])),
    btn('Unfair Coin (1/8, 7/8, 0, 0)', () => applyPreset([1 / 8, 7 / 8, 0, 0])),
    btn('Certainty (1, 0, 0, 0)', () => applyPreset([1, 0, 0, 0]))
  ]);

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Distribution',
    requiredKeys: ['sliders', 'calc'],
    onNewProblems: newCalcChallenge,
    onAllPassed: () => markDone('ex2')
  });

  function newCalcChallenge() {
    const calcDist = pickRandom(DIST_POOL);
    const distLabel = calcDist.map((p, i) => `${LABELS[i]}: ${fmt(p, 4)}`).join(', ');
    const inpB = el('input', { type: 'text', placeholder: 'e.g. 1.5 or 1.75' });

    challenges.setItems([
      {
        key: 'sliders',
        prompt: '1) Tune the sliders above so that all 4 symbols have p_i > 0.01 and total entropy H(X) <= 0.80 bits.',
        buttonText: 'Verify Sliders <= 0.80 bits',
        check: () => {
          const probs = normalizeWeights(weights);
          const H = entropy(probs);
          if (!probs.every((p) => p > 0.01)) return { ok: false, msg: 'Keep all 4 probabilities strictly above 0.01.' };
          if (H <= 0.8) return { ok: true, msg: `Great! H(X) = ${fmt(H, 4)} bits with all 4 probabilities > 0.01.` };
          return { ok: false, msg: `Current H(X) = ${fmt(H, 4)} bits. Skew one symbol much higher to drop H(X) <= 0.80.` };
        }
      },
      {
        key: 'calc',
        prompt: `2) Compute the exact entropy H(X) in bits for: { ${distLabel} }`,
        controls: [inpB],
        buttonText: 'Check H(X)',
        check: () => {
          const expH = entropy(calcDist);
          const res = checkNumeric(inpB.value, expH, 0.01);
          return res.ok
            ? { ok: true, msg: `Correct! H(X) = ${fmt(expH, 4)} bits.` }
            : { ok: false, msg: res.error ? `Error: ${res.error}` : `Got ${fmt(res.got, 4)}. Compute sum of p_i * log2(1/p_i).` };
        }
      }
    ]);
  }

  root.append(presetBar, sliderWrap, tableWrap, challenges.el);
  renderStats();
  newCalcChallenge();
}
