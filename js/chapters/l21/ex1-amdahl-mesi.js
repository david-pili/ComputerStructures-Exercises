/* L21 Parallel Processing:
 * Exercise 1: Amdahl's Law Speedup & Serial Bottleneck Explorer (c21s1v1 - c21s1v3)
 * Exercise 2: Snoopy MESI Cache Coherence & False Sharing Lab (c21s1v4 - c21s1v6)
 */
import { el, btn, THEME } from '../../core/dom.js';
import { computeAmdahl, simulateMesiCoherence } from '../../core/concurrency.js';
import { checkNumeric, fmt, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

/* ============================================================================
 * Shared Helpers & Top-Level Static Datasets
 * ============================================================================ */

function clamp(val, lo, hi) {
  return Math.min(hi, Math.max(lo, val));
}

function makePairedControl({ label, min, max, step, value, unit, onChange }) {
  const range = el('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    'aria-label': label
  });
  const num = el('input', {
    type: 'number',
    className: 'input-xs',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    'aria-label': `${label} numeric`
  });

  range.addEventListener('input', () => {
    const v = Number(range.value);
    if (Number.isFinite(v)) {
      num.value = String(v);
      onChange(v);
    }
  });

  num.addEventListener('input', () => {
    const v = Number(num.value);
    if (Number.isFinite(v)) {
      const clamped = clamp(v, min, max);
      range.value = String(clamped);
      onChange(clamped);
    }
  });

  const row = el('div', { className: 'slider-row amat-slider-row' }, [
    el('span', { className: 'bar-label', textContent: label }),
    range,
    el('span', { className: 'inline-label' }, [
      num,
      unit ? el('span', { className: 'text-muted text-sm', textContent: unit }) : null
    ])
  ]);

  return {
    row,
    setValue: (v) => {
      range.value = String(v);
      num.value = String(v);
    }
  };
}

const AMDAHL_PRESETS = [
  {
    id: 'l21_90',
    label: 'L21 Lecture (f = 90%, P = 16)',
    parallelPct: 90,
    processors: 16
  },
  {
    id: 'high_par',
    label: 'Near-Linear (f = 98%, P = 16)',
    parallelPct: 98,
    processors: 16
  },
  {
    id: 'quad_75',
    label: 'Moderate TLP (f = 75%, P = 8)',
    parallelPct: 75,
    processors: 8
  },
  {
    id: 'break_serial',
    label: 'Break It: Serial Bottleneck (f = 50%, P = 64)',
    parallelPct: 50,
    processors: 64
  }
];

const AMDAHL_SPEEDUP_PROBLEMS = [
  { parallelPct: 80, processors: 4 },
  { parallelPct: 90, processors: 10 },
  { parallelPct: 75, processors: 4 },
  { parallelPct: 60, processors: 8 },
  { parallelPct: 50, processors: 16 },
  { parallelPct: 95, processors: 20 }
];

const AMDAHL_INVERSE_PROBLEMS = [
  { kind: 'req_f', processors: 10, targetSpeedup: 5 },
  { kind: 'req_f', processors: 16, targetSpeedup: 8 },
  { kind: 'req_f', processors: 1000, targetSpeedup: 500 },
  { kind: 's_max', parallelPct: 90 },
  { kind: 's_max', parallelPct: 80 },
  { kind: 's_max', parallelPct: 75 }
];

const MESI_PRESETS = [
  {
    id: 'clean_upgrade',
    label: 'Clean Exclusive Upgrade & Snooped Sharing',
    accesses: [
      { core: 0, op: 'R', wordOffset: 0 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'R', wordOffset: 0 },
      { core: 2, op: 'W', wordOffset: 0 }
    ]
  },
  {
    id: 'shared_upgrade',
    label: 'Shared Upgrade (S -> M Invalidate)',
    accesses: [
      { core: 0, op: 'R', wordOffset: 0 },
      { core: 1, op: 'R', wordOffset: 0 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'R', wordOffset: 0 }
    ]
  },
  {
    id: 'lecture_xy',
    label: 'L21 Example (X=w0, Y=w1 Same Line)',
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 1, op: 'R', wordOffset: 0 },
      { core: 0, op: 'R', wordOffset: 1 }
    ]
  },
  {
    id: 'break_false_sharing',
    label: 'Break It: False Sharing Ping-Pong',
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 }
    ]
  }
];

const MESI_STATE_META = {
  M: { name: 'M (Modified)', badgeClass: 'badge-warn', desc: 'Sole copy, dirty (V=1, D=1)' },
  E: { name: 'E (Exclusive)', badgeClass: 'badge-ok', desc: 'Sole copy, clean (V=1, D=0)' },
  S: { name: 'S (Shared)', badgeClass: 'gate-pill active', desc: 'Clean shared copy (V=1, D=0)' },
  I: { name: 'I (Invalid)', badgeClass: 'badge-err', desc: 'Not present / invalidated (V=0)' }
};

