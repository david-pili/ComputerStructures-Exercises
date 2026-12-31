/* Exercise 2: Synchronous & Self-Timed Handshake Lab (c7s1v5 - c7s1v6) */
import { el, svgEl, setFeedback, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { simulateHandshakeTrace } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { renderWaveformSvg } from '../../components/waveform.js';

const MODE_OPTIONS = [
  { value: 'sync', label: 'Synchronous (CLK)' },
  { value: 'async-4phase', label: 'Self-Timed 4-Phase' },
  { value: 'fork-join', label: 'Fork-Join Sync' }
];

const MODE_META = {
  sync: {
    title: 'Synchronous (CLK)',
    sampling: 'Rising CLK edge',
    scope: 'Modular local flow, global CLK'
  },
  'async-4phase': {
    title: 'Self-Timed 4-Phase',
    sampling: 'Transition signaling',
    scope: 'Special units (e.g. int div)'
  },
  'fork-join': {
    title: 'Fork-Join Sync',
    sampling: 'All-high & all-low join',
    scope: 'Multi-branch self-timed'
  }
};

const HANDSHAKE_CHALLENGES = [
  {
    id: 'fj_2_4',
    mode: 'fork-join',
    delayB: 2,
    delayC: 4,
    prompt:
      'In Fork-Join Sync with branch delays d_B = 2 and d_C = 4 (HERE-IS-X↑ at t = 1; yellow join adds 1 unit after both GOT-X signals assert), at what time t_xfer does JOIN_GOT-X assert high, and when may upstream A start the next HERE-IS-X↑?',
    condAnswer: 'join_low',
    condOptions: [
      { value: 'join_low', label: 'Only after JOIN_GOT-X returns to 0 (both B and C low)' },
      { value: 'fast_hi', label: 'As soon as faster branch B asserts B_GOT-X↑' },
      { value: 'join_hi', label: 'Immediately when JOIN_GOT-X asserts 1' }
    ]
  },
  {
    id: 'fj_5_2',
    mode: 'fork-join',
    delayB: 5,
    delayC: 2,
    prompt:
      'In Fork-Join Sync with branch delays d_B = 5 and d_C = 2 (HERE-IS-X↑ at t = 1; yellow join adds 1 unit after both GOT-X signals assert), at what time t_xfer does JOIN_GOT-X assert high, and when may upstream A start the next HERE-IS-X↑?',
    condAnswer: 'join_low',
    condOptions: [
      { value: 'join_low', label: 'Only after JOIN_GOT-X returns to 0 (both B and C low)' },
      { value: 'fast_hi', label: 'As soon as faster branch C asserts C_GOT-X↑' },
      { value: 'join_hi', label: 'Immediately when JOIN_GOT-X asserts 1' }
    ]
  },
  {
    id: 'a4_3',
    mode: 'async-4phase',
    delayB: 3,
    prompt:
      'In a Self-Timed 4-Phase handshake with downstream delay d_B = 3 (HERE-IS-X↑ at t = 1), at what time t_xfer does GOT-X assert high (Phase 2), and which event completes Phase 4?',
    condAnswer: 'got_low',
    condOptions: [
      { value: 'got_low', label: 'Downstream deasserts GOT-X↓ after seeing HERE-IS-X = 0' },
      { value: 'here_hi', label: 'Upstream asserts HERE-IS-X↑ to begin data transfer' },
      { value: 'got_hi', label: 'Downstream asserts GOT-X↑ upon consuming data' }
    ]
  },
  {
    id: 'a4_4',
    mode: 'async-4phase',
    delayB: 4,
    prompt:
      'In a Self-Timed 4-Phase handshake with downstream delay d_B = 4 (HERE-IS-X↑ at t = 1), at what time t_xfer does GOT-X assert high (Phase 2), and which event completes Phase 4?',
    condAnswer: 'got_low',
    condOptions: [
      { value: 'got_low', label: 'Downstream deasserts GOT-X↓ after seeing HERE-IS-X = 0' },
      { value: 'here_hi', label: 'Upstream asserts HERE-IS-X↑ to begin data transfer' },
      { value: 'got_hi', label: 'Downstream asserts GOT-X↑ upon consuming data' }
    ]
  }
];

const TRADEOFF_CHALLENGES = [
  {
    id: 'div_80',
    pFast: 0.8,
    tFast: 4,
    tSlow: 24,
    prompt:
      'A processing stage finishes in 4 ns on 80% of inputs and 24 ns (worst case) on 20% of inputs. Compute the self-timed average time L_avg (ns), speedup over a fixed worst-case clock (T_worst / L_avg), and select the c7s1v6 design conclusion.'
  },
  {
    id: 'div_75',
    pFast: 0.75,
    tFast: 5,
    tSlow: 25,
    prompt:
      'An integer divider finishes in 5 ns on 75% of inputs and 25 ns (worst case) on 25% of inputs. Compute the self-timed average time L_avg (ns), speedup over a fixed worst-case clock (T_worst / L_avg), and select the c7s1v6 design conclusion.'
  },
  {
    id: 'div_70',
    pFast: 0.7,
    tFast: 6,
    tSlow: 16,
    prompt:
      'A stage finishes in 6 ns on 70% of inputs and 16 ns (worst case) on 30% of inputs. Compute the self-timed average time L_avg (ns), speedup over a fixed worst-case clock (T_worst / L_avg), and select the c7s1v6 design conclusion.'
  },
  {
    id: 'div_85',
    pFast: 0.85,
    tFast: 2,
    tSlow: 22,
    prompt:
      'A stage finishes in 2 ns on 85% of inputs and 22 ns (worst case) on 15% of inputs. Compute the self-timed average time L_avg (ns), speedup over a fixed worst-case clock (T_worst / L_avg), and select the c7s1v6 design conclusion.'
  }
];

const CONCLUSION_OPTIONS = [
  {
    value: 'selective',
    label: 'Reserve async for special cases (e.g. int division); large CPUs prefer synchronous clocks / local handshakes'
  },
  {
    value: 'varclk',
    label: 'Dynamically adjust the global system clock period every cycle across the entire chip'
  },
  {
    value: 'allasync',
    label: 'Replace all clocked registers in modern computers with provably reliable global async logic'
  }
];

function sampleSignalAt(segments, t) {
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (t >= s.start - 1e-9 && t < s.end - 1e-9) return s.value;
  }
  return segments.length ? segments[segments.length - 1].value : 0;
}

