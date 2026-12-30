/* Exercise 1: D-Latch vs. Edge-Triggered D-Register Waveform Lab (c5s1v1 - c5s1v4) */
import { el, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { renderWaveformSvg } from '../../components/waveform.js';

const TOTAL_TIME = 16;
const RISING_EDGES = [4, 12];
const FALLING_EDGES = [8];

const REG_SPECS = {
  tSetup: 1.5,
  tHold: 1.0,
  tCd: 0.5,
  tPd: 1.5
};

const LATCH_SPECS = {
  tPd: 0.75,
  tSetup: 1.5,
  tHold: 0.75
};

const CLK_SEGMENTS = [
  { start: 0, end: 4, value: 0 },
  { start: 4, end: 8, value: 1 },
  { start: 8, end: 12, value: 0 },
  { start: 12, end: 16, value: 1 }
];

const D_PATTERNS = [
  { value: 'step_rise', label: 'D: 0 \u2192 1 Step at t_edge' },
  { value: 'step_fall', label: 'D: 1 \u2192 0 Step at t_edge' },
  { value: 'pulse', label: 'D: 2 ns Pulse at t_edge' }
];

const BREAK_SCENARIOS = [
  { value: 'setup_hold', label: 'Register Setup/Hold Violation (D changes in [2.5, 5.0))' },
  { value: 'transparency', label: 'Latch Transparency Leak (D pulses while CLK = 1)' }
];

const LATCH_REG_CHALLENGES = [
  {
    prompt: 'Starting from Q = 0 with CLK = 0 on [0, 4) and CLK = 1 on [4, 8): D is 0 at t = 4 ns, then pulses 0 -> 1 at t = 5.5 ns and stays 1 past t = 8 ns. Ignoring gate propagation delay, what are Q_latch and Q_register at t = 6.5 ns?',
    qLatch: 1,
    qReg: 0,
    explain: 'At t = 6.5 ns, CLK = 1 so the D-latch is open/transparent (Q_latch = D = 1), whereas the positive-edge-triggered D-register sampled D = 0 at the rising edge t = 4 ns and holds Q_reg = 0 until t = 12 ns.'
  },
  {
    prompt: 'Starting from Q = 1 with CLK = 0 on [0, 4) and CLK = 1 on [4, 8): D is 1 at t = 4 ns, then falls 1 -> 0 at t = 5.2 ns and returns 0 -> 1 at t = 7.0 ns. Ignoring propagation delay, what are Q_latch and Q_register at t = 6.0 ns?',
    qLatch: 0,
    qReg: 1,
    explain: 'At t = 6.0 ns, CLK = 1 makes the D-latch transparent so it leaks the temporary drop D = 0 onto Q_latch, while the D-register ignores D between rising edges and holds Q_reg = 1.'
  },
  {
    prompt: 'Starting from Q = 0 with CLK = 0 on [0, 4) and CLK = 1 on [4, 8): D rises 0 -> 1 at t = 2.0 ns (well before t = 4 ns), then drops 1 -> 0 at t = 6.0 ns. Ignoring propagation delay, what are Q_latch and Q_register at t = 9.0 ns (after CLK falls)?',
    qLatch: 0,
    qReg: 1,
    explain: 'The D-latch closes at the falling edge t = 8 ns and stores D(8) = 0; the D-register sampled at the rising edge t = 4 ns and still holds D(4) = 1.'
  }
];

const WINDOW_CHALLENGES = [
  {
    tRise: 10,
    tSetup: 2.0,
    tHold: 1.5,
    probeT: 8.8,
    kind: 'setup',
    explain: 'Setup window starts at 10 - 2.0 = 8.0 ns, and hold window ends at 10 + 1.5 = 11.5 ns. A transition at 8.8 ns falls inside [8.0, 10), violating setup time.'
  },
  {
    tRise: 8,
    tSetup: 1.5,
    tHold: 1.0,
    probeT: 8.6,
    kind: 'hold',
    explain: 'D must stay stable from 8 - 1.5 = 6.5 ns through 8 + 1.0 = 9.0 ns. Changing at 8.6 ns falls inside (8, 9.0), violating hold time.'
  },
  {
    tRise: 12,
    tSetup: 2.5,
    tHold: 1.0,
    probeT: 9.0,
    kind: 'valid',
    explain: 'The forbidden window is (12 - 2.5, 12 + 1.0) = (9.5, 13.0) ns. Changing at 9.0 ns leaves 3.0 ns >= 2.5 ns before the rising edge, so it is valid.'
  },
  {
    tRise: 16,
    tSetup: 1.8,
    tHold: 1.2,
    probeT: 16.9,
    kind: 'hold',
    explain: 'D must remain stable until 16 + 1.2 = 17.2 ns (and from 16 - 1.8 = 14.2 ns). A change at 16.9 ns violates hold time.'
  }
];

function buildDSegments(pattern, tEdge) {
  const te = Math.max(0.25, Math.min(TOTAL_TIME - 0.25, tEdge));
  if (pattern === 'step_fall') {
    return [
      { start: 0, end: te, value: 1 },
      { start: te, end: TOTAL_TIME, value: 0 }
    ];
  }
  if (pattern === 'pulse') {
    const tEnd = Math.min(TOTAL_TIME, te + 2.0);
    const segs = [{ start: 0, end: te, value: 0 }];
    if (tEnd > te) segs.push({ start: te, end: tEnd, value: 1 });
    if (tEnd < TOTAL_TIME) segs.push({ start: tEnd, end: TOTAL_TIME, value: 0 });
    return segs;
  }
  return [
    { start: 0, end: te, value: 0 },
    { start: te, end: TOTAL_TIME, value: 1 }
  ];
}

function sampleSegsAt(segs, t) {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (t >= s.start - 1e-9 && t < s.end - 1e-9) return s.value;
  }
  return segs.length ? segs[segs.length - 1].value : 0;
}