const MESI_TRANSITION_PROBLEMS = [
  {
    prompt:
      '1) Starting from all Invalid (I), Core 0 reads Word 0 (C0 R w0), and then Core 0 writes Word 0 (C0 W w0). After C0 W w0, what is Core 0\'s MESI state and what snoopy bus event occurs?',
    accesses: [
      { core: 0, op: 'R', wordOffset: 0 },
      { core: 0, op: 'W', wordOffset: 0 }
    ],
    targetCore: 0,
    hint: 'On the first read, Core 0 gets Exclusive (E) because no other core holds the line. Writing to E transitions silently without bus traffic.'
  },
  {
    prompt:
      '1) Starting from all Invalid (I), Core 0 reads Word 0 (C0 R w0), Core 1 reads Word 0 (C1 R w0), and then Core 0 writes Word 0 (C0 W w0). After C0 W w0, what is Core 0\'s MESI state and what snoopy bus event occurs?',
    accesses: [
      { core: 0, op: 'R', wordOffset: 0 },
      { core: 1, op: 'R', wordOffset: 0 },
      { core: 0, op: 'W', wordOffset: 0 }
    ],
    targetCore: 0,
    hint: 'After both reads, both cores hold Shared (S). Writing to S must invalidate sharers on the bus via UPGRADE_INV.'
  },
  {
    prompt:
      '1) Starting from all Invalid (I), Core 0 writes Word 0 (C0 W w0) and then Core 1 reads Word 0 (C1 R w0). After C1 R w0, what is Core 0\'s resulting MESI state and what snoopy bus event did Core 1 broadcast?',
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'R', wordOffset: 0 }
    ],
    targetCore: 0,
    hint: 'Core 0 holds Modified (M). When Core 1 broadcasts BUS_RD, Core 0 snoops it, supplies data + writes back to memory, and downgrades M -> S.'
  },
  {
    prompt:
      '1) Starting from all Invalid (I), Core 0 reads Word 0 (C0 R w0) and then Core 2 writes Word 0 (C2 W w0). After C2 W w0, what is Core 0\'s resulting MESI state and what snoopy bus event did Core 2 broadcast?',
    accesses: [
      { core: 0, op: 'R', wordOffset: 0 },
      { core: 2, op: 'W', wordOffset: 0 }
    ],
    targetCore: 0,
    hint: 'Core 2 misses in Invalid on a Write, so it broadcasts BUS_RDX (Read-With-Intent-To-Modify), invalidating Core 0 (E -> I).'
  }
];

const FALSE_SHARING_PROBLEMS = [
  {
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 }
    ],
    desc: 'C0 W w0 -> C1 W w1 -> C0 W w0 -> C1 W w1'
  },
  {
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 },
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 1 }
    ],
    desc: 'C0 W w0 -> C1 W w1 -> C0 W w0 -> C1 W w1 -> C0 W w0 -> C1 W w1'
  },
  {
    accesses: [
      { core: 0, op: 'W', wordOffset: 0 },
      { core: 1, op: 'W', wordOffset: 2 },
      { core: 2, op: 'W', wordOffset: 3 },
      { core: 0, op: 'W', wordOffset: 0 }
    ],
    desc: 'C0 W w0 -> C1 W w2 -> C2 W w3 -> C0 W w0'
  }
];