function makeWireMarker(id, color) {
  return svgEl(
    'marker',
    {
      id,
      markerWidth: '8',
      markerHeight: '8',
      refX: '6',
      refY: '4',
      orient: 'auto'
    },
    svgEl('path', { d: 'M0,1 L7,4 L0,7 Z', fill: color })
  );
}

function renderHandshakeDiagram(trace, stepIdx) {
  const svg = svgEl('svg', { viewBox: '0 0 680 156', width: '100%' });
  svg.append(
    svgEl('defs', null, [
      makeWireMarker('hs-arrow-idle', THEME.ink),
      makeWireMarker('hs-arrow-red', THEME.red),
      makeWireMarker('hs-arrow-muted', THEME.edgeGray)
    ])
  );

  const curPhase = stepIdx > 0 ? trace.phases[stepIdx - 1] : null;
  const sampleT = curPhase
    ? trace.mode === 'sync' && curPhase.signal === 'TRANSFER'
      ? curPhase.time - 0.1
      : curPhase.time + 0.05
    : 0.25;

  const sigVal = (name) => {
    const sig = trace.signals.find((s) => s.name === name);
    return sig ? sampleSignalAt(sig.segments, sampleT) === 1 : false;
  };

  const drawWire = (x1, y1, x2, y2, active, label, labelYOffset = -7) => {
    const stroke = active ? THEME.red : THEME.ink;
    const marker = active ? 'url(#hs-arrow-red)' : 'url(#hs-arrow-idle)';
    svg.append(
      svgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke,
        'stroke-width': active ? '2.8' : '2',
        'marker-end': marker
      }),
      svgEl(
        'text',
        {
          x: (x1 + x2) / 2,
          y: (y1 + y2) / 2 + labelYOffset,
          'text-anchor': 'middle',
          'font-size': '10.5',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: active ? THEME.redDark : THEME.ink
        },
        label
      )
    );
  };

  const drawModule = (x, y, w, h, title, sub, fill = THEME.surface || THEME.white, stroke = THEME.slate) => {
    svg.append(
      svgEl('rect', {
        x,
        y,
        width: w,
        height: h,
        rx: '8',
        fill,
        stroke,
        'stroke-width': '2'
      }),
      svgEl(
        'text',
        {
          x: x + w / 2,
          y: y + h / 2 - (sub ? 4 : -4),
          'text-anchor': 'middle',
          'font-size': '14',
          'font-weight': '700',
          fill: THEME.ink
        },
        title
      )
    );
    if (sub) {
      svg.append(
        svgEl(
          'text',
          {
            x: x + w / 2,
            y: y + h / 2 + 13,
            'text-anchor': 'middle',
            'font-size': '10.5',
            fill: THEME.muted
          },
          sub
        )
      );
    }
  };

  if (trace.mode !== 'fork-join') {
    const hereOn = sigVal('HERE-IS-X');
    const gotOn = sigVal('GOT-X');
    const isSync = trace.mode === 'sync';

    drawModule(64, 34, 128, 76, 'Stage A', 'Upstream', THEME.white, THEME.blue);
    drawModule(488, 34, 128, 76, 'Stage B', `Delay d_B = ${trace.delayB}`, THEME.white, THEME.green);

    // Data bus
    svg.append(
      svgEl('line', {
        x1: 192,
        y1: 50,
        x2: 482,
        y2: 50,
        stroke: THEME.edgeGray,
        'stroke-width': '3',
        'marker-end': 'url(#hs-arrow-muted)'
      }),
      svgEl(
        'text',
        {
          x: 340,
          y: 43,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          fill: THEME.muted
        },
        'DATA'
      )
    );

    drawWire(192, 74, 482, 74, hereOn, `HERE-IS-X = ${hereOn ? 1 : 0}`, -6);
    drawWire(488, 98, 198, 98, gotOn, `GOT-X = ${gotOn ? 1 : 0}`, 14);

    if (isSync) {
      svg.append(
        svgEl('rect', {
          x: 276,
          y: 122,
          width: 128,
          height: 24,
          rx: '12',
          fill: THEME.amberPale,
          stroke: THEME.amberEdge,
          'stroke-width': '1.5'
        }),
        svgEl(
          'text',
          {
            x: 340,
            y: 138,
            'text-anchor': 'middle',
            'font-size': '10.5',
            'font-weight': '700',
            fill: THEME.amberDark
          },
          'Global Rising CLK'
        )
      );
    } else {
      svg.append(
        svgEl('rect', {
          x: 246,
          y: 122,
          width: 188,
          height: 24,
          rx: '12',
          fill: THEME.blueSoft,
          stroke: THEME.blue,
          'stroke-width': '1.5'
        }),
        svgEl(
          'text',
          {
            x: 340,
            y: 138,
            'text-anchor': 'middle',
            'font-size': '10.5',
            'font-weight': '700',
            fill: THEME.blue
          },
          'Clock-Free 4-Phase Transition'
        )
      );
    }
    return svg;
  }

  // Fork-Join diagram with yellow join combiner
  const hereOn = sigVal('HERE-IS-X');
  const bGotOn = sigVal('B_GOT-X');
  const cGotOn = sigVal('C_GOT-X');
  const joinOn = sigVal('JOIN_GOT-X');

  drawModule(30, 42, 108, 72, 'Stage A', 'Upstream', THEME.white, THEME.blue);
  drawModule(236, 38, 122, 80, 'Yellow Join', 'AND ↑ / NOR ↓', THEME.amberPale, THEME.amberEdge);
  drawModule(498, 14, 146, 54, 'Stage B', `Delay d_B = ${trace.delayB}`, THEME.white, THEME.green);
  drawModule(498, 88, 146, 54, 'Stage C', `Delay d_C = ${trace.delayC}`, THEME.white, THEME.purple);

  drawWire(138, 60, 230, 60, hereOn, 'HERE-IS-X', -6);
  drawWire(236, 98, 144, 98, joinOn, 'JOIN_GOT-X', 13);

  // Fork HERE-IS-X from yellow box to B and C
  drawWire(358, 56, 492, 32, hereOn, 'HERE-IS-X', -6);
  drawWire(358, 64, 492, 104, hereOn, '', -6);

  // Return GOT-X from B and C to yellow box
  drawWire(498, 52, 364, 86, bGotOn, 'B_GOT-X', -6);
  drawWire(498, 124, 364, 98, cGotOn, 'C_GOT-X', 14);

  return svg;
}

