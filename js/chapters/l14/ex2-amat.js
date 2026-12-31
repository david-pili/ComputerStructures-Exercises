/* Exercise 2: Average Memory Access Time (AMAT) Explorer (c14s1v6) */
import { el, THEME } from '../../core/dom.js';
import { computeAmat } from '../../core/memory.js';
import { checkNumeric, fmt, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const AMAT_PRESETS = [
  {
    id: 'spec2000',
    label: 'L14 Baseline (97.5% Hit)',
    twoLevel: false,
    hitTime: 4,
    hitRatePct: 97.5,
    missPenalty: 100,
    l2HitTime: 10,
    l2HitRatePct: 80,
    l2MissPenalty: 100
  },
  {
    id: 'target5',
    label: 'L14 Target 5 cyc (99% Hit)',
    twoLevel: false,
    hitTime: 4,
    hitRatePct: 99,
    missPenalty: 100,
    l2HitTime: 10,
    l2HitRatePct: 80,
    l2MissPenalty: 100
  },
  {
    id: 'break_even',
    label: 'Break It: Break-Even (4% Hit)',
    twoLevel: false,
    hitTime: 4,
    hitRatePct: 4,
    missPenalty: 100,
    l2HitTime: 10,
    l2HitRatePct: 80,
    l2MissPenalty: 100
  },
  {
    id: 'worse_dram',
    label: 'Break It: Slower Than DRAM (0% Hit)',
    twoLevel: false,
    hitTime: 4,
    hitRatePct: 0,
    missPenalty: 100,
    l2HitTime: 10,
    l2HitRatePct: 80,
    l2MissPenalty: 100
  },
  {
    id: 'two_level',
    label: '2-Level Hierarchy (L1 + L2)',
    twoLevel: true,
    hitTime: 1,
    hitRatePct: 90,
    missPenalty: 100,
    l2HitTime: 10,
    l2HitRatePct: 80,
    l2MissPenalty: 100
  }
];

const AMAT_PROBLEMS = [
  { twoLevel: false, hitTime: 4, hitRatePct: 95, missPenalty: 80 },
  { twoLevel: false, hitTime: 2, hitRatePct: 96, missPenalty: 100 },
  { twoLevel: false, hitTime: 1, hitRatePct: 98, missPenalty: 120 },
  { twoLevel: true, hitTime: 1, hitRatePct: 90, l2HitTime: 10, l2HitRatePct: 80, l2MissPenalty: 100 },
  { twoLevel: true, hitTime: 2, hitRatePct: 95, l2HitTime: 12, l2HitRatePct: 75, l2MissPenalty: 120 },
  { twoLevel: true, hitTime: 1, hitRatePct: 92, l2HitTime: 8, l2HitRatePct: 85, l2MissPenalty: 100 }
];

const TARGET_HIT_PROBLEMS = [
  { hitTime: 4, missPenalty: 100, targetAmat: 5, isBreakEven: false },
  { hitTime: 4, missPenalty: 100, targetAmat: 100, isBreakEven: true },
  { hitTime: 2, missPenalty: 80, targetAmat: 4, isBreakEven: false },
  { hitTime: 1, missPenalty: 100, targetAmat: 3, isBreakEven: false },
  { hitTime: 3, missPenalty: 120, targetAmat: 6, isBreakEven: false },
  { hitTime: 5, missPenalty: 100, targetAmat: 100, isBreakEven: true }
];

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
    el('span', { className: 'inline-label' }, [num, unit ? el('span', { className: 'text-muted text-sm', textContent: unit }) : null])
  ]);

  return {
    row,
    setValue: (v) => {
      range.value = String(v);
      num.value = String(v);
    }
  };
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = { ...AMAT_PRESETS[0] };

  const presetBar = createToggleBar(
    AMAT_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: AMAT_PRESETS[0].id,
      onSelect: (id) => {
        const p = AMAT_PRESETS.find((item) => item.id === id);
        if (!p) return;
        Object.assign(state, p);
        syncControlsFromState();
        render();
      }
    }
  );

  const levelBar = createToggleBar(
    [
      { value: '1', label: '1-Level (L1 + DRAM)' },
      { value: '2', label: '2-Level (L1 + L2 + DRAM)' }
    ],
    {
      initialValue: '1',
      onSelect: (val) => {
        state.twoLevel = val === '2';
        presetBar.setActive(null);
        syncControlsFromState();
        render();
      }
    }
  );

  const ctrlL1Hit = makePairedControl({
    label: 'L1 Hit Time (t_hit1)',
    min: 1,
    max: 20,
    step: 0.5,
    value: state.hitTime,
    unit: 'cyc',
    onChange: (v) => {
      state.hitTime = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlL1Rate = makePairedControl({
    label: 'L1 Hit Rate (h1)',
    min: 0,
    max: 100,
    step: 0.5,
    value: state.hitRatePct,
    unit: '%',
    onChange: (v) => {
      state.hitRatePct = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlL1Miss = makePairedControl({
    label: 'Miss Penalty (t_miss)',
    min: 10,
    max: 300,
    step: 5,
    value: state.missPenalty,
    unit: 'cyc',
    onChange: (v) => {
      state.missPenalty = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlL2Hit = makePairedControl({
    label: 'L2 Hit Time (t_hit2)',
    min: 2,
    max: 40,
    step: 1,
    value: state.l2HitTime,
    unit: 'cyc',
    onChange: (v) => {
      state.l2HitTime = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlL2Rate = makePairedControl({
    label: 'L2 Local Hit Rate (h2)',
    min: 0,
    max: 100,
    step: 1,
    value: state.l2HitRatePct,
    unit: '%',
    onChange: (v) => {
      state.l2HitRatePct = v;
      presetBar.setActive(null);
      render();
    }
  });

  const ctrlL2Miss = makePairedControl({
    label: 'DRAM Penalty (t_miss2)',
    min: 20,
    max: 300,
    step: 5,
    value: state.l2MissPenalty,
    unit: 'cyc',
    onChange: (v) => {
      state.l2MissPenalty = v;
      presetBar.setActive(null);
      render();
    }
  });

  const l1OnlyWrap = el('div', null, [ctrlL1Miss.row]);
  const l2Wrap = el('div', null, [ctrlL2Hit.row, ctrlL2Rate.row, ctrlL2Miss.row]);

  function syncControlsFromState() {
    levelBar.setActive(state.twoLevel ? '2' : '1');
    ctrlL1Hit.setValue(state.hitTime);
    ctrlL1Rate.setValue(state.hitRatePct);
    ctrlL1Miss.setValue(state.missPenalty);
    ctrlL2Hit.setValue(state.l2HitTime);
    ctrlL2Rate.setValue(state.l2HitRatePct);
    ctrlL2Miss.setValue(state.l2MissPenalty);
    l1OnlyWrap.classList.toggle('hidden', state.twoLevel);
    l2Wrap.classList.toggle('hidden', !state.twoLevel);
  }

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Hierarchy Depth & Timing Parameters' }),
    levelBar.el,
    ctrlL1Hit.row,
    ctrlL1Rate.row,
    l1OnlyWrap,
    l2Wrap
  ]);

  const visualHost = el('div');
  const visualPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Latency Breakdown & Uncached DRAM Comparison' }),
    visualHost
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function makeStackedSeg(label, pct, bgColor) {
    const seg = el('div', { className: 'stacked-seg', textContent: pct >= 12 ? label : '' });
    seg.style.width = `${Math.max(0, pct)}%`;
    seg.style.backgroundColor = bgColor;
    seg.title = label;
    return seg;
  }

  function makeBarRow(label, value, maxVal, fillColor, suffix = 'cyc') {
    const track = el('div', { className: 'progress-track progress-track-md' });
    const fill = el('div', { className: 'progress-fill' });
    const pct = maxVal > 0 ? clamp((value / maxVal) * 100, 0, 100) : 0;
    fill.style.width = `${pct}%`;
    fill.style.background = fillColor;
    track.append(fill);

    return el('div', { className: 'bar-row' }, [
      el('span', { className: 'bar-label', textContent: label }),
      track,
      el('span', { className: 'bar-val', textContent: `${fmt(value, 2)} ${suffix}` })
    ]);
  }

  function render() {
    const mr1 = clamp(1 - state.hitRatePct / 100, 0, 1);
    const mr2 = clamp(1 - state.l2HitRatePct / 100, 0, 1);

    const res = state.twoLevel
      ? computeAmat({
          hitTime: state.hitTime,
          missRate: mr1,
          l2HitTime: state.l2HitTime,
          l2MissRate: mr2,
          l2MissPenalty: state.l2MissPenalty
        })
      : computeAmat({
          hitTime: state.hitTime,
          missRate: mr1,
          missPenalty: state.missPenalty
        });

    const dramTime = state.twoLevel ? state.l2MissPenalty : state.missPenalty;
    const l2Contrib = state.twoLevel ? mr1 * state.l2HitTime : 0;
    const dramContrib = state.twoLevel ? mr1 * mr2 * state.l2MissPenalty : mr1 * state.missPenalty;
    const totalMissContrib = l2Contrib + dramContrib;

    const totalAmat = Math.max(res.amat, 1e-9);
    const hitSegPct = (state.hitTime / totalAmat) * 100;
    const l2SegPct = (l2Contrib / totalAmat) * 100;
    const dramSegPct = (dramContrib / totalAmat) * 100;

    const isSlower = res.amat > dramTime + 1e-9;
    const isBreakEven = Math.abs(res.amat - dramTime) <= 1e-6;
    const dramColor = isSlower || isBreakEven ? THEME.red : THEME.amber;

    const stacked = el('div', { className: 'stacked-bar' }, [
      makeStackedSeg(`L1 Hit: ${fmt(state.hitTime, 2)}`, hitSegPct, THEME.green),
      state.twoLevel ? makeStackedSeg(`L2 Hit: ${fmt(l2Contrib, 2)}`, l2SegPct, THEME.blue) : null,
      makeStackedSeg(`DRAM Miss: ${fmt(dramContrib, 2)}`, dramSegPct, dramColor)
    ]);

    const legend = el('div', { className: 'toolbar mt-xs' }, [
      el('span', { className: 'badge-ok', textContent: `L1 Hit: ${fmt(state.hitTime, 2)} cyc` }),
      state.twoLevel
        ? el('span', { className: 'gate-pill', textContent: `L2 Contrib: ${fmt(l2Contrib, 2)} cyc` })
        : null,
      el('span', {
        className: isSlower ? 'badge-err' : 'badge-warn',
        textContent: `DRAM Contrib: ${fmt(dramContrib, 2)} cyc`
      })
    ]);

    const maxBar = Math.max(dramTime, res.amat, state.hitTime, 1);
    const compBars = el('div', { className: 'mt-sm' }, [
      makeBarRow('100% Hit Ideal', state.hitTime, maxBar, THEME.green),
      makeBarRow('Current AMAT', res.amat, maxBar, isSlower ? THEME.red : isBreakEven ? THEME.amber : THEME.blue),
      makeBarRow('Uncached DRAM', dramTime, maxBar, THEME.slate)
    ]);

    visualHost.innerHTML = '';
    visualHost.append(stacked, legend, compBars);

    const lines = [];
    if (state.twoLevel) {
      lines.push(
        `$\\text{MR}_1 = 1 - ${fmt(1 - mr1, 4)} = ${fmt(mr1, 4)},\\quad \\text{MR}_2 = 1 - ${fmt(1 - mr2, 4)} = ${fmt(mr2, 4)}$`
      );
      lines.push(
        `$\\text{AMAT}_2 = t_{\\text{hit},2} + \\text{MR}_2 \\cdot t_{\\text{miss},2} = ${fmt(state.l2HitTime, 2)} + ${fmt(mr2, 4)} \\cdot ${fmt(state.l2MissPenalty, 2)} = ${fmt(res.effectiveMissPenalty, 3)}\\text{ cyc}$`
      );
      lines.push(
        `$\\text{AMAT}_1 = t_{\\text{hit},1} + \\text{MR}_1 \\cdot \\text{AMAT}_2 = ${fmt(state.hitTime, 2)} + ${fmt(mr1, 4)} \\cdot ${fmt(res.effectiveMissPenalty, 3)} = ${fmt(state.hitTime, 2)} + ${fmt(totalMissContrib, 3)} = ${fmt(res.amat, 3)}\\text{ cyc}$`
      );
    } else {
      lines.push(`$\\text{MR}_1 = 1 - h_1 = 1 - ${fmt(1 - mr1, 4)} = ${fmt(mr1, 4)}$`);
      lines.push(
        `$\\text{AMAT} = t_{\\text{hit}} + \\text{MR}_1 \\cdot t_{\\text{miss}} = ${fmt(state.hitTime, 2)} + ${fmt(mr1, 4)} \\cdot ${fmt(state.missPenalty, 2)} = ${fmt(state.hitTime, 2)} + ${fmt(totalMissContrib, 3)} = ${fmt(res.amat, 3)}\\text{ cyc}$`
      );
    }
    formulaBox.update(lines);

    const speedup = dramTime / res.amat;
    const speedupLabel = isSlower
      ? `${fmt(speedup, 2)}x (SLOWER than DRAM!)`
      : isBreakEven
        ? '1.00x (Break-even)'
        : `${fmt(speedup, 2)}x faster`;

    const effPen = res.effectiveMissPenalty;
    const breakEvenMr = effPen > 0 ? clamp((dramTime - state.hitTime) / effPen, 0, 1) : 1;
    const breakEvenHitPct = (1 - breakEvenMr) * 100;

    stats.update([
      { label: 'Speedup vs. Uncached', value: speedupLabel },
      { label: 'Break-Even L1 Hit Rate', value: `${fmt(breakEvenHitPct, 2)}%` },
      { label: 'L1 Hit Share of AMAT', value: `${fmt(hitSegPct, 1)}%` },
      { label: 'Miss Latency Share', value: `${fmt(100 - hitSegPct, 1)}%` }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['amat_calc', 'hit_rate_solve'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex2')
  });

  function pickChallenges() {
    const p1 = pickRandom(AMAT_PROBLEMS);
    const mr1 = (100 - p1.hitRatePct) / 100;
    const mr2 = p1.twoLevel ? (100 - p1.l2HitRatePct) / 100 : 0;
    const expected1 = p1.twoLevel
      ? computeAmat({
          hitTime: p1.hitTime,
          missRate: mr1,
          l2HitTime: p1.l2HitTime,
          l2MissRate: mr2,
          l2MissPenalty: p1.l2MissPenalty
        }).amat
      : computeAmat({
          hitTime: p1.hitTime,
          missRate: mr1,
          missPenalty: p1.missPenalty
        }).amat;

    const p1Prompt = p1.twoLevel
      ? `1) A 2-level cache has L1 hit time ${p1.hitTime} cyc with ${p1.hitRatePct}% L1 hit rate, backed by an L2 cache with ${p1.l2HitTime} cyc hit time, ${p1.l2HitRatePct}% local L2 hit rate, and ${p1.l2MissPenalty} cyc DRAM miss penalty. What is the overall AMAT (in cycles)?`
      : `1) A 1-level cache has hit time ${p1.hitTime} cyc, hit rate ${p1.hitRatePct}% (miss rate ${fmt(mr1 * 100, 1)}%), and miss penalty ${p1.missPenalty} cyc. What is the AMAT (in cycles)?`;

    const amatInp = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 6.5' });

    const p2 = pickRandom(TARGET_HIT_PROBLEMS);
    const expectedMr2 = (p2.targetAmat - p2.hitTime) / p2.missPenalty;
    const expectedHitPct2 = (1 - expectedMr2) * 100;

    const p2Prompt = p2.isBreakEven
      ? `2) Break-Even Hit Rate: A cache takes ${p2.hitTime} cyc on a hit, while uncached DRAM takes ${p2.missPenalty} cyc (miss penalty = ${p2.missPenalty} cyc). What minimum L1 hit rate (in %, e.g. 4 or 4%) is needed to break even (AMAT = ${p2.targetAmat} cyc)?`
      : `2) Target AMAT: A cache takes ${p2.hitTime} cyc on a hit with a ${p2.missPenalty} cyc miss penalty. What L1 hit rate (in %, e.g. 99 or 99%) is required to achieve an AMAT of ${p2.targetAmat} cyc?`;

    const hitInp = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 99%' });

    challenges.setItems([
      {
        key: 'amat_calc',
        prompt: p1Prompt,
        controls: [amatInp],
        buttonText: 'Check AMAT',
        check: () => {
          const res = checkNumeric(amatInp.value, expected1, 0.02);
          if (res.ok) {
            return {
              ok: true,
              msg: `Correct! AMAT = ${fmt(expected1, 3)} cycles.`
            };
          }
          return {
            ok: false,
            msg: p1.twoLevel
              ? `Compute AMAT2 = t_hit2 + MR2 * t_miss2 first, then AMAT1 = t_hit1 + MR1 * AMAT2 (with MR = 1 - h).`
              : `Use AMAT = t_hit + (1 - h) * t_miss.`
          };
        }
      },
      {
        key: 'hit_rate_solve',
        prompt: p2Prompt,
        controls: [hitInp],
        buttonText: 'Check Hit Rate',
        check: () => {
          const cleaned = String(hitInp.value || '').trim().replace(/%$/, '');
          const res = checkNumeric(cleaned, expectedHitPct2, 0.05);
          if (res.ok) {
            return {
              ok: true,
              msg: `Correct! MR = (${p2.targetAmat} - ${p2.hitTime}) / ${p2.missPenalty} = ${fmt(expectedMr2, 4)}, so h = 1 - MR = ${fmt(expectedHitPct2, 2)}%.`
            };
          }
          if (res.got !== undefined && Math.abs(res.got * 100 - expectedHitPct2) <= 0.05) {
            return {
              ok: false,
              msg: `Enter the hit rate as a percentage (e.g. ${fmt(expectedHitPct2, 2)}%), not a decimal fraction.`
            };
          }
          return {
            ok: false,
            msg: `Solve ${p2.hitTime} + (1 - h) * ${p2.missPenalty} = ${p2.targetAmat} for h, then convert to %.`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, visualPanel, formulaBox.el, stats.el, challenges.el);
  syncControlsFromState();
  render();
  pickChallenges();
}