/* ============================================================================
 * Exercise 1: Amdahl's Law Speedup & Serial Bottleneck Explorer
 * ============================================================================ */

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    parallelPct: AMDAHL_PRESETS[0].parallelPct,
    processors: AMDAHL_PRESETS[0].processors
  };

  const presetBar = createToggleBar(
    AMDAHL_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: AMDAHL_PRESETS[0].id,
      onSelect: (id) => {
        const p = AMDAHL_PRESETS.find((item) => item.id === id);
        if (!p) return;
        state.parallelPct = p.parallelPct;
        state.processors = p.processors;
        syncControlsFromState();
        render();
      }
    }
  );

  const ctrlFraction = makePairedControl({
    label: 'Parallelizable Fraction (f)',
    min: 0,
    max: 100,
    step: 0.5,
    value: state.parallelPct,
    unit: '%',
    onChange: (v) => {
      state.parallelPct = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlProcessors = makePairedControl({
    label: 'Processors (P)',
    min: 1,
    max: 64,
    step: 1,
    value: state.processors,
    unit: 'cores',
    onChange: (v) => {
      state.processors = Math.max(1, Math.round(v));
      presetBar.setActive(null);
      render();
    }
  });

  function syncControlsFromState() {
    ctrlFraction.setValue(state.parallelPct);
    ctrlProcessors.setValue(state.processors);
  }

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Workload Parallelism & Core Count' }),
    ctrlFraction.row,
    ctrlProcessors.row
  ]);

  const visualHost = el('div');
  const visualPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Execution-Time Decomposition & Speedup Ceiling' }),
    visualHost
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function makeStackedSeg(label, pct, bgColor) {
    const seg = el('div', { className: 'stacked-seg', textContent: pct >= 10 ? label : '' });
    seg.style.width = `${Math.max(0, pct)}%`;
    seg.style.backgroundColor = bgColor;
    seg.title = label;
    return seg;
  }

  function makeBarRow(label, value, maxVal, fillColor, suffix = '') {
    const track = el('div', { className: 'progress-track progress-track-md' });
    const fill = el('div', { className: 'progress-fill' });
    const pct = maxVal > 0 ? clamp((value / maxVal) * 100, 0, 100) : 0;
    fill.style.width = `${pct}%`;
    fill.style.backgroundColor = fillColor;
    track.append(fill);

    return el('div', { className: 'bar-row' }, [
      el('span', { className: 'bar-label', textContent: label }),
      track,
      el('span', { className: 'bar-val', textContent: `${fmt(value, 2)}${suffix}` })
    ]);
  }

  function classifySpeedup(res) {
    if (res.processors === 1 || res.parallelFraction === 0) return 'Unaccelerated (1x)';
    if (res.parallelFraction === 1) return 'Ideal Linear (100% Eff.)';
    if (res.speedup < 2 && res.processors >= 4) return 'Serial-Bound (< 2x)';
    if (res.efficiency >= 0.5) return 'Strong Scaling (>= 50% Eff.)';
    return 'Diminishing Returns';
  }

  function render() {
    const f = clamp(state.parallelPct / 100, 0, 1);
    const P = Math.max(1, Math.round(state.processors));
    const res = computeAmdahl({ parallelFraction: f, processors: P });

    const serialPctOfOrig = res.serialFraction * 100;
    const parPctOfOrig = res.parallelTime * 100;
    const savedPctOfOrig = Math.max(0, (1 - res.normalizedTime) * 100);

    const baselineBar = el('div', { className: 'stacked-bar' }, [
      makeStackedSeg(`Serial (1 - f): ${fmt(res.serialFraction, 3)}`, serialPctOfOrig, THEME.red),
      makeStackedSeg(`Parallel (f): ${fmt(res.parallelFraction, 3)}`, f * 100, THEME.blue)
    ]);

    const parallelBar = el('div', { className: 'stacked-bar' }, [
      makeStackedSeg(`Serial: ${fmt(res.serialFraction, 3)}`, serialPctOfOrig, THEME.red),
      makeStackedSeg(`f / P: ${fmt(res.parallelTime, 3)}`, parPctOfOrig, THEME.green),
      makeStackedSeg(`Saved: ${fmt(1 - res.normalizedTime, 3)}`, savedPctOfOrig, THEME.slateLight)
    ]);

    const effPct = res.efficiency * 100;
    const legend = el('div', { className: 'toolbar mt-xs' }, [
      el('span', { className: 'badge-err', textContent: `Serial (1 - f): ${fmt(res.serialFraction, 3)}` }),
      el('span', { className: 'badge-ok', textContent: `Parallel (f / P): ${fmt(res.parallelTime, 4)}` }),
      effPct < 5 && P >= 16
        ? el('span', { className: 'badge-err', textContent: `Bottleneck Alert: ${fmt(effPct, 2)}% core utilization` })
        : null
    ]);

    const maxScale = Number.isFinite(res.maxSpeedupInfinite)
      ? Math.max(res.maxSpeedupInfinite, res.speedup, 2)
      : Math.max(P, res.speedup, 2);

    const speedRows = [
      makeBarRow('Current Speedup S', res.speedup, maxScale, effPct < 10 && P >= 16 ? THEME.amber : THEME.blue, 'x'),
      Number.isFinite(res.maxSpeedupInfinite)
        ? makeBarRow('Ceiling S_max (P->inf)', res.maxSpeedupInfinite, maxScale, THEME.red, 'x')
        : el('div', { className: 'bar-row' }, [
            el('span', { className: 'bar-label', textContent: 'Ceiling S_max (P->inf)' }),
            el('span', { className: 'text-sm text-ok', textContent: 'Unbounded (f = 100%)' }),
            el('span', { className: 'bar-val', textContent: 'inf' })
          ])
    ];

    visualHost.innerHTML = '';
    visualHost.append(
      el('div', { className: 'text-sm fw-bold', textContent: '1 Core (Baseline T = 1.000)' }),
      baselineBar,
      el('div', { className: 'text-sm fw-bold mt-sm', textContent: `${P} Core${P > 1 ? 's' : ''} (Parallelized T_new = ${fmt(res.normalizedTime, 4)})` }),
      parallelBar,
      legend,
      el('div', { className: 'mt-sm' }, speedRows)
    );

    const sMaxTex = Number.isFinite(res.maxSpeedupInfinite)
      ? `${fmt(res.maxSpeedupInfinite, 3)}\\times`
      : '\\infty';

    formulaBox.update([
      `$T_{\\text{new}} = (1 - f) + \\frac{f}{P} = (1 - ${fmt(f, 3)}) + \\frac{${fmt(f, 3)}}{${P}} = ${fmt(res.serialFraction, 4)} + ${fmt(res.parallelTime, 4)} = ${fmt(res.normalizedTime, 4)}$`,
      `$S = \\frac{1}{(1 - f) + f/P} = \\frac{1}{${fmt(res.serialFraction, 4)} + ${fmt(res.parallelTime, 4)}} = \\frac{1}{${fmt(res.normalizedTime, 4)}} = ${fmt(res.speedup, 3)}\\times$`,
      `$S_{\\max} = \\lim_{P \\to \\infty} S = \\frac{1}{1 - f} = \\frac{1}{${fmt(res.serialFraction, 4)}} = ${sMaxTex}$`
    ]);

    const serialSharePct = (res.serialFraction / res.normalizedTime) * 100;
    stats.update([
      { label: 'Parallel Efficiency (S / P)', value: `${fmt(effPct, 2)}%` },
      { label: 'Serial Time Share', value: `${fmt(serialSharePct, 1)}%` },
      { label: 'Speedup Category', value: classifySpeedup(res) }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['amdahl_speedup', 'amdahl_target'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const p1 = pickRandom(AMDAHL_SPEEDUP_PROBLEMS);
    const f1 = p1.parallelPct / 100;
    const res1 = computeAmdahl({ parallelFraction: f1, processors: p1.processors });
    const inp1 = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 5.26' });

    const p2 = pickRandom(AMDAHL_INVERSE_PROBLEMS);
    const inp2 = el('input', { type: 'text', className: 'input-sm', placeholder: p2.kind === 'req_f' ? 'e.g. 90%' : 'e.g. 10' });

    let p2Prompt;
    let p2Btn;
    let p2Check;

    if (p2.kind === 'req_f') {
      const reqF = ((1 - 1 / p2.targetSpeedup) / (1 - 1 / p2.processors)) * 100;
      p2Prompt = `2) Required Parallel Fraction: On a ${p2.processors}-core machine, what percentage f (in %, e.g. 90 or 99.8%) of the computation must be parallelizable to achieve an overall speedup of ${p2.targetSpeedup}x?`;
      p2Btn = 'Check f (%)';
      p2Check = () => {
        const cleaned = String(inp2.value || '').trim().replace(/%$/, '');
        const res = checkNumeric(cleaned, reqF, 0.15);
        if (res.ok) {
          return {
            ok: true,
            msg: `Correct! f = (1 - 1/${p2.targetSpeedup}) / (1 - 1/${p2.processors}) = ${fmt(reqF, 3)}%.`
          };
        }
        if (res.got !== undefined && Math.abs(res.got * 100 - reqF) <= 0.15) {
          return {
            ok: false,
            msg: `Enter f as a percentage (e.g. ${fmt(reqF, 2)}%), not a decimal fraction.`
          };
        }
        return {
          ok: false,
          msg: `Solve 1/${p2.targetSpeedup} = (1 - f) + f/${p2.processors} for f, then convert to %.`
        };
      };
    } else {
      const f2 = p2.parallelPct / 100;
      const sMax2 = 1 / (1 - f2);
      p2Prompt = `2) Infinite-Core Ceiling: A program has ${p2.parallelPct}% parallelizable work (${100 - p2.parallelPct}% serial). What is the maximum possible speedup S_max as P -> infinity?`;
      p2Btn = 'Check S_max';
      p2Check = () => {
        const res = checkNumeric(inp2.value, sMax2, 0.05);
        if (res.ok) {
          return {
            ok: true,
            msg: `Correct! S_max = 1 / (1 - ${fmt(f2, 2)}) = ${fmt(sMax2, 2)}x.`
          };
        }
        return {
          ok: false,
          msg: `As P -> infinity, f/P -> 0, so S_max = 1 / (1 - f).`
        };
      };
    }

    challenges.setItems([
      {
        key: 'amdahl_speedup',
        prompt: `1) A workload has ${p1.parallelPct}% parallelizable work (f = ${fmt(f1, 2)}) and runs on P = ${p1.processors} cores. What is the overall Amdahl speedup S?`,
        controls: [inp1],
        buttonText: 'Check Speedup',
        check: () => {
          const res = checkNumeric(inp1.value, res1.speedup, 0.03);
          if (res.ok) {
            return {
              ok: true,
              msg: `Correct! S = 1 / ((1 - ${fmt(f1, 2)}) + ${fmt(f1, 2)}/${p1.processors}) = ${fmt(res1.speedup, 3)}x.`
            };
          }
          return {
            ok: false,
            msg: `Use S = 1 / ((1 - f) + f/P) with f = ${fmt(f1, 2)} and P = ${p1.processors}.`
          };
        }
      },
      {
        key: 'amdahl_target',
        prompt: p2Prompt,
        controls: [inp2],
        buttonText: p2Btn,
        check: p2Check
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, visualPanel, formulaBox.el, stats.el, challenges.el);
  syncControlsFromState();
  render();
  pickChallenges();
}

/* ============================================================================
 * Exercise 2: Snoopy MESI Cache Coherence & False Sharing Lab
 * ============================================================================ */

function formatAccessShort(acc) {
  return `C${acc.core} ${acc.op} w${acc.wordOffset}`;
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = {
    accesses: MESI_PRESETS[0].accesses.map((a) => ({ ...a })),
    activeStep: 0
  };

  const presetBar = createToggleBar(
    MESI_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: MESI_PRESETS[0].id,
      onSelect: (id) => {
        const p = MESI_PRESETS.find((item) => item.id === id);
        if (!p) return;
        stepper.stop();
        state.accesses = p.accesses.map((a) => ({ ...a }));
        state.activeStep = 0;
        render();
      }
    }
  );

  function appendOp(core, op, wordOffset) {
    stepper.stop();
    state.accesses.push({ core, op, wordOffset });
    presetBar.setActive(null);
    state.activeStep = state.accesses.length;
    render();
  }

  function makeCoreOpRow(wordOffset) {
    const buttons = [];
    for (let c = 0; c < 3; c++) {
      buttons.push(
        btn(`C${c} R`, () => appendOp(c, 'R', wordOffset)),
        btn(`C${c} W`, () => appendOp(c, 'W', wordOffset))
      );
    }
    return el('div', { className: 'toolbar' }, [
      el('span', { className: 'gate-pill', textContent: `Word ${wordOffset}:` }),
      ...buttons
    ]);
  }

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 750,
    onStep: () => {
      if (state.activeStep < state.accesses.length) {
        state.activeStep += 1;
        if (state.activeStep >= state.accesses.length) stepper.stop();
        render();
      } else {
        stepper.stop();
        render();
      }
    },
    onBack: () => {
      stepper.stop();
      if (state.activeStep > 0) {
        state.activeStep -= 1;
        render();
      }
    },
    onReset: () => {
      state.activeStep = 0;
      render();
    }
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Trace Builder (3 Cores Sharing a 4-Word Cache Line) & Stepper' }),
    makeCoreOpRow(0),
    makeCoreOpRow(1),
    el('div', { className: 'toolbar' }, [
      stepper.el,
      btn('Undo Last Op', () => {
        stepper.stop();
        if (state.accesses.length > 0) {
          state.accesses.pop();
          state.activeStep = Math.min(state.activeStep, state.accesses.length);
          presetBar.setActive(null);
          render();
        }
      }),
      btn('Clear Trace', () => {
        stepper.stop();
        state.accesses = [];
        state.activeStep = 0;
        presetBar.setActive(null);
        render();
      }, { variant: 'ghost' })
    ])
  ]);

  const busBanner = el('div', { className: 'mono-block mb-sm' });
  const coresGrid = el('div', { className: 'timing-grid' });
  const traceTableHost = el('div', { className: 'cache-set-table-wrap mt-sm' });

  const visualPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Private Core Caches & Snoopy Bus State' }),
    busBanner,
    coresGrid,
    traceTableHost
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function explainStepRule(st) {
    if (!st) {
      return 'Step 0 (Initial State): All 3 cores start with the 4-word cache line in $I$ (Invalid). Press Step to execute the first core access.';
    }
    const coreLabel = `C${st.core}`;
    const opLabel = st.op === 'R' ? `Read w${st.wordOffset}` : `Write w${st.wordOffset}`;
    if (st.hit && st.busEvent === 'NONE') {
      if (st.prevState === 'E' && st.newState === 'M') {
        return `Silent Upgrade (${coreLabel} ${opLabel}): $${st.prevState} \\to ${st.newState}$ with bus event $\\text{NONE}$ (no other core caches the line).`;
      }
      return `Local Cache Hit (${coreLabel} ${opLabel}): $${st.prevState} \\to ${st.newState}$ via $\\text{LOCAL\\_CACHE}$ (bus event $\\text{NONE}$).`;
    }
    if (st.busEvent === 'UPGRADE_INV') {
      const invStr = st.invalidatedCores.map((k) => `C${k}`).join(', ');
      return `Coherence Upgrade (${coreLabel} ${opLabel}): $${st.prevState} \\to ${st.newState}$ hit locally, broadcasting $\\text{UPGRADE\\_INV}$ to invalidate ${invStr} ($S \\to I$).`;
    }
    if (st.busEvent === 'BUS_RD') {
      const wbNote = st.writeback ? ` (${st.dataSource} supplies modified data + writes back to DRAM, $M \\to S$)` : '';
      return `Read Miss (${coreLabel} ${opLabel}): $${st.prevState} \\to ${st.newState}$ via $\\text{BUS\\_RD}$ from $\\text{${st.dataSource}}$${wbNote}.`;
    }
    const invNote = st.invalidatedCores.length > 0
      ? `, invalidating ${st.invalidatedCores.map((k) => `C${k}`).join(', ')}`
      : '';
    const wbNote = st.writeback ? ` + dirty write-back` : '';
    return `Write Miss (${coreLabel} ${opLabel}): $${st.prevState} \\to ${st.newState}$ via $\\text{BUS\\_RDX}$ from $\\text{${st.dataSource}}$${invNote}${wbNote}.`;
  }

  function renderCoreCards(sim, activeStep) {
    const lastStep = activeStep > 0 ? sim.steps[activeStep - 1] : null;
    const statesNow = lastStep ? lastStep.states : ['I', 'I', 'I'];
    const invalidatedSet = new Set(lastStep ? lastStep.invalidatedCores : []);

    // Track which words each core currently considers touched in its valid line
    const coreTouchedWords = [new Set(), new Set(), new Set()];
    for (let i = 0; i < activeStep; i++) {
      const s = sim.steps[i];
      s.invalidatedCores.forEach((k) => coreTouchedWords[k].clear());
      coreTouchedWords[s.core].add(s.wordOffset);
    }

    coresGrid.innerHTML = '';
    for (let c = 0; c < 3; c++) {
      const stCode = statesNow[c];
      const meta = MESI_STATE_META[stCode];
      const isActor = lastStep && lastStep.core === c;
      const wasInvalidated = invalidatedSet.has(c);

      const cardClasses = ['switch-card'];
      if (isActor) cardClasses.push('cache-way-hit');
      else if (wasInvalidated) cardClasses.push('cache-way-evict');

      const headerBadges = [el('span', { className: meta.badgeClass, textContent: meta.name })];
      if (isActor) {
        headerBadges.push(el('span', { className: 'badge-ok', textContent: `${lastStep.op} w${lastStep.wordOffset}` }));
      }
      if (wasInvalidated) {
        headerBadges.push(el('span', { className: 'badge-err', textContent: 'INVALIDATED' }));
      }

      const wordChips = [0, 1, 2, 3].map((w) => {
        const activeWord = stCode !== 'I' && coreTouchedWords[c].has(w);
        const cls = stCode === 'I'
          ? 'gate-pill text-muted'
          : activeWord
            ? 'gate-pill active'
            : 'gate-pill';
        return el('span', {
          className: cls,
          textContent: activeWord ? `w${w}*` : `w${w}`
        });
      });

      coresGrid.append(
        el('div', { className: cardClasses.join(' ') }, [
          el('div', { className: 'switch-row' }, [
            el('strong', { textContent: `Core ${c} Cache` }),
            el('span', { className: 'inline-label' }, headerBadges)
          ]),
          el('div', { className: 'text-sm text-muted mt-xs', textContent: meta.desc }),
          el('div', { className: 'toolbar mt-xs' }, wordChips)
        ])
      );
    }
  }

  function renderBusBanner(sim, activeStep) {
    busBanner.innerHTML = '';
    if (state.accesses.length === 0) {
      busBanner.append(
        el('span', { className: 'badge-warn', textContent: 'EMPTY TRACE' }),
        ' Click any Core Read/Write button above or choose a preset.'
      );
      return;
    }
    if (activeStep === 0) {
      busBanner.append(
        el('span', { className: 'badge-warn', textContent: `STEP 0 / ${state.accesses.length}` }),
        ' All core caches are Invalid (I). Press Step to begin.'
      );
      return;
    }

    const st = sim.steps[activeStep - 1];
    const hitBadge = el('span', {
      className: st.hit ? 'badge-ok' : 'badge-err',
      textContent: st.hit ? 'HIT' : 'MISS'
    });
    const busBadge = el('span', {
      className: st.busEvent === 'NONE' ? 'badge-ok' : 'badge-warn',
      textContent: `BUS: ${st.busEvent}`
    });
    const srcBadge = el('span', {
      className: 'gate-pill',
      textContent: `SRC: ${st.dataSource}`
    });
    const invBadge = st.invalidatedCores.length > 0
      ? el('span', {
          className: 'badge-err',
          textContent: `INV: ${st.invalidatedCores.map((k) => `C${k}`).join(',')}`
        })
      : null;
    const wbBadge = st.writeback
      ? el('span', { className: 'badge-warn', textContent: 'WRITE-BACK -> DRAM' })
      : null;
    const fsBadge = st.falseSharing
      ? el('span', { className: 'badge-err', textContent: 'FALSE SHARING!' })
      : null;

    busBanner.append(
      `Step ${activeStep}/${state.accesses.length} (${formatAccessShort(st)}: ${st.prevState} -> ${st.newState}) · `,
      hitBadge,
      ' ',
      busBadge,
      ' ',
      srcBadge,
      invBadge ? ' ' : null,
      invBadge,
      wbBadge ? ' ' : null,
      wbBadge,
      fsBadge ? ' ' : null,
      fsBadge
    );
  }

  function renderTraceTable(fullSim, activeStep) {
    traceTableHost.innerHTML = '';
    if (fullSim.steps.length === 0) return;

    const rows = fullSim.steps.map((st, idx) => {
      const revealed = idx < activeStep;
      const isCurrent = idx === activeStep - 1;
      const rowCls = isCurrent ? 'asm-row-active' : revealed ? '' : 'text-muted';

      if (!revealed) {
        return [
          { className: rowCls, text: String(idx + 1) },
          { className: `${rowCls} mono fw-bold`, text: formatAccessShort(st) },
          { className: rowCls, text: 'pending' },
          { className: rowCls, text: '—' },
          { className: rowCls, text: '—' },
          { className: rowCls, text: '—' },
          { className: rowCls, text: '—' }
        ];
      }

      const outcomeNode = el('span', {
        className: st.hit ? 'badge-ok' : 'badge-err',
        textContent: st.hit ? `HIT (${st.prevState}->${st.newState})` : `MISS (${st.prevState}->${st.newState})`
      });
      const busNode = el('span', {
        className: st.busEvent === 'NONE' ? 'badge-ok' : 'badge-warn',
        textContent: st.busEvent
      });
      const notes = [];
      if (st.invalidatedCores.length > 0) {
        notes.push(el('span', { className: 'badge-err', textContent: `Inv ${st.invalidatedCores.map((k) => `C${k}`).join(',')}` }));
      }
      if (st.writeback) {
        notes.push(el('span', { className: 'badge-warn', textContent: 'WB' }));
      }
      if (st.falseSharing) {
        notes.push(el('span', { className: 'badge-err', textContent: 'False Share' }));
      }

      return [
        { className: rowCls, text: String(idx + 1) },
        { className: `${rowCls} mono fw-bold`, text: formatAccessShort(st) },
        outcomeNode,
        busNode,
        { className: `${rowCls} mono`, text: st.dataSource },
        { className: `${rowCls} mono fw-bold`, text: st.states.join(' | ') },
        notes.length > 0 ? el('span', { className: 'inline-label' }, notes) : { className: rowCls, text: '—' }
      ];
    });

    traceTableHost.append(
      createDataTable({
        headers: ['#', 'Access', 'Hit / Transition', 'Bus Event', 'Data Source', 'C0 | C1 | C2', 'Coherence Notes'],
        rows
      })
    );
  }

  function render() {
    const activeSlice = state.accesses.slice(0, state.activeStep);
    const activeSim = simulateMesiCoherence({ numCores: 3, accesses: activeSlice });
    const fullSim = simulateMesiCoherence({ numCores: 3, accesses: state.accesses });

    stepper.sync({
      stepLabel:
        state.activeStep >= state.accesses.length
          ? 'Done'
          : `Step (${state.activeStep}/${state.accesses.length})`,
      stepDisabled: state.activeStep >= state.accesses.length || state.accesses.length === 0,
      backDisabled: state.activeStep <= 0,
      playDisabled: state.accesses.length === 0,
      atEnd: state.activeStep >= state.accesses.length
    });

    renderBusBanner(activeSim, state.activeStep);
    renderCoreCards(activeSim, state.activeStep);
    renderTraceTable(fullSim, state.activeStep);

    const busRdCount = activeSim.steps.filter((s) => s.busEvent === 'BUS_RD').length;
    const busRdxCount = activeSim.steps.filter((s) => s.busEvent === 'BUS_RDX').length;
    const upgInvCount = activeSim.steps.filter((s) => s.busEvent === 'UPGRADE_INV').length;
    const currentStepObj = state.activeStep > 0 ? activeSim.steps[state.activeStep - 1] : null;

    formulaBox.update([
      explainStepRule(currentStepObj),
      `$\\text{BusTx} = N_{\\text{BUS\\_RD}} + N_{\\text{BUS\\_RDX}} + N_{\\text{UPGRADE\\_INV}} = ${busRdCount} + ${busRdxCount} + ${upgInvCount} = ${activeSim.busTransactions},\\quad \\text{Invalidations} = ${activeSim.invalidations},\\quad \\text{Write-Backs} = ${activeSim.writebacks}$`
    ]);

    stats.update([
      { label: 'Active Step', value: `${state.activeStep} / ${state.accesses.length}` },
      { label: 'Hit / Miss Count', value: `${activeSim.hits} H / ${activeSim.misses} M` },
      { label: 'Cache-Line Size', value: '4 words (16 B)' },
      {
        label: 'False Sharing Events',
        value: activeSim.falseSharingEvents > 0
          ? `${activeSim.falseSharingEvents} (Ping-Pong!)`
          : '0'
      }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['mesi_transition', 'false_sharing'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex2')
  });

  function pickChallenges() {
    const p1 = pickRandom(MESI_TRANSITION_PROBLEMS);
    const sim1 = simulateMesiCoherence({ numCores: 3, accesses: p1.accesses });
    const last1 = sim1.steps[sim1.steps.length - 1];
    const expectedState1 = sim1.finalStates[p1.targetCore];
    const expectedBus1 = last1.busEvent;

    const stateSel1 = el('select', { 'aria-label': 'Resulting MESI state' }, [
      el('option', { value: '', textContent: 'Select State...' }),
      el('option', { value: 'M', textContent: 'M (Modified)' }),
      el('option', { value: 'E', textContent: 'E (Exclusive)' }),
      el('option', { value: 'S', textContent: 'S (Shared)' }),
      el('option', { value: 'I', textContent: 'I (Invalid)' })
    ]);

    const busSel1 = el('select', { 'aria-label': 'Snoopy bus event' }, [
      el('option', { value: '', textContent: 'Select Bus Event...' }),
      el('option', { value: 'NONE', textContent: 'NONE (silent / local)' }),
      el('option', { value: 'BUS_RD', textContent: 'BUS_RD' }),
      el('option', { value: 'BUS_RDX', textContent: 'BUS_RDX' }),
      el('option', { value: 'UPGRADE_INV', textContent: 'UPGRADE_INV' })
    ]);

    const p2 = pickRandom(FALSE_SHARING_PROBLEMS);
    const sim2 = simulateMesiCoherence({ numCores: 3, accesses: p2.accesses });

    const fsCountInp = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'e.g. 3'
    });
    const fsReasonSel = el('select', { 'aria-label': 'False sharing cause' }, [
      el('option', { value: '', textContent: 'Select Reason...' }),
      el('option', {
        value: 'line_granularity',
        textContent: 'Coherence tracks whole cache lines (4 words), so writes to distinct words still invalidate'
      }),
      el('option', {
        value: 'word_granularity',
        textContent: 'Coherence tracks individual words, so cores are colliding on the same word'
      }),
      el('option', {
        value: 'read_only',
        textContent: 'Read hits broadcast BUS_RDX even when no core writes'
      })
    ]);

    challenges.setItems([
      {
        key: 'mesi_transition',
        prompt: p1.prompt,
        controls: [
          el('label', { className: 'inline-label' }, [`C${p1.targetCore} State:`, stateSel1]),
          el('label', { className: 'inline-label' }, ['Bus Event:', busSel1])
        ],
        buttonText: 'Check MESI Step',
        check: () => {
          if (!stateSel1.value || !busSel1.value) {
            return { ok: false, msg: 'Select both the resulting MESI state and the snoopy bus event.' };
          }
          if (stateSel1.value === expectedState1 && busSel1.value === expectedBus1) {
            return {
              ok: true,
              msg: `Correct! Core ${p1.targetCore} ends in ${expectedState1} and the final bus event is ${expectedBus1}.`
            };
          }
          return {
            ok: false,
            msg: p1.hint
          };
        }
      },
      {
        key: 'false_sharing',
        prompt: `2) False Sharing Diagnosis: Consider the trace "${p2.desc}" on a shared 4-word cache line (starting all Invalid). How many false-sharing events occur, and why do invalidations still happen when cores touch different word offsets?`,
        controls: [
          el('label', { className: 'inline-label' }, ['False Sharing Events:', fsCountInp]),
          fsReasonSel
        ],
        buttonText: 'Check False Sharing',
        check: () => {
          const numCheck = checkNumeric(fsCountInp.value, sim2.falseSharingEvents, 0.01);
          if (!fsReasonSel.value) {
            return { ok: false, msg: 'Enter the false-sharing count and select the architectural reason.' };
          }
          if (numCheck.ok && fsReasonSel.value === 'line_granularity') {
            return {
              ok: true,
              msg: `Correct! ${sim2.falseSharingEvents} false-sharing events occur (${sim2.invalidations} invalidations, ${sim2.writebacks} write-backs) because MESI tracks entire 4-word cache lines, not individual words.`
            };
          }
          if (!numCheck.ok) {
            return {
              ok: false,
              msg: `Count each step where a core writes a word offset and invalidates another core whose prior access on that same cache line touched a different word offset (hint: the very first write has no prior sharer to invalidate).`
            };
          }
          return {
            ok: false,
            msg: `Check the granularity of MESI coherence in Key Concepts: coherence operates on 4-word cache lines, not individual words.`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, visualPanel, formulaBox.el, stats.el, challenges.el);
  render();
  pickChallenges();
}
