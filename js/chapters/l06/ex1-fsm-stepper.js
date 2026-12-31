/* Exercise 1: FSM State-Transition & Encoding Stepper (c6s1v1 - c6s1v4, c6s1v6) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { checkNumeric, pickRandom, toBin } from '../../core/math.js';
import { fsmBitsNeeded, analyzeFsm, stepFsm } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createToggleBar,
  createChallengeGroup,
  createDataTable
} from '../../components/ui.js';
import { renderWaveformSvg } from '../../components/waveform.js';

let arrowMarkerSeq = 0;

const FSM_MACHINES = {
  seq101: {
    id: 'seq101',
    label: 'Sequence Detector 101',
    machineType: 'Moore (Y = f(S))',
    inputLabel: 'X (Serial Bit)',
    initial: 'SX',
    defaultSeq: ['1', '0', '1', '1', '0', '1'],
    states: [
      { id: 'SX', code: '00', output: '0', x: 75, y: 145, loopAngle: 180 },
      { id: 'S1', code: '01', output: '0', x: 205, y: 145, loopAngle: -90 },
      { id: 'S10', code: '10', output: '0', x: 335, y: 145, loopAngle: 90 },
      { id: 'S101', code: '11', output: '1', x: 465, y: 145, loopAngle: 0 }
    ],
    transitions: [
      { from: 'SX', input: '0', to: 'SX', output: '0' },
      { from: 'SX', input: '1', to: 'S1', output: '0', curve: -18 },
      { from: 'S1', input: '1', to: 'S1', output: '0' },
      { from: 'S1', input: '0', to: 'S10', output: '0', curve: -18 },
      { from: 'S10', input: '0', to: 'SX', output: '0', curve: -92 },
      { from: 'S10', input: '1', to: 'S101', output: '1', curve: -16 },
      { from: 'S101', input: '0', to: 'S10', output: '0', curve: -38 },
      { from: 'S101', input: '1', to: 'S1', output: '0', curve: -92 }
    ]
  },
  traffic: {
    id: 'traffic',
    label: '3-State Traffic Light',
    machineType: 'Moore (Y = f(S))',
    inputLabel: 'X (0=Hold, 1=Advance)',
    initial: 'GREEN',
    defaultSeq: ['1', '0', '1', '1', '0', '1'],
    states: [
      { id: 'GREEN', code: '00', output: 'G', x: 140, y: 82, loopAngle: 180 },
      { id: 'YELLOW', code: '01', output: 'Y', x: 400, y: 82, loopAngle: 0 },
      { id: 'RED', code: '10', output: 'R', x: 270, y: 205, loopAngle: 90 }
    ],
    transitions: [
      { from: 'GREEN', input: '0', to: 'GREEN', output: 'G' },
      { from: 'GREEN', input: '1', to: 'YELLOW', output: 'Y', curve: -22 },
      { from: 'YELLOW', input: '0', to: 'YELLOW', output: 'Y' },
      { from: 'YELLOW', input: '1', to: 'RED', output: 'R', curve: -22 },
      { from: 'RED', input: '0', to: 'RED', output: 'R' },
      { from: 'RED', input: '1', to: 'GREEN', output: 'G', curve: -22 }
    ]
  },
  roboant: {
    id: 'roboant',
    label: 'Roboant Wall-Follower',
    machineType: 'Moore (5 States, c6s1v4)',
    inputLabel: 'X (0=Clear, 1=Wall)',
    initial: 'LOST',
    defaultSeq: ['0', '1', '0', '1', '0', '0'],
    states: [
      { id: 'LOST', code: '000', output: 'F', x: 85, y: 82, loopAngle: 180 },
      { id: 'ROT_L', code: '001', output: 'TL', x: 260, y: 82, loopAngle: -90 },
      { id: 'WALL1', code: '010', output: 'TR+F', x: 445, y: 82, loopAngle: 0 },
      { id: 'WALL2', code: '011', output: 'TL+F', x: 445, y: 208, loopAngle: 0 },
      { id: 'CORNER', code: '100', output: 'TR+F', x: 260, y: 208, loopAngle: 180 }
    ],
    transitions: [
      { from: 'LOST', input: '0', to: 'LOST', output: 'F' },
      { from: 'LOST', input: '1', to: 'ROT_L', output: 'TL', curve: -18 },
      { from: 'ROT_L', input: '1', to: 'ROT_L', output: 'TL' },
      { from: 'ROT_L', input: '0', to: 'WALL1', output: 'TR+F', curve: -18 },
      { from: 'WALL1', input: '1', to: 'WALL2', output: 'TL+F', curve: -28 },
      { from: 'WALL1', input: '0', to: 'CORNER', output: 'TR+F', curve: -36 },
      { from: 'WALL2', input: '0', to: 'WALL1', output: 'TR+F', curve: -28 },
      { from: 'WALL2', input: '1', to: 'ROT_L', output: 'TL', curve: 36 },
      { from: 'CORNER', input: '0', to: 'CORNER', output: 'TR+F' },
      { from: 'CORNER', input: '1', to: 'WALL2', output: 'TL+F', curve: 18 }
    ]
  },
  breakit: {
    id: 'breakit',
    label: 'Break It: Unreachable & Async',
    machineType: 'Moore (3 Used + 1 Trap)',
    inputLabel: 'X (Async Sensor)',
    initial: 'IDLE',
    defaultSeq: ['1', '1', '0', '1', '0', '1'],
    states: [
      { id: 'IDLE', code: '00', output: '0', x: 105, y: 85, loopAngle: 180 },
      { id: 'ARM', code: '01', output: '0', x: 275, y: 85, loopAngle: -90 },
      { id: 'FIRE', code: '10', output: '1', x: 190, y: 205, loopAngle: 180 },
      { id: 'TRAP', code: '11', output: 'ERR', x: 445, y: 145, loopAngle: 0 }
    ],
    transitions: [
      { from: 'IDLE', input: '0', to: 'IDLE', output: '0' },
      { from: 'IDLE', input: '1', to: 'ARM', output: '0', curve: -24 },
      { from: 'ARM', input: '0', to: 'IDLE', output: '0', curve: -24 },
      { from: 'ARM', input: '1', to: 'FIRE', output: '1', curve: -20 },
      { from: 'FIRE', input: '0', to: 'IDLE', output: '0', curve: -20 },
      { from: 'FIRE', input: '1', to: 'FIRE', output: '1' },
      { from: 'TRAP', input: '0', to: 'TRAP', output: 'ERR' },
      { from: 'TRAP', input: '1', to: 'TRAP', output: 'ERR' }
    ]
  }
};

const ENCODING_CHALLENGES = [
  { states: 5, inputs: 1 },
  { states: 6, inputs: 2 },
  { states: 9, inputs: 1 },
  { states: 11, inputs: 2 },
  { states: 13, inputs: 1 },
  { states: 19, inputs: 1 }
];

const TRACE_CHALLENGES = [
  { machineId: 'seq101', seq: ['1', '0', '1', '1', '0'] },
  { machineId: 'seq101', seq: ['1', '0', '1', '0', '1'] },
  { machineId: 'traffic', seq: ['1', '1', '0', '1', '1'] },
  { machineId: 'traffic', seq: ['0', '1', '0', '1', '0'] },
  { machineId: 'roboant', seq: ['0', '1', '0', '1', '0'] },
  { machineId: 'roboant', seq: ['1', '0', '0', '1', '0'] }
];

function unusedCodesList(states, k) {
  const used = new Set(states.map((s) => s.code));
  const total = 1 << k;
  const unused = [];
  for (let i = 0; i < total; i++) {
    const code = toBin(i, k);
    if (!used.has(code)) unused.push(code);
  }
  return unused;
}

function renderFsmDiagramSvg({
  machine,
  currentState,
  lastEdge,
  unreachableSet,
  onStateClick
}) {
  const svgW = 580;
  const svgH = 294;
  const R = 28;
  const uid = ++arrowMarkerSeq;

  const svg = svgEl('svg', {
    viewBox: `-20 -4 ${svgW} ${svgH}`,
    width: '100%',
    height: String(svgH),
    class: 'centered-svg'
  });

  const defs = svgEl('defs');
  [
    { id: `fsm-arr-idle-${uid}`, fill: THEME.slate },
    { id: `fsm-arr-act-${uid}`, fill: THEME.green },
    { id: `fsm-arr-err-${uid}`, fill: THEME.red }
  ].forEach(({ id, fill }) => {
    const marker = svgEl('marker', {
      id,
      markerWidth: '8',
      markerHeight: '8',
      refX: '7',
      refY: '4',
      orient: 'auto'
    });
    marker.appendChild(svgEl('path', { d: 'M0,1 L7,4 L0,7 z', fill }));
    defs.appendChild(marker);
  });
  svg.appendChild(defs);

  const stateMap = new Map(machine.states.map((s) => [s.id, s]));

  // Group parallel transitions sharing (from, to)
  const grouped = new Map();
  machine.transitions.forEach((tr) => {
    const key = `${tr.from}->${tr.to}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(tr);
  });

  // Draw edges first so state nodes sit cleanly on top
  grouped.forEach((edges) => {
    const first = edges[0];
    const fromNode = stateMap.get(first.from);
    const toNode = stateMap.get(first.to);
    if (!fromNode || !toNode) return;

    const isDeadEdge = unreachableSet.has(first.from) || unreachableSet.has(first.to);
    const isActive =
      lastEdge &&
      lastEdge.from === first.from &&
      lastEdge.to === first.to &&
      edges.some((e) => e.input === lastEdge.input);

    const strokeCol = isActive ? (isDeadEdge ? THEME.red : THEME.green) : isDeadEdge ? THEME.redBorder : THEME.slate;
    const markerId = isActive
      ? isDeadEdge
        ? `fsm-arr-err-${uid}`
        : `fsm-arr-act-${uid}`
      : isDeadEdge
        ? `fsm-arr-err-${uid}`
        : `fsm-arr-idle-${uid}`;
    const labelText = edges.map((e) => e.input).join(',');

    let lx = 0;
    let ly = 0;

    if (first.from === first.to) {
      const ang = ((fromNode.loopAngle ?? -90) * Math.PI) / 180;
      const spread = 0.45;
      const sx = fromNode.x + R * Math.cos(ang - spread);
      const sy = fromNode.y + R * Math.sin(ang - spread);
      const ex = fromNode.x + (R + 3) * Math.cos(ang + spread);
      const ey = fromNode.y + (R + 3) * Math.sin(ang + spread);
      const ctrlR = R + 46;
      const c1x = fromNode.x + ctrlR * Math.cos(ang - spread * 0.9);
      const c1y = fromNode.y + ctrlR * Math.sin(ang - spread * 0.9);
      const c2x = fromNode.x + ctrlR * Math.cos(ang + spread * 0.9);
      const c2y = fromNode.y + ctrlR * Math.sin(ang + spread * 0.9);

      svg.appendChild(
        svgEl('path', {
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': isActive ? '3' : '1.8',
          'stroke-dasharray': isDeadEdge && !isActive ? '4,3' : null,
          'marker-end': `url(#${markerId})`
        })
      );

      const lblR = R + 42;
      lx = fromNode.x + lblR * Math.cos(ang);
      ly = fromNode.y + lblR * Math.sin(ang);
    } else {
      const dx = toNode.x - fromNode.x;
      const dy = toNode.y - fromNode.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const nx = -uy;
      const ny = ux;
      const curve = first.curve ?? 0;

      const cx = (fromNode.x + toNode.x) / 2 + curve * nx;
      const cy = (fromNode.y + toNode.y) / 2 + curve * ny;

      const sdx = cx - fromNode.x;
      const sdy = cy - fromNode.y;
      const sLen = Math.hypot(sdx, sdy) || 1;
      const sx = fromNode.x + (sdx / sLen) * R;
      const sy = fromNode.y + (sdy / sLen) * R;

      const edx = cx - toNode.x;
      const edy = cy - toNode.y;
      const eLen = Math.hypot(edx, edy) || 1;
      const ex = toNode.x + (edx / eLen) * (R + 3);
      const ey = toNode.y + (edy / eLen) * (R + 3);

      svg.appendChild(
        svgEl('path', {
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': isActive ? '3' : '1.8',
          'marker-end': `url(#${markerId})`
        })
      );

      lx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
      ly = 0.25 * sy + 0.5 * cy + 0.25 * ey;
    }

    const pillW = Math.max(22, labelText.length * 8 + 10);
    svg.appendChild(
      svgEl('rect', {
        x: (lx - pillW / 2).toFixed(1),
        y: (ly - 9).toFixed(1),
        width: String(pillW),
        height: '18',
        rx: '5',
        fill: isActive ? (isDeadEdge ? THEME.redSoft : THEME.greenSoft) : THEME.white,
        stroke: isActive ? strokeCol : THEME.slateLight,
        'stroke-width': isActive ? '1.6' : '1'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: lx.toFixed(1),
          y: (ly + 4).toFixed(1),
          'text-anchor': 'middle',
          'font-size': '11',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isActive ? (isDeadEdge ? THEME.redDark : THEME.greenDark) : THEME.ink
        },
        labelText
      )
    );
  });

  // Reset arrow pointing into initial state
  const initNode = stateMap.get(machine.initial);
  if (initNode) {
    svg.appendChild(
      svgEl('line', {
        x1: initNode.x - R - 26,
        y1: initNode.y - R - 10,
        x2: initNode.x - R * 0.72,
        y2: initNode.y - R * 0.72,
        stroke: THEME.amberEdge,
        'stroke-width': '2',
        'marker-end': `url(#fsm-arr-idle-${uid})`
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: initNode.x - R - 30,
          y: initNode.y - R - 14,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          fill: THEME.amberDark
        },
        'RESET'
      )
    );
  }

  // Draw state circles
  machine.states.forEach((st) => {
    const isCurrent = st.id === currentState;
    const isUnreach = unreachableSet.has(st.id);
    const isInit = st.id === machine.initial;

    const fillCol = isCurrent
      ? isUnreach
        ? THEME.redSoft
        : THEME.amberPale
      : isUnreach
        ? THEME.redSoft
        : THEME.white;
    const strokeCol = isCurrent
      ? isUnreach
        ? THEME.red
        : THEME.amberEdge
      : isUnreach
        ? THEME.redBorder
        : THEME.slate;

    const g = svgEl('g', onStateClick ? { cursor: 'pointer' } : {});
    if (onStateClick) g.addEventListener('click', () => onStateClick(st));

    g.appendChild(
      svgEl('circle', {
        cx: st.x,
        cy: st.y,
        r: R,
        fill: fillCol,
        stroke: strokeCol,
        'stroke-width': isCurrent || isInit ? '3.2' : '1.8',
        'stroke-dasharray': isUnreach ? '4,3' : null
      })
    );

    if (isInit) {
      g.appendChild(
        svgEl('circle', {
          cx: st.x,
          cy: st.y,
          r: R - 4,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': '1.2'
        })
      );
    }

    g.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y - 4,
          'text-anchor': 'middle',
          'font-size': '11',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isUnreach ? THEME.redDark : THEME.ink
        },
        st.id
      )
    );

    g.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y + 11,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isCurrent ? THEME.amberDark : THEME.muted
        },
        `Y=${st.output}`
      )
    );

    g.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y + R + 13,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isUnreach ? THEME.redDark : THEME.blue
        },
        st.code
      )
    );

    svg.appendChild(g);
  });

  return svg;
}

function renderSynchronizerWaveform(syncRegs, glitchInjected) {
  const bands = [
    { start: 18.5, end: 21.5, kind: glitchInjected ? 'error' : 'setup', label: 't_su / t_h' }
  ];

  const signals = [
    {
      name: 'CLK',
      color: THEME.amberEdge,
      segments: [
        { start: 0, end: 5, value: 1 },
        { start: 5, end: 10, value: 0 },
        { start: 10, end: 15, value: 1 },
        { start: 15, end: 20, value: 0 },
        { start: 20, end: 25, value: 1 },
        { start: 25, end: 30, value: 0 },
        { start: 30, end: 35, value: 1 },
        { start: 35, end: 40, value: 0 },
        { start: 40, end: 45, value: 1 },
        { start: 45, end: 50, value: 0 }
      ]
    },
    {
      name: 'ASYNC_IN',
      color: THEME.blue,
      segments: glitchInjected
        ? [
            { start: 0, end: 20, value: 0 },
            { start: 20, end: 50, value: 1 }
          ]
        : [
            { start: 0, end: 16, value: 0 },
            { start: 16, end: 50, value: 1 }
          ]
    }
  ];

  if (syncRegs === 0) {
    signals.push({
      name: 'FSM_IN (Raw)',
      color: THEME.red,
      segments: glitchInjected
        ? [
            { start: 0, end: 20, value: 0 },
            { start: 20, end: 24, value: 'X', label: 'VIOL!', fault: true },
            { start: 24, end: 50, value: 1 }
          ]
        : [
            { start: 0, end: 16, value: 0 },
            { start: 16, end: 50, value: 1 }
          ]
    });
  } else if (syncRegs === 1) {
    signals.push({
      name: 'SYNC_Q1',
      color: THEME.red,
      segments: glitchInjected
        ? [
            { start: 0, end: 20, value: 0 },
            { start: 20, end: 28, value: 'X', label: 'META', fault: true },
            { start: 28, end: 50, value: 1 }
          ]
        : [
            { start: 0, end: 20, value: 0 },
            { start: 20, end: 50, value: 1 }
          ]
    });
  } else {
    signals.push(
      {
        name: 'SYNC_Q1',
        color: THEME.purple,
        segments: glitchInjected
          ? [
              { start: 0, end: 20, value: 0 },
              { start: 20, end: 27, value: 'X', label: 'META', fault: true },
              { start: 27, end: 50, value: 1 }
            ]
          : [
              { start: 0, end: 20, value: 0 },
              { start: 20, end: 50, value: 1 }
            ]
      },
      {
        name: 'SYNC_Q2',
        color: THEME.green,
        segments: [
          { start: 0, end: 30, value: 0 },
          { start: 30, end: 50, value: 1, label: 'SAFE' }
        ]
      }
    );
  }

  return renderWaveformSvg({
    totalTime: 50,
    clockPeriod: 10,
    skipEdgeEndpoints: true,
    stepWidth: 42,
    signals,
    bands,
    markers: glitchInjected ? [{ time: 20, color: THEME.red, label: 'Async Edge @ CLK' }] : [],
    rowHeight: 34
  });
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let machineId = 'seq101';
  let seq = FSM_MACHINES.seq101.defaultSeq.slice();
  let stepIndex = 0;
  let forceTrapFromBreakIt = false;
  let syncRegs = 1;
  let glitchInjected = true;
  let glitchCycle = 3;

  const machineBar = createToggleBar(
    Object.values(FSM_MACHINES).map((m) => ({ value: m.id, label: m.label })),
    {
      initialValue: machineId,
      onSelect: (id) => {
        machineId = id;
        seq = FSM_MACHINES[id].defaultSeq.slice();
        stepIndex = 0;
        forceTrapFromBreakIt = false;
        stepper.stop();
        render();
      }
    }
  );

  const seqStripWrap = el('div', { className: 'panel' });
  const syncPanel = el('div', { className: 'panel' });
  const diagramWrap = el('div', { className: 'panel' });
  const traceWrap = el('div', { className: 'panel' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function computeSimulation() {
    const machine = FSM_MACHINES[machineId];
    const stateMap = new Map(machine.states.map((s) => [s.id, s]));
    const history = [];

    let curId = forceTrapFromBreakIt && machineId === 'breakit' ? 'TRAP' : machine.initial;
    const initObj = stateMap.get(curId);
    history.push({
      cycle: 0,
      from: null,
      input: null,
      to: curId,
      code: initObj.code,
      output: initObj.output,
      corrupted: forceTrapFromBreakIt && machineId === 'breakit'
    });

    for (let i = 0; i < seq.length; i++) {
      const bit = seq[i];
      const nextCycle = i + 1;
      const metaCorrupt =
        machineId === 'breakit' &&
        glitchInjected &&
        syncRegs < 2 &&
        nextCycle === glitchCycle;

      if (metaCorrupt) {
        const trapObj = stateMap.get('TRAP');
        history.push({
          cycle: nextCycle,
          from: curId,
          input: bit,
          to: 'TRAP',
          code: trapObj.code,
          output: trapObj.output,
          corrupted: true
        });
        curId = 'TRAP';
      } else {
        const res = stepFsm(machine.transitions, curId, bit);
        const nxtId = res.nextState || curId;
        const nxtObj = stateMap.get(nxtId);
        history.push({
          cycle: nextCycle,
          from: curId,
          input: bit,
          to: nxtId,
          code: nxtObj.code,
          output: nxtObj.output,
          corrupted: false
        });
        curId = nxtId;
      }
    }
    return history;
  }

  const stepper = createStepperControls({
    showPlay: true,
    showBack: true,
    intervalMs: 650,
    onStep: () => {
      if (stepIndex < seq.length) {
        stepIndex += 1;
        if (stepIndex >= seq.length) stepper.stop();
        render();
      } else {
        stepper.stop();
        render();
      }
    },
    onBack: () => {
      stepper.stop();
      if (stepIndex > 0) {
        stepIndex -= 1;
        render();
      }
    },
    onReset: (opts = {}) => {
      if (!opts.restartForPlay) stepper.stop();
      stepIndex = 0;
      forceTrapFromBreakIt = false;
      render();
    }
  });

  function renderSequenceStrip() {
    const machine = FSM_MACHINES[machineId];
    seqStripWrap.innerHTML = '';

    const chips = seq.map((bit, idx) => {
      const cls =
        idx < stepIndex
          ? 'bit-chip consumed'
          : idx === stepIndex
            ? 'bit-chip current'
            : 'bit-chip';
      return el('button', {
        type: 'button',
        className: cls,
        textContent: bit,
        title: `Click to toggle bit X[${idx}]`,
        onClick: () => {
          seq[idx] = seq[idx] === '0' ? '1' : '0';
          if (stepIndex > idx) stepIndex = idx;
          render();
        }
      });
    });

    const seqControls = el('div', { className: 'toolbar' }, [
      stepper.el,
      btn('+ 0', () => {
        if (seq.length < 10) {
          seq.push('0');
          render();
        }
      }, { disabled: seq.length >= 10 }),
      btn('+ 1', () => {
        if (seq.length < 10) {
          seq.push('1');
          render();
        }
      }, { disabled: seq.length >= 10 }),
      btn('Pop', () => {
        if (seq.length > 1) {
          seq.pop();
          if (stepIndex > seq.length) stepIndex = seq.length;
          render();
        }
      }, { variant: 'ghost', disabled: seq.length <= 1 }),
      btn('Random 6-bit', () => {
        seq = Array.from({ length: 6 }, () => (Math.random() < 0.5 ? '0' : '1'));
        stepIndex = 0;
        stepper.stop();
        render();
      }, { variant: 'ghost' })
    ]);

    seqStripWrap.append(
      el('div', { className: 'panel-title', textContent: `Input Sequence ${machine.inputLabel} (click any bit to flip 0/1)` }),
      el('div', { className: 'bitstream-strip' }, chips),
      seqControls
    );
  }

  function renderSyncPanel() {
    syncPanel.innerHTML = '';
    if (machineId !== 'breakit') {
      syncPanel.classList.add('hidden');
      return;
    }
    syncPanel.classList.remove('hidden');

    const regButtons = el('div', { className: 'toolbar' }, [
      btn('0 Regs (Raw Async)', () => {
        syncRegs = 0;
        render();
      }, { active: syncRegs === 0 }),
      btn('1 Reg (Metastable Risk)', () => {
        syncRegs = 1;
        render();
      }, { active: syncRegs === 1 }),
      btn('2 Regs (Quarantined)', () => {
        syncRegs = 2;
        render();
      }, { active: syncRegs === 2 }),
      btn(
        glitchInjected ? 'Disable Async Glitch' : 'Inject Async Setup Violation (Cycle 3)',
        () => {
          glitchInjected = !glitchInjected;
          render();
        },
        { variant: glitchInjected ? 'ghost' : 'primary' }
      ),
      btn(
        forceTrapFromBreakIt ? 'Reset Initial IDLE (00)' : 'Force Glitch -> State 11',
        () => {
          forceTrapFromBreakIt = !forceTrapFromBreakIt;
          stepIndex = 0;
          stepper.stop();
          render();
        },
        { variant: 'ghost' }
      )
    ]);

    const statusBadge =
      !glitchInjected
        ? el('span', { className: 'badge-ok', textContent: 'Synchronous Input: Obeys t_SETUP / t_HOLD' })
        : syncRegs === 2
          ? el('span', { className: 'badge-ok', textContent: '2-Reg Quarantine: Metastability resolved before FSM combinational logic!' })
          : el('span', { className: 'badge-err', textContent: 'FAULT: Metastable/violated input at Cycle 3 corrupts register into unreachable TRAP (11)!' });

    syncPanel.append(
      el('div', { className: 'panel-title', textContent: 'Asynchronous Input & Quarantine Synchronizer Lab (c6s1v6)' }),
      regButtons,
      el('div', { className: 'waveform-wrap' }, [renderSynchronizerWaveform(syncRegs, glitchInjected)]),
      el('div', { className: 'mt-xs' }, [statusBadge])
    );
  }

  function render() {
    const machine = FSM_MACHINES[machineId];
    const stateIds = machine.states.map((s) => s.id);
    const analysis = analyzeFsm(stateIds, machine.transitions, machine.initial);
    const kBits = fsmBitsNeeded(machine.states.length);
    const unusedCodes = unusedCodesList(machine.states, kBits);
    const unreachableSet = new Set(analysis.unreachable);

    const history = computeSimulation();
    const curBeat = history[stepIndex];
    const prevBeat = stepIndex > 0 ? history[stepIndex - 1] : null;
    const lastEdge =
      prevBeat && curBeat.from
        ? { from: curBeat.from, to: curBeat.to, input: curBeat.input }
        : null;

    stepper.sync({
      stepLabel: stepIndex === 0 ? 'Step (Cycle 1)' : stepIndex < seq.length ? `Step (Cycle ${stepIndex + 1})` : 'At End',
      stepDisabled: stepIndex >= seq.length,
      backDisabled: stepIndex <= 0,
      playDisabled: seq.length === 0,
      atEnd: stepIndex >= seq.length
    });

    renderSequenceStrip();
    renderSyncPanel();

    // State transition diagram panel
    diagramWrap.innerHTML = '';
    const diagHint =
      machineId === 'breakit'
        ? 'State Transition Diagram (click TRAP 11 to test inescapable loop)'
        : 'State Transition Diagram (double-ring = initial state)';
    diagramWrap.append(
      el('div', { className: 'panel-title', textContent: diagHint }),
      el('div', { className: 'svg-wrap' }, [
        renderFsmDiagramSvg({
          machine,
          currentState: curBeat.to,
          lastEdge,
          unreachableSet,
          onStateClick:
            machineId === 'breakit'
              ? (st) => {
                  if (st.id === 'TRAP') {
                    forceTrapFromBreakIt = true;
                    stepIndex = 0;
                    stepper.stop();
                    render();
                  } else if (st.id === machine.initial) {
                    forceTrapFromBreakIt = false;
                    stepIndex = 0;
                    stepper.stop();
                    render();
                  }
                }
              : null
        })
      ])
    );

    // Execution trace table panel
    traceWrap.innerHTML = '';
    const visibleRows = history.slice(0, stepIndex + 1).map((h) => [
      { className: 'mono text-center', text: `t=${h.cycle}` },
      { className: 'mono text-center', text: h.input === null ? 'RESET' : h.input },
      {
        className: h.corrupted ? 'mono badge-err' : 'mono fw-bold',
        text: `${h.to} (${h.code})`
      },
      { className: 'mono text-center fw-bold', text: h.output }
    ]);

    traceWrap.append(
      el('div', { className: 'panel-title', textContent: 'Cycle-by-Cycle State Trace' }),
      createDataTable({
        headers: [
          { className: 'text-center', text: 'Cycle' },
          { className: 'text-center', text: 'Input X' },
          'State (Code)',
          { className: 'text-center', text: 'Output Y' }
        ],
        rows: visibleRows
      })
    );

    // Decomposed formula-sum readout
    const unusedText =
      unusedCodes.length > 0
        ? `\\;(\\text{unused: } \\texttt{${unusedCodes.join(', ')}})`
        : '\\;(\\text{all codes used})';
    const encLine =
      `State Encoding: $S = ${analysis.totalStates} \\text{ states} \\implies k = \\lceil \\log_2(${analysis.totalStates}) \\rceil = ${kBits} \\text{ flip-flops},\\; 2^{${kBits}} - ${analysis.totalStates} = ${(1 << kBits) - analysis.totalStates} \\text{ unused}${unusedText}$`;

    const texText = (s) => String(s).replace(/_/g, '\\_');
    let beatLine;
    if (stepIndex === 0) {
      beatLine = curBeat.corrupted
        ? `Fault Loaded: State register corrupted to unreachable $\\text{TRAP}\\;(\\texttt{11}) \\implies Y = \\text{ERR}$`
        : `Initial Beat ($t=0$): $S_0 = \\text{${texText(curBeat.to)}}\\;(\\texttt{${curBeat.code}}),\\; Y = \\text{${texText(curBeat.output)}}$, next input $X_0 = ${seq[0]}$`;
    } else if (curBeat.corrupted) {
      beatLine = `Cycle ${stepIndex}: Asynchronous setup/hold violation on $X_{${stepIndex - 1}}=${curBeat.input}$ corrupted state $\\text{${texText(curBeat.from)}} \\longrightarrow \\text{TRAP}\\;(\\texttt{11})$!`;
    } else {
      beatLine = `Cycle ${stepIndex}: $\\text{${texText(prevBeat.to)}}\\;(\\texttt{${prevBeat.code}}) \\xrightarrow{X = ${curBeat.input}} \\text{${texText(curBeat.to)}}\\;(\\texttt{${curBeat.code}}),\\; Y = \\text{${texText(curBeat.output)}}$`;
    }

    const lines = [encLine, beatLine];
    if (machineId === 'roboant') {
      lines.push('Equivalent-State Insight (c6s1v5): $\\text{WALL1}$ and $\\text{CORNER}$ share output $\\text{TR+F}$ and identical next states $\\implies$ merge $5 \\to 4$ states ($3 \\to 2$ bits)!');
    }
    formulaBox.update(lines);

    // Distinct non-redundant summary stats
    const outHistory = history
      .slice(1, stepIndex + 1)
      .map((h) => h.output)
      .join(', ');
    stats.update([
      { label: 'Step Progress', value: `${stepIndex} / ${seq.length}` },
      {
        label: 'Reachability',
        value:
          analysis.unreachable.length === 0
            ? `${analysis.reachable.length}/${analysis.totalStates} Reachable`
            : `${analysis.unreachable.length} Unreachable (${analysis.unreachable.join(', ')})`
      },
      { label: 'Machine Model', value: machine.machineType },
      { label: 'Output Trace', value: outHistory || '\u2014' }
    ]);
  }

  let curEnc = ENCODING_CHALLENGES[0];
  let curTrace = TRACE_CHALLENGES[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['bits', 'trace'],
    onNewProblems: () => {
      curEnc = pickRandom(ENCODING_CHALLENGES);
      curTrace = pickRandom(TRACE_CHALLENGES);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const inpK = el('input', { type: 'text', placeholder: 'k bits', className: 'input-xs' });
    const inpUnused = el('input', { type: 'text', placeholder: 'Unused codes', className: 'input-sm' });

    const mSpec = FSM_MACHINES[curTrace.machineId];
    const selState = el(
      'select',
      null,
      mSpec.states.map((s) => el('option', { value: s.id, textContent: `${s.id} (${s.code})` }))
    );
    const inpOut = el('input', { type: 'text', placeholder: 'Final Y', className: 'input-xs' });

    challenges.setItems([
      {
        key: 'bits',
        prompt: `1) State Flip-Flops & Unused Codes: An FSM has S = ${curEnc.states} states and ${curEnc.inputs} input bit(s). Enter minimum state bits k = ceil(log2 S) and unused state codes (2^k - S):`,
        controls: [inpK, inpUnused],
        check: () => {
          const expK = fsmBitsNeeded(curEnc.states);
          const expUnused = (1 << expK) - curEnc.states;
          const r1 = checkNumeric(inpK.value, expK, 0);
          const r2 = checkNumeric(inpUnused.value, expUnused, 0);
          return r1.ok && r2.ok
            ? { ok: true, msg: `Correct! S = ${curEnc.states} needs k = ${expK} flip-flops (2^${expK} = ${1 << expK} codes), leaving ${expUnused} unused codes.` }
            : { ok: false, msg: `Recall k = ceil(log2(${curEnc.states})) and unused codes = 2^k - ${curEnc.states} (note: input bits do not change S).` };
        }
      },
      {
        key: 'trace',
        prompt: `2) FSM Sequence Trace: Starting from initial state ${mSpec.initial} in "${mSpec.label}", apply input sequence [${curTrace.seq.join(', ')}]. Select the final state and enter the final output Y:`,
        controls: [selState, inpOut],
        extraButtons: [
          btn('Load Sequence to Stepper', () => {
            machineId = curTrace.machineId;
            machineBar.setActive(machineId);
            seq = curTrace.seq.slice();
            stepIndex = 0;
            forceTrapFromBreakIt = false;
            stepper.stop();
            render();
          })
        ],
        check: () => {
          let st = mSpec.initial;
          let out = mSpec.states.find((s) => s.id === st).output;
          curTrace.seq.forEach((b) => {
            const res = stepFsm(mSpec.transitions, st, b);
            if (res.nextState) {
              st = res.nextState;
              out = res.output;
            }
          });
          const gotState = selState.value;
          const gotOut = inpOut.value.trim().toUpperCase();
          if (!gotOut) return { ok: false, msg: 'Enter the final output Y (e.g., 0, 1, G, R, TR+F).' };
          return gotState === st && gotOut === out.toUpperCase()
            ? { ok: true, msg: `Verified! [${curTrace.seq.join(', ')}] ends in state ${st} with output Y = ${out}.` }
            : { ok: false, msg: `Trace [${curTrace.seq.join(', ')}] cycle-by-cycle from ${mSpec.initial} using the stepper, then check final state and Y.` };
        }
      }
    ]);
  }

  root.append(
    machineBar.el,
    seqStripWrap,
    syncPanel,
    el('div', { className: 'fsm-grid' }, [diagramWrap, traceWrap]),
    formulaBox.el,
    stats.el,
    challenges.el
  );

  render();
  renderChallenges();
}
