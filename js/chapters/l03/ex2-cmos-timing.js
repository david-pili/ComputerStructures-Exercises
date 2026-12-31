/* Exercise 2: Propagation/Contamination Delay & Lenient Gates (c3s1v6 & c3s1v7) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { checkNumeric, pickRandom } from '../../core/math.js';
import { computePathDelay } from '../../core/logic.js';
import {
  createFormulaBox,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createInteractiveTruthTable } from '../../components/truth-table.js';

const CIRCUITS = {
  lec_4nand: {
    label: 'Lecture 4-NAND (c3s1v6)',
    gates: [
      { id: 'G1', name: 'NAND1', tcd: 1, tpd: 4, x: 115, y: 55 },
      { id: 'G2', name: 'NAND2', tcd: 1, tpd: 4, x: 245, y: 78 },
      { id: 'G3', name: 'NAND3', tcd: 1, tpd: 4, x: 245, y: 155 },
      { id: 'G4', name: 'NAND4', tcd: 1, tpd: 4, x: 375, y: 115 }
    ],
    edges: [
      { from: { x: 34, y: 43 }, to: { gate: 'G1', dy: -10 }, label: 'A' },
      { from: { x: 34, y: 67 }, to: { gate: 'G1', dy: 10 }, label: 'B' },
      { from: { gate: 'G1' }, to: { gate: 'G2', dy: -10 } },
      { from: { x: 34, y: 110 }, to: { gate: 'G2', dy: 10 }, label: 'C' },
      { from: { x: 34, y: 143 }, to: { gate: 'G3', dy: -10 }, label: 'B' },
      { from: { x: 34, y: 167 }, to: { gate: 'G3', dy: 10 }, label: 'C' },
      { from: { gate: 'G2' }, to: { gate: 'G4', dy: -10 } },
      { from: { gate: 'G3' }, to: { gate: 'G4', dy: 10 } }
    ],
    paths: [
      { id: 'P1', label: 'A/B \u2192 G1 \u2192 G2 \u2192 G4 \u2192 Y', gates: ['G1', 'G2', 'G4'] },
      { id: 'P2', label: 'C \u2192 G2 \u2192 G4 \u2192 Y', gates: ['G2', 'G4'] },
      { id: 'P3', label: 'B/C \u2192 G3 \u2192 G4 \u2192 Y', gates: ['G3', 'G4'] }
    ]
  },
  asym_3: {
    label: 'Mixed-Gate Cascade',
    gates: [
      { id: 'G1', name: 'INV1', tcd: 1, tpd: 3, x: 115, y: 55 },
      { id: 'G2', name: 'NAND2', tcd: 2, tpd: 5, x: 245, y: 78 },
      { id: 'G3', name: 'NOR3', tcd: 2, tpd: 6, x: 245, y: 155 },
      { id: 'G4', name: 'BUF4', tcd: 1, tpd: 2, x: 375, y: 115 }
    ],
    edges: [
      { from: { x: 34, y: 55 }, to: { gate: 'G1', dy: 0 }, label: 'A' },
      { from: { gate: 'G1' }, to: { gate: 'G2', dy: -10 } },
      { from: { x: 34, y: 95 }, to: { gate: 'G2', dy: 10 }, label: 'B' },
      { from: { x: 34, y: 155 }, to: { gate: 'G3', dy: 0 }, label: 'C' },
      { from: { gate: 'G2' }, to: { gate: 'G4', dy: -10 } },
      { from: { gate: 'G3' }, to: { gate: 'G4', dy: 10 } }
    ],
    paths: [
      { id: 'P1', label: 'A \u2192 G1 \u2192 G2 \u2192 G4 \u2192 Y', gates: ['G1', 'G2', 'G4'] },
      { id: 'P2', label: 'B \u2192 G2 \u2192 G4 \u2192 Y', gates: ['G2', 'G4'] },
      { id: 'P3', label: 'C \u2192 G3 \u2192 G4 \u2192 Y', gates: ['G3', 'G4'] }
    ]
  },
  bypass_4: {
    label: 'Fast-Bypass Path',
    gates: [
      { id: 'G1', name: 'NAND1', tcd: 2, tpd: 5, x: 110, y: 58 },
      { id: 'G2', name: 'NOR2', tcd: 2, tpd: 6, x: 205, y: 58 },
      { id: 'G3', name: 'INV3', tcd: 1, tpd: 3, x: 300, y: 58 },
      { id: 'G4', name: 'NAND4', tcd: 1, tpd: 4, x: 395, y: 115 }
    ],
    edges: [
      { from: { x: 34, y: 48 }, to: { gate: 'G1', dy: -8 }, label: 'A' },
      { from: { x: 34, y: 68 }, to: { gate: 'G1', dy: 8 }, label: 'B' },
      { from: { gate: 'G1' }, to: { gate: 'G2', dy: 0 } },
      { from: { gate: 'G2' }, to: { gate: 'G3', dy: 0 } },
      { from: { gate: 'G3' }, to: { gate: 'G4', dy: -10 } },
      { from: { x: 34, y: 145 }, to: { gate: 'G4', dy: 10 }, label: 'C (fast)' }
    ],
    paths: [
      { id: 'P1', label: 'A/B \u2192 G1 \u2192 G2 \u2192 G3 \u2192 G4 \u2192 Y', gates: ['G1', 'G2', 'G3', 'G4'] },
      { id: 'P2', label: 'C \u2192 G4 \u2192 Y (fast bypass)', gates: ['G4'] }
    ]
  }
};

const LENIENT_SCENARIOS = {
  mux: {
    label: '2:1 MUX (S=0, D0=1, D1 glitches)',
    ctrlLabel: 'S = 0, D0 = 1',
    ctrlVal: '0 / 1',
    glitchLabel: 'D1 (irrelevant)',
    steadyOut: 1,
    glitchOut: 0,
    vars: ['S', 'D0', 'D1'],
    ttRows: [
      { inputs: { S: 0, D0: 0, D1: 'X' }, out: '0', status: '0' },
      { inputs: { S: 0, D0: 1, D1: 'X' }, out: '1', status: '1' },
      { inputs: { S: 1, D0: 'X', D1: 0 }, out: '0', status: '0' },
      { inputs: { S: 1, D0: 'X', D1: 1 }, out: '1', status: '1' }
    ],
    whyLenient: 'With S = 0 and D0 = 1 steady, the selected path keeps Y = 1 regardless of transitions on D1.'
  },
  and2: {
    label: '2-Input AND (A=0, B transitions)',
    ctrlLabel: 'A = 0 (controlling)',
    ctrlVal: '0',
    glitchLabel: 'B (irrelevant)',
    steadyOut: 0,
    glitchOut: 1,
    vars: ['A', 'B'],
    ttRows: [
      { inputs: { A: 0, B: 'X' }, out: '0', status: '0' },
      { inputs: { A: 'X', B: 0 }, out: '0', status: '0' },
      { inputs: { A: 1, B: 1 }, out: '1', status: '1' }
    ],
    whyLenient: 'With A = 0 held valid, the output Y = 0 is fully determined without needing B.'
  },
  nor2: {
    label: '2-Input NOR (A=1, B transitions — c3s1v7)',
    ctrlLabel: 'A = 1 (controlling)',
    ctrlVal: '1',
    glitchLabel: 'B (irrelevant)',
    steadyOut: 0,
    glitchOut: 1,
    vars: ['A', 'B'],
    ttRows: [
      { inputs: { A: 0, B: 0 }, out: '1', status: '1' },
      { inputs: { A: 1, B: 'X' }, out: '0', status: '0' },
      { inputs: { A: 'X', B: 1 }, out: '0', status: '0' }
    ],
    whyLenient: 'In CMOS NOR2, A = 1 keeps an NFET pulldown path to GND closed and blocks pullup even while B switches.'
  }
};

const STEP_PHASES = [
  { t: 1.0, title: 'Step 0: Steady State (t = 0\u20132 ns)', note: 'Controlling inputs and initial irrelevant input are valid; output Y is steady.' },
  { t: 2.0, title: 'Step 1: Irrelevant Input Transition Begins (t = 2 ns)', note: 'The irrelevant input leaves its valid band while the controlling input remains valid.' },
  { t: 2.6, title: 'Step 2: Contamination Window [t0, t0 + t_CD] (t = 2\u20133 ns)', note: 'For at least t_CD = 1 ns after the input changes, even a non-lenient gate still guarantees its old valid output.' },
  { t: 4.5, title: 'Step 3: Indeterminate Window [t_CD, t_PD] (t = 3\u20136 ns)', note: 'Lenient CMOS holds Y valid and flat; a non-lenient gate can glitch into an invalid voltage or wrong logic level!' },
  { t: 7.8, title: 'Step 4: Settled After t_PD (t = 6\u201310 ns)', note: 'After t_PD = 4 ns, Y is valid in both gates — but downstream sequential logic clocked during [t_CD, t_PD] can latch a non-lenient glitch.' }
];

const TIMING_PROBLEMS = [
  {
    desc: 'A 3-path circuit has Path 1 = [G1, G2, G4], Path 2 = [G2, G4], and Path 3 = [G3, G4], with gate specs (t_CD, t_PD) in ns: G1=(1, 5), G2=(2, 6), G3=(1, 4), G4=(2, 3).',
    paths: [
      [{ name: 'G1', tcd: 1, tpd: 5 }, { name: 'G2', tcd: 2, tpd: 6 }, { name: 'G4', tcd: 2, tpd: 3 }],
      [{ name: 'G2', tcd: 2, tpd: 6 }, { name: 'G4', tcd: 2, tpd: 3 }],
      [{ name: 'G3', tcd: 1, tpd: 4 }, { name: 'G4', tcd: 2, tpd: 3 }]
    ]
  },
  {
    desc: 'A circuit has Path 1 = [G1, G2, G3], Path 2 = [G2, G3], and Path 3 = [G4], with gate specs (t_CD, t_PD) in ns: G1=(2, 4), G2=(1, 5), G3=(2, 4), G4=(1, 7).',
    paths: [
      [{ name: 'G1', tcd: 2, tpd: 4 }, { name: 'G2', tcd: 1, tpd: 5 }, { name: 'G3', tcd: 2, tpd: 4 }],
      [{ name: 'G2', tcd: 1, tpd: 5 }, { name: 'G3', tcd: 2, tpd: 4 }],
      [{ name: 'G4', tcd: 1, tpd: 7 }]
    ]
  },
  {
    desc: 'A 4-gate cascade has Path 1 = [G1, G2, G3, G4] and Path 2 = [G3, G4], where G1=(1, 3), G2=(2, 5), G3=(0, 4), G4=(2, 4) ns (G3 has unspecified/zero t_CD).',
    paths: [
      [{ name: 'G1', tcd: 1, tpd: 3 }, { name: 'G2', tcd: 2, tpd: 5 }, { name: 'G3', tcd: 0, tpd: 4 }, { name: 'G4', tcd: 2, tpd: 4 }],
      [{ name: 'G3', tcd: 0, tpd: 4 }, { name: 'G4', tcd: 2, tpd: 4 }]
    ]
  },
  {
    desc: 'A 2-path logic block has Path 1 = [G1, G3] and Path 2 = [G2, G3], where G1=(3, 7), G2=(1, 8), G3=(2, 5) ns.',
    paths: [
      [{ name: 'G1', tcd: 3, tpd: 7 }, { name: 'G3', tcd: 2, tpd: 5 }],
      [{ name: 'G2', tcd: 1, tpd: 8 }, { name: 'G3', tcd: 2, tpd: 5 }]
    ]
  }
];

const LENIENT_PROBLEMS = [
  {
    prompt: 'A lenient CMOS 2:1 MUX has S = 0 and D0 = 1 held valid for longer than t_PD, while D1 glitches 0 -> 1 -> 0.',
    answerGlitchFree: 'yes',
    answerReason: 'lenient_ctrl',
    explain: 'Because the gate is lenient and S=0, D0=1 already determine Y=1, D1 transitions do not disturb Y.'
  },
  {
    prompt: 'A non-lenient (general combinational) 2-input AND gate has A = 0 held steady while B transitions 1 -> 0 (t_CD = 1 ns, t_PD = 4 ns).',
    answerGlitchFree: 'no',
    answerReason: 'nonlenient_window',
    explain: 'A general non-lenient combinational device gives no guarantee on Y between t_CD and t_PD after any input changes.'
  },
  {
    prompt: 'A lenient CMOS 2-input NOR gate has A = 1 held valid while B transitions 1 -> 0.',
    answerGlitchFree: 'yes',
    answerReason: 'lenient_ctrl',
    explain: 'In CMOS NOR2, A = 1 keeps a pulldown path to GND active regardless of B, so Y = 0 remains glitch-free.'
  },
  {
    prompt: 'A lenient CMOS 2-input NAND gate has A = 1 held valid while B transitions 0 -> 1 (t_CD = 1 ns, t_PD = 4 ns).',
    answerGlitchFree: 'no',
    answerReason: 'nonctrl_change',
    explain: 'A = 1 is NOT the controlling value for NAND (0 is!). Output Y actually changes from 1 to 0, so it passes through [t_CD, t_PD].'
  }
];

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  /* ------------------------------------------------------------------
   * Part A: Combinational Circuit t_PD & t_CD Calculator
   * ------------------------------------------------------------------ */
  let circuitKey = 'lec_4nand';
  let selectedPathId = 'auto';
  const gateSpecs = CIRCUITS.lec_4nand.gates.map((g) => ({ ...g }));

  const circuitSvgWrap = el('div', { className: 'svg-wrap' });
  const pathBar = el('div', { className: 'toolbar' });
  const timingFormula = createFormulaBox();

  // Persistent per-gate (t_CD, t_PD) input controls mounted once
  const gateInputControls = gateSpecs.map((g, idx) => {
    const cdInp = el('input', {
      type: 'number',
      min: '0',
      max: '30',
      value: String(g.tcd),
      className: 'input-xs',
      'aria-label': `${g.id} t_CD`
    });
    const pdInp = el('input', {
      type: 'number',
      min: '0',
      max: '30',
      value: String(g.tpd),
      className: 'input-xs',
      'aria-label': `${g.id} t_PD`
    });
    const nameBadge = el('span', { className: 'gate-pill', textContent: `${g.id} (${g.name})` });

    const onEdit = () => {
      const cd = Math.max(0, Number(cdInp.value) || 0);
      const pd = Math.max(0, Number(pdInp.value) || 0);
      gateSpecs[idx].tcd = cd;
      gateSpecs[idx].tpd = pd;
      renderTimingPart();
    };
    cdInp.addEventListener('input', onEdit);
    pdInp.addEventListener('input', onEdit);

    const row = el('div', { className: 'switch-row' }, [
      nameBadge,
      el('div', { className: 'inline-label' }, [
        el('span', { className: 'text-sm mono', textContent: 't_CD:' }),
        cdInp,
        el('span', { className: 'text-sm mono', textContent: 't_PD:' }),
        pdInp,
        el('span', { className: 'text-sm text-muted', textContent: 'ns' })
      ])
    ]);
    return { row, cdInp, pdInp, nameBadge };
  });

  const gateControlPanel = el(
    'div',
    { className: 'switch-card' },
    [
      el('div', { className: 'panel-title', textContent: 'Per-Gate Timing Specs (t_CD \u2264 t_PD, ns)' }),
      ...gateInputControls.map((c) => c.row)
    ]
  );

  function loadCircuit(key) {
    circuitKey = key;
    selectedPathId = 'auto';
    const spec = CIRCUITS[key];
    spec.gates.forEach((g, idx) => {
      gateSpecs[idx] = { ...g };
      gateInputControls[idx].cdInp.value = String(g.tcd);
      gateInputControls[idx].pdInp.value = String(g.tpd);
      gateInputControls[idx].nameBadge.textContent = `${g.id} (${g.name})`;
    });
    renderTimingPart();
  }

  const circuitBar = createToggleBar(
    Object.entries(CIRCUITS).map(([value, c]) => ({ value, label: c.label })),
    { initialValue: 'lec_4nand', onSelect: (k) => loadCircuit(k) }
  );

  function renderTimingPart() {
    const spec = CIRCUITS[circuitKey];
    const byId = new Map(gateSpecs.map((g) => [g.id, g]));
    const invalidGates = gateSpecs.filter((g) => g.tcd > g.tpd).map((g) => g.id);

    const pathResults = spec.paths.map((p) => {
      const nodes = p.gates.map((id) => byId.get(id));
      const d = computePathDelay(nodes);
      return { ...p, ...d };
    });

    let maxTpd = -Infinity;
    let critPath = pathResults[0];
    let minTcd = Infinity;
    let shortPath = pathResults[0];
    pathResults.forEach((pr) => {
      if (pr.tpd > maxTpd) {
        maxTpd = pr.tpd;
        critPath = pr;
      }
      if (pr.tcd < minTcd) {
        minTcd = pr.tcd;
        shortPath = pr;
      }
    });

    const activeHighlight =
      selectedPathId === 'auto'
        ? null
        : pathResults.find((p) => p.id === selectedPathId) || null;

    // Path selector buttons
    pathBar.innerHTML = '';
    pathBar.append(
      btn('Show Critical & Shortest Paths', () => {
        selectedPathId = 'auto';
        renderTimingPart();
      }, { active: selectedPathId === 'auto' })
    );
    pathResults.forEach((pr) => {
      pathBar.append(
        btn(`${pr.id}: ${pr.gates.join('\u2192')} (${pr.tcd}/${pr.tpd} ns)`, () => {
          selectedPathId = pr.id;
          renderTimingPart();
        }, { active: selectedPathId === pr.id })
      );
    });

    // Draw Circuit SVG (left margin widened to -34 so 'C (fast)' never clips)
    const svg = svgEl('svg', { viewBox: '-34 0 524 200', width: '100%', height: '200', class: 'centered-svg' });

    const critSet = new Set(critPath.gates);
    const shortSet = new Set(shortPath.gates);
    const selSet = activeHighlight ? new Set(activeHighlight.gates) : null;

    // Edges
    spec.edges.forEach((e) => {
      const toGate = byId.get(e.to.gate);
      const x1 = e.from.gate ? byId.get(e.from.gate).x + 28 : e.from.x;
      const y1 = e.from.gate ? byId.get(e.from.gate).y : e.from.y;
      const x2 = toGate.x - 28;
      const y2 = toGate.y + (e.to.dy || 0);

      let edgeColor = THEME.edgeGray;
      let edgeW = 1.8;
      if (selSet) {
        const inSel = selSet.has(e.to.gate) && (!e.from.gate || selSet.has(e.from.gate));
        if (inSel) {
          edgeColor = THEME.amber;
          edgeW = 3;
        }
      } else {
        const inCrit = critSet.has(e.to.gate) && (!e.from.gate || critSet.has(e.from.gate));
        const inShort = shortSet.has(e.to.gate) && (!e.from.gate || shortSet.has(e.from.gate));
        if (inCrit) {
          edgeColor = THEME.red;
          edgeW = 2.8;
        } else if (inShort) {
          edgeColor = THEME.blue;
          edgeW = 2.6;
        }
      }

      svg.appendChild(svgEl('line', { x1, y1, x2, y2, stroke: edgeColor, 'stroke-width': edgeW }));
      if (e.label) {
        svg.appendChild(
          svgEl(
            'text',
            {
              x: x1 - 5,
              y: y1 + 4,
              'text-anchor': 'end',
              'font-size': '11',
              'font-weight': '700',
              'font-family': 'monospace',
              fill: THEME.ink
            },
            e.label
          )
        );
      }
    });

    // Output wire from G4
    const outGate = byId.get('G4');
    svg.appendChild(
      svgEl('line', {
        x1: outGate.x + 28,
        y1: outGate.y,
        x2: 458,
        y2: outGate.y,
        stroke: selSet ? THEME.amber : THEME.red,
        'stroke-width': 2.8
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 465, y: outGate.y + 4, 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        'Y'
      )
    );

    // Gate boxes
    gateSpecs.forEach((g) => {
      const isSel = selSet && selSet.has(g.id);
      const isCrit = !selSet && critSet.has(g.id);
      const isShort = !selSet && shortSet.has(g.id);
      const stroke = isSel
        ? THEME.amberDark
        : isCrit && isShort
          ? THEME.purple
          : isCrit
            ? THEME.red
            : isShort
              ? THEME.blue
              : THEME.slate;
      const fill = isSel ? THEME.amberSoft : isCrit ? THEME.redSoft : isShort ? THEME.blueSoft : THEME.white;

      svg.appendChild(
        svgEl('rect', {
          x: g.x - 28,
          y: g.y - 20,
          width: 56,
          height: 40,
          rx: 7,
          fill,
          stroke,
          'stroke-width': isSel || isCrit || isShort ? 2.5 : 1.6
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: g.x, y: g.y - 4, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
          g.id
        )
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: g.x, y: g.y + 11, 'text-anchor': 'middle', 'font-size': '9.5', 'font-family': 'monospace', fill: THEME.muted },
          `${g.tcd} / ${g.tpd} ns`
        )
      );
    });

    // Legend
    svg.appendChild(
      svgEl(
        'text',
        { x: 14, y: 192, 'font-size': '10', 'font-weight': '700', fill: THEME.red },
        `Red = Critical Path (t_PD)`
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 190, y: 192, 'font-size': '10', 'font-weight': '700', fill: THEME.blue },
        `Blue = Shortest Path (t_CD)`
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 365, y: 192, 'font-size': '10', 'font-weight': '700', fill: THEME.purple },
        `Purple = Both`
      )
    );

    circuitSvgWrap.innerHTML = '';
    circuitSvgWrap.append(svg);

    // Formula decomposition lines (Single Source of Truth)
    const lines = [];
    if (invalidGates.length > 0) {
      lines.push(
        `Warning: Physical timing requires $t_{CD} \\le t_{PD}$ (check ${invalidGates.join(', ')}).`
      );
    }
    pathResults.forEach((pr) => {
      const pdSum = pr.tpdTerms.map((t) => `${t.value}`).join(' + ');
      const cdSum = pr.tcdTerms.map((t) => `${t.value}`).join(' + ');
      lines.push(
        `${pr.id} ($${pr.gates.join('\\to')}$): $t_{PD} = ${pdSum} = ${pr.tpd}\\text{ ns}$, $t_{CD} = ${cdSum} = ${pr.tcd}\\text{ ns}$`
      );
    });
    const allPd = pathResults.map((p) => p.tpd).join(', ');
    const allCd = pathResults.map((p) => p.tcd).join(', ');
    lines.push(
      `Circuit $t_{PD} = \\max(${allPd}) = ${critPath.tpd}\\text{ ns}$ (${critPath.id}) | Circuit $t_{CD} = \\min(${allCd}) = ${shortPath.tcd}\\text{ ns}$ (${shortPath.id})`
    );
    timingFormula.update(lines);
  }

  /* ------------------------------------------------------------------
   * Part B: Lenient vs. Non-Lenient Gate Waveform Stepper
   * ------------------------------------------------------------------ */
  let lenScenarioKey = 'mux';
  let breakMode = false; // false = Lenient CMOS, true = Break It (Non-Lenient)
  let stepIdx = 0;

  const waveWrap = el('div', { className: 'svg-wrap' });
  const lenTtWrap = el('div', { className: 'panel' });
  const stepFormula = createFormulaBox();

  const lenBar = createToggleBar(
    Object.entries(LENIENT_SCENARIOS).map(([value, sc]) => ({ value, label: sc.label })),
    {
      initialValue: 'mux',
      onSelect: (k) => {
        lenScenarioKey = k;
        stepIdx = 0;
        stepper.stop();
        renderLenientPart();
      }
    }
  );

  const modeBar = createToggleBar(
    [
      { value: 'lenient', label: 'Lenient CMOS Gate (Safe)' },
      { value: 'broken', label: 'Break It: Non-Lenient Gate (Glitch!)' }
    ],
    {
      initialValue: 'lenient',
      onSelect: (m) => {
        breakMode = m === 'broken';
        renderLenientPart();
      }
    }
  );

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 900,
    onStep: () => {
      if (stepIdx < STEP_PHASES.length - 1) {
        stepIdx++;
        if (stepIdx >= STEP_PHASES.length - 1) stepper.stop();
      } else {
        stepper.stop();
      }
      renderLenientPart();
    },
    onBack: () => {
      if (stepIdx > 0) stepIdx--;
      renderLenientPart();
    },
    onReset: () => {
      stepIdx = 0;
      renderLenientPart();
    }
  });

  function renderWaveformSvg(sc, phase) {
    const svg = svgEl('svg', { viewBox: '0 0 560 224', width: '100%', height: '224', class: 'centered-svg' });
    const x0 = 115;
    const xMax = 535;
    const tToX = (t) => x0 + (t / 10) * (xMax - x0);

    // Time gridlines: t = 0, 2 (t0), 3 (t0+tCD), 6 (t0+tPD), 10
    [0, 2, 3, 6, 10].forEach((t) => {
      const tx = tToX(t);
      svg.appendChild(
        svgEl('line', {
          x1: tx,
          y1: 22,
          x2: tx,
          y2: t === 3 ? 204 : 190,
          stroke: t === 2 || t === 3 || t === 6 ? THEME.slateLight : THEME.gridLine,
          'stroke-width': 1,
          'stroke-dasharray': t === 3 || t === 6 ? '3,3' : 'none'
        })
      );
      const lbl =
        t === 2 ? '2ns (t0)' : t === 3 ? '3ns (+tCD)' : t === 6 ? '6ns (+tPD)' : `${t}ns`;
      svg.appendChild(
        svgEl(
          'text',
          { x: tx, y: t === 3 ? 216 : 202, 'text-anchor': 'middle', 'font-size': '9.5', 'font-family': 'monospace', fill: THEME.muted },
          lbl
        )
      );
    });

    // Shaded [t0+tCD, t0+tPD] window on Y track
    const wx1 = tToX(3);
    const wx2 = tToX(6);
    svg.appendChild(
      svgEl('rect', {
        x: wx1,
        y: 132,
        width: wx2 - wx1,
        height: 46,
        rx: 4,
        fill: breakMode ? THEME.redSoft : THEME.greenSoft,
        stroke: breakMode ? THEME.redBorder : THEME.green,
        'stroke-width': 1.2,
        'stroke-dasharray': '4,3'
      })
    );

    // Row 1: Controlling Input (steady!)
    const yCtrlHigh = 32;
    const yCtrlLow = 56;
    const ctrlY = sc.ctrlVal.startsWith('1') ? yCtrlHigh : yCtrlLow;
    svg.appendChild(
      svgEl('text', { x: 8, y: 48, 'font-size': '10.5', 'font-weight': '700', fill: THEME.ink }, sc.ctrlLabel)
    );
    svg.appendChild(
      svgEl('line', { x1: x0, y1: ctrlY, x2: xMax, y2: ctrlY, stroke: THEME.greenDark, 'stroke-width': 2.8 })
    );

    // Row 2: Irrelevant Input (glitches/changes at t=2..6)
    const yInHigh = 84;
    const yInLow = 110;
    svg.appendChild(
      svgEl('text', { x: 8, y: 100, 'font-size': '10.5', 'font-weight': '700', fill: THEME.amberDark }, sc.glitchLabel)
    );
    const gPts =
      lenScenarioKey === 'mux'
        ? `${x0},${yInLow} ${tToX(2)},${yInLow} ${tToX(2.4)},${yInHigh} ${tToX(4.8)},${yInHigh} ${tToX(5.2)},${yInLow} ${xMax},${yInLow}`
        : `${x0},${yInHigh} ${tToX(2)},${yInHigh} ${tToX(2.6)},${yInLow} ${xMax},${yInLow}`;
    svg.appendChild(
      svgEl('polyline', { points: gPts, fill: 'none', stroke: THEME.amber, 'stroke-width': 2.8 })
    );

    // Row 3: Output Y (Lenient vs Break It)
    const yOutHigh = 142;
    const yOutLow = 170;
    const ySteady = sc.steadyOut ? yOutHigh : yOutLow;
    const yGlitch = sc.glitchOut ? yOutHigh : yOutLow;
    svg.appendChild(
      svgEl(
        'text',
        { x: 8, y: 158, 'font-size': '10.5', 'font-weight': '700', fill: breakMode ? THEME.redDark : THEME.greenDark },
        breakMode ? 'Y (Non-Lenient)' : 'Y (Lenient)'
      )
    );

    if (!breakMode) {
      svg.appendChild(
        svgEl('line', { x1: x0, y1: ySteady, x2: xMax, y2: ySteady, stroke: THEME.green, 'stroke-width': 3 })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: (wx1 + wx2) / 2, y: 126, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: THEME.greenDark },
          'Valid & flat!'
        )
      );
    } else {
      const yPts = `${x0},${ySteady} ${tToX(3)},${ySteady} ${tToX(3.5)},${yGlitch} ${tToX(5.3)},${yGlitch} ${tToX(6)},${ySteady} ${xMax},${ySteady}`;
      svg.appendChild(
        svgEl('polyline', { points: yPts, fill: 'none', stroke: THEME.red, 'stroke-width': 3 })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: (wx1 + wx2) / 2, y: 126, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: THEME.redDark },
          'GLITCH in [t_CD, t_PD]!'
        )
      );
    }

    // Playhead cursor for current stepper phase
    const cx = tToX(phase.t);
    svg.appendChild(
      svgEl('line', { x1: cx, y1: 16, x2: cx, y2: 192, stroke: THEME.blue, 'stroke-width': 2.2, 'stroke-dasharray': '5,3' })
    );
    svg.appendChild(svgEl('circle', { cx, cy: 16, r: 4.5, fill: THEME.blue }));

    waveWrap.innerHTML = '';
    waveWrap.append(svg);
  }

  function renderLenientPart() {
    const sc = LENIENT_SCENARIOS[lenScenarioKey];
    const phase = STEP_PHASES[stepIdx];

    stepper.sync({
      stepLabel: stepIdx >= STEP_PHASES.length - 1 ? 'Done' : 'Step',
      stepDisabled: stepIdx >= STEP_PHASES.length - 1,
      backDisabled: stepIdx <= 0,
      atEnd: stepIdx >= STEP_PHASES.length - 1
    });

    renderWaveformSvg(sc, phase);

    lenTtWrap.innerHTML = '';
    lenTtWrap.append(
      el('div', { className: 'panel-title', textContent: 'Lenient Truth Table (X = Irrelevant Input)' }),
      createInteractiveTruthTable({ varNames: sc.vars, rows: sc.ttRows, outputLabel: 'Y' })
    );

    const statusLine = breakMode
      ? `Non-Lenient Mode (Break It): Between $t_{CD}=1\\text{ ns}$ and $t_{PD}=4\\text{ ns}$ ($t=3\\text{--}6\\text{ ns}$), output $Y$ is unconstrained and glitches!`
      : `Lenient CMOS Mode: ${sc.whyLenient} Output $Y$ remains valid throughout $[t_{CD}, t_{PD}]$.`;

    stepFormula.update([
      `${phase.title}: ${phase.note}`,
      statusLine
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['delay', 'lenient'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex2')
  });

  function pickChallenges() {
    const tp = pickRandom(TIMING_PROBLEMS);
    const delays = tp.paths.map((nodes) => computePathDelay(nodes));
    const expectedTpd = Math.max(...delays.map((d) => d.tpd));
    const expectedTcd = Math.min(...delays.map((d) => d.tcd));

    const lp = pickRandom(LENIENT_PROBLEMS);

    const tpdInp = el('input', { type: 'text', placeholder: 'Circuit t_PD (ns)', className: 'input-sm' });
    const tcdInp = el('input', { type: 'text', placeholder: 'Circuit t_CD (ns)', className: 'input-sm' });

    const selGlitch = el('select', null, [
      el('option', { value: '', textContent: '-- Guaranteed glitch-free? --' }),
      el('option', { value: 'yes', textContent: 'Yes \u2014 Y stays valid during [t_CD, t_PD]' }),
      el('option', { value: 'no', textContent: 'No \u2014 Y may glitch or change in [t_CD, t_PD]' })
    ]);

    const selReason = el('select', null, [
      el('option', { value: '', textContent: '-- Select why --' }),
      el('option', { value: 'lenient_ctrl', textContent: 'Lenient gate with controlling/selected inputs valid' }),
      el('option', { value: 'nonlenient_window', textContent: 'Non-lenient gate output is unconstrained in [t_CD, t_PD]' }),
      el('option', { value: 'nonctrl_change', textContent: 'Active input is NOT controlling; output transitions over [t_CD, t_PD]' }),
      el('option', { value: 'tcd_zero', textContent: 'Every CMOS gate always has t_CD = t_PD' })
    ]);

    challenges.setItems([
      {
        key: 'delay',
        prompt: `1) Path Delay Budget: ${tp.desc} Enter overall circuit t_PD and t_CD (in ns):`,
        controls: [tpdInp, tcdInp],
        check: () => {
          const r1 = checkNumeric(tpdInp.value, expectedTpd, 0.01);
          const r2 = checkNumeric(tcdInp.value, expectedTcd, 0.01);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! Longest path gives t_PD = ${expectedTpd} ns, and shortest path gives t_CD = ${expectedTcd} ns.`
            };
          }
          return {
            ok: false,
            msg: `Check path sums: t_PD = max of path t_PD sums (${delays.map((d) => d.tpd).join(', ')}); t_CD = min of path t_CD sums (${delays.map((d) => d.tcd).join(', ')}).`
          };
        }
      },
      {
        key: 'lenient',
        prompt: `2) Lenient Gate Behavior: ${lp.prompt}`,
        controls: [selGlitch, selReason],
        check: () => {
          if (!selGlitch.value || !selReason.value) {
            return { ok: false, msg: 'Select both whether Y is glitch-free and the reason.' };
          }
          if (selGlitch.value === lp.answerGlitchFree && selReason.value === lp.answerReason) {
            return { ok: true, msg: `Correct! ${lp.explain}` };
          }
          return {
            ok: false,
            msg: 'Not quite. Check whether the gate is lenient AND whether the steady input alone determines Y.'
          };
        }
      }
    ]);
  }

  const timingGrid = el('div', { className: 'vtc-grid' }, [circuitSvgWrap, gateControlPanel]);
  const partA = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part A: Combinational Path Delay (t_PD & t_CD) Calculator' }),
    circuitBar.el,
    pathBar,
    timingGrid,
    timingFormula.el
  ]);

  const lenGrid = el('div', { className: 'vtc-grid' }, [waveWrap, lenTtWrap]);
  const partB = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part B: Lenient vs. Non-Lenient Glitch Trace' }),
    lenBar.el,
    modeBar.el,
    el('div', { className: 'toolbar' }, [stepper.el]),
    lenGrid,
    stepFormula.el
  ]);

  root.append(partA, partB, challenges.el);
  loadCircuit('lec_4nand');
  renderLenientPart();
  pickChallenges();
}
