/* Exercise 2: Binary Array & Carry-Save Multipliers (c8s1v4 - c8s1v5) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { computeMultPartialProducts, computeMultiplierMetrics } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createDataTable,
  createChallengeGroup
} from '../../components/ui.js';

const PP_WIDTH = 4;

const PP_PRESETS = [
  { id: 'uns-ex', label: 'Unsigned 13 × 11', a: 13, b: 11, signed: false },
  { id: 'signed-neg', label: "Two's Comp (-3) × (-5)", a: -3, b: -5, signed: true },
  { id: 'signed-mix', label: "Two's Comp (-6) × 5", a: -6, b: 5, signed: true },
  { id: 'break-min', label: 'Break It: (-8) × (-8)', a: -8, b: -8, signed: true, variant: 'ghost' }
];

const ARCH_WIDTHS = [4, 8, 16, 32];

const MULT_ARCHS = [
  {
    arch: 'comb-array',
    short: 'Comb Array',
    label: 'Combinational Array',
    color: THEME.red,
    note: 'Ripple-carry across each row keeps clock period and latency at 2N, throughput at 1/(2N), and area at N^2.'
  },
  {
    arch: 'pipelined-csa',
    short: 'Pipelined CSA',
    label: 'Pipelined Carry-Save',
    color: THEME.green,
    note: 'Diagonal carry-save routing plus 2N horizontal pipeline cuts gives O(1) clock period T_clk = 2 and O(1) throughput at ~1.5N^2 area.'
  },
  {
    arch: 'seq-csa',
    short: 'Seq CSA',
    label: 'Sequential Carry-Save',
    color: THEME.blue,
    note: 'Reuses one N-bit carry-save adder with right-shifting P and B registers for 2N steps (T_clk = 1), cutting area to O(N).'
  }
];

const PP_CHALLENGE_POOL = [4, 6, 8];
const ARCH_CHALLENGE_POOL = [8, 16, 32];

function clampOperand(val, signed) {
  const min = signed ? -(1 << (PP_WIDTH - 1)) : 0;
  const max = signed ? (1 << (PP_WIDTH - 1)) - 1 : (1 << PP_WIDTH) - 1;
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

function reinterpretOperand(val, toSigned) {
  const n = ((Math.trunc(val) % 16) + 16) % 16;
  if (toSigned) return n >= 8 ? n - 16 : n;
  return n;
}

export function initEx2(rootOrCtx, maybeMarkDone) {
  let root = null;
  let markDone = typeof maybeMarkDone === 'function' ? maybeMarkDone : null;
  if (rootOrCtx && typeof rootOrCtx.append === 'function') {
    root = rootOrCtx;
  } else {
    root = document.getElementById('ex2-root');
    if (!markDone && rootOrCtx && typeof rootOrCtx.markDone === 'function') {
      markDone = rootOrCtx.markDone;
    }
  }
  if (!root) return;

  const notifyDone = () => {
    if (typeof markDone === 'function') markDone('ex2');
  };

  /* ------------------------------------------------------------------------
   * Part A: 4x4 Unsigned vs. Two's-Complement Partial-Product Grid (c8s1v4)
   * ------------------------------------------------------------------------ */
  const ppState = {
    a: 13,
    b: 11,
    signed: false,
    presetId: 'uns-ex'
  };

  const presetButtons = new Map();
  const presetBar = el(
    'div',
    { className: 'toolbar' },
    PP_PRESETS.map((p) => {
      const b = btn(
        p.label,
        () => applyPpPreset(p),
        { variant: p.variant || undefined, active: p.id === ppState.presetId }
      );
      presetButtons.set(p.id, b);
      return b;
    })
  );

  const inpA = el('input', {
    id: 'mult-a-input',
    type: 'number',
    className: 'input-xs',
    min: '0',
    max: '15',
    value: String(ppState.a),
    'aria-label': '4-bit multiplicand A'
  });

  const inpB = el('input', {
    id: 'mult-b-input',
    type: 'number',
    className: 'input-xs',
    min: '0',
    max: '15',
    value: String(ppState.b),
    'aria-label': '4-bit multiplier B'
  });

  function syncOperandInputBounds() {
    const min = ppState.signed ? '-8' : '0';
    const max = ppState.signed ? '7' : '15';
    inpA.min = min;
    inpA.max = max;
    inpB.min = min;
    inpB.max = max;
    inpA.value = String(ppState.a);
    inpB.value = String(ppState.b);
  }

  function handleOperandInput(key, inputEl) {
    const raw = inputEl.value.trim();
    if (raw === '' || raw === '-') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    ppState[key] = clampOperand(parsed, ppState.signed);
    ppState.presetId = null;
    presetButtons.forEach((b) => b.classList.remove('btn-active'));
    renderPartialProducts();
  }

  inpA.addEventListener('input', () => handleOperandInput('a', inpA));
  inpB.addEventListener('input', () => handleOperandInput('b', inpB));

  const signedToggle = createToggleBar(
    [
      { value: false, label: 'Unsigned (0..15)' },
      { value: true, label: "Two's Complement (-8..7)" }
    ],
    {
      initialValue: ppState.signed,
      onSelect: (isSigned) => {
        if (ppState.signed !== isSigned) {
          ppState.signed = isSigned;
          ppState.a = reinterpretOperand(ppState.a, isSigned);
          ppState.b = reinterpretOperand(ppState.b, isSigned);
          ppState.presetId = null;
          presetButtons.forEach((b) => b.classList.remove('btn-active'));
          syncOperandInputBounds();
          renderPartialProducts();
        }
      }
    }
  );

  const ppControlsBar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label', for: 'mult-a-input' }, ['Multiplicand A:', inpA]),
    el('label', { className: 'inline-label', for: 'mult-b-input' }, ['Multiplier B:', inpB]),
    signedToggle.el
  ]);

  const ppTableHost = el('div');
  const ppLegend = el('div', { className: 'kmap-group-legend mt-xs' }, [
    el('span', { className: 'gate-pill', textContent: 'Plain bit: 2-input AND (a_i * b_j)' }),
    el('span', { className: 'badge-warn', textContent: 'Amber bit: Complemented NAND ~(a_i * b_j)' }),
    el('span', { className: 'badge-ok', textContent: '+1: Sign-extension folded constant (cols 4 & 7)' })
  ]);
  const ppStats = createStatCards();
  const ppDiag = el('div', { className: 'feedback' });
  const ppFormula = createFormulaBox();

  const ppPanel = el('section', { className: 'panel' }, [
    el('h4', { className: 'panel-title', textContent: "Part A: 4×4 Partial-Product Array & Two's-Complement Sign-Extension Trick (c8s1v4)" }),
    presetBar,
    ppControlsBar,
    ppTableHost,
    ppLegend,
    ppStats.el,
    ppDiag,
    ppFormula.el
  ]);

  function applyPpPreset(preset) {
    ppState.a = preset.a;
    ppState.b = preset.b;
    ppState.signed = preset.signed;
    ppState.presetId = preset.id;
    signedToggle.setActive(preset.signed);
    syncOperandInputBounds();
    presetButtons.forEach((b, id) => b.classList.toggle('btn-active', id === preset.id));
    renderPartialProducts();
  }

  function renderPartialProducts() {
    const pp = computeMultPartialProducts({
      a: ppState.a,
      b: ppState.b,
      width: PP_WIDTH,
      signed: ppState.signed
    });

    const cols = [7, 6, 5, 4, 3, 2, 1, 0];
    const headers = [
      'Row / Weight',
      ...cols.map((c) => {
        if (pp.signed && c === 7) return { text: 'Col 7 (-2^7)', className: 'text-center' };
        return { text: `Col ${c} (2^${c})`, className: 'text-center' };
      }),
      { text: 'Contribution', className: 'text-right' }
    ];

    const rows = [];

    // Operand display rows (4-bit aligned to cols 3..0)
    rows.push([
      { header: true, text: `A = ${pp.aVal} (${pp.aBinary})` },
      ...cols.map((c) => {
        if (c >= PP_WIDTH) return { text: '·', className: 'text-center text-muted' };
        const bitChar = pp.aBinary[PP_WIDTH - 1 - c];
        const cls = pp.signed && c === PP_WIDTH - 1 ? 'badge-err' : 'mono fw-bold';
        return el('div', { className: 'text-center' }, [el('span', { className: cls, textContent: bitChar })]);
      }),
      { text: pp.signed ? 'signed 4-bit' : 'unsigned 4-bit', className: 'text-right text-muted' }
    ]);

    rows.push([
      { header: true, text: `× B = ${pp.bVal} (${pp.bBinary})` },
      ...cols.map((c) => {
        if (c >= PP_WIDTH) return { text: '·', className: 'text-center text-muted' };
        const bitChar = pp.bBinary[PP_WIDTH - 1 - c];
        const cls = pp.signed && c === PP_WIDTH - 1 ? 'badge-err' : 'mono fw-bold';
        return el('div', { className: 'text-center' }, [el('span', { className: cls, textContent: bitChar })]);
      }),
      { text: 'multiplier', className: 'text-right text-muted' }
    ]);

    // 4 Partial product rows
    pp.rows.forEach((r) => {
      const bitByCol = new Map(r.bits.map((b) => [b.col, b]));
      const rowLabel = pp.signed && r.row === PP_WIDTH - 1
        ? `PP${r.row} (b${r.row}=${r.bBit}, -wt)`
        : `PP${r.row} (b${r.row}=${r.bBit})`;
      rows.push([
        { header: true, text: rowLabel },
        ...cols.map((c) => {
          const bitObj = bitByCol.get(c);
          if (!bitObj) return { text: '', className: 'text-center text-muted' };
          if (bitObj.complemented) {
            return el('div', { className: 'text-center' }, [
              el('span', {
                className: 'badge-warn',
                title: `NAND gate: ~(a${bitObj.i} * b${bitObj.j})`,
                textContent: String(bitObj.bit)
              })
            ]);
          }
          return el('div', { className: 'text-center' }, [
            el('span', {
              className: 'mono fw-bold',
              title: `AND gate: a${bitObj.i} * b${bitObj.j}`,
              textContent: String(bitObj.bit)
            })
          ]);
        }),
        { text: `+${r.rowValue}`, className: 'text-right mono' }
      ]);
    });

    // +1 constants row when signed
    if (pp.signed) {
      const constCols = new Set(pp.constants.map((k) => k.col));
      const constSum = pp.constants.reduce((acc, k) => acc + (1 << k.col), 0);
      rows.push([
        { header: true, text: '+1 Constants' },
        ...cols.map((c) => {
          if (constCols.has(c)) {
            return el('div', { className: 'text-center' }, [
              el('span', { className: 'badge-ok', title: `Constant +1 at col ${c}`, textContent: '+1' })
            ]);
          }
          return { text: '0', className: 'text-center text-muted' };
        }),
        { text: `+${constSum}`, className: 'text-right mono' }
      ]);
    }

    // Final 8-bit product row
    rows.push([
      { header: true, text: `Product (${pp.productBinary})` },
      ...cols.map((c) => {
        const bitChar = pp.productBinary[pp.productWidth - 1 - c];
        return el('div', { className: 'text-center' }, [
          el('span', { className: 'cell-highlight mono', textContent: bitChar })
        ]);
      }),
      { text: `${pp.product} (mod 2^8)`, className: 'text-right mono fw-bold' }
    ]);

    ppTableHost.innerHTML = '';
    ppTableHost.append(createDataTable({ headers, rows }));

    ppStats.update([
      { label: 'Partial-Product Gates', value: `${pp.numAndGates} AND, ${pp.numNandGates} NAND` },
      { label: 'Folded +1 Constants', value: pp.signed ? '2 (Cols 4 & 7)' : '0 (Unsigned)' },
      { label: 'Exact Product Match', value: pp.matches ? `Yes (${pp.product})` : 'Mismatch' }
    ]);

    if (pp.signed) {
      ppDiag.className = 'feedback show info';
      ppDiag.textContent =
        "Two's-complement trick active: 6 AND gates become NAND gates (MSBs of PP0–PP2 and lower 3 bits of PP3) plus two +1 constants at columns 4 and 7, avoiding full sign-extension!";
    } else {
      ppDiag.className = 'feedback';
      ppDiag.textContent = '';
    }

    const rowTerms = pp.rows.map((r) => `${r.rowValue}`).join(' + ');
    if (pp.signed) {
      ppFormula.update([
        `Two's-complement sum: $(${rowTerms}) + 2^4 + 2^7 = ${pp.rawSum} \\equiv \\mathbf{${pp.productBinary}}_2 = ${pp.product} \\pmod{2^8}$ ($${pp.aVal} \\times ${pp.bVal} = ${pp.expectedProduct}$)`
      ]);
    } else {
      ppFormula.update([
        `Unsigned partial-product sum: $${rowTerms} = ${pp.rawSum} = \\mathbf{${pp.productBinary}}_2 = ${pp.product}$ ($${pp.aVal} \\times ${pp.bVal}$)`
      ]);
    }
  }

  /* ------------------------------------------------------------------------
   * Part B: Carry-Save & Sequential Multiplier Tradeoffs (c8s1v5)
   * ------------------------------------------------------------------------ */
  const archState = {
    width: 16,
    arch: 'pipelined-csa'
  };

  const widthBar = createToggleBar(
    ARCH_WIDTHS.map((w) => ({ value: w, label: `${w}-bit` })),
    {
      initialValue: archState.width,
      onSelect: (w) => {
        archState.width = w;
        renderArchTradeoffs();
      }
    }
  );

  const archBar = createToggleBar(
    MULT_ARCHS.map((a) => ({ value: a.arch, label: a.label })),
    {
      initialValue: archState.arch,
      onSelect: (a) => {
        archState.arch = a;
        renderArchTradeoffs();
      }
    }
  );

  const archToolbar = el('div', { className: 'toolbar' }, [
    el('span', { className: 'inline-label' }, ['Width N:', widthBar.el]),
    el('span', { className: 'inline-label' }, ['Focus:', archBar.el])
  ]);

  const archSvgWrap = el('div', { className: 'svg-wrap' });
  const archTableHost = el('div', { className: 'mt-sm' });
  const archStats = createStatCards();
  const archDiag = el('div', { className: 'feedback show info' });
  const archFormula = createFormulaBox();

  const archGrid = el('div', { className: 'vtc-grid' }, [
    el('div', null, [archSvgWrap, archTableHost]),
    el('div', null, [archStats.el, archDiag])
  ]);

  const archPanel = el('section', { className: 'panel' }, [
    el('h4', { className: 'panel-title', textContent: 'Part B: Multiplier Architecture Tradeoffs (Combinational vs. Pipelined CSA vs. Sequential CSA, c8s1v5)' }),
    archToolbar,
    archGrid,
    archFormula.el
  ]);

  function renderArchSvg(metricsMap) {
    const svg = svgEl('svg', { viewBox: '0 0 460 248', width: '100%', height: '248', class: 'centered-svg' });

    const maxLat = Math.max(...MULT_ARCHS.map((a) => metricsMap[a.arch].latency));
    const maxTput = Math.max(...MULT_ARCHS.map((a) => metricsMap[a.arch].throughput));
    const maxArea = Math.max(...MULT_ARCHS.map((a) => metricsMap[a.arch].area));

    const groups = [
      { label: 'Latency (gates)', key: 'latency', max: maxLat, format: (m) => `${m.latency}` },
      { label: 'Throughput (1/gate)', key: 'throughput', max: maxTput, format: (m) => fmt(m.throughput, 3) },
      { label: 'Area (FA units)', key: 'area', max: maxArea, format: (m) => `${m.area}` }
    ];

    const leftX = 128;
    const barMaxW = 240;

    groups.forEach((grp, gi) => {
      const topY = 8 + gi * 78;
      svg.appendChild(
        svgEl('text', { x: 8, y: topY + 11, 'font-size': '11', 'font-weight': '700', fill: THEME.text }, grp.label)
      );

      MULT_ARCHS.forEach((meta, ai) => {
        const m = metricsMap[meta.arch];
        const y = topY + 18 + ai * 17;
        const frac = grp.max > 0 ? m[grp.key] / grp.max : 0;
        const w = Math.max(6, frac * barMaxW);
        const isFocus = archState.arch === meta.arch;

        svg.appendChild(
          svgEl('text', {
            x: leftX - 6,
            y: y + 10,
            'text-anchor': 'end',
            'font-size': '9.5',
            'font-weight': isFocus ? '700' : '400',
            fill: isFocus ? meta.color : THEME.muted
          }, meta.short)
        );
        svg.appendChild(
          svgEl('rect', {
            x: leftX,
            y: y + 1,
            width: w,
            height: 13,
            rx: 3,
            fill: meta.color,
            opacity: isFocus ? '1' : '0.45'
          })
        );
        svg.appendChild(
          svgEl('text', {
            x: leftX + w + 6,
            y: y + 10,
            'font-size': '9.5',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: isFocus ? meta.color : THEME.muted
          }, grp.format(m))
        );
      });
    });

    archSvgWrap.innerHTML = '';
    archSvgWrap.append(svg);
  }

  function renderArchTradeoffs() {
    const n = archState.width;
    const metricsMap = {};
    MULT_ARCHS.forEach((a) => {
      metricsMap[a.arch] = computeMultiplierMetrics({ width: n, arch: a.arch });
    });

    renderArchSvg(metricsMap);

    const comb = metricsMap['comb-array'];
    const pipe = metricsMap['pipelined-csa'];
    const seq = metricsMap['seq-csa'];
    const focusedMeta = MULT_ARCHS.find((a) => a.arch === archState.arch);

    archTableHost.innerHTML = '';
    archTableHost.append(
      createDataTable({
        headers: ['Architecture', 'T_clk', 'Stages/Steps', 'Latency Order', 'Throughput Order', 'Area Order'],
        rows: MULT_ARCHS.map((meta) => {
          const m = metricsMap[meta.arch];
          const isFocus = meta.arch === archState.arch;
          return [
            el('span', { className: isFocus ? 'cell-highlight' : '', textContent: meta.short }),
            { text: `${m.clockPeriod}`, className: 'mono text-center' },
            { text: `${m.stagesOrSteps}`, className: 'mono text-center' },
            { text: m.latencyOrder, className: 'mono' },
            { text: m.throughputOrder, className: 'mono' },
            { text: m.areaOrder, className: 'mono' }
          ];
        })
      })
    );

    const speedup = pipe.throughput / comb.throughput;
    const areaSavings = comb.area / seq.area;
    archStats.update([
      { label: 'Focused Design', value: focusedMeta.short },
      { label: 'Pipelined Speedup', value: `${fmt(speedup, 0)}x vs Comb` },
      { label: 'Seq Area Reduction', value: `${fmt(areaSavings, 0)}x smaller` }
    ]);

    archDiag.className = 'feedback show info';
    archDiag.textContent = `${focusedMeta.label} (N = ${n}): ${focusedMeta.note}`;

    archFormula.update([
      `Combinational Array ($N=${n}$): $L = 2N = ${comb.latency}$, $T = 1/(2N) = ${fmt(comb.throughput, 4)}$, $A = N^2 = ${comb.area}$`,
      `Pipelined CSA ($K = 2N = ${pipe.stagesOrSteps}$ stages, $T_{\\text{clk}}=2$): $L = 2N \\cdot 2 = ${pipe.latency}$, $T = 1/2 = ${fmt(pipe.throughput, 2)}$, $A \\approx 1.5N^2 = ${pipe.area}$`,
      `Sequential CSA ($2N = ${seq.stagesOrSteps}$ steps, $T_{\\text{clk}}=1$): $L = 2N \\cdot 1 = ${seq.latency}$, $T = 1/(2N) = ${fmt(seq.throughput, 4)}$, $A = N = ${seq.area}$`
    ]);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 challenges -> markDone('ex2'))
   * ------------------------------------------------------------------------ */
  let curPpN = PP_CHALLENGE_POOL[0];
  let curArchN = ARCH_CHALLENGE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['signed-pp', 'csa-tradeoff'],
    onNewProblems: () => {
      curPpN = pickRandom(PP_CHALLENGE_POOL);
      curArchN = pickRandom(ARCH_CHALLENGE_POOL);
      renderChallenges();
    },
    onAllPassed: notifyDone
  });

  function renderChallenges() {
    const ppModel = computeMultPartialProducts({ a: -1, b: -1, width: curPpN, signed: true });
    const expNands = ppModel.numNandGates;
    const expColLow = ppModel.constants[0].col;
    const expColHigh = ppModel.constants[1].col;

    const inpNands = el('input', { type: 'text', placeholder: 'NAND count', className: 'input-sm' });
    const inpColLow = el('input', { type: 'text', placeholder: 'Low +1 col', className: 'input-sm' });
    const inpColHigh = el('input', { type: 'text', placeholder: 'High +1 col', className: 'input-sm' });

    const comb = computeMultiplierMetrics({ width: curArchN, arch: 'comb-array' });
    const pipe = computeMultiplierMetrics({ width: curArchN, arch: 'pipelined-csa' });
    const seq = computeMultiplierMetrics({ width: curArchN, arch: 'seq-csa' });
    const expSpeedup = pipe.throughput / comb.throughput;

    const inpSpeedup = el('input', { type: 'text', placeholder: 'Speedup (x)', className: 'input-sm' });
    const inpPipeLat = el('input', { type: 'text', placeholder: 'Pipe latency', className: 'input-sm' });
    const inpSeqArea = el('input', { type: 'text', placeholder: 'Seq area', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'signed-pp',
        prompt: `1) Two's-Complement Sign-Extension Trick (c8s1v4): For an N = ${curPpN}-bit by ${curPpN}-bit signed array multiplier, enter (a) how many AND gates become NAND gates, (b) the lower +1 bit column, and (c) the upper +1 bit column:`,
        controls: [inpNands, inpColLow, inpColHigh],
        check: () => {
          const r1 = checkNumeric(inpNands.value, expNands, 0.01);
          const r2 = checkNumeric(inpColLow.value, expColLow, 0.01);
          const r3 = checkNumeric(inpColHigh.value, expColHigh, 0.01);
          if (r1.ok && r2.ok && r3.ok) {
            return {
              ok: true,
              msg: `Correct! ${expNands} NAND gates (= 2N - 2) and +1 constants at columns ${expColLow} and ${expColHigh}.`
            };
          }
          return {
            ok: false,
            msg: 'Recall: complement the MSB of the first N - 1 rows and lower N - 1 bits of the last row (2N - 2 NANDs), plus +1 at columns N and 2N - 1.'
          };
        }
      },
      {
        key: 'csa-tradeoff',
        prompt: `2) Carry-Save Architecture Tradeoffs (c8s1v5): For N = ${curArchN}-bit operands, enter (a) Pipelined CSA throughput speedup over Combinational Array, (b) Pipelined CSA total latency (4N), and (c) Sequential CSA hardware area (FA units):`,
        controls: [inpSpeedup, inpPipeLat, inpSeqArea],
        check: () => {
          const r1 = checkNumeric(inpSpeedup.value, expSpeedup, 0.01);
          const r2 = checkNumeric(inpPipeLat.value, pipe.latency, 0.01);
          const r3 = checkNumeric(inpSeqArea.value, seq.area, 0.01);
          if (r1.ok && r2.ok && r3.ok) {
            return {
              ok: true,
              msg: `Correct! At N = ${curArchN}, Pipelined CSA gives ${expSpeedup}x throughput at latency ${pipe.latency}, while Sequential CSA uses only ${seq.area} FA units.`
            };
          }
          return {
            ok: false,
            msg: 'Check: Pipelined CSA has T = 1/2 vs. Comb T = 1/(2N) (speedup = N) and latency 2N * 2 = 4N; Sequential CSA reuses N FA units.'
          };
        }
      }
    ]);
  }

  root.append(ppPanel, archPanel, challenges.el);
  renderPartialProducts();
  renderArchTradeoffs();
  renderChallenges();
}
