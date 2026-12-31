/* Exercise 3: Pipeline Depth Limits, ILP Dependencies & SIMD Vector Lab (c21s1v1 - c21s1v2) */
import { el, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import {
  computePipelineLimit,
  analyzeIlpDependencies,
  computeSimdSpeedup
} from '../../core/concurrency.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const PIPE_PRESETS = [
  { id: 'balanced', label: 'Balanced 5-Stage (T=10, N=5, O=1)', baseT: 10, stages: 5, overhead: 1 },
  { id: 'nehalem', label: 'Nehalem 14-Stage (T=14, N=14, O=0.7)', baseT: 14, stages: 14, overhead: 0.7 },
  { id: 'break_deep', label: 'Break It: Overhead Dominates (N=24, O=1)', baseT: 10, stages: 24, overhead: 1 }
];

const ILP_SNIPPETS = [
  {
    id: 'l21_loop',
    label: 'L21 Loop Snippet (RAW + WAR + WAW)',
    ops: [
      'CMPLT(R1, R3, R2)',
      'BF(R2, loop)',
      'LD(R4, 0, R2)',
      'MUL(R5, R2, R5)',
      'ADDC(R1, 1, R1)'
    ]
  },
  {
    id: 'false_bottleneck',
    label: 'Break It: Register Reuse Chain (R2 WAW/WAR)',
    ops: [
      'ADD(R1, R2, R2)',
      'SUB(R2, R3, R4)',
      'ADDC(R5, 4, R2)',
      'MUL(R2, R6, R7)'
    ]
  },
  {
    id: 'true_chain',
    label: 'True RAW Dependency Chain',
    ops: [
      'LD(R1, 0, R2)',
      'ADDC(R2, 4, R3)',
      'MUL(R3, R4, R5)',
      'ST(R5, 0, R6)'
    ]
  }
];

const SIMD_PRESETS = [
  { id: 'vec16', label: 'L21 Vector Sum (E=16, L=16)', elements: 16, lanes: 16, scalarCyclesPerElem: 10, vectorSetupCycles: 4, predicated: false },
  { id: 'pred16', label: 'Predicated Cond (CMPLT.V + .iftrue)', elements: 16, lanes: 16, scalarCyclesPerElem: 12, vectorSetupCycles: 5, predicated: true },
  { id: 'batch32', label: 'Multi-Batch (E=32, L=8)', elements: 32, lanes: 8, scalarCyclesPerElem: 10, vectorSetupCycles: 4, predicated: false }
];

const PIPELINE_CHALLENGE_POOL = [
  {
    baseT: 10,
    stages: 5,
    overhead: 1,
    ops: ['CMPLT(R1, R3, R2)', 'BF(R2, loop)', 'LD(R4, 0, R2)']
  },
  {
    baseT: 12,
    stages: 6,
    overhead: 1,
    ops: ['ADD(R1, R2, R2)', 'SUB(R2, R3, R4)', 'ADDC(R5, 4, R2)']
  },
  {
    baseT: 15,
    stages: 10,
    overhead: 0.5,
    ops: ['LD(R1, 0, R2)', 'ADD(R2, R3, R4)', 'ADDC(R5, 1, R2)']
  },
  {
    baseT: 8,
    stages: 8,
    overhead: 1,
    ops: ['CMPLT(R1, R3, R2)', 'BF(R2, loop)', 'LD(R4, 0, R2)', 'ADDC(R1, 1, R1)']
  }
];

const SIMD_CHALLENGE_POOL = [
  { elements: 16, lanes: 16, scalarCyclesPerElem: 10, vectorSetupCycles: 4 },
  { elements: 32, lanes: 16, scalarCyclesPerElem: 10, vectorSetupCycles: 4 },
  { elements: 32, lanes: 8, scalarCyclesPerElem: 12, vectorSetupCycles: 6 },
  { elements: 64, lanes: 16, scalarCyclesPerElem: 8, vectorSetupCycles: 4 },
  { elements: 16, lanes: 4, scalarCyclesPerElem: 10, vectorSetupCycles: 5 }
];

