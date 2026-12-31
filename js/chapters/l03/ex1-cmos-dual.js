/* Exercise 1: CMOS Pullup/Pulldown Dual Builder (c3s1v1 - c3s1v5) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { checkNumeric, pickRandom } from '../../core/math.js';
import { evalSwitchExpr, analyzeCmosNetwork } from '../../core/logic.js';
import { createFormulaBox, createToggleBar, createChallengeGroup } from '../../components/ui.js';
import { createInteractiveTruthTable } from '../../components/truth-table.js';

function buildSwitchTree(kind, fetType) {
  switch (kind) {
    case 'single':
      return { type: fetType, name: 'A' };
    case 'parallel':
      return { type: 'parallel', children: [{ type: fetType, name: 'A' }, { type: fetType, name: 'B' }] };
    case 'series':
      return { type: 'series', children: [{ type: fetType, name: 'A' }, { type: fetType, name: 'B' }] };
    case 'par_ser':
      return {
        type: 'parallel',
        children: [
          { type: fetType, name: 'A' },
          { type: 'series', children: [{ type: fetType, name: 'B' }, { type: fetType, name: 'C' }] }
        ]
      };
    case 'ser_par':
      return {
        type: 'series',
        children: [
          { type: fetType, name: 'A' },
          { type: 'parallel', children: [{ type: fetType, name: 'B' }, { type: fetType, name: 'C' }] }
        ]
      };
    case 'all_par':
      return {
        type: 'parallel',
        children: [{ type: fetType, name: 'A' }, { type: fetType, name: 'B' }, { type: fetType, name: 'C' }]
      };
    case 'all_ser':
      return {
        type: 'series',
        children: [{ type: fetType, name: 'A' }, { type: fetType, name: 'B' }, { type: fetType, name: 'C' }]
      };
    default:
      return { type: fetType, name: 'A' };
  }
}

const TOPO_LABELS = {
  single: { label: 'Single (A)', tex: 'A', dual: 'single' },
  parallel: { label: 'Parallel (A || B)', tex: 'A \\parallel B', dual: 'series' },
  series: { label: 'Series (A \u2014 B)', tex: 'A - B', dual: 'parallel' },
  par_ser: { label: 'A || (B \u2014 C)', tex: 'A \\parallel (B - C)', dual: 'ser_par' },
  ser_par: { label: 'A \u2014 (B || C)', tex: 'A - (B \\parallel C)', dual: 'par_ser' },
  all_par: { label: 'All Parallel (A || B || C)', tex: 'A \\parallel B \\parallel C', dual: 'all_ser' },
  all_ser: { label: 'All Series (A \u2014 B \u2014 C)', tex: 'A - B - C', dual: 'all_par' }
};

const PRESETS = [
  { id: 'inv', label: 'Inverter (1-in)', varCount: 1, pullup: 'single', pulldown: 'single' },
  { id: 'nand2', label: 'NAND2 (2-in)', varCount: 2, pullup: 'parallel', pulldown: 'series' },
  { id: 'nor2', label: 'NOR2 (2-in)', varCount: 2, pullup: 'series', pulldown: 'parallel' },
  { id: 'oai21', label: '!(A(B + C)) (3-in)', varCount: 3, pullup: 'par_ser', pulldown: 'ser_par' },
  { id: 'aoi21', label: '!(A + BC) (3-in)', varCount: 3, pullup: 'ser_par', pulldown: 'par_ser' },
  { id: 'break_short', label: 'Break It: Short', varCount: 2, pullup: 'parallel', pulldown: 'parallel' },
  { id: 'break_float', label: 'Break It: Float', varCount: 2, pullup: 'series', pulldown: 'series' }
];

const BUILD_TARGETS = [
  {
    prompt: 'Build a 2-input NOR gate (Y = 1 only when A = 0 and B = 0) using the topology selectors above.',
    varNames: ['A', 'B'],
    expectedOut: '1000',
    hint: 'NOR2 needs Series PFETs (A \u2014 B) in Pullup and Parallel NFETs (A || B) in Pulldown.'
  },
  {
    prompt: 'Build the 3-input inverting gate F = !(A + B\u00b7C) from lecture c3s1v5.',
    varNames: ['A', 'B', 'C'],
    expectedOut: '11100000',
    hint: 'Pullup conducts when A=0 AND (B=0 OR C=0): A \u2014 (B || C). Dualize to Pulldown: A || (B \u2014 C).'
  },
  {
    prompt: 'Build the 3-input inverting gate F = !(A\u00b7(B + C)).',
    varNames: ['A', 'B', 'C'],
    expectedOut: '11111000',
    hint: 'Pullup conducts when A=0 OR (B=0 AND C=0): A || (B \u2014 C). Dualize to Pulldown: A \u2014 (B || C).'
  },
  {
    prompt: 'Build a 3-input NAND3 gate (Y = 0 only when A = B = C = 1).',
    varNames: ['A', 'B', 'C'],
    expectedOut: '11111110',
    hint: 'NAND3 needs All Parallel PFETs (A || B || C) in Pullup and All Series NFETs (A \u2014 B \u2014 C) in Pulldown.'
  }
];

const FAULT_QUIZZES = [
  {
    desc: '2-input circuit with Pullup = Parallel PFETs (A || B) and Pulldown = Parallel NFETs (A || B)',
    varNames: ['A', 'B'],
    pullupKey: 'parallel',
    pulldownKey: 'parallel'
  },
  {
    desc: '2-input circuit with Pullup = Series PFETs (A \u2014 B) and Pulldown = Series NFETs (A \u2014 B)',
    varNames: ['A', 'B'],
    pullupKey: 'series',
    pulldownKey: 'series'
  },
  {
    desc: '3-input circuit with Pullup = All Parallel PFETs (A || B || C) and Pulldown = All Parallel NFETs (A || B || C)',
    varNames: ['A', 'B', 'C'],
    pullupKey: 'all_par',
    pulldownKey: 'all_par'
  },
  {
    desc: '3-input circuit with Pullup = All Series PFETs (A \u2014 B \u2014 C) and Pulldown = All Series NFETs (A \u2014 B \u2014 C)',
    varNames: ['A', 'B', 'C'],
    pullupKey: 'all_ser',
    pulldownKey: 'all_ser'
  },
  {
    desc: '3-input circuit with Pullup = PFET A || (B \u2014 C) and Pulldown = NFET A || (B \u2014 C)',
    varNames: ['A', 'B', 'C'],
    pullupKey: 'par_ser',
    pulldownKey: 'par_ser'
  }
];

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let varCount = 2;
  let pullupKey = 'parallel';
  let pulldownKey = 'series';
  let inputs = { A: 0, B: 1, C: 0 };

  const topoWrap = el('div', { className: 'panel' });
  const inputWrap = el('div', { className: 'toolbar' });
  const svgWrap = el('div', { className: 'svg-wrap' });
  const ttWrap = el('div', { className: 'panel' });
  const formulaBox = createFormulaBox();

  const presetBar = createToggleBar(
    PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'nand2',
      onSelect: (id) => {
        const p = PRESETS.find((x) => x.id === id);
        if (!p) return;
        varCount = p.varCount;
        pullupKey = p.pullup;
        pulldownKey = p.pulldown;
        renderAll();
      }
    }
  );

  function syncPresetHighlight() {
    const match = PRESETS.find(
      (p) => p.varCount === varCount && p.pullup === pullupKey && p.pulldown === pulldownKey
    );
    presetBar.setActive(match ? match.id : null);
  }

  function toggleVar(v) {
    inputs[v] = inputs[v] ? 0 : 1;
    renderAll();
  }

  function drawMosfet(svg, node, x, yTop, yBot, pathColor, branchActive) {
    const cy = (yTop + yBot) / 2;
    const isOn = evalSwitchExpr(node, inputs);
    const active = branchActive && isOn;
    const stroke = active ? pathColor : THEME.edgeGray;
    const sw = active ? 3.2 : 1.8;

    // Vertical leads top & bottom
    svg.appendChild(svgEl('line', { x1: x, y1: yTop, x2: x, y2: cy - 11, stroke, 'stroke-width': sw }));
    svg.appendChild(svgEl('line', { x1: x, y1: cy + 11, x2: x, y2: yBot, stroke, 'stroke-width': sw }));

    // Source/drain horizontal stubs & channel
    svg.appendChild(svgEl('line', { x1: x, y1: cy - 11, x2: x + 8, y2: cy - 11, stroke, 'stroke-width': sw }));
    svg.appendChild(svgEl('line', { x1: x, y1: cy + 11, x2: x + 8, y2: cy + 11, stroke, 'stroke-width': sw }));
    svg.appendChild(
      svgEl('line', {
        x1: x + 8,
        y1: cy - 11,
        x2: x + 8,
        y2: cy + 11,
        stroke: isOn ? pathColor : THEME.edgeGray,
        'stroke-width': isOn ? 3.2 : 1.8,
        'stroke-dasharray': isOn ? 'none' : '3,3'
      })
    );

    // Gate plate & bubble (PFET has bubble)
    svg.appendChild(svgEl('line', { x1: x - 4, y1: cy - 9, x2: x - 4, y2: cy + 9, stroke: THEME.ink, 'stroke-width': 2 }));
    let gateLeadStart = x - 4;
    if (node.type === 'pfet') {
      svg.appendChild(
        svgEl('circle', {
          cx: x - 8.5,
          cy,
          r: 3.5,
          fill: THEME.white,
          stroke: THEME.ink,
          'stroke-width': 1.6
        })
      );
      gateLeadStart = x - 12;
    }
    svg.appendChild(svgEl('line', { x1: gateLeadStart, y1: cy, x2: x - 20, y2: cy, stroke: THEME.ink, 'stroke-width': 1.6 }));

    // Clickable gate input pill
    const g = svgEl('g', { cursor: 'pointer' });
    g.addEventListener('click', () => toggleVar(node.name));
    const inVal = inputs[node.name];
    g.appendChild(
      svgEl('rect', {
        x: x - 40,
        y: cy - 9,
        width: 20,
        height: 18,
        rx: 4,
        fill: inVal ? THEME.amberSoft : THEME.white,
        stroke: inVal ? THEME.amberDark : THEME.slate,
        'stroke-width': 1.4
      })
    );
    g.appendChild(
      svgEl(
        'text',
        {
          x: x - 30,
          y: cy + 4,
          'text-anchor': 'middle',
          'font-size': '11',
          'font-weight': '700',
          'font-family': 'monospace',
          fill: THEME.ink
        },
        node.name
      )
    );
    svg.appendChild(g);

    // ON / OFF badge
    svg.appendChild(
      svgEl(
        'text',
        {
          x: x + 14,
          y: cy + 4,
          'font-size': '9.5',
          'font-weight': '700',
          'font-family': 'monospace',
          fill: isOn ? pathColor : THEME.muted
        },
        isOn ? 'ON' : 'OFF'
      )
    );
  }

  function drawSwitchNetwork(svg, node, xCenter, yTop, yBot, spanW, pathColor, branchActive) {
    if (node.type === 'pfet' || node.type === 'nfet') {
      drawMosfet(svg, node, xCenter, yTop, yBot, pathColor, branchActive);
      return;
    }

    const nodeOn = evalSwitchExpr(node, inputs);
    const active = branchActive && nodeOn;

    if (node.type === 'series') {
      const ch = node.children || [];
      const segH = (yBot - yTop) / ch.length;
      ch.forEach((child, idx) => {
        drawSwitchNetwork(svg, child, xCenter, yTop + idx * segH, yTop + (idx + 1) * segH, spanW, pathColor, active);
      });
      return;
    }

    if (node.type === 'parallel') {
      const ch = node.children || [];
      const stepX = ch.length > 1 ? spanW / (ch.length - 1) : 0;
      const leftX = ch.length > 1 ? xCenter - spanW / 2 : xCenter;
      const rightX = ch.length > 1 ? xCenter + spanW / 2 : xCenter;
      const busTop = yTop + 10;
      const busBot = yBot - 10;

      // Incoming top & bottom center trunk to bus
      const trunkStroke = active ? pathColor : THEME.edgeGray;
      const trunkSw = active ? 3.2 : 1.8;
      svg.appendChild(svgEl('line', { x1: xCenter, y1: yTop, x2: xCenter, y2: busTop, stroke: trunkStroke, 'stroke-width': trunkSw }));
      svg.appendChild(svgEl('line', { x1: xCenter, y1: busBot, x2: xCenter, y2: yBot, stroke: trunkStroke, 'stroke-width': trunkSw }));

      // Top & bottom parallel distribution bars
      const barStroke = active ? pathColor : THEME.edgeGray;
      svg.appendChild(svgEl('line', { x1: leftX, y1: busTop, x2: rightX, y2: busTop, stroke: barStroke, 'stroke-width': active ? 2.6 : 1.8 }));
      svg.appendChild(svgEl('line', { x1: leftX, y1: busBot, x2: rightX, y2: busBot, stroke: barStroke, 'stroke-width': active ? 2.6 : 1.8 }));

      ch.forEach((child, idx) => {
        const cx = ch.length > 1 ? leftX + idx * stepX : xCenter;
        const childOn = evalSwitchExpr(child, inputs);
        const childActive = branchActive && childOn;
        drawSwitchNetwork(svg, child, cx, busTop, busBot, Math.max(70, spanW / ch.length), pathColor, childActive);
      });
    }
  }

  function renderSchematic(pullup, pulldown, pullupOn, pulldownOn, status) {
    const svg = svgEl('svg', { viewBox: '0 0 360 390', width: '100%', height: '390', class: 'centered-svg' });

    const pullColor = status === 'SHORT' ? THEME.red : THEME.green;
    const downColor = status === 'SHORT' ? THEME.red : THEME.blue;
    const outColor =
      status === 'SHORT'
        ? THEME.red
        : status === 'FLOAT'
          ? THEME.amber
          : status === '1'
            ? THEME.green
            : THEME.blue;

    // Region backgrounds
    svg.appendChild(
      svgEl('rect', {
        x: 10,
        y: 34,
        width: 286,
        height: 146,
        rx: 8,
        fill: status === 'SHORT' ? THEME.redSoft : THEME.white,
        stroke: THEME.slateLight,
        'stroke-width': 1
      })
    );
    svg.appendChild(
      svgEl('rect', {
        x: 10,
        y: 210,
        width: 286,
        height: 146,
        rx: 8,
        fill: status === 'SHORT' ? THEME.redSoft : THEME.white,
        stroke: THEME.slateLight,
        'stroke-width': 1
      })
    );

    svg.appendChild(
      svgEl('text', { x: 18, y: 49, 'font-size': '10.5', 'font-weight': '700', fill: THEME.muted }, 'Pullup (PFET)')
    );
    svg.appendChild(
      svgEl('text', { x: 18, y: 225, 'font-size': '10.5', 'font-weight': '700', fill: THEME.muted }, 'Pulldown (NFET)')
    );

    // VDD rail
    svg.appendChild(svgEl('line', { x1: 120, y1: 24, x2: 210, y2: 24, stroke: THEME.redDark, 'stroke-width': 3.5 }));
    svg.appendChild(
      svgEl(
        'text',
        { x: 165, y: 16, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.redDark },
        'VDD (1)'
      )
    );
    svg.appendChild(
      svgEl('line', {
        x1: 165,
        y1: 24,
        x2: 165,
        y2: 40,
        stroke: pullupOn ? pullColor : THEME.edgeGray,
        'stroke-width': pullupOn ? 3.2 : 1.8
      })
    );

    // Pullup & Pulldown switch trees
    const spanW = varCount === 3 && (pullupKey === 'all_par') ? 160 : 112;
    const spanDownW = varCount === 3 && (pulldownKey === 'all_par') ? 160 : 112;
    drawSwitchNetwork(svg, pullup, 165, 40, 174, spanW, pullColor, pullupOn);
    drawSwitchNetwork(svg, pulldown, 165, 216, 350, spanDownW, downColor, pulldownOn);

    // Output vertical spine & horizontal branch Y
    svg.appendChild(
      svgEl('line', {
        x1: 165,
        y1: 174,
        x2: 165,
        y2: 195,
        stroke: pullupOn ? pullColor : THEME.edgeGray,
        'stroke-width': pullupOn ? 3.2 : 1.8
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: 165,
        y1: 195,
        x2: 165,
        y2: 216,
        stroke: pulldownOn ? downColor : THEME.edgeGray,
        'stroke-width': pulldownOn ? 3.2 : 1.8
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: 165,
        y1: 195,
        x2: 298,
        y2: 195,
        stroke: outColor,
        'stroke-width': status === 'FLOAT' ? 2.2 : 3.2,
        'stroke-dasharray': status === 'FLOAT' ? '5,4' : 'none'
      })
    );
    svg.appendChild(svgEl('circle', { cx: 165, cy: 195, r: 4.5, fill: outColor }));

    // Output badge
    svg.appendChild(
      svgEl('rect', {
        x: 298,
        y: 180,
        width: 56,
        height: 30,
        rx: 6,
        fill: status === 'SHORT' ? THEME.redSoft : status === 'FLOAT' ? THEME.amberPale : THEME.white,
        stroke: outColor,
        'stroke-width': 2
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: 326,
          y: 199,
          'text-anchor': 'middle',
          'font-size': status.length > 1 ? '10.5' : '12',
          'font-weight': '700',
          'font-family': 'monospace',
          fill: outColor
        },
        status.length > 1 ? status : `Y = ${status}`
      )
    );

    // GND rail + symbol
    svg.appendChild(
      svgEl('line', {
        x1: 165,
        y1: 350,
        x2: 165,
        y2: 366,
        stroke: pulldownOn ? downColor : THEME.edgeGray,
        'stroke-width': pulldownOn ? 3.2 : 1.8
      })
    );
    svg.appendChild(svgEl('line', { x1: 147, y1: 366, x2: 183, y2: 366, stroke: THEME.ink, 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('line', { x1: 153, y1: 372, x2: 177, y2: 372, stroke: THEME.ink, 'stroke-width': 2 }));
    svg.appendChild(svgEl('line', { x1: 159, y1: 378, x2: 171, y2: 378, stroke: THEME.ink, 'stroke-width': 1.5 }));
    svg.appendChild(
      svgEl('text', { x: 192, y: 374, 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink }, 'GND (0)')
    );

    // Short / Float callout banner inside SVG
    if (status === 'SHORT') {
      svg.appendChild(
        svgEl('rect', { x: 18, y: 182, width: 132, height: 22, rx: 4, fill: THEME.red, stroke: THEME.redDark })
      );
      svg.appendChild(
        svgEl('text', { x: 84, y: 197, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.white }, 'SHORT: VDD \u2192 GND!')
      );
    } else if (status === 'FLOAT') {
      svg.appendChild(
        svgEl('rect', { x: 18, y: 182, width: 132, height: 22, rx: 4, fill: THEME.amberPale, stroke: THEME.amberDark })
      );
      svg.appendChild(
        svgEl('text', { x: 84, y: 197, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.amberDark }, 'FLOAT (Hi-Z / Unconnected)')
      );
    }

    svgWrap.innerHTML = '';
    svgWrap.append(svg);
  }

  function renderTopoControls() {
    topoWrap.innerHTML = '';
    if (varCount === 1) {
      topoWrap.append(
        el('div', { className: 'text-sm text-muted', textContent: '1-input Inverter: single PFET (A) in pullup and single NFET (A) in pulldown. Select a 2-input or 3-input preset to customize series/parallel topologies.' })
      );
      return;
    }

    const keys = varCount === 2 ? ['parallel', 'series'] : ['par_ser', 'ser_par', 'all_par', 'all_ser'];

    const pullRow = el('div', { className: 'switch-row' }, [
      el('strong', { className: 'text-sm', textContent: 'Pullup (PFETs):' }),
      el(
        'div',
        { className: 'inline-label' },
        keys.map((k) =>
          btn(TOPO_LABELS[k].label, () => {
            pullupKey = k;
            renderAll();
          }, { active: pullupKey === k })
        )
      )
    ]);

    const downRow = el('div', { className: 'switch-row' }, [
      el('strong', { className: 'text-sm', textContent: 'Pulldown (NFETs):' }),
      el(
        'div',
        { className: 'inline-label' },
        keys.map((k) =>
          btn(TOPO_LABELS[k].label, () => {
            pulldownKey = k;
            renderAll();
          }, { active: pulldownKey === k })
        )
      )
    ]);

    topoWrap.append(pullRow, downRow);
  }

  function renderAll() {
    syncPresetHighlight();
    renderTopoControls();

    const varNames = varCount === 1 ? ['A'] : varCount === 2 ? ['A', 'B'] : ['A', 'B', 'C'];
    const pullup = buildSwitchTree(pullupKey, 'pfet');
    const pulldown = buildSwitchTree(pulldownKey, 'nfet');
    const analysis = analyzeCmosNetwork(pullup, pulldown, varNames);

    const pullupOn = evalSwitchExpr(pullup, inputs);
    const pulldownOn = evalSwitchExpr(pulldown, inputs);
    const status =
      pullupOn && pulldownOn ? 'SHORT' : !pullupOn && !pulldownOn ? 'FLOAT' : pullupOn ? '1' : '0';

    // Input toggle toolbar
    inputWrap.innerHTML = '';
    inputWrap.append(el('span', { className: 'text-sm fw-bold', textContent: 'Test Inputs (or click gate in diagram):' }));
    varNames.forEach((v) => {
      inputWrap.append(
        btn(`${v} = ${inputs[v]}`, () => toggleVar(v), {
          active: inputs[v] === 1
        })
      );
    });

    renderSchematic(pullup, pulldown, pullupOn, pulldownOn, status);

    ttWrap.innerHTML = '';
    ttWrap.append(
      el('div', { className: 'panel-title', textContent: 'CMOS Switch Truth Table' }),
      createInteractiveTruthTable({ varNames, rows: analysis.rows, outputLabel: 'Y' })
    );

    const inStr = `(${varNames.map((v) => `${v}=${inputs[v]}`).join(', ')})`;
    const pathMsg =
      status === 'SHORT'
        ? `Inputs $${inStr}$: Pullup ON & Pulldown ON $\\implies$ $\\text{SHORT}$ ($V_{DD}$ directly to $\\text{GND}$!).`
        : status === 'FLOAT'
          ? `Inputs $${inStr}$: Pullup OFF & Pulldown OFF $\\implies$ $\\text{FLOAT}$ (Hi-Z, disconnected from both rails).`
          : status === '1'
            ? `Inputs $${inStr}$: Pullup ON, Pulldown OFF $\\implies$ $Y = 1$ (driven to $V_{DD}$).`
            : `Inputs $${inStr}$: Pullup OFF, Pulldown ON $\\implies$ $Y = 0$ (driven to $\\text{GND}$).`;

    const pTex = TOPO_LABELS[pullupKey].tex;
    const nTex = TOPO_LABELS[pulldownKey].tex;
    const dualMsg = analysis.isValidComplementary
      ? `Duality check: Pullup PFET ($${pTex}$) $\\leftrightarrow$ Pulldown NFET ($${nTex}$) are complementary duals (0 SHORT, 0 FLOAT).`
      : `Non-complementary fault: Pullup ($${pTex}$) and Pulldown ($${nTex}$) are NOT duals — ${analysis.shortCount} SHORT row(s), ${analysis.floatCount} FLOAT row(s).`;

    formulaBox.update([pathMsg, dualMsg]);
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['build', 'fault'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const target = pickRandom(BUILD_TARGETS);
    const quiz = pickRandom(FAULT_QUIZZES);
    const quizNet = analyzeCmosNetwork(
      buildSwitchTree(quiz.pullupKey, 'pfet'),
      buildSwitchTree(quiz.pulldownKey, 'nfet'),
      quiz.varNames
    );

    const shortInp = el('input', { type: 'text', placeholder: 'SHORT rows', className: 'input-sm' });
    const floatInp = el('input', { type: 'text', placeholder: 'FLOAT rows', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'build',
        prompt: `1) Workbench Builder: ${target.prompt}`,
        buttonText: 'Verify Workbench Circuit',
        check: () => {
          const curVars = varCount === 1 ? ['A'] : varCount === 2 ? ['A', 'B'] : ['A', 'B', 'C'];
          const pullup = buildSwitchTree(pullupKey, 'pfet');
          const pulldown = buildSwitchTree(pulldownKey, 'nfet');
          const res = analyzeCmosNetwork(pullup, pulldown, curVars);

          if (curVars.length !== target.varNames.length) {
            return {
              ok: false,
              msg: `Switch to a ${target.varNames.length}-input preset (${target.varNames.join(', ')}) first.`
            };
          }
          if (!res.isValidComplementary) {
            return {
              ok: false,
              msg: `Circuit is non-complementary (${res.shortCount} SHORT, ${res.floatCount} FLOAT). ${target.hint}`
            };
          }
          const gotOut = res.rows.map((r) => r.out).join('');
          if (gotOut === target.expectedOut) {
            return { ok: true, msg: `Correct! Complementary CMOS dual produces Y = ${gotOut}.` };
          }
          return {
            ok: false,
            msg: `Valid complementary gate, but truth table gives ${gotOut} instead of ${target.expectedOut}. ${target.hint}`
          };
        }
      },
      {
        key: 'fault',
        prompt: `2) Fault Counter: Consider a ${quiz.desc}. Across all ${1 << quiz.varNames.length} input rows, how many produce SHORT and how many produce FLOAT?`,
        controls: [shortInp, floatInp],
        check: () => {
          const r1 = checkNumeric(shortInp.value, quizNet.shortCount, 0);
          const r2 = checkNumeric(floatInp.value, quizNet.floatCount, 0);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! ${quizNet.shortCount} row(s) short VDD to GND and ${quizNet.floatCount} row(s) leave Y floating.`
            };
          }
          return {
            ok: false,
            msg: 'Check when pullup ON && pulldown ON (SHORT) vs. !pullup ON && !pulldown ON (FLOAT). You can also test this pair in the workbench!'
          };
        }
      }
    ]);
  }

  const grid = el('div', { className: 'cmos-grid' }, [svgWrap, ttWrap]);
  root.append(presetBar.el, topoWrap, inputWrap, grid, formulaBox.el, challenges.el);
  renderAll();
  pickChallenges();
}
