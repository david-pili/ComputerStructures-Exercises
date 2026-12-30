/* Exercise 7: Symbol-Blocking & Mini-LZW Explorer (c1s3v3) */
import { el, THEME } from '../../core/dom.js';
import {
  fmt,
  entropy,
  expectedLength,
  decomposeExpectedLength,
  decomposeEntropySum,
  checkNumeric,
  pickRandom
} from '../../core/math.js';
import { buildHuffmanCodes, genCoinBlocks, computeLzw } from '../../core/coding.js';
import {
  createFormulaBox,
  createDataTable,
  createToggleBar,
  createStepperControls,
  createChallengeGroup
} from '../../components/ui.js';

const COIN_PROBS = [
  { label: '1/4', p: 0.25 },
  { label: '1/5', p: 0.2 },
  { label: '1/8', p: 0.125 },
  { label: '1/10', p: 0.1 }
];

export function initEx7({ markDone }) {
  const root = document.getElementById('ex7-root');
  if (!root) return;

  let pT = 0.125;
  let blockSize = 2;

  const pSlider = el('input', { type: 'range', min: '0.02', max: '0.50', step: '0.005', value: String(pT) });
  const pLabel = el('span', { className: 'mono' });
  const kBar = createToggleBar(
    [1, 2, 3].map((k) => ({ value: k, label: `k = ${k} (${1 << k} symbols)` })),
    {
      initialValue: 2,
      onSelect: (k) => {
        blockSize = k;
        renderBlocking();
      }
    }
  );
  const blockDynamic = el('div');
  const sumBox = createFormulaBox();
  const blockPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part A: Symbol-Blocking Efficiency Explorer (Biased Coin)' }),
    el('div', { className: 'slider-row' }, [el('strong', { textContent: 'p(T)' }), pSlider, pLabel]),
    kBar.el,
    blockDynamic,
    sumBox.el
  ]);

  pSlider.addEventListener('input', () => {
    pT = Number(pSlider.value);
    renderBlocking();
  });

  function renderBlocking() {
    pLabel.textContent = `p(T) = ${fmt(pT, 3)}`;
    const H1 = entropy([1 - pT, pT]);
    const resultsByK = [1, 2, 3].map((k) => {
      const items = genCoinBlocks(pT, k);
      const codes = buildHuffmanCodes(items);
      const entries = items.map((it) => ({ p: it.p, code: codes[it.label] }));
      const avgBlockLen = expectedLength(entries);
      return { k, items, codes, avgBlockLen, bitsPerToss: avgBlockLen / k };
    });
    const cur = resultsByK[blockSize - 1];

    const bars = el('div', { className: 'mt-xs mb-sm' });
    [
      { label: 'Fixed 1-bit/toss', val: 1.0, color: THEME.slate },
      ...resultsByK.map((r) => ({ label: `Huffman k=${r.k}`, val: r.bitsPerToss, color: r.k === blockSize ? THEME.amber : THEME.edgeGray })),
      { label: 'Entropy H(X)', val: H1, color: THEME.greenDark }
    ].forEach((row) => {
      bars.append(
        el('div', { className: 'bar-row' }, [
          el('span', { className: 'bar-label', textContent: row.label }),
          el('div', { className: 'progress-track progress-track-md' }, [
            el('div', { className: 'progress-fill', style: `width:${Math.min(100, row.val * 100)}%;background:${row.color};` })
          ]),
          el('span', { className: 'bar-val', textContent: fmt(row.val, 4) })
        ])
      );
    });

    const sortedItems = cur.items.slice().sort((a, b) => b.p - a.p);
    const tbl = createDataTable({
      headers: ['Block', 'Probability', 'Huffman Code', 'Length'],
      rows: sortedItems.map((it) => [
        { className: 'mono', text: it.label },
        { className: 'mono', text: fmt(it.p, 4) },
        { className: 'mono', text: cur.codes[it.label] },
        { className: 'mono', text: String(cur.codes[it.label].length) }
      ])
    });

    blockDynamic.innerHTML = '';
    blockDynamic.append(bars, tbl);

    const { expr: lExpr } = decomposeExpectedLength(sortedItems.map((it) => ({ p: it.p, code: cur.codes[it.label] })));
    const expBlockLine =
      blockSize === 1
        ? `Expected length: $E[L_1] = ${lExpr} = ${fmt(cur.avgBlockLen, 4)}$ bits/toss`
        : `Expected length: $E[L_${blockSize}] = ${lExpr} = ${fmt(cur.avgBlockLen, 4)}$ bits/block $\\implies \\frac{1}{${blockSize}}E[L_${blockSize}] = ${fmt(cur.bitsPerToss, 4)}$ bits/toss`;
    const { expr: entExpr } = decomposeEntropySum([1 - pT, pT]);
    const entLine =
      blockSize === 1
        ? `Entropy: $H(X) = ${entExpr} = ${fmt(H1, 4)}$ bits`
        : `Entropy: $H(X) = ${entExpr} = ${fmt(H1, 4)}$ bits$,\\; H(X^{${blockSize}}) = ${blockSize}\\cdot H(X) = ${fmt(blockSize * H1, 4)}$ bits`;

    sumBox.update([expBlockLine, entLine]);
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenge (complete to mark Exercise 7 done)',
    newButtonLabel: 'New p(TAILS)',
    requiredKeys: ['pair'],
    onNewProblems: renderChallenge,
    onAllPassed: () => markDone('ex7')
  });

  function renderChallenge() {
    const curCoin = pickRandom(COIN_PROBS);
    const inpH = el('input', { type: 'text', placeholder: 'H(pair) in bits', className: 'mono' });
    const inpL = el('input', { type: 'text', placeholder: 'Expected pair length', className: 'mono' });

    challenges.setItems([
      {
        key: 'pair',
        prompt: `For an unfair coin with p(TAILS) = ${curCoin.label} encoded in pairs (HH, HT, TH, TT): compute (1) the entropy of a pair H(pair) and (2) the optimal Huffman expected length of a pair.`,
        controls: [inpH, inpL],
        check: () => {
          const items = genCoinBlocks(curCoin.p, 2);
          const expH = entropy(items.map((x) => x.p));
          const codes = buildHuffmanCodes(items);
          const expL = expectedLength(items.map((it) => ({ p: it.p, code: codes[it.label] })));
          const r1 = checkNumeric(inpH.value, expH, 0.01);
          const r2 = checkNumeric(inpL.value, expL, 0.01);
          return r1.ok && r2.ok
            ? { ok: true, msg: `Correct! H(pair) = ${fmt(expH, 4)} bits, Huffman expected pair length = ${fmt(expL, 4)} bits (${fmt(expL / 2, 4)} bits/toss).` }
            : { ok: false, msg: 'Expected H(pair) = 2 * H(coin), and optimal Huffman pair length = sum p(pair) * len(pair).' };
        }
      }
    ]);
  }

  let lzwText = 'ABABABABA';
  let lzwPos = 0;
  const lzwInput = el('input', { type: 'text', value: lzwText, className: 'input-md' });
  const lzwStepper = createStepperControls({
    showPlay: false,
    showBack: true,
    onStep: () => {
      lzwPos++;
      renderLzw();
    },
    onBack: () => {
      lzwPos = Math.max(0, lzwPos - 1);
      renderLzw();
    },
    onReset: () => {
      lzwPos = 0;
      renderLzw();
    }
  });
  const lzwTableWrap = el('div');
  const lzwSummary = el('div', { className: 'mono mt-xs text-sm' });
  const lzwPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part B: Mini-LZW Adaptive Dictionary Step-Through' }),
    el('div', { className: 'challenge-row' }, [el('label', { textContent: 'Input string:' }), lzwInput, lzwStepper.el]),
    lzwTableWrap,
    lzwSummary
  ]);

  lzwInput.addEventListener('change', () => {
    lzwText = lzwInput.value;
    lzwPos = 0;
    renderLzw();
  });

  function renderLzw() {
    const { clean, steps } = computeLzw(lzwText);
    lzwInput.value = clean;
    if (lzwPos > steps.length) lzwPos = steps.length;
    lzwStepper.sync({ stepDisabled: lzwPos >= steps.length, backDisabled: lzwPos <= 0 });

    lzwTableWrap.innerHTML = '';
    lzwTableWrap.append(
      createDataTable({
        headers: ['Step', 'Matched Phrase', 'Emitted Code', 'New Dictionary Entry'],
        rows: steps.slice(0, lzwPos).map((st, idx) => [
          { className: 'mono', text: String(idx + 1) },
          { className: 'mono', text: st.phrase },
          { className: 'mono', text: `#${st.emitted}` },
          { className: 'mono', text: st.added ? `${st.added} \u2192 #${st.addedCode}` : '\u2014' }
        ])
      })
    );
    lzwSummary.textContent = `Steps shown: ${lzwPos}/${steps.length}   |   Total LZW codes needed: ${steps.length} (vs. ${clean.length} raw characters)`;
  }

  root.append(blockPanel, challenges.el, lzwPanel);
  renderBlocking();
  renderChallenge();
  renderLzw();
}