function getDTransitions(segs) {
  const list = [];
  for (let i = 1; i < segs.length; i++) {
    if (segs[i].value !== segs[i - 1].value) {
      list.push({ t: segs[i].start, from: segs[i - 1].value, to: segs[i].value });
    }
  }
  return list;
}

function clkAt(t) {
  return sampleSegsAt(CLK_SEGMENTS, t);
}

function mergeSegments(segs) {
  const out = [];
  segs.forEach((s) => {
    if (s.end <= s.start + 1e-9) return;
    const prev = out[out.length - 1];
    if (
      prev &&
      Math.abs(prev.end - s.start) < 1e-9 &&
      prev.value === s.value &&
      Boolean(prev.fault) === Boolean(s.fault) &&
      (prev.label || '') === (s.label || '')
    ) {
      prev.end = s.end;
    } else {
      out.push({ ...s });
    }
  });
  return out;
}

function computeRegisterTrace(dSegs) {
  const transitions = getDTransitions(dSegs);
  const violations = [];
  const segs = [];
  let curT = 0;
  let curVal = 0;

  RISING_EDGES.forEach((tr, idx) => {
    const nextEdge = idx + 1 < RISING_EDGES.length ? RISING_EDGES[idx + 1] : TOTAL_TIME;
    const winStart = tr - REG_SPECS.tSetup;
    const winEnd = tr + REG_SPECS.tHold;
    const bad = transitions.filter((ev) => ev.t > winStart + 1e-9 && ev.t < winEnd - 1e-9);

    if (bad.length > 0) {
      const kind = bad.some((ev) => ev.t < tr) ? 'Setup' : 'Hold';
      violations.push({ edge: tr, kind, events: bad });
      const tCdEnd = Math.min(TOTAL_TIME, tr + REG_SPECS.tCd);
      const tFaultEnd = idx + 1 < RISING_EDGES.length ? Math.min(TOTAL_TIME, nextEdge + REG_SPECS.tCd) : TOTAL_TIME;
      if (tCdEnd > curT) {
        segs.push({ start: curT, end: tCdEnd, value: curVal });
      }
      segs.push({ start: tCdEnd, end: tFaultEnd, value: 'X', fault: true, label: `${kind} Viol.` });
      curT = tFaultEnd;
      curVal = 'X';
      return;
    }

    const sampled = sampleSegsAt(dSegs, tr);
    if (curVal === 'X') {
      const tPdEnd = Math.min(TOTAL_TIME, tr + REG_SPECS.tPd);
      if (tPdEnd > curT) {
        segs.push({ start: curT, end: tPdEnd, value: 'X', fault: false, label: 'tCD..tPD' });
      }
      curT = tPdEnd;
      curVal = sampled;
    } else if (sampled !== curVal) {
      const tCdEnd = Math.min(TOTAL_TIME, tr + REG_SPECS.tCd);
      const tPdEnd = Math.min(TOTAL_TIME, tr + REG_SPECS.tPd);
      if (tCdEnd > curT) segs.push({ start: curT, end: tCdEnd, value: curVal });
      if (tPdEnd > tCdEnd) segs.push({ start: tCdEnd, end: tPdEnd, value: 'X', fault: false, label: 'tPD' });
      curT = tPdEnd;
      curVal = sampled;
    }
  });

  if (curT < TOTAL_TIME) {
    segs.push({ start: curT, end: TOTAL_TIME, value: curVal });
  }

  return { qSegs: mergeSegments(segs), violations };
}