export function initEx2(ctxOrRoot, maybeMarkDone) {
  const root =
    ctxOrRoot instanceof HTMLElement ? ctxOrRoot : document.getElementById('ex2-root');
  const markDone =
    typeof maybeMarkDone === 'function' ? maybeMarkDone : ctxOrRoot?.markDone;
  if (!root) return;

  let mode = 'sync';
  let delayB = 2;
  let delayC = 3;
  let stepIdx = 0;

  let curHsProb = HANDSHAKE_CHALLENGES[0];
  let curTradeProb = TRADEOFF_CHALLENGES[0];

  const modeBar = createToggleBar(MODE_OPTIONS, {
    initialValue: mode,
    onSelect: (nextMode) => {
      mode = nextMode;
      stepper.stop();
      stepIdx = 0;
      updateDelayCState();
      renderAll();
    }
  });

  // Persistent delay sliders mounted ONCE outside dynamic containers
  const delayBSlider = el('input', {
    type: 'range',
    min: '1',
    max: '5',
    step: '1',
    value: String(delayB),
    'aria-label': 'Downstream B processing delay'
  });
  const delayBSelect = el(
    'select',
    { className: 'input-xs', 'aria-label': 'Downstream B delay value' },
    [1, 2, 3, 4, 5].map((n) => el('option', { value: String(n), textContent: `${n}` }))
  );
  delayBSelect.value = String(delayB);

  const delayCSlider = el('input', {
    type: 'range',
    min: '1',
    max: '5',
    step: '1',
    value: String(delayC),
    'aria-label': 'Downstream C processing delay (Fork-Join)'
  });
  const delayCSelect = el(
    'select',
    { className: 'input-xs', 'aria-label': 'Downstream C delay value' },
    [1, 2, 3, 4, 5].map((n) => el('option', { value: String(n), textContent: `${n}` }))
  );
  delayCSelect.value = String(delayC);

  function setDelayB(val) {
    delayB = Math.max(1, Math.min(5, Math.trunc(Number(val) || 2)));
    delayBSlider.value = String(delayB);
    delayBSelect.value = String(delayB);
    stepper.stop();
    stepIdx = 0;
    renderAll();
  }

  function setDelayC(val) {
    delayC = Math.max(1, Math.min(5, Math.trunc(Number(val) || 3)));
    delayCSlider.value = String(delayC);
    delayCSelect.value = String(delayC);
    stepper.stop();
    stepIdx = 0;
    renderAll();
  }

  delayBSlider.addEventListener('input', () => setDelayB(delayBSlider.value));
  delayBSelect.addEventListener('change', () => setDelayB(delayBSelect.value));
  delayCSlider.addEventListener('input', () => setDelayC(delayCSlider.value));
  delayCSelect.addEventListener('change', () => setDelayC(delayCSelect.value));

  const delayCHint = el('span', { className: 'text-sm text-muted' });
  function updateDelayCState() {
    const isFj = mode === 'fork-join';
    delayCSlider.disabled = !isFj;
    delayCSelect.disabled = !isFj;
    delayCHint.textContent = isFj
      ? 'Both B and C must assert & deassert GOT-X around the yellow join.'
      : 'Enable Fork-Join Sync above to activate parallel branch C.';
  }

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'slider-row' }, [
      el('strong', { textContent: 'd_B' }),
      delayBSlider,
      el('span', { className: 'inline-label' }, [
        delayBSelect,
        el('span', { className: 'text-sm text-muted', textContent: 'units' })
      ])
    ]),
    el('div', { className: 'slider-row' }, [
      el('strong', { textContent: 'd_C' }),
      delayCSlider,
      el('span', { className: 'inline-label' }, [
        delayCSelect,
        el('span', { className: 'text-sm text-muted', textContent: 'units' })
      ])
    ]),
    delayCHint
  ]);

  const diagramWrap = el('div', { className: 'pipeline-svg-wrap' });
  const waveWrap = el('div', { className: 'waveform-wrap mt-sm' });
  const phaseBanner = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  const stepper = createStepperControls({
    intervalMs: 750,
    showBack: true,
    onStep: () => {
      const trace = simulateHandshakeTrace({ mode, delayB, delayC });
      if (stepIdx < trace.phases.length) {
        stepIdx++;
        if (stepIdx >= trace.phases.length) stepper.stop();
        renderAll();
      } else {
        stepper.stop();
        syncStepper(trace);
      }
    },
    onBack: () => {
      stepper.stop();
      if (stepIdx > 0) {
        stepIdx--;
        renderAll();
      }
    },
    onReset: () => {
      stepper.stop();
      stepIdx = 0;
      renderAll();
    }
  });

  const stepperBar = el('div', { className: 'challenge-row' }, [stepper.el]);

  function syncStepper(trace) {
    const maxSteps = trace.phases.length;
    stepper.sync({
      stepLabel:
        stepIdx === 0
          ? 'Start Phase 1'
          : stepIdx >= maxSteps
          ? 'Done'
          : `Next Phase (${stepIdx + 1}/${maxSteps})`,
      stepDisabled: stepIdx >= maxSteps,
      backDisabled: stepIdx <= 0,
      playDisabled: false,
      atEnd: stepIdx >= maxSteps
    });
  }

  function renderAll() {
    const trace = simulateHandshakeTrace({ mode, delayB, delayC });
    if (stepIdx > trace.phases.length) stepIdx = trace.phases.length;
    syncStepper(trace);

    diagramWrap.innerHTML = '';
    diagramWrap.append(renderHandshakeDiagram(trace, stepIdx));

    const curPhase = stepIdx > 0 ? trace.phases[stepIdx - 1] : null;
    const markers = curPhase
      ? [
          {
            time: curPhase.time,
            label: `Phase ${curPhase.phase} (t=${curPhase.time})`,
            color: THEME.red,
            solid: true
          }
        ]
      : [
          {
            time: trace.transferTime,
            label: `Transfer (t=${trace.transferTime})`,
            color: THEME.green
          }
        ];

    let clockEdges = null;
    if (mode === 'sync') {
      clockEdges = [];
      for (let t = 1; t <= trace.totalTime; t += 2) {
        clockEdges.push(t);
      }
    }

    waveWrap.innerHTML = '';
    waveWrap.append(
      renderWaveformSvg({
        totalTime: trace.totalTime,
        stepWidth: 44,
        clockEdges,
        signals: trace.signals,
        markers
      })
    );

    if (curPhase) {
      setFeedback(phaseBanner, true, curPhase.description);
    } else {
      setFeedback(
        phaseBanner,
        null,
        `Idle (Step 0 / ${trace.phases.length}): All handshake wires are 0. Press Step to walk through each handshake transition.`
      );
    }

    // Single source of truth: numeric decomposition in .formula-sum
    const fastDelay = 1;
    const slowDelay = mode === 'fork-join' ? Math.max(delayB, delayC) : delayB;
    const avgDelay = 0.8 * fastDelay + 0.2 * slowDelay;

    if (mode === 'sync') {
      const tReadyB = 1 + 2 * Math.max(0, delayB - 1);
      formulaBox.update([
        `Synchronous Handshake ($T_{\\text{clk}} = 2$, $d_B = ${delayB}$): $t_A = 1$, $t_B = ${tReadyB}$ $\\implies$ rising-edge transfer at $t_{\\text{xfer}} = 1 + 2\\cdot ${delayB} = ${trace.transferTime}$ (cycle $= ${trace.cycleTime}$).`,
        `Data-dependent tradeoff ($80\\%$ fast $t=${fastDelay}$, $20\\%$ worst $t=${slowDelay}$): fixed worst-case clock pays $${slowDelay}$, whereas handshake avg $\\approx 0.8\\cdot ${fastDelay} + 0.2\\cdot ${slowDelay} = ${fmt(avgDelay, 2)}$ (snapped to rising CLK edges).`
      ]);
    } else if (mode === 'async-4phase') {
      formulaBox.update([
        `4-Phase Self-Timed ($d_B = ${delayB}$): Phase 1 ($t_1 = 1$) + $d_B$ $\\implies t_{\\text{xfer}} = 1 + ${delayB} = ${trace.transferTime}$ (GOT-X$\\uparrow$); return Phases 3–4 ($+2$) $\\implies \\text{cycle} = ${delayB} + 2 = ${trace.cycleTime}$.`,
        `Data-dependent average ($80\\%$ fast $t=${fastDelay}$, $20\\%$ worst $t=${slowDelay}$): $L_{\\text{avg}} = 0.8\\cdot ${fastDelay} + 0.2\\cdot ${slowDelay} = ${fmt(avgDelay, 2)}$ vs. fixed worst-case $T_{\\text{worst}} = ${slowDelay}$ (${fmt(slowDelay / avgDelay, 2)}\\times$ faster).`
      ]);
    } else {
      const slower = Math.max(delayB, delayC);
      formulaBox.update([
        `Fork-Join ($d_B = ${delayB},\\; d_C = ${delayC}$): yellow join waits for $\\max(d_B, d_C) = ${slower}$ $\\implies t_{\\text{xfer}} = 1 + ${slower} + 1 = ${trace.transferTime}$; full 4-phase return cycle $= ${trace.cycleTime}$.`,
        `Join throughput is governed by the slower branch $\\max(d_B, d_C) = ${slower}$, while still adapting dynamically without a global worst-case clock.`
      ]);
    }

    const meta = MODE_META[mode];
    stats.update([
      { label: 'Mode', value: meta.title },
      {
        label: 'Active Phase',
        value: curPhase ? `${curPhase.phase} / ${trace.phases.length} (${curPhase.signal})` : `Idle (0 / ${trace.phases.length})`
      },
      { label: 'Sampling Rule', value: meta.sampling },
      { label: 'System Scope', value: meta.scope }
    ]);
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges',
    requiredKeys: ['handshake', 'tradeoff'],
    onNewProblems: () => {
      const otherHs = HANDSHAKE_CHALLENGES.filter((c) => c.id !== curHsProb.id);
      curHsProb = pickRandom(otherHs);
      const otherTr = TRADEOFF_CHALLENGES.filter((c) => c.id !== curTradeProb.id);
      curTradeProb = pickRandom(otherTr);
      renderChallenges();
    },
    onAllPassed: () => {
      if (markDone) markDone('ex2');
    }
  });

  function renderChallenges() {
    const hs = curHsProb;
    const tr = curTradeProb;
    const expectedTrace = simulateHandshakeTrace({
      mode: hs.mode,
      delayB: hs.delayB,
      delayC: hs.delayC || 3
    });

    const xferInput = el('input', {
      type: 'text',
      placeholder: 't_xfer',
      className: 'input-xs',
      'aria-label': 'Transfer completion time t_xfer'
    });
    const condSelect = el(
      'select',
      { 'aria-label': 'Handshake protocol rule' },
      hs.condOptions.map((o) => el('option', { value: o.value, textContent: o.label }))
    );

    const avgInput = el('input', {
      type: 'text',
      placeholder: 'ns',
      className: 'input-xs',
      'aria-label': 'Average latency in ns'
    });
    const speedupInput = el('input', {
      type: 'text',
      placeholder: 'e.g. 2.5',
      className: 'input-xs',
      'aria-label': 'Speedup ratio'
    });
    const concSelect = el(
      'select',
      { 'aria-label': 'Control architecture conclusion' },
      CONCLUSION_OPTIONS.map((o) => el('option', { value: o.value, textContent: o.label }))
    );

    const expectedAvg = tr.pFast * tr.tFast + (1 - tr.pFast) * tr.tSlow;
    const expectedSpeedup = tr.tSlow / expectedAvg;

    challenges.setItems([
      {
        key: 'handshake',
        prompt: hs.prompt,
        controls: [
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 't_xfer =' }),
            xferInput
          ]),
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'Rule:' }),
            condSelect
          ])
        ],
        check: () => {
          const tRes = checkNumeric(xferInput.value, expectedTrace.transferTime, 0.05);
          if (!tRes.ok) {
            return {
              ok: false,
              msg:
                tRes.error ||
                (hs.mode === 'fork-join'
                  ? `Check Fork-Join: t_xfer = 1 + max(${hs.delayB}, ${hs.delayC}) + 1.`
                  : `Check 4-Phase: Phase 2 asserts GOT-X↑ at t = 1 + d_B = 1 + ${hs.delayB}.`)
            };
          }
          if (condSelect.value !== hs.condAnswer) {
            return {
              ok: false,
              msg: 'Re-check the 4-phase transition order: HERE-IS-X↓ happens in Phase 3, and GOT-X↓ finishes Phase 4 before a new handshake can begin.'
            };
          }
          return {
            ok: true,
            msg: `Correct! t_xfer = ${expectedTrace.transferTime}, and all 4 phases (including GOT-X↓) must finish before starting the next handshake.`
          };
        }
      },
      {
        key: 'tradeoff',
        prompt: tr.prompt,
        controls: [
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'L_avg (ns):' }),
            avgInput
          ]),
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'Speedup:' }),
            speedupInput
          ]),
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'Conclusion:' }),
            concSelect
          ])
        ],
        check: () => {
          const avgRes = checkNumeric(avgInput.value, expectedAvg, 0.05);
          if (!avgRes.ok) {
            return {
              ok: false,
              msg:
                avgRes.error ||
                `Compute L_avg = ${tr.pFast} * ${tr.tFast} + ${fmt(1 - tr.pFast, 2)} * ${tr.tSlow}.`
            };
          }
          const spRes = checkNumeric(speedupInput.value, expectedSpeedup, 0.05);
          if (!spRes.ok) {
            return {
              ok: false,
              msg:
                spRes.error ||
                `Compute Speedup = T_worst / L_avg = ${tr.tSlow} / ${fmt(expectedAvg, 2)}.`
            };
          }
          if (concSelect.value !== 'selective') {
            return {
              ok: false,
              msg: 'Per c7s1v6, full asynchronous logic is too hard to prove reliable at large system scale, and variable global clocks are too complex; reserve self-timed logic for special units like integer division.'
            };
          }
          return {
            ok: true,
            msg: `Correct! L_avg = ${fmt(expectedAvg, 2)} ns (${fmt(expectedSpeedup, 2)}\u00d7 speedup over ${tr.tSlow} ns worst-case), justifying self-timed logic for special data-dependent units.`
          };
        }
      }
    ]);
  }

  updateDelayCState();
  renderAll();
  renderChallenges();

  root.append(
    modeBar.el,
    controlsPanel,
    diagramWrap,
    stepperBar,
    waveWrap,
    phaseBanner,
    formulaBox.el,
    stats.el,
    challenges.el
  );
}
