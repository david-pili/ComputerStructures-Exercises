/* Exercise 1: Pipeline Contour & Throughput Explorer (c7s1v1 - c7s1v4) */
import { el, btn, svgEl, setFeedback, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { computePipelineMetrics, validatePipelineContours } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const NUM_CYCLES = 7;
const SVG_W = 680;
const SVG_H = 230;

const DAGS = {
  fgh: {
    id: 'fgh',
    label: 'Lecture F, G, H (c7s1v2)',
    inputs: ['X'],
    outputs: ['Y'],
    nodes: [
      { id: 'X', kind: 'io', label: 'X', delay: 0, x: 42, y: 115, r: 20 },
      { id: 'F', kind: 'comb', label: 'F', delay: 15, x: 215, y: 62, w: 86, h: 48 },
      { id: 'G', kind: 'comb', label: 'G', delay: 20, x: 215, y: 168, w: 86, h: 48 },
      { id: 'H', kind: 'comb', label: 'H', delay: 25, x: 430, y: 115, w: 86, h: 48 },
      { id: 'Y', kind: 'io', label: 'Y', delay: 0, x: 616, y: 115, r: 20 }
    ],
    edges: [
      { from: 'X', to: 'F', dyFrom: -7, dyTo: 0 },
      { from: 'X', to: 'G', dyFrom: 7, dyTo: 0 },
      { from: 'F', to: 'H', dyFrom: 0, dyTo: -11 },
      { from: 'G', to: 'H', dyFrom: 0, dyTo: 11 },
      { from: 'H', to: 'Y', dyFrom: 0, dyTo: 0 }
    ],
    presets: [
      { id: 'comb', label: '0-Pipeline (Comb)', regEdges: [] },
      { id: 'p1', label: '1-Pipeline (Output)', regEdges: ['H->Y'] },
      { id: 'p2', label: 'Optimal 2-Pipeline', regEdges: ['F->H', 'G->H', 'H->Y'] },
      { id: 'break', label: 'Break It: Missing G\u2192H Reg', regEdges: ['F->H', 'H->Y'], variant: 'ghost' }
    ]
  },
  abcd: {
    id: 'abcd',
    label: '4-Module A, B, C, D (c7s1v3)',
    inputs: ['IN'],
    outputs: ['OUT'],
    nodes: [
      { id: 'IN', kind: 'io', label: 'IN', delay: 0, x: 38, y: 115, r: 20 },
      { id: 'A', kind: 'comb', label: 'A', delay: 4, x: 165, y: 62, w: 78, h: 46 },
      { id: 'B', kind: 'comb', label: 'B', delay: 5, x: 165, y: 168, w: 78, h: 46 },
      { id: 'C', kind: 'comb', label: 'C', delay: 8, x: 325, y: 115, w: 78, h: 46 },
      { id: 'D', kind: 'comb', label: 'D', delay: 6, x: 482, y: 115, w: 78, h: 46 },
      { id: 'OUT', kind: 'io', label: 'OUT', delay: 0, x: 624, y: 115, r: 20 }
    ],
    edges: [
      { from: 'IN', to: 'A', dyFrom: -7, dyTo: 0 },
      { from: 'IN', to: 'B', dyFrom: 7, dyTo: 0 },
      { from: 'A', to: 'C', dyFrom: 0, dyTo: -11 },
      { from: 'B', to: 'C', dyFrom: 0, dyTo: 11 },
      { from: 'C', to: 'D', dyFrom: 0, dyTo: 0 },
      { from: 'D', to: 'OUT', dyFrom: 0, dyTo: 0 }
    ],
    presets: [
      { id: 'comb', label: '0-Pipeline (Comb)', regEdges: [] },
      { id: 'p1', label: '1-Pipeline (Output)', regEdges: ['D->OUT'] },
      { id: 'p2', label: '2-Pipeline (Before C)', regEdges: ['A->C', 'B->C', 'D->OUT'] },
      { id: 'p3', label: 'Optimal 3-Pipeline (Isolate C)', regEdges: ['A->C', 'B->C', 'C->D', 'D->OUT'] },
      { id: 'break', label: 'Break It: Missing B\u2192C Reg', regEdges: ['A->C', 'C->D', 'D->OUT'], variant: 'ghost' }
    ]
  },
  interleaved: {
    id: 'interleaved',
    label: "2-Way Interleaved C' (c7s1v4)",
    inputs: ['IN'],
    outputs: ['OUT'],
    groupBox: { label: "2-Way Interleaved C' (4 ns + 4 ns)", x: 244, y: 72, w: 222, h: 86 },
    nodes: [
      { id: 'IN', kind: 'io', label: 'IN', delay: 0, x: 36, y: 115, r: 19 },
      { id: 'A', kind: 'comb', label: 'A', delay: 4, x: 148, y: 62, w: 72, h: 46 },
      { id: 'B', kind: 'comb', label: 'B', delay: 5, x: 148, y: 168, w: 72, h: 46 },
      { id: 'C1', kind: 'comb', label: 'C\u2081', delay: 4, x: 290, y: 115, w: 68, h: 46 },
      { id: 'C2', kind: 'comb', label: 'C\u2082', delay: 4, x: 420, y: 115, w: 68, h: 46 },
      { id: 'D', kind: 'comb', label: 'D', delay: 4, x: 546, y: 115, w: 66, h: 46 },
      { id: 'OUT', kind: 'io', label: 'OUT', delay: 0, x: 648, y: 115, r: 19 }
    ],
    edges: [
      { from: 'IN', to: 'A', dyFrom: -7, dyTo: 0 },
      { from: 'IN', to: 'B', dyFrom: 7, dyTo: 0 },
      { from: 'A', to: 'C1', dyFrom: 0, dyTo: -11 },
      { from: 'B', to: 'C1', dyFrom: 0, dyTo: 11 },
      { from: 'C1', to: 'C2', dyFrom: 0, dyTo: 0 },
      { from: 'C2', to: 'D', dyFrom: 0, dyTo: 0 },
      { from: 'D', to: 'OUT', dyFrom: 0, dyTo: 0 }
    ],
    presets: [
      { id: 'p1', label: '1-Pipeline (Output)', regEdges: ['D->OUT'] },
      { id: 'p3', label: "3-Pipeline (Unsplit C')", regEdges: ['A->C1', 'B->C1', 'C2->D', 'D->OUT'] },
      { id: 'p4', label: "Optimal 4-Pipeline (Split C')", regEdges: ['A->C1', 'B->C1', 'C1->C2', 'C2->D', 'D->OUT'] },
      { id: 'break', label: 'Break It: Missing B\u2192C\u2081 Reg', regEdges: ['A->C1', 'C1->C2', 'C2->D', 'D->OUT'], variant: 'ghost' }
    ]
  }
};

const CONTOUR_CHALLENGES = [
  {
    id: 'c_fgh',
    dagId: 'fgh',
    tReg: 0,
    targetK: 2,
    maxAllowedClk: 25,
    prompt: 'On the Lecture F, G, H circuit (with t_reg = 0 ns), click edges on the SVG to build a valid 2-pipeline with output registers achieving T_clk = 25 ns.'
  },
  {
    id: 'c_abcd',
    dagId: 'abcd',
    tReg: 1,
    targetK: 3,
    maxAllowedClk: 9,
    prompt: 'On the 4-Module A, B, C, D circuit (with t_reg = 1 ns), place registers on the SVG edges to build a valid 3-pipeline with output registers achieving T_clk = 9 ns.'
  },
  {
    id: 'c_int',
    dagId: 'interleaved',
    tReg: 0.5,
    targetK: 4,
    maxAllowedClk: 5.5,
    prompt: "On the 2-Way Interleaved C' circuit (with t_reg = 0.5 ns), split C\u2081\u2192C\u2082 to build a valid 4-pipeline with output registers achieving T_clk = 5.5 ns."
  }
];

const METRIC_PROBLEMS = [
  {
    stageDelays: [20, 25],
    tReg: 2,
    desc: 'A valid 2-pipeline has stage combinational delays [20 ns, 25 ns] and register overhead t_reg = 2 ns.'
  },
  {
    stageDelays: [4, 8, 6],
    tReg: 1,
    desc: 'A valid 3-pipeline isolates an 8 ns bottleneck with stage delays [4 ns, 8 ns, 6 ns] and t_reg = 1 ns.'
  },
  {
    stageDelays: [5, 4, 4, 4],
    tReg: 1,
    desc: 'A 4-pipeline using a 2-way interleaved module (4 ns/stage) has stage delays [5 ns, 4 ns, 4 ns, 4 ns] and t_reg = 1 ns.'
  },
  {
    stageDelays: [12, 18, 15],
    tReg: 2,
    desc: 'A valid 3-pipeline has stage combinational delays [12 ns, 18 ns, 15 ns] and register overhead t_reg = 2 ns.'
  }
];

function edgeKey(e) {
  return `${e.from}->${e.to}`;
}

function getEdgeEndpoints(nodeMap, edge) {
  const src = nodeMap.get(edge.from);
  const dst = nodeMap.get(edge.to);
  const x1 = src.kind === 'io' ? src.x + src.r : src.x + src.w / 2;
  const y1 = src.y + (edge.dyFrom || 0);
  const x2 = dst.kind === 'io' ? dst.x - dst.r : dst.x - dst.w / 2;
  const y2 = dst.y + (edge.dyTo || 0);
  return { x1, y1, x2, y2, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
}

function computeUnpipelinedDelay(dag) {
  const nodeMap = new Map(dag.nodes.map((n) => [n.id, n]));
  const inEdges = new Map(dag.nodes.map((n) => [n.id, []]));
  dag.edges.forEach((e) => inEdges.get(e.to).push(e.from));
  const memo = new Map();

  function maxTo(id) {
    if (memo.has(id)) return memo.get(id);
    const preds = inEdges.get(id) || [];
    const bestPred = preds.length ? Math.max(...preds.map((p) => maxTo(p))) : 0;
    const val = (nodeMap.get(id)?.delay || 0) + bestPred;
    memo.set(id, val);
    return val;
  }

  return Math.max(...dag.outputs.map((o) => maxTo(o)));
}

function computeStageBreakdown(dag, regSet, kStages) {
  const nodeMap = new Map(dag.nodes.map((n) => [n.id, n]));
  const inEdges = new Map(dag.nodes.map((n) => [n.id, []]));
  dag.edges.forEach((e) => inEdges.get(e.to).push(e));

  const regsBefore = new Map();
  function getRegsBefore(id) {
    if (regsBefore.has(id)) return regsBefore.get(id);
    const preds = inEdges.get(id) || [];
    if (preds.length === 0) {
      regsBefore.set(id, 0);
      return 0;
    }
    const val = getRegsBefore(preds[0].from) + (regSet.has(edgeKey(preds[0])) ? 1 : 0);
    regsBefore.set(id, val);
    return val;
  }
  dag.nodes.forEach((n) => getRegsBefore(n.id));

  const combNodes = dag.nodes.filter((n) => n.kind === 'comb');
  const nodeStage = new Map();
  let maxNodeStage = 0;
  combNodes.forEach((n) => {
    const s = regsBefore.get(n.id) + 1;
    nodeStage.set(n.id, s);
    if (s > maxNodeStage) maxNodeStage = s;
  });

  const numStages = kStages === 0 ? 1 : Math.max(kStages, maxNodeStage);
  const stageNodes = Array.from({ length: numStages }, () => []);
  combNodes.forEach((n) => {
    stageNodes[nodeStage.get(n.id) - 1].push(n);
  });

  const arrDelay = new Map();
  function getStageArr(id, s) {
    if (arrDelay.has(id)) return arrDelay.get(id);
    const preds = (inEdges.get(id) || []).filter((e) => {
      if (regSet.has(edgeKey(e))) return false;
      const pNode = nodeMap.get(e.from);
      return pNode && pNode.kind === 'comb' && nodeStage.get(e.from) === s;
    });
    const prev = preds.length ? Math.max(...preds.map((e) => getStageArr(e.from, s))) : 0;
    const total = (nodeMap.get(id)?.delay || 0) + prev;
    arrDelay.set(id, total);
    return total;
  }

  const stageDelays = stageNodes.map((nodesInStage, idx) => {
    if (nodesInStage.length === 0) return 0;
    const s = idx + 1;
    return Math.max(...nodesInStage.map((n) => getStageArr(n.id, s)));
  });

  const outputSet = new Set(dag.outputs);
  const unregisteredOutputs = dag.edges
    .filter((e) => outputSet.has(e.to) && !regSet.has(edgeKey(e)))
    .map((e) => edgeKey(e));

  return {
    nodeStage,
    regsBefore,
    stageNodes,
    stageDelays,
    unregisteredOutputs
  };
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let activeDagId = 'fgh';
  let activePresetId = 'p2';
  let regEdges = new Set(DAGS.fgh.presets[2].regEdges);
  let tReg = 0;
  let simCycle = 0;

  let curContourTarget = CONTOUR_CHALLENGES[0];
  let curMetricProb = METRIC_PROBLEMS[0];

  const dagBar = createToggleBar(
    Object.values(DAGS).map((d) => ({ value: d.id, label: d.label })),
    {
      initialValue: activeDagId,
      onSelect: (dagId) => {
        activeDagId = dagId;
        const firstPreset = DAGS[dagId].presets.find((p) => p.id !== 'break') || DAGS[dagId].presets[0];
        activePresetId = firstPreset.id;
        regEdges = new Set(firstPreset.regEdges);
        resetSim();
        buildPresetButtons();
        renderAll();
      }
    }
  );

  const presetWrap = el('div', { className: 'toolbar' });
  const presetBtnMap = new Map();

  function buildPresetButtons() {
    presetWrap.innerHTML = '';
    presetBtnMap.clear();
    const dag = DAGS[activeDagId];
    presetWrap.append(el('span', { className: 'text-sm fw-bold', textContent: 'Contours:' }));
    dag.presets.forEach((p) => {
      const b = btn(
        p.label,
        () => {
          activePresetId = p.id;
          regEdges = new Set(p.regEdges);
          resetSim();
          syncPresetHighlight();
          renderAll();
        },
        { variant: p.variant || undefined, active: p.id === activePresetId }
      );
      presetBtnMap.set(p.id, b);
      presetWrap.append(b);
    });
    presetWrap.append(
      btn('Clear All Registers', () => {
        activePresetId = null;
        regEdges = new Set();
        resetSim();
        syncPresetHighlight();
        renderAll();
      })
    );
  }

  function syncPresetHighlight() {
    presetBtnMap.forEach((b, id) => b.classList.toggle('btn-active', id === activePresetId));
  }

  // Persistent t_reg controls mounted ONCE outside dynamic containers
  const tRegSlider = el('input', {
    type: 'range',
    min: '0',
    max: '5',
    step: '0.5',
    value: String(tReg),
    'aria-label': 'Register overhead t_reg in nanoseconds'
  });
  const tRegInput = el('input', {
    type: 'number',
    min: '0',
    max: '5',
    step: '0.5',
    value: String(tReg),
    className: 'input-xs',
    'aria-label': 'Register overhead numeric value'
  });

  function syncTReg(val) {
    const clamped = Math.max(0, Math.min(5, Number.isFinite(val) ? val : 0));
    tReg = Math.round(clamped * 2) / 2;
    tRegSlider.value = String(tReg);
    tRegInput.value = String(tReg);
    renderMetricsAndStatus();
  }

  tRegSlider.addEventListener('input', () => syncTReg(Number(tRegSlider.value)));
  tRegInput.addEventListener('input', () => {
    const parsed = Number(tRegInput.value);
    if (Number.isFinite(parsed) && tRegInput.value !== '') {
      tReg = Math.max(0, Math.min(5, parsed));
      tRegSlider.value = String(tReg);
      renderMetricsAndStatus();
    }
  });
  tRegInput.addEventListener('change', () => syncTReg(Number(tRegInput.value)));

  const tRegPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'slider-row' }, [
      el('strong', { textContent: 't_reg' }),
      tRegSlider,
      el('span', { className: 'inline-label' }, [tRegInput, el('span', { className: 'text-sm text-muted', textContent: 'ns' })])
    ]),
    el('div', {
      className: 'text-sm text-muted',
      textContent: 'Click any wire in the circuit below to toggle a pipeline register. Register overhead t_reg = t_PD,reg + t_setup applies when K \u2265 1.'
    })
  ]);

  const svgWrap = el('div', { className: 'pipeline-svg-wrap' });
  const diagBanner = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();
  const pathTableWrap = el('div', { className: 'mt-sm' });

  const stepper = createStepperControls({
    intervalMs: 650,
    showBack: true,
    onStep: () => {
      if (simCycle < NUM_CYCLES) {
        simCycle++;
        if (simCycle >= NUM_CYCLES) stepper.stop();
        renderStepper();
      } else {
        stepper.stop();
        syncStepperState();
      }
    },
    onBack: () => {
      stepper.stop();
      if (simCycle > 0) {
        simCycle--;
        renderStepper();
      }
    },
    onReset: () => resetSim()
  });

  const simStatus = el('div', { className: 'text-sm mt-xs mb-sm' });
  const simTableWrap = el('div');
  const simPanel = el('div', { className: 'panel mt-md' }, [
    el('div', { className: 'panel-title', textContent: 'Cycle-by-Cycle Pipeline Execution Diagram' }),
    el('div', { className: 'challenge-row' }, [stepper.el]),
    simStatus,
    simTableWrap
  ]);

  function resetSim() {
    stepper.stop();
    simCycle = 0;
    renderStepper();
  }

  function getCurrentState() {
    const dag = DAGS[activeDagId];
    const validation = validatePipelineContours({
      nodes: dag.nodes,
      edges: dag.edges,
      regEdges: Array.from(regEdges),
      inputs: dag.inputs,
      outputs: dag.outputs
    });
    const combDelay = computeUnpipelinedDelay(dag);
    const breakdown = validation.valid
      ? computeStageBreakdown(dag, regEdges, validation.kStages)
      : null;
    const metrics =
      validation.valid && validation.kStages >= 1 && breakdown
        ? computePipelineMetrics({ stageDelays: breakdown.stageDelays, tReg })
        : null;
    return { dag, validation, combDelay, breakdown, metrics };
  }

  function renderSvg({ dag, validation, breakdown, metrics }) {
    const nodeMap = new Map(dag.nodes.map((n) => [n.id, n]));
    const svg = svgEl('svg', {
      viewBox: `0 0 ${SVG_W} ${SVG_H}`,
      width: '100%'
    });

    const defs = svgEl('defs', null, [
      makeArrowMarker('arrow-gray', THEME.edgeGray),
      makeArrowMarker('arrow-green', THEME.green),
      makeArrowMarker('arrow-red', THEME.red)
    ]);
    svg.append(defs);

    if (dag.groupBox) {
      const gb = dag.groupBox;
      svg.append(
        svgEl('rect', {
          x: gb.x,
          y: gb.y,
          width: gb.w,
          height: gb.h,
          rx: '10',
          fill: THEME.blueSoft,
          'fill-opacity': '0.35',
          stroke: THEME.blue,
          'stroke-width': '1.5',
          'stroke-dasharray': '5,4'
        }),
        svgEl(
          'text',
          {
            x: gb.x + gb.w / 2,
            y: gb.y - 7,
            'text-anchor': 'middle',
            'font-size': '11',
            'font-weight': '700',
            fill: THEME.blue
          },
          gb.label
        )
      );
    }

    // Identify mismatch edges when invalid
    const badEdgeKeys = new Set();
    if (!validation.valid && validation.pathCounts.length > 0) {
      const minPath = validation.pathCounts.find((p) => p.regs === validation.minRegs);
      if (minPath) {
        for (let i = 0; i < minPath.path.length - 1; i++) {
          badEdgeKeys.add(`${minPath.path[i]}->${minPath.path[i + 1]}`);
        }
      }
    }

    // Draw edges with generous clickable hit targets
    dag.edges.forEach((edge) => {
      const key = edgeKey(edge);
      const hasReg = regEdges.has(key);
      const { x1, y1, x2, y2, mx, my } = getEdgeEndpoints(nodeMap, edge);
      const isBad = badEdgeKeys.has(key) && !hasReg;
      const stroke = isBad ? THEME.red : hasReg ? (validation.valid ? THEME.green : THEME.red) : THEME.edgeGray;
      const marker = isBad ? 'url(#arrow-red)' : hasReg && validation.valid ? 'url(#arrow-green)' : 'url(#arrow-gray)';

      const g = svgEl('g', { cursor: 'pointer' });
      g.append(
        svgEl('line', {
          x1,
          y1,
          x2: x2 - 4,
          y2,
          stroke,
          'stroke-width': hasReg || isBad ? '3' : '2.2',
          'stroke-dasharray': isBad ? '5,3' : null,
          'marker-end': marker
        }),
        svgEl('line', {
          x1,
          y1,
          x2,
          y2,
          stroke: THEME.white,
          'stroke-opacity': '0',
          'stroke-width': '20'
        })
      );

      if (hasReg) {
        const regFill = validation.valid ? THEME.greenSoft : THEME.redSoft;
        const regStroke = validation.valid ? THEME.greenDark : THEME.redDark;
        g.append(
          svgEl('rect', {
            x: mx - 10,
            y: my - 13,
            width: 20,
            height: 26,
            rx: '4',
            fill: regFill,
            stroke: regStroke,
            'stroke-width': '2'
          }),
          svgEl('polyline', {
            points: `${mx - 5},${my + 13} ${mx},${my + 7} ${mx + 5},${my + 13}`,
            fill: 'none',
            stroke: regStroke,
            'stroke-width': '1.6'
          }),
          svgEl(
            'text',
            {
              x: mx,
              y: my + 2,
              'text-anchor': 'middle',
              'font-size': '10',
              'font-weight': '700',
              fill: regStroke
            },
            'R'
          )
        );
      } else {
        g.append(
          svgEl('circle', {
            cx: mx,
            cy: my,
            r: '4',
            fill: isBad ? THEME.redSoft : THEME.white,
            stroke: isBad ? THEME.red : THEME.slateLight,
            'stroke-width': '1.5'
          })
        );
      }

      g.addEventListener('click', () => {
        if (regEdges.has(key)) regEdges.delete(key);
        else regEdges.add(key);
        activePresetId = null;
        syncPresetHighlight();
        resetSim();
        renderAll();
      });

      svg.append(g);
    });

    // Draw nodes
    dag.nodes.forEach((n) => {
      if (n.kind === 'io') {
        svg.append(
          svgEl('circle', {
            cx: n.x,
            cy: n.y,
            r: n.r,
            fill: THEME.amberPale,
            stroke: THEME.amberEdge,
            'stroke-width': '2'
          }),
          svgEl(
            'text',
            {
              x: n.x,
              y: n.y + 4,
              'text-anchor': 'middle',
              'font-size': '12',
              'font-weight': '700',
              fill: THEME.amberDark
            },
            n.label
          )
        );
        return;
      }

      const stageNum = breakdown ? breakdown.nodeStage.get(n.id) : null;
      const stageColor = stageNum ? THEME.series[(stageNum - 1) % THEME.series.length] : THEME.slate;
      const isBottleneckStage =
        metrics &&
        stageNum &&
        breakdown.stageDelays[stageNum - 1] === metrics.maxStageDelay &&
        metrics.maxStageDelay > 0;

      const fill = !validation.valid
        ? THEME.redSoft
        : isBottleneckStage
        ? THEME.amberSoft
        : THEME.white;
      const stroke = !validation.valid ? THEME.redBorder : stageColor;

      svg.append(
        svgEl('rect', {
          x: n.x - n.w / 2,
          y: n.y - n.h / 2,
          width: n.w,
          height: n.h,
          rx: '8',
          fill,
          stroke,
          'stroke-width': isBottleneckStage ? '3' : '2.2'
        }),
        svgEl(
          'text',
          {
            x: n.x,
            y: n.y - 3,
            'text-anchor': 'middle',
            'font-size': '14',
            'font-weight': '700',
            fill: THEME.ink
          },
          n.label
        ),
        svgEl(
          'text',
          {
            x: n.x,
            y: n.y + 14,
            'text-anchor': 'middle',
            'font-size': '11',
            fill: THEME.muted
          },
          `${n.delay} ns`
        )
      );

      if (stageNum && validation.valid && validation.kStages >= 1) {
        svg.append(
          svgEl('rect', {
            x: n.x + n.w / 2 - 22,
            y: n.y - n.h / 2 - 9,
            width: 24,
            height: 16,
            rx: '8',
            fill: stageColor
          }),
          svgEl(
            'text',
            {
              x: n.x + n.w / 2 - 10,
              y: n.y - n.h / 2 + 2,
              'text-anchor': 'middle',
              'font-size': '9.5',
              'font-weight': '700',
              fill: THEME.white
            },
            `S${stageNum}`
          )
        );
      }
    });

    svgWrap.innerHTML = '';
    svgWrap.append(svg);
  }

  function renderMetricsAndStatus(cachedState) {
    const { dag, validation, combDelay, breakdown, metrics } = cachedState || getCurrentState();

    // Diagnostic banner
    if (!validation.valid) {
      setFeedback(
        diagBanner,
        false,
        `Invalid K-pipeline: ${validation.invalidReason} Register mismatches mix different input generations (e.g., X\u1d62 with X\u1d62\u208b\u2081).`
      );
    } else if (validation.kStages === 0) {
      setFeedback(
        diagBanner,
        null,
        `Unpipelined combinational circuit (0-pipeline): no registers placed. Critical path is ${combDelay} ns.`
      );
    } else if (breakdown.unregisteredOutputs.length > 0) {
      setFeedback(
        diagBanner,
        null,
        `Valid ${validation.kStages}-pipeline (${validation.pathCounts.length} balanced paths), but output edge(s) ${breakdown.unregisteredOutputs.join(', ')} lack an output register.`
      );
    } else {
      setFeedback(
        diagBanner,
        true,
        `Valid ${validation.kStages}-pipeline: all ${validation.pathCounts.length} input-to-output paths cross exactly ${validation.kStages} register(s).`
      );
    }

    // Decomposed .formula-sum
    if (!validation.valid) {
      formulaBox.update([
        `Pipeline invalid: path register counts span $[${validation.minRegs},\\; ${validation.maxRegs}] \\implies K$ is undefined.`,
        '$T_{\\text{clk}}$, Throughput, and Latency require an equal register count $K$ on every input-to-output path.'
      ]);
    } else if (validation.kStages === 0) {
      const combTp = combDelay > 0 ? 1 / combDelay : 0;
      formulaBox.update([
        `Combinational critical path ($K = 0$): $t_{PD,\\text{total}} = ${combDelay}\\text{ ns}$ ($t_{\\text{reg}}$ not applied with 0 registers)`,
        `$\\text{Throughput} = \\frac{1}{${combDelay}} \\approx ${fmt(combTp, 4)}\\text{ outputs/ns}$ ($${fmt(combTp * 1000, 1)}\\text{ MHz}$) $\\quad\\mid\\quad \\text{Latency} = ${combDelay}\\text{ ns}$`
      ]);
    } else {
      const delayArgs = breakdown.stageDelays.map((d) => `${d}`).join(',\\; ');
      const stageDesc = breakdown.stageDelays
        .map((d, i) => `t_{PD,${i + 1}}=${d}`)
        .join(',\\; ');
      formulaBox.update([
        `Stages ($${stageDesc}$): $T_{\\text{clk}} = \\max(${delayArgs}) + t_{\\text{reg}} = ${metrics.maxStageDelay} + ${fmt(tReg, 2)} = ${fmt(metrics.tClk, 2)}\\text{ ns}$`,
        `$\\text{Throughput} = \\frac{1}{${fmt(metrics.tClk, 2)}} \\approx ${fmt(metrics.throughput, 4)}\\text{ outputs/ns}$ ($${fmt(metrics.throughput * 1000, 1)}\\text{ MHz}$) $\\quad\\mid\\quad \\text{Latency} = ${metrics.kStages} \\cdot ${fmt(metrics.tClk, 2)} = ${fmt(metrics.latency, 2)}\\text{ ns}$`
      ]);
    }

    // Distinct non-duplicated summary cards
    const combBlocks = dag.nodes.filter((n) => n.kind === 'comb');
    const slowestDelay = Math.max(...combBlocks.map((n) => n.delay));
    const slowestNames = combBlocks.filter((n) => n.delay === slowestDelay).map((n) => n.label).join(', ');
    const speedup =
      validation.valid && metrics && metrics.tClk > 0
        ? `${fmt(combDelay / metrics.tClk, 2)}\u00d7`
        : validation.valid && validation.kStages === 0
        ? '1.00\u00d7 (base)'
        : '\u2014';

    stats.update([
      {
        label: 'Contour Status',
        value: !validation.valid
          ? 'Broken'
          : validation.kStages === 0
          ? '0-Pipe (Comb)'
          : `Valid ${validation.kStages}-Pipe`
      },
      { label: 'Placed Registers', value: String(regEdges.size) },
      { label: 'Slowest Module', value: `${slowestNames} (${slowestDelay} ns)` },
      { label: 'Throughput Gain', value: speedup }
    ]);

    // Path Register Audit Table
    pathTableWrap.innerHTML = '';
    if (validation.pathCounts.length > 0) {
      const rows = validation.pathCounts.map((p) => {
        const isMismatch = !validation.valid && p.regs !== validation.maxRegs;
        return [
          { className: isMismatch ? 'tt-row-err mono text-sm' : 'mono text-sm', text: p.path.join(' \u2192 ') },
          {
            className: isMismatch ? 'tt-row-err mono fw-bold' : 'mono fw-bold',
            text: `${p.regs} reg${p.regs === 1 ? '' : 's'}`
          }
        ];
      });
      pathTableWrap.append(
        createDataTable({
          headers: ['Input \u2192 Output Path', 'Registers Crossed'],
          rows
        })
      );
    }
  }

  function syncStepperState(validation) {
    const valid = validation ? validation.valid : getCurrentState().validation.valid;
    stepper.sync({
      stepLabel: simCycle === 0 ? 'Start Cycle 1' : `Next Cycle (${Math.min(simCycle + 1, NUM_CYCLES)})`,
      stepDisabled: !valid || simCycle >= NUM_CYCLES,
      backDisabled: !valid || simCycle <= 0,
      playDisabled: !valid,
      atEnd: simCycle >= NUM_CYCLES
    });
  }

  function renderStepper(cachedState) {
    const { validation, combDelay, breakdown, metrics } = cachedState || getCurrentState();
    syncStepperState(validation);
    simTableWrap.innerHTML = '';

    if (!validation.valid) {
      simStatus.className = 'text-sm mt-xs mb-sm';
      simStatus.textContent = `Cannot schedule cycles: path register counts vary (${validation.minRegs} to ${validation.maxRegs}), so successive inputs X\u2080 and X\u2081 collide at downstream gates.`;
      return;
    }

    const cycleHeaders = ['Stage / Signal'];
    for (let c = 1; c <= NUM_CYCLES; c++) cycleHeaders.push(`Cycle ${c}`);

    if (validation.kStages === 0) {
      simStatus.textContent =
        simCycle === 0
          ? `Cycle 0 (Idle): Press Step to process X\u2080, X\u2081, ... sequentially (unpipelined ${combDelay} ns/pass, zero overlap).`
          : `Cycle ${simCycle}: Processing X${subDigit(simCycle - 1)} through all combinational logic (${combDelay} ns per input).`;
      const row = [{ header: true, text: `Combinational (${combDelay} ns)` }];
      for (let c = 1; c <= NUM_CYCLES; c++) {
        if (c > simCycle) {
          row.push({ className: 'text-muted', text: '\u2014' });
        } else {
          row.push(
            el('span', {
              className: c === simCycle ? 'gate-pill active' : 'badge-ok',
              textContent: `X${subDigit(c - 1)}`
            })
          );
        }
      }
      simTableWrap.append(createDataTable({ headers: cycleHeaders, rows: [row] }));
      return;
    }

    const numStages = breakdown.stageDelays.length;
    const k = validation.kStages;
    if (simCycle === 0) {
      simStatus.textContent = `Cycle 0 (Reset): Pipeline registers empty. Step to watch X\u2080, X\u2081, ... advance diagonally across ${k} stage(s).`;
    } else if (simCycle < k) {
      simStatus.textContent = `Cycle ${simCycle} (Filling): X\u2080 is in Stage ${simCycle}; pipeline fills until Cycle ${k}.`;
    } else {
      const doneIdx = simCycle - k;
      simStatus.textContent = `Cycle ${simCycle} (Steady State, T_clk = ${fmt(metrics.tClk, 2)} ns): Y(X${subDigit(doneIdx)}) completes at end of Cycle ${simCycle}.`;
    }

    const rows = [];
    for (let s = 1; s <= numStages; s++) {
      const mods = breakdown.stageNodes[s - 1].map((n) => n.label).join(', ') || 'wire';
      const row = [{ header: true, text: `Stage ${s} (${mods}, ${breakdown.stageDelays[s - 1]} ns)` }];
      for (let c = 1; c <= NUM_CYCLES; c++) {
        const inpIdx = c - s;
        if (c > simCycle || inpIdx < 0) {
          row.push({ className: 'text-muted', text: '\u2014' });
        } else {
          const isCurrent = c === simCycle;
          row.push(
            el('span', {
              className: isCurrent ? 'gate-pill active' : 'gate-pill',
              textContent: `X${subDigit(inpIdx)}`
            })
          );
        }
      }
      rows.push(row);
    }

    const outRow = [{ header: true, text: breakdown.unregisteredOutputs.length > 0 ? 'Output Valid (Unlatched)' : 'Output Latched' }];
    for (let c = 1; c <= NUM_CYCLES; c++) {
      const outIdx = c - numStages;
      if (c > simCycle || outIdx < 0) {
        outRow.push({ className: 'text-muted', text: '\u2014' });
      } else {
        outRow.push(
          el('span', {
            className: 'badge-ok',
            textContent: `Y(X${subDigit(outIdx)})`
          })
        );
      }
    }
    rows.push(outRow);
    simTableWrap.append(createDataTable({ headers: cycleHeaders, rows }));
  }

  function renderAll() {
    const state = getCurrentState();
    renderSvg(state);
    renderMetricsAndStatus(state);
    renderStepper(state);
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges',
    requiredKeys: ['contour', 'metrics'],
    onNewProblems: () => {
      const otherContours = CONTOUR_CHALLENGES.filter((c) => c.id !== curContourTarget.id);
      curContourTarget = pickRandom(otherContours);
      const otherMetrics = METRIC_PROBLEMS.filter((m) => m !== curMetricProb);
      curMetricProb = pickRandom(otherMetrics);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const tpInput = el('input', { type: 'text', placeholder: 'e.g. 1/27 or 0.037', className: 'input-md' });
    const latInput = el('input', { type: 'text', placeholder: 'ns', className: 'input-xs' });

    const target = curContourTarget;
    const prob = curMetricProb;
    const expected = computePipelineMetrics({ stageDelays: prob.stageDelays, tReg: prob.tReg });

    challenges.setItems([
      {
        key: 'contour',
        prompt: target.prompt,
        buttonText: 'Check Circuit',
        extraButtons: [
          btn('Load Target Circuit', () => {
            activeDagId = target.dagId;
            activePresetId = DAGS[activeDagId].presets[0].id;
            regEdges = new Set(DAGS[activeDagId].presets[0].regEdges);
            dagBar.setActive(activeDagId);
            syncTReg(target.tReg);
            resetSim();
            buildPresetButtons();
            renderAll();
          })
        ],
        check: () => {
          if (activeDagId !== target.dagId) {
            return { ok: false, msg: `Switch to "${DAGS[target.dagId].label}" (or click "Load Target Circuit").` };
          }
          if (Math.abs(tReg - target.tReg) > 1e-6) {
            return { ok: false, msg: `Set t_reg = ${target.tReg} ns before checking.` };
          }
          const { validation, breakdown, metrics } = getCurrentState();
          if (!validation.valid) {
            return { ok: false, msg: `Invalid K-pipeline: ${validation.invalidReason}` };
          }
          if (validation.kStages !== target.targetK) {
            return { ok: false, msg: `Expected a ${target.targetK}-pipeline, but current circuit has K = ${validation.kStages}.` };
          }
          if (breakdown.unregisteredOutputs.length > 0) {
            return {
              ok: false,
              msg: `Follow the output-register convention: place a register on ${breakdown.unregisteredOutputs.join(', ')}.`
            };
          }
          if (!metrics || metrics.tClk > target.maxAllowedClk + 1e-6) {
            return {
              ok: false,
              msg: `Valid ${target.targetK}-pipeline, but T_clk = ${fmt(metrics ? metrics.tClk : 0, 2)} ns exceeds target ${target.maxAllowedClk} ns. Isolate the slowest block!`
            };
          }
          return {
            ok: true,
            msg: `Correct! Valid ${target.targetK}-pipeline with T_clk = ${fmt(metrics.tClk, 2)} ns and Latency = ${fmt(metrics.latency, 2)} ns.`
          };
        }
      },
      {
        key: 'metrics',
        prompt: `${prob.desc} Compute steady-state Throughput (outputs/ns) and Latency (ns).`,
        controls: [
          el('label', { className: 'inline-label' }, [el('span', { textContent: 'Throughput:' }), tpInput]),
          el('label', { className: 'inline-label' }, [el('span', { textContent: 'Latency (ns):' }), latInput])
        ],
        check: () => {
          const tpRes = checkNumeric(tpInput.value, expected.throughput, Math.max(5e-4, expected.throughput * 0.02));
          if (!tpRes.ok) {
            return {
              ok: false,
              msg: tpRes.error || `Check Throughput = 1 / T_clk where T_clk = max(${prob.stageDelays.join(', ')}) + ${prob.tReg} ns.`
            };
          }
          const latRes = checkNumeric(latInput.value, expected.latency, 0.05);
          if (!latRes.ok) {
            return {
              ok: false,
              msg: latRes.error || `Check Latency = K * T_clk (${expected.kStages} stages).`
            };
          }
          return {
            ok: true,
            msg: `Correct! T_clk = ${expected.tClk} ns \u21d2 Throughput = 1/${expected.tClk} \u2248 ${fmt(expected.throughput, 4)} outputs/ns, Latency = ${expected.kStages} \u00d7 ${expected.tClk} = ${expected.latency} ns.`
          };
        }
      }
    ]);
  }

  buildPresetButtons();
  renderAll();
  renderChallenges();

  root.append(
    dagBar.el,
    presetWrap,
    tRegPanel,
    svgWrap,
    diagBanner,
    formulaBox.el,
    stats.el,
    pathTableWrap,
    simPanel,
    challenges.el
  );
}

function makeArrowMarker(id, color) {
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

const SUB_DIGITS = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
function subDigit(n) {
  return String(n)
    .split('')
    .map((ch) => SUB_DIGITS[Number(ch)] || ch)
    .join('');
}