const PIPE_SVG_W = 480;
const PIPE_SVG_H = 195;
const LANE_DEMO_A = [3, 9, 2, 7, 5, 1, 8, 4, 6, 10, 2, 9, 4, 7, 1, 8];
const LANE_DEMO_B = [5, 4, 6, 7, 8, 0, 9, 2, 6, 12, 5, 3, 7, 6, 4, 5];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function drawPipelineCurveSvg(svg, { baseT, stages, overhead }) {
  const gx = 52;
  const gy = 22;
  const gw = 402;
  const gh = 132;
  const maxN = 28;
  const cur = computePipelineLimit({ baseT, stages, overhead });
  const maxY = Number.isFinite(cur.maxSpeedup) ? Math.max(cur.maxSpeedup * 1.15, 6) : maxN;

  svg.appendChild(
    svgEl('rect', { x: gx, y: gy, width: gw, height: gh, rx: 4, fill: THEME.white, stroke: THEME.slateLight, 'stroke-width': '1.2' })
  );

  const xOfN = (n) => gx + ((n - 1) / (maxN - 1)) * gw;
  const yOfS = (s) => gy + gh - (clamp(s, 0, maxY) / maxY) * gh;

  // T/O asymptotic ceiling line
  if (Number.isFinite(cur.maxSpeedup)) {
    const yLim = yOfS(cur.maxSpeedup);
    svg.appendChild(
      svgEl('line', {
        x1: gx,
        y1: yLim.toFixed(1),
        x2: gx + gw,
        y2: yLim.toFixed(1),
        stroke: THEME.red,
        'stroke-width': '1.8',
        'stroke-dasharray': '5,4'
      })
    );
    svg.appendChild(
      svgEl('text', {
        x: gx + gw - 6,
        y: Math.max(gy + 12, yLim - 5).toFixed(1),
        'text-anchor': 'end',
        'font-size': '9.5',
        'font-weight': '700',
        fill: THEME.redDark
      }, `Asymptote T/O = ${fmt(cur.maxSpeedup, 2)}x`)
    );
  }

  // Speedup curve S(N) = T / (T/N + O)
  const pts = [];
  for (let n = 1; n <= maxN; n++) {
    const m = computePipelineLimit({ baseT, stages: n, overhead });
    pts.push(`${xOfN(n).toFixed(1)},${yOfS(m.speedup).toFixed(1)}`);
  }
  svg.appendChild(
    svgEl('polyline', { points: pts.join(' '), fill: 'none', stroke: THEME.blue, 'stroke-width': '2.4' })
  );

  // Active operating point
  const activeN = clamp(stages, 1, maxN);
  const cx = xOfN(activeN);
  const cy = yOfS(cur.speedup);
  svg.appendChild(
    svgEl('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: '5', fill: THEME.amber, stroke: THEME.amberDark, 'stroke-width': '2' })
  );
  svg.appendChild(
    svgEl('text', {
      x: cx > gx + gw - 90 ? (cx - 8).toFixed(1) : (cx + 8).toFixed(1),
      y: Math.max(gy + 14, cy - 6).toFixed(1),
      'text-anchor': cx > gx + gw - 90 ? 'end' : 'start',
      'font-size': '9.5',
      'font-weight': '700',
      fill: THEME.ink
    }, `N=${stages}: ${fmt(cur.speedup, 2)}x (t_clk=${fmt(cur.tClk, 2)})`)
  );

  // Axes labels
  svg.appendChild(svgEl('text', { x: gx - 6, y: gy + 8, 'text-anchor': 'end', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, `${fmt(maxY, 0)}x`));
  svg.appendChild(svgEl('text', { x: gx - 6, y: gy + gh, 'text-anchor': 'end', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, '0x'));
  [1, 5, 10, 14, 20, 28].forEach((n) => {
    svg.appendChild(
      svgEl('text', { x: xOfN(n).toFixed(1), y: gy + gh + 13, 'text-anchor': 'middle', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, `N=${n}`)
    );
  });
  svg.appendChild(
    svgEl('text', { x: 240, y: PIPE_SVG_H - 6, 'text-anchor': 'middle', 'font-size': '9.5', fill: THEME.muted },
      'Clock period t_clk = T/N + O approaches O as N grows, capping speedup at T/O'
    )
  );
}

export function initEx3({ markDone }) {
  const root = document.getElementById('ex3-root');
  if (!root) return;

  const state = {
    baseT: 10,
    stages: 5,
    overhead: 1,
    snippetId: 'l21_loop',
    renamingOn: false,
    elements: 16,
    lanes: 16,
    scalarCyclesPerElem: 10,
    vectorSetupCycles: 4,
    predicated: false
  };

  /* ------------------------------------------------------------------------
   * Part A: Pipeline Depth Overhead Limit & ILP Dependency / Renaming
   * ------------------------------------------------------------------------ */
  const pipePresetBar = createToggleBar(
    PIPE_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'balanced',
      onSelect: (id) => {
        const p = PIPE_PRESETS.find((x) => x.id === id);
        if (!p) return;
        state.baseT = p.baseT;
        state.stages = p.stages;
        state.overhead = p.overhead;
        syncPipeControls();
        render();
      }
    }
  );

  const tInput = el('input', { type: 'number', className: 'input-xs', min: '2', max: '100', step: '1', value: String(state.baseT), 'aria-label': 'Base combinational delay T' });
  const stagesRange = el('input', { type: 'range', min: '1', max: '28', step: '1', value: String(state.stages), 'aria-label': 'Pipeline stages N' });
  const stagesNum = el('input', { type: 'number', className: 'input-xs', min: '1', max: '64', step: '1', value: String(state.stages), 'aria-label': 'Pipeline stages numeric' });
  const ovhInput = el('input', { type: 'number', className: 'input-xs', min: '0', max: '10', step: '0.1', value: String(state.overhead), 'aria-label': 'Per-stage overhead O' });

  function syncPipeControls() {
    tInput.value = String(state.baseT);
    stagesRange.value = String(clamp(state.stages, 1, 28));
    stagesNum.value = String(state.stages);
    ovhInput.value = String(state.overhead);
  }

  tInput.addEventListener('input', () => {
    const v = Number(tInput.value);
    if (!Number.isFinite(v) || v <= 0) return;
    state.baseT = Math.min(100, v);
    pipePresetBar.setActive(null);
    render();
  });
  stagesRange.addEventListener('input', () => {
    state.stages = Number(stagesRange.value);
    stagesNum.value = String(state.stages);
    pipePresetBar.setActive(null);
    render();
  });
  stagesNum.addEventListener('input', () => {
    const v = Math.trunc(Number(stagesNum.value));
    if (!Number.isInteger(v) || v < 1) return;
    state.stages = clamp(v, 1, 64);
    stagesRange.value = String(clamp(state.stages, 1, 28));
    pipePresetBar.setActive(null);
    render();
  });
  ovhInput.addEventListener('input', () => {
    const v = Number(ovhInput.value);
    if (!Number.isFinite(v) || v < 0) return;
    state.overhead = Math.min(10, v);
    pipePresetBar.setActive(null);
    render();
  });

  const snippetBar = createToggleBar(
    ILP_SNIPPETS.map((s) => ({ value: s.id, label: s.label })),
    {
      initialValue: 'l21_loop',
      onSelect: (id) => {
        state.snippetId = id;
        render();
      }
    }
  );

  const renameBar = createToggleBar(
    [
      { value: 'off', label: 'Register Renaming: OFF' },
      { value: 'on', label: 'Register Renaming: ON (Eliminates WAR/WAW)' }
    ],
    {
      initialValue: 'off',
      onSelect: (val) => {
        state.renamingOn = val === 'on';
        render();
      }
    }
  );

  const pipeSvgWrap = el('div', { className: 'svg-wrap' });
  const ilpHost = el('div');

  const partAPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part A: Pipeline Depth Overhead Limit & ILP Dependency Analyzer (c21s1v1)' }),
    pipePresetBar.el,
    el('div', { className: 'slider-row' }, [
      el('span', { className: 'bar-label', textContent: 'Stages N' }),
      stagesRange,
      el('span', { className: 'inline-label' }, [stagesNum, el('span', { className: 'text-sm text-muted', textContent: 'stages' })])
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Combinational T (ns):', tInput]),
      el('label', { className: 'inline-label' }, ['Per-Stage Overhead O (ns):', ovhInput])
    ]),
    el('div', { className: 'vtc-grid' }, [
      pipeSvgWrap,
      el('div', null, [
        snippetBar.el,
        renameBar.el,
        ilpHost
      ])
    ])
  ]);

  /* ------------------------------------------------------------------------
   * Part B: SIMD / Vector Execution & Predication (c21s1v2)
   * ------------------------------------------------------------------------ */
  const simdPresetBar = createToggleBar(
    SIMD_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'vec16',
      onSelect: (id) => {
        const p = SIMD_PRESETS.find((x) => x.id === id);
        if (!p) return;
        state.elements = p.elements;
        state.lanes = p.lanes;
        state.scalarCyclesPerElem = p.scalarCyclesPerElem;
        state.vectorSetupCycles = p.vectorSetupCycles;
        state.predicated = p.predicated;
        syncSimdControls();
        render();
      }
    }
  );

  const elemInput = el('input', { type: 'number', className: 'input-xs', min: '1', max: '256', step: '1', value: String(state.elements), 'aria-label': 'Vector elements E' });
  const lanesSelect = el('select', { 'aria-label': 'Vector lanes L' }, [
    el('option', { value: '4', textContent: '4 lanes' }),
    el('option', { value: '8', textContent: '8 lanes' }),
    el('option', { value: '16', textContent: '16 lanes (L21)' })
  ]);
  const scalarInput = el('input', { type: 'number', className: 'input-xs', min: '1', max: '50', step: '1', value: String(state.scalarCyclesPerElem), 'aria-label': 'Scalar cycles per element' });
  const vecBatchInput = el('input', { type: 'number', className: 'input-xs', min: '1', max: '50', step: '1', value: String(state.vectorSetupCycles), 'aria-label': 'Vector cycles per batch' });
  const predToggle = createToggleBar(
    [
      { value: 'uncond', label: 'Unconditional Vector Sum' },
      { value: 'pred', label: 'Predicated: CMPLT.V + ADDC.V.iftrue' }
    ],
    {
      initialValue: 'uncond',
      onSelect: (v) => {
        state.predicated = v === 'pred';
        simdPresetBar.setActive(null);
        render();
      }
    }
  );

  function syncSimdControls() {
    elemInput.value = String(state.elements);
    lanesSelect.value = String(state.lanes);
    scalarInput.value = String(state.scalarCyclesPerElem);
    vecBatchInput.value = String(state.vectorSetupCycles);
    predToggle.setActive(state.predicated ? 'pred' : 'uncond');
  }

  elemInput.addEventListener('input', () => {
    const v = Math.trunc(Number(elemInput.value));
    if (!Number.isInteger(v) || v < 1) return;
    state.elements = clamp(v, 1, 256);
    simdPresetBar.setActive(null);
    render();
  });
  lanesSelect.addEventListener('change', () => {
    state.lanes = Number(lanesSelect.value);
    simdPresetBar.setActive(null);
    render();
  });
  scalarInput.addEventListener('input', () => {
    const v = Number(scalarInput.value);
    if (!Number.isFinite(v) || v <= 0) return;
    state.scalarCyclesPerElem = Math.min(50, v);
    simdPresetBar.setActive(null);
    render();
  });
  vecBatchInput.addEventListener('input', () => {
    const v = Number(vecBatchInput.value);
    if (!Number.isFinite(v) || v <= 0) return;
    state.vectorSetupCycles = Math.min(50, v);
    simdPresetBar.setActive(null);
    render();
  });

  const simdHost = el('div');

  const partBPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part B: SIMD / Vector Datapaths & Per-Lane Predication (c21s1v2)' }),
    simdPresetBar.el,
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Elements E:', elemInput]),
      el('label', { className: 'inline-label' }, ['Vector Lanes L:', lanesSelect]),
      el('label', { className: 'inline-label' }, ['Scalar cyc/elem:', scalarInput]),
      el('label', { className: 'inline-label' }, ['Vector cyc/batch:', vecBatchInput])
    ]),
    el('div', { className: 'toolbar' }, [predToggle.el]),
    simdHost
  ]);

  /* ------------------------------------------------------------------------
   * Single Source of Truth Readouts
   * ------------------------------------------------------------------------ */
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function makeBarRow(label, value, maxVal, color, unit) {
    const track = el('div', { className: 'progress-track progress-track-md' });
    const fill = el('div', { className: 'progress-fill' });
    fill.style.width = `${maxVal > 0 ? clamp((value / maxVal) * 100, 0, 100) : 0}%`;
    fill.style.backgroundColor = color;
    track.append(fill);
    return el('div', { className: 'bar-row' }, [
      el('span', { className: 'bar-label', textContent: label }),
      track,
      el('span', { className: 'bar-val', textContent: `${fmt(value, 1)} ${unit}` })
    ]);
  }

  function render() {
    const pipe = computePipelineLimit({
      baseT: state.baseT,
      stages: state.stages,
      overhead: state.overhead
    });
    const snippet = ILP_SNIPPETS.find((s) => s.id === state.snippetId) || ILP_SNIPPETS[0];
    const ilp = analyzeIlpDependencies(snippet.ops);
    const simd = computeSimdSpeedup({
      elements: state.elements,
      lanes: state.lanes,
      scalarCyclesPerElem: state.scalarCyclesPerElem,
      vectorSetupCycles: state.vectorSetupCycles
    });

    // 1. Pipeline SVG
    const pSvg = svgEl('svg', {
      viewBox: `0 0 ${PIPE_SVG_W} ${PIPE_SVG_H}`,
      width: '100%',
      height: String(PIPE_SVG_H),
      class: 'centered-svg'
    });
    drawPipelineCurveSvg(pSvg, state);
    pipeSvgWrap.innerHTML = '';
    pipeSvgWrap.append(pSvg);

    // 2. ILP Instructions & Dependency Table
    const insnRows = ilp.instructions.map((insn) => [
      { text: `I${insn.index}`, className: 'mono fw-bold' },
      { text: insn.asm, className: 'mono' },
      { text: insn.reads.join(', ') || '—', className: 'mono' },
      { text: insn.writes || '—', className: 'mono' }
    ]);
    const insnTable = createDataTable({
      headers: ['#', 'Instruction', 'Reads', 'Writes'],
      rows: insnRows
    });

    const depChips = ilp.dependencies.length === 0
      ? [el('span', { className: 'badge-ok', textContent: 'No register hazards' })]
      : ilp.dependencies.map((d) => {
          const eliminated = state.renamingOn && d.eliminatedByRenaming;
          const cls = eliminated
            ? 'gate-pill text-muted'
            : d.type === 'RAW'
              ? 'badge-err'
              : 'badge-warn';
          const label = `I${d.from}->I${d.to} ${d.type}(${d.reg})${eliminated ? ' [RENAMED]' : ''}`;
          return el('span', { className: cls, textContent: label });
        });

    ilpHost.innerHTML = '';
    ilpHost.append(
      insnTable,
      el('div', { className: 'toolbar mt-xs' }, depChips)
    );

    // 3. SIMD Lane Grid & Cycle Bars
    const shownLanes = Math.min(state.lanes, 16);
    const laneCards = [];
    let activeCount = 0;
    for (let i = 0; i < shownLanes; i++) {
      const a = LANE_DEMO_A[i % LANE_DEMO_A.length];
      const b = LANE_DEMO_B[i % LANE_DEMO_B.length];
      const predTrue = !state.predicated || a < b;
      if (predTrue) activeCount += 1;
      const cls = predTrue ? 'gate-pill active' : 'gate-pill text-muted';
      const txt = state.predicated
        ? `L${i}: ${a}<${b} (${predTrue ? 'P=1' : 'P=0'})`
        : `L${i}: ${a}+${b}=${a + b}`;
      laneCards.push(el('span', { className: cls, textContent: txt }));
    }

    const maxCyc = Math.max(simd.scalarCycles, simd.vectorCycles, 1);
    simdHost.innerHTML = '';
    simdHost.append(
      makeBarRow('Scalar Beta Loop', simd.scalarCycles, maxCyc, THEME.red, 'cyc'),
      makeBarRow(`${state.lanes}-Lane Vector`, simd.vectorCycles, maxCyc, THEME.green, 'cyc'),
      el('div', { className: 'toolbar mt-xs' }, laneCards),
      state.predicated
        ? el('div', { className: 'feedback show info', textContent: `Predicated execution: ${activeCount}/${shownLanes} lanes satisfy a[i] < b[i] and commit ADDC.V.iftrue without branching.` })
        : null
    );

    // 4. FormulaBox & Distinct StatCards
    const maxS = Number.isFinite(pipe.maxSpeedup) ? `${fmt(pipe.maxSpeedup, 2)}\\times` : '\\infty';
    formulaBox.update([
      `Pipeline clock & limit: $t_{\\text{clk}} = \\frac{T}{N} + O = \\frac{${fmt(pipe.baseT, 1)}}{${pipe.stages}} + ${fmt(pipe.overhead, 2)} = ${fmt(pipe.tClk, 3)}\\text{ ns},\\quad S_{\\max} = \\frac{T}{O} = ${maxS}$`,
      `SIMD vector speedup: $S_{\\text{vec}} = \\frac{E \\cdot C_{\\text{scalar}}}{\\lceil E / L \\rceil \\cdot C_{\\text{vec}}} = \\frac{${simd.elements} \\cdot ${simd.scalarCyclesPerElem}}{${simd.batches} \\cdot ${simd.vectorSetupCycles}} = \\frac{${simd.scalarCycles}}{${simd.vectorCycles}} = ${fmt(simd.speedup, 2)}\\times$`
    ]);

    const activeCritPath = state.renamingOn ? ilp.criticalPathRenamed : ilp.criticalPathAll;
    const activeIlp = state.renamingOn ? ilp.maxIlpRenamed : ilp.maxIlpAll;
    stats.update([
      { label: 'Pipeline Efficiency', value: `${fmt(pipe.efficiency * 100, 1)}%` },
      { label: 'RAW vs. False (WAR+WAW)', value: `${ilp.rawCount} RAW / ${ilp.falseDepCount} False` },
      { label: state.renamingOn ? 'Renamed Critical Path' : 'Unrenamed Critical Path', value: `${activeCritPath} cyc (ILP ${fmt(activeIlp, 2)})` },
      { label: 'Vector Batches', value: `${simd.batches} (${state.predicated ? 'Predicated' : 'Uncond.'})` }
    ]);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 challenges -> markDone('ex3'))
   * ------------------------------------------------------------------------ */
  let curPipeProb = PIPELINE_CHALLENGE_POOL[0];
  let curSimdProb = SIMD_CHALLENGE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 3 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['ilp_pipeline', 'simd_speedup'],
    onNewProblems: () => {
      curPipeProb = pickRandom(PIPELINE_CHALLENGE_POOL);
      curSimdProb = pickRandom(SIMD_CHALLENGE_POOL);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex3')
  });

  function renderChallenges() {
    const pExp = computePipelineLimit(curPipeProb);
    const ilpExp = analyzeIlpDependencies(curPipeProb.ops);

    const inpTclk = el('input', { type: 'text', className: 'input-xs', placeholder: 't_clk' });
    const inpSmax = el('input', { type: 'text', className: 'input-xs', placeholder: 'T/O' });
    const inpCritRen = el('input', { type: 'text', className: 'input-xs', placeholder: 'cycles' });
    const selElim = el('select', { 'aria-label': 'Dependencies eliminated by renaming' }, [
      el('option', { value: '', textContent: 'Select eliminated deps...' }),
      el('option', { value: 'war_waw', textContent: 'WAR & WAW (false dependencies only; RAW remains)' }),
      el('option', { value: 'all', textContent: 'RAW, WAR, and WAW (all dependencies)' }),
      el('option', { value: 'raw_only', textContent: 'RAW only (WAR & WAW remain)' })
    ]);

    const sExp = computeSimdSpeedup(curSimdProb);
    const inpVecCyc = el('input', { type: 'text', className: 'input-xs', placeholder: 'cycles' });
    const inpSimdSp = el('input', { type: 'text', className: 'input-xs', placeholder: 'speedup' });

    challenges.setItems([
      {
        key: 'ilp_pipeline',
        prompt: `1) Pipeline Limit & ILP Register Renaming (c21s1v1): A datapath with base delay T = ${curPipeProb.baseT} ns is split into N = ${curPipeProb.stages} stages with per-stage overhead O = ${curPipeProb.overhead} ns. For the code [${curPipeProb.ops.join(' ; ')}], enter t_clk (ns), asymptotic speedup limit T/O, the renamed critical-path depth (cycles), and which dependencies hardware register renaming eliminates:`,
        controls: [
          el('span', { className: 'inline-label' }, ['t_clk (ns):', inpTclk]),
          el('span', { className: 'inline-label' }, ['T/O limit:', inpSmax]),
          el('span', { className: 'inline-label' }, ['Renamed depth:', inpCritRen]),
          selElim
        ],
        check: () => {
          const r1 = checkNumeric(inpTclk.value, pExp.tClk, 0.02);
          const r2 = checkNumeric(inpSmax.value, pExp.maxSpeedup, 0.05);
          const r3 = checkNumeric(inpCritRen.value, ilpExp.criticalPathRenamed, 0.01);
          if (r1.ok && r2.ok && r3.ok && selElim.value === 'war_waw') {
            return {
              ok: true,
              msg: `Correct! t_clk = ${fmt(pExp.tClk, 2)} ns, T/O = ${fmt(pExp.maxSpeedup, 2)}x, and renaming eliminates ${ilpExp.falseDepCount} false (WAR/WAW) edges while keeping ${ilpExp.rawCount} true RAW edge(s) (depth ${ilpExp.criticalPathRenamed}).`
            };
          }
          return {
            ok: false,
            msg: `Use t_clk = T/N + O and S_max = T/O; register renaming eliminates WAR and WAW false dependencies so critical path depends only on true RAW chains (here ${ilpExp.criticalPathRenamed} cycle(s)).`
          };
        }
      },
      {
        key: 'simd_speedup',
        prompt: `2) SIMD Vector Speedup (c21s1v2): A ${curSimdProb.lanes}-lane vector processor processes E = ${curSimdProb.elements} elements in ${curSimdProb.vectorSetupCycles} cycles per ${curSimdProb.lanes}-element batch, while a scalar Beta loop takes ${curSimdProb.scalarCyclesPerElem} cycles per element. Enter total vector cycles and the SIMD speedup over scalar:`,
        controls: [
          el('span', { className: 'inline-label' }, ['Vector cycles:', inpVecCyc]),
          el('span', { className: 'inline-label' }, ['Speedup (x):', inpSimdSp])
        ],
        check: () => {
          const r1 = checkNumeric(inpVecCyc.value, sExp.vectorCycles, 0.01);
          const r2 = checkNumeric(inpSimdSp.value, sExp.speedup, 0.05);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! ceil(${curSimdProb.elements}/${curSimdProb.lanes}) * ${curSimdProb.vectorSetupCycles} = ${sExp.vectorCycles} vector cycles vs. ${sExp.scalarCycles} scalar cycles = ${fmt(sExp.speedup, 2)}x speedup.`
            };
          }
          return {
            ok: false,
            msg: `Compute vector_cycles = ceil(E / L) * C_vec and speedup = (E * C_scalar) / vector_cycles.`
          };
        }
      }
    ]);
  }

  root.append(partAPanel, partBPanel, formulaBox.el, stats.el, challenges.el);
  syncPipeControls();
  syncSimdControls();
  render();
  renderChallenges();
}