function computeLatchTrace(dSegs) {
  const transitions = getDTransitions(dSegs);
  const violations = [];
  const segs = [];
  const openWindows = [
    { open: 4, close: 8 },
    { open: 12, close: 16 }
  ];

  let curT = 0;
  let heldVal = 0;

  openWindows.forEach((win) => {
    // Closed phase before open
    if (win.open > curT) {
      segs.push({ start: curT, end: win.open, value: heldVal });
      curT = win.open;
    }

    // While open (G = 1), Q follows D delayed by tPd
    let qOpen = heldVal;
    const dAtOpen = sampleSegsAt(dSegs, win.open);
    const changesInOpen = [];

    if (dAtOpen !== qOpen || qOpen === 'X') {
      changesInOpen.push({ at: win.open, to: dAtOpen });
    }
    transitions.forEach((ev) => {
      if (ev.t > win.open + 1e-9 && ev.t < win.close - 1e-9) {
        changesInOpen.push({ at: ev.t, to: ev.to });
      }
    });

    changesInOpen.forEach((ch) => {
      const tStart = Math.max(curT, ch.at);
      const tSettle = Math.min(win.close, ch.at + LATCH_SPECS.tPd);
      if (tStart > curT) {
        segs.push({ start: curT, end: tStart, value: qOpen });
      }
      if (tSettle > tStart) {
        segs.push({ start: tStart, end: tSettle, value: 'X', fault: false });
      }
      curT = tSettle;
      qOpen = ch.to;
    });

    if (win.close > curT) {
      segs.push({ start: curT, end: win.close, value: qOpen });
      curT = win.close;
    }

    // Check setup/hold around falling edge if win.close < TOTAL_TIME
    if (win.close < TOTAL_TIME) {
      const bad = transitions.filter(
        (ev) => ev.t > win.close - LATCH_SPECS.tSetup + 1e-9 && ev.t < win.close + LATCH_SPECS.tHold - 1e-9
      );
      if (bad.length > 0) {
        const kind = bad.some((ev) => ev.t < win.close) ? 'Setup' : 'Hold';
        violations.push({ edge: win.close, kind, events: bad });
        heldVal = 'X';
        segs.push({ start: win.close, end: 12, value: 'X', fault: true, label: `${kind} Viol.` });
        curT = 12;
      } else {
        heldVal = sampleSegsAt(dSegs, win.close);
      }
    }
  });

  if (curT < TOTAL_TIME) {
    segs.push({ start: curT, end: TOTAL_TIME, value: heldVal });
  }

  return { qSegs: mergeSegments(segs), violations };
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let mode = 'register'; // 'register' | 'latch' | 'break'
  let breakKind = 'setup_hold'; // 'setup_hold' | 'transparency'
  let pattern = 'step_rise';
  let tEdge = 2.0;
  let stepT = 0;

  const waveWrap = el('div', { className: 'waveform-wrap' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  // Persistent controls mounted once outside dynamic containers
  const edgeSlider = el('input', {
    type: 'range',
    min: '0.5',
    max: '14.5',
    step: '0.25',
    value: String(tEdge),
    'aria-label': 'D transition edge time t_edge (ns)'
  });
  const edgeReadout = el('span', { className: 'mono text-right', textContent: `${fmt(tEdge, 2)} ns` });

  const patternSelect = el(
    'select',
    { 'aria-label': 'D input waveform pattern' },
    D_PATTERNS.map((p) => el('option', { value: p.value, textContent: p.label }))
  );

  const breakSubSelect = el(
    'select',
    { 'aria-label': 'Break It failure scenario' },
    BREAK_SCENARIOS.map((b) => el('option', { value: b.value, textContent: b.label }))
  );
  const breakRow = el('div', { className: 'toolbar' }, [
    el('span', { className: 'text-sm fw-bold', textContent: 'Break-It Scenario:' }),
    breakSubSelect
  ]);

  const modeBar = createToggleBar(
    [
      { value: 'register', label: 'Edge-Triggered D-Register' },
      { value: 'latch', label: 'Level-Sensitive D-Latch' },
      { value: 'break', label: 'Break It: Latch Transparency / Setup-Hold Violation' }
    ],
    {
      initialValue: 'register',
      onSelect: (m) => {
        stepper.stop();
        mode = m;
        if (m === 'break') {
          applyBreakPreset(breakKind);
        } else if (m === 'register' && tEdge > 2.4 && tEdge < 5.1) {
          tEdge = 2.0;
          syncInputs();
        } else if (m === 'latch' && pattern === 'step_rise' && tEdge < 4) {
          pattern = 'pulse';
          tEdge = 5.0;
          syncInputs();
        }
        render();
      }
    }
  );

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 650,
    onStep: () => {
      if (stepT < TOTAL_TIME) {
        stepT += 1;
        if (stepT >= TOTAL_TIME) stepper.stop();
      } else {
        stepper.stop();
      }
      render();
    },
    onBack: () => {
      stepper.stop();
      if (stepT > 0) stepT -= 1;
      render();
    },
    onReset: ({ restartForPlay } = {}) => {
      stepT = 0;
      if (!restartForPlay) stepper.stop();
      render();
    }
  });

  function syncInputs() {
    edgeSlider.value = String(tEdge);
    edgeReadout.textContent = `${fmt(tEdge, 2)} ns`;
    patternSelect.value = pattern;
    breakSubSelect.value = breakKind;
  }

  function applyBreakPreset(kind) {
    breakKind = kind;
    if (kind === 'setup_hold') {
      pattern = 'step_rise';
      tEdge = 3.25; // Inside [2.5, 4.0) setup window before CLK rising edge at 4 ns
      stepT = 6;
    } else {
      pattern = 'pulse';
      tEdge = 5.0; // Pulses during CLK = 1 ([4, 8)) so latch leaks transparently
      stepT = 6;
    }
    syncInputs();
  }

  edgeSlider.addEventListener('input', () => {
    tEdge = Number(edgeSlider.value);
    edgeReadout.textContent = `${fmt(tEdge, 2)} ns`;
    render();
  });

  patternSelect.addEventListener('change', () => {
    pattern = patternSelect.value;
    render();
  });

  breakSubSelect.addEventListener('change', () => {
    applyBreakPreset(breakSubSelect.value);
    render();
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, [
        el('strong', { textContent: 'Input D Pattern:' }),
        patternSelect
      ]),
      stepper.el
    ]),
    el('div', { className: 'slider-row' }, [
      el('strong', { textContent: 't_edge' }),
      edgeSlider,
      edgeReadout
    ]),
    breakRow
  ]);

  function effectiveDevice() {
    if (mode === 'latch') return 'latch';
    if (mode === 'break' && breakKind === 'transparency') return 'latch';
    return 'register';
  }

  function describeStepBeat(dev, dSegs, qSegs, violations) {
    const clkVal = clkAt(stepT);
    const dVal = sampleSegsAt(dSegs, stepT);
    const qVal = sampleSegsAt(qSegs, stepT);
    const clkPhase =
      stepT === 4 || stepT === 12
        ? 'CLK rising edge ($0 \\to 1$)'
        : stepT === 8
          ? 'CLK falling edge ($1 \\to 0$)'
          : clkVal === 1
            ? 'CLK is HIGH ($1$)'
            : 'CLK is LOW ($0$)';

    if (dev === 'latch') {
      const gateState =
        clkVal === 1
          ? 'Latch gate $G = 1$ (open/transparent): $Q$ follows $D$ after $t_{PD} = 0.75\\text{ ns}$, so any glitch on $D$ passes straight to $Q$.'
          : 'Latch gate $G = 0$ (closed/memory): positive feedback holds the value captured at the falling edge $t = 8\\text{ ns}$.';
      const violText =
        violations.length > 0
          ? `Violation at falling edge $t = ${violations[0].edge}\\text{ ns}$ (${violations[0].kind}): $D$ changed inside $[${violations[0].edge - LATCH_SPECS.tSetup},\\, ${violations[0].edge + LATCH_SPECS.tHold})\\text{ ns}$, leaving $Q = \\text{X}$!`
          : `Latch dynamic discipline satisfied around falling edge $t = 8\\text{ ns}$ ($t_{\\text{SETUP}} = ${LATCH_SPECS.tSetup}\\text{ ns}$, $t_{\\text{HOLD}} = ${LATCH_SPECS.tHold}\\text{ ns}$).`;
      return [
        `Cursor $t = ${stepT}\\text{ ns}$ (${clkPhase}): $D = ${dVal}$, $Q = ${qVal}$. ${gateState}`,
        violText
      ];
    }

    const regState =
      stepT === 4 || stepT === 12
        ? `Rising edge at $t = ${stepT}\\text{ ns}$: master latch closes to sample $D = ${dVal}$ while slave opens; $Q$ keeps old value for $t_{CD} = ${REG_SPECS.tCd}\\text{ ns}$ and settles by $t_{PD} = ${REG_SPECS.tPd}\\text{ ns}$.`
        : clkVal === 1
          ? 'Master latch is closed ($G_M = 0$) and slave is open ($G_S = 1$), so changes on $D$ while $\\text{CLK}=1$ are blocked from $Q$.'
          : 'Master latch is open ($G_M = 1$) tracking $D$, while slave is closed ($G_S = 0$) holding $Q$ steady.';
    const violText =
      violations.length > 0
        ? `Setup/Hold VIOLATION at rising edge $t = ${violations[0].edge}\\text{ ns}$ (${violations[0].kind}): $D$ transitioned at $t = ${fmt(violations[0].events[0].t, 2)}\\text{ ns}$ inside forbidden window $(${fmt(violations[0].edge - REG_SPECS.tSetup, 2)},\\, ${fmt(violations[0].edge + REG_SPECS.tHold, 2)})\\text{ ns}$ $\\implies Q = \\text{X}$!`
        : `Dynamic discipline satisfied at rising edges $t = 4, 12\\text{ ns}$: $D$ stays stable for $t_{\\text{SETUP}} = ${REG_SPECS.tSetup}\\text{ ns}$ before and $t_{\\text{HOLD}} = ${REG_SPECS.tHold}\\text{ ns}$ after each edge.`;
    return [
      `Cursor $t = ${stepT}\\text{ ns}$ (${clkPhase}): $D = ${dVal}$, $Q = ${qVal}$. ${regState}`,
      violText
    ];
  }

  function render() {
    breakRow.hidden = mode !== 'break';

    const dev = effectiveDevice();
    const dSegs = buildDSegments(pattern, tEdge);
    const trace = dev === 'latch' ? computeLatchTrace(dSegs) : computeRegisterTrace(dSegs);

    const bands =
      dev === 'latch'
        ? [
            { start: 4, end: 8, kind: 'ok', label: 'G=1 Open' },
            { start: 8 - LATCH_SPECS.tSetup, end: 8, kind: 'setup', label: 'Setup' },
            { start: 8, end: 8 + LATCH_SPECS.tHold, kind: 'hold', label: 'Hold' },
            { start: 12, end: 16, kind: 'ok', label: 'G=1 Open' }
          ]
        : [
            { start: 4 - REG_SPECS.tSetup, end: 4, kind: 'setup', label: 't_SETUP' },
            { start: 4, end: 4 + REG_SPECS.tHold, kind: 'hold', label: 't_HOLD' },
            { start: 12 - REG_SPECS.tSetup, end: 12, kind: 'setup', label: 't_SETUP' },
            { start: 12, end: 12 + REG_SPECS.tHold, kind: 'hold', label: 't_HOLD' }
          ];

    const markers =
      dev === 'latch'
        ? [
            { time: 8, color: THEME.amberDark, label: 'Fall (8ns)' },
            { time: stepT, color: THEME.blue, solid: true, label: `t=${stepT}ns` }
          ]
        : [
            { time: 4, color: THEME.amberDark, label: 'Rise 1' },
            { time: 12, color: THEME.amberDark, label: 'Rise 2' },
            { time: stepT, color: THEME.blue, solid: true, label: `t=${stepT}ns` }
          ];

    const svg = renderWaveformSvg({
      totalTime: TOTAL_TIME,
      clockPeriod: null,
      bands,
      markers,
      signals: [
        { name: dev === 'latch' ? 'CLK (Gate G)' : 'CLK', color: THEME.amber, segments: CLK_SEGMENTS },
        { name: 'D (Input)', color: THEME.blue, segments: dSegs },
        {
          name: dev === 'latch' ? 'Q (D-Latch)' : 'Q (D-Reg)',
          color: trace.violations.length > 0 ? THEME.red : THEME.green,
          segments: trace.qSegs
        }
      ]
    });

    waveWrap.innerHTML = '';
    waveWrap.append(svg);

    stepper.sync({
      stepLabel: stepT >= TOTAL_TIME ? 'Done' : 'Step (+1 ns)',
      stepDisabled: stepT >= TOTAL_TIME,
      backDisabled: stepT <= 0,
      atEnd: stepT >= TOTAL_TIME
    });

    formulaBox.update(describeStepBeat(dev, dSegs, trace.qSegs, trace.violations));

    const statusText =
      trace.violations.length > 0
        ? `VIOLATION (${trace.violations[0].kind})`
        : 'Discipline OK';

    stats.update([
      { label: 'Active Element', value: dev === 'latch' ? 'D-Latch (Level)' : 'D-Register (Edge)' },
      { label: 'Trigger Sensitivity', value: dev === 'latch' ? 'Transparent while CLK = 1' : 'Rising Edge (0 \u2192 1)' },
      { label: 'Discipline Status', value: statusText }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['latch_reg', 'window'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const p1 = pickRandom(LATCH_REG_CHALLENGES);
    const p2 = pickRandom(WINDOW_CHALLENGES);

    const selLatch = el('select', null, [
      el('option', { value: '', textContent: '-- Q_latch --' }),
      el('option', { value: '0', textContent: '0' }),
      el('option', { value: '1', textContent: '1' })
    ]);
    const selReg = el('select', null, [
      el('option', { value: '', textContent: '-- Q_register --' }),
      el('option', { value: '0', textContent: '0' }),
      el('option', { value: '1', textContent: '1' })
    ]);

    const inpStart = el('input', { type: 'text', placeholder: 'Start (ns)', className: 'input-xs' });
    const inpEnd = el('input', { type: 'text', placeholder: 'End (ns)', className: 'input-xs' });
    const selKind = el('select', null, [
      el('option', { value: '', textContent: '-- Probe status --' }),
      el('option', { value: 'valid', textContent: 'Valid (meets setup & hold)' }),
      el('option', { value: 'setup', textContent: 'Setup violation' }),
      el('option', { value: 'hold', textContent: 'Hold violation' })
    ]);

    const expectedStart = p2.tRise - p2.tSetup;
    const expectedEnd = p2.tRise + p2.tHold;

    challenges.setItems([
      {
        key: 'latch_reg',
        prompt: `1) Latch Transparency vs. Edge Triggering: ${p1.prompt}`,
        controls: [
          el('span', { className: 'text-sm fw-bold', textContent: 'Q_latch =' }),
          selLatch,
          el('span', { className: 'text-sm fw-bold', textContent: 'Q_register =' }),
          selReg
        ],
        check: () => {
          if (selLatch.value === '' || selReg.value === '') {
            return { ok: false, msg: 'Select values for both Q_latch and Q_register.' };
          }
          if (Number(selLatch.value) === p1.qLatch && Number(selReg.value) === p1.qReg) {
            return { ok: true, msg: `Correct! ${p1.explain}` };
          }
          return {
            ok: false,
            msg: 'Not quite. Remember: a D-latch follows D whenever CLK = 1 and freezes at CLK: 1 -> 0; a D-register samples D only at the rising edge CLK: 0 -> 1.'
          };
        }
      },
      {
        key: 'window',
        prompt: `2) Setup & Hold Window: A D-register has rising clock edge at t_rise = ${p2.tRise} ns, t_SETUP = ${p2.tSetup} ns, and t_HOLD = ${p2.tHold} ns. Enter the stability window [start, end] (in ns) and classify a D transition at t = ${p2.probeT} ns:`,
        controls: [inpStart, inpEnd, selKind],
        check: () => {
          const r1 = checkNumeric(inpStart.value, expectedStart, 0.01);
          const r2 = checkNumeric(inpEnd.value, expectedEnd, 0.01);
          if (!selKind.value) {
            return { ok: false, msg: 'Enter both window bounds and classify the transition at t = ' + p2.probeT + ' ns.' };
          }
          if (r1.ok && r2.ok && selKind.value === p2.kind) {
            return { ok: true, msg: `Correct! ${p2.explain}` };
          }
          return {
            ok: false,
            msg: `Check the bounds: start = t_rise - t_SETUP (${p2.tRise} - ${p2.tSetup}), end = t_rise + t_HOLD (${p2.tRise} + ${p2.tHold}), and check where t = ${p2.probeT} ns lies relative to t_rise = ${p2.tRise} ns.`
          };
        }
      }
    ]);
  }

  root.append(modeBar.el, controlsPanel, waveWrap, formulaBox.el, stats.el, challenges.el);
  syncInputs();
  render();
  pickChallenges();
}
