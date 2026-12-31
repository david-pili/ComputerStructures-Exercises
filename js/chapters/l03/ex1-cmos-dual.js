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
  { id: 'inv', label: 'Inverter (1-in)', varCount: 1, pullup: 'single', pulldown: 'single', invertOutput: false },
  { id: 'nand2', label: 'NAND2 (2-in)', varCount: 2, pullup: 'parallel', pulldown: 'series', invertOutput: false },
  { id: 'nor2', label: 'NOR2 (2-in)', varCount: 2, pullup: 'series', pulldown: 'parallel', invertOutput: false },
  { id: 'and2', label: 'AND2 (NAND + INV)', varCount: 2, pullup: 'parallel', pulldown: 'series', invertOutput: true },
  { id: 'or2', label: 'OR2 (NOR + INV)', varCount: 2, pullup: 'series', pulldown: 'parallel', invertOutput: true },
  { id: 'oai21', label: 'OAI21 !(A(B + C)) (3-in)', varCount: 3, pullup: 'par_ser', pulldown: 'ser_par', invertOutput: false },
  { id: 'aoi21', label: 'AOI21 !(A + BC) (3-in)', varCount: 3, pullup: 'ser_par', pulldown: 'par_ser', invertOutput: false },
  { id: 'break_short', label: 'Break It: Short', varCount: 2, pullup: 'parallel', pulldown: 'parallel', invertOutput: false },
  { id: 'break_float', label: 'Break It: Float', varCount: 2, pullup: 'series', pulldown: 'series', invertOutput: false }
];

const BUILD_TARGETS = [
  {
    prompt: 'Build a 2-input NOR gate (Y = 1 only when A = 0 and B = 0) using the topology selectors above.',
    varNames: ['A', 'B'],
    expectedOut: '1000',
    hint: 'NOR2 needs Series PFETs (A \u2014 B) in Pullup and Parallel NFETs (A || B) in Pulldown, with a single inverting stage.'
  },
  {
    prompt: 'Build a 2-input AND gate (Y = 1 only when A = 1 and B = 1) using two complementary CMOS stages.',
    varNames: ['A', 'B'],
    expectedOut: '0001',
    hint: 'A single CMOS stage is inverting. Build NAND2 (Parallel PFETs, Series NFETs) and enable "+ Output INV (2-Stage)".'
  },
  {
    prompt: 'Build a 2-input OR gate (Y = 0 only when A = 0 and B = 0) using two complementary CMOS stages.',
    varNames: ['A', 'B'],
    expectedOut: '0111',
    hint: 'A single CMOS stage is inverting. Build NOR2 (Series PFETs, Parallel NFETs) and enable "+ Output INV (2-Stage)".'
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
  let invertOutput = false;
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
        invertOutput = Boolean(p.invertOutput);
        renderAll();
      }
    }
  );

  function syncPresetHighlight() {
    const match = PRESETS.find(
      (p) =>
        p.varCount === varCount &&
        p.pullup === pullupKey &&
        p.pulldown === pulldownKey &&
        Boolean(p.invertOutput) === invertOutput
    );
    presetBar.setActive(match ? match.id : null);
  }

  function applyOutputStage(status) {
    if (!invertOutput) return status;
    if (status === '0') return '1';
    if (status === '1') return '0';
    return status; // SHORT / FLOAT propagate through stage 2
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

  function drawStage2Fet(svg, isPfet, x, yTop, yBot, gateStatus) {
    const cy = (yTop + yBot) / 2;
    const isValid = gateStatus === '0' || gateStatus === '1';
    const isOn = isValid && (isPfet ? gateStatus === '0' : gateStatus === '1');
    const pathColor = isPfet ? THEME.green : THEME.blue;
    const stroke = isOn ? pathColor : THEME.edgeGray;
    const sw = isOn ? 3.2 : 1.8;

    svg.appendChild(svgEl('line', { x1: x, y1: yTop, x2: x, y2: cy - 11, stroke, 'stroke-width': sw }));
    svg.appendChild(svgEl('line', { x1: x, y1: cy + 11, x2: x, y2: yBot, stroke, 'stroke-width': sw }));
    svg.appendChild(svgEl('line', { x1: x, y1: cy - 11, x2: x + 8, y2: cy - 11, stroke, 'stroke-width': sw }));
    svg.appendChild(svgEl('line', { x1: x, y1: cy + 11, x2: x + 8, y2: cy + 11, stroke, 'stroke-width': sw }));
    svg.appendChild(
      svgEl('line', {
        x1: x + 8,
        y1: cy - 11,
        x2: x + 8,
        y2: cy + 11,
        stroke,
        'stroke-width': sw,
        'stroke-dasharray': isOn ? 'none' : '3,3'
      })
    );
    svg.appendChild(svgEl('line', { x1: x - 4, y1: cy - 9, x2: x - 4, y2: cy + 9, stroke: THEME.ink, 'stroke-width': 2 }));
    let gateLeadStart = x - 4;
    if (isPfet) {
      svg.appendChild(svgEl('circle', { cx: x - 8.5, cy, r: 3.5, fill: THEME.white, stroke: THEME.ink, 'stroke-width': 1.6 }));
      gateLeadStart = x - 12;
    }
    svg.appendChild(svgEl('line', { x1: gateLeadStart, y1: cy, x2: x - 34, y2: cy, stroke: THEME.ink, 'stroke-width': 1.6 }));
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
        isValid ? (isOn ? 'ON' : 'OFF') : 'X'
      )
    );
  }

  function renderSchematic(pullup, pulldown, pullupOn, pulldownOn, stage1Status, finalStatus) {
    const svgW = invertOutput ? 516 : 360;
    const svg = svgEl('svg', { viewBox: `0 0 ${svgW} 390`, width: '100%', height: '390', class: 'centered-svg' });

    const pullColor = stage1Status === 'SHORT' ? THEME.red : THEME.green;
    const downColor = stage1Status === 'SHORT' ? THEME.red : THEME.blue;
    const stage1Color =
      stage1Status === 'SHORT'
        ? THEME.red
        : stage1Status === 'FLOAT'
          ? THEME.amber
          : stage1Status === '1'
            ? THEME.green
            : THEME.blue;
    const outColor =
      finalStatus === 'SHORT'
        ? THEME.red
        : finalStatus === 'FLOAT'
          ? THEME.amber
          : finalStatus === '1'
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
        fill: stage1Status === 'SHORT' ? THEME.redSoft : THEME.white,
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
        fill: stage1Status === 'SHORT' ? THEME.redSoft : THEME.white,
        stroke: THEME.slateLight,
        'stroke-width': 1
      })
    );

    svg.appendChild(
      svgEl('text', { x: 18, y: 49, 'font-size': '10.5', 'font-weight': '700', fill: THEME.muted }, invertOutput ? 'Stage 1 Pullup (PFET)' : 'Pullup (PFET)')
    );
    svg.appendChild(
      svgEl('text', { x: 18, y: 225, 'font-size': '10.5', 'font-weight': '700', fill: THEME.muted }, invertOutput ? 'Stage 1 Pulldown (NFET)' : 'Pulldown (NFET)')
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

    // Output vertical spine & horizontal branch from Stage 1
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
        x2: invertOutput ? 360 : 298,
        y2: 195,
        stroke: stage1Color,
        'stroke-width': stage1Status === 'FLOAT' ? 2.2 : 3.2,
        'stroke-dasharray': stage1Status === 'FLOAT' ? '5,4' : 'none'
      })
    );
    svg.appendChild(svgEl('circle', { cx: 165, cy: 195, r: 4.5, fill: stage1Color }));

    if (!invertOutput) {
      // Single-stage Output badge
      svg.appendChild(
        svgEl('rect', {
          x: 298,
          y: 180,
          width: 56,
          height: 30,
          rx: 6,
          fill: finalStatus === 'SHORT' ? THEME.redSoft : finalStatus === 'FLOAT' ? THEME.amberPale : THEME.white,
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
            'font-size': finalStatus.length > 1 ? '10.5' : '12',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: outColor
          },
          finalStatus.length > 1 ? finalStatus : `Y = ${finalStatus}`
        )
      );
    } else {
      // Internal node W label
      svg.appendChild(
        svgEl(
          'text',
          {
            x: 326,
            y: 187,
            'text-anchor': 'middle',
            'font-size': '10',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: stage1Color
          },
          stage1Status.length > 1 ? `W=${stage1Status}` : `W = ${stage1Status}`
        )
      );

      // Stage 2: CMOS Inverter box
      svg.appendChild(
        svgEl('rect', {
          x: 342,
          y: 34,
          width: 100,
          height: 322,
          rx: 8,
          fill: THEME.white,
          stroke: THEME.slateLight,
          'stroke-width': 1
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: 392, y: 49, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.muted },
          'Stage 2: INV'
        )
      );

      // Stage 2 VDD rail
      svg.appendChild(svgEl('line', { x1: 368, y1: 24, x2: 420, y2: 24, stroke: THEME.redDark, 'stroke-width': 3.5 }));
      svg.appendChild(
        svgEl(
          'text',
          { x: 394, y: 16, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.redDark },
          'VDD'
        )
      );
      const s2PfetOn = stage1Status === '0';
      const s2NfetOn = stage1Status === '1';
      svg.appendChild(svgEl('line', { x1: 394, y1: 24, x2: 394, y2: 40, stroke: s2PfetOn ? THEME.green : THEME.edgeGray, 'stroke-width': s2PfetOn ? 3.2 : 1.8 }));

      // Split wire W to PFET and NFET gates
      svg.appendChild(svgEl('circle', { cx: 360, cy: 195, r: 3.5, fill: THEME.ink }));
      svg.appendChild(svgEl('line', { x1: 360, y1: 107, x2: 360, y2: 283, stroke: THEME.ink, 'stroke-width': 1.6 }));

      drawStage2Fet(svg, true, 394, 40, 174, stage1Status);
      drawStage2Fet(svg, false, 394, 216, 350, stage1Status);

      // Stage 2 output spine & Y badge
      svg.appendChild(svgEl('line', { x1: 394, y1: 174, x2: 394, y2: 195, stroke: s2PfetOn ? THEME.green : THEME.edgeGray, 'stroke-width': s2PfetOn ? 3.2 : 1.8 }));
      svg.appendChild(svgEl('line', { x1: 394, y1: 195, x2: 394, y2: 216, stroke: s2NfetOn ? THEME.blue : THEME.edgeGray, 'stroke-width': s2NfetOn ? 3.2 : 1.8 }));
      svg.appendChild(
        svgEl('line', {
          x1: 394,
          y1: 195,
          x2: 452,
          y2: 195,
          stroke: outColor,
          'stroke-width': finalStatus === 'FLOAT' ? 2.2 : 3.2,
          'stroke-dasharray': finalStatus === 'FLOAT' ? '5,4' : 'none'
        })
      );
      svg.appendChild(svgEl('circle', { cx: 394, cy: 195, r: 4.5, fill: outColor }));
      svg.appendChild(
        svgEl('rect', {
          x: 452,
          y: 180,
          width: 56,
          height: 30,
          rx: 6,
          fill: finalStatus === 'SHORT' ? THEME.redSoft : finalStatus === 'FLOAT' ? THEME.amberPale : THEME.white,
          stroke: outColor,
          'stroke-width': 2
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: 480,
            y: 199,
            'text-anchor': 'middle',
            'font-size': finalStatus.length > 1 ? '10.5' : '12',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: outColor
          },
          finalStatus.length > 1 ? finalStatus : `Y = ${finalStatus}`
        )
      );

      // Stage 2 GND
      svg.appendChild(svgEl('line', { x1: 394, y1: 350, x2: 394, y2: 366, stroke: s2NfetOn ? THEME.blue : THEME.edgeGray, 'stroke-width': s2NfetOn ? 3.2 : 1.8 }));
      svg.appendChild(svgEl('line', { x1: 376, y1: 366, x2: 412, y2: 366, stroke: THEME.ink, 'stroke-width': 2.5 }));
      svg.appendChild(svgEl('line', { x1: 382, y1: 372, x2: 406, y2: 372, stroke: THEME.ink, 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 388, y1: 378, x2: 400, y2: 378, stroke: THEME.ink, 'stroke-width': 1.5 }));
    }

    // GND rail + symbol (Stage 1)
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
    if (stage1Status === 'SHORT') {
      svg.appendChild(
        svgEl('rect', { x: 18, y: 182, width: 132, height: 22, rx: 4, fill: THEME.red, stroke: THEME.redDark })
      );
      svg.appendChild(
        svgEl('text', { x: 84, y: 197, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.white }, 'SHORT: VDD \u2192 GND!')
      );
    } else if (stage1Status === 'FLOAT') {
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
    const stageRow = el('div', { className: 'switch-row' }, [
      el('strong', { className: 'text-sm', textContent: 'Output Stage:' }),
      el('div', { className: 'inline-label' }, [
        btn('Single Stage (Inverting)', () => {
          invertOutput = false;
          renderAll();
        }, { active: !invertOutput }),
        btn('+ Output INV (2-Stage)', () => {
          invertOutput = true;
          renderAll();
        }, { active: invertOutput })
      ])
    ]);

    if (varCount === 1) {
      topoWrap.append(
        el('div', { className: 'text-sm text-muted', textContent: '1-input Inverter: single PFET (A) in pullup and single NFET (A) in pulldown. Select a 2-input or 3-input preset to customize series/parallel topologies.' }),
        stageRow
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

    topoWrap.append(pullRow, downRow, stageRow);
  }

  function renderAll() {
    syncPresetHighlight();
    renderTopoControls();

    const varNames = varCount === 1 ? ['A'] : varCount === 2 ? ['A', 'B'] : ['A', 'B', 'C'];
    const pullup = buildSwitchTree(pullupKey, 'pfet');
    const pulldown = buildSwitchTree(pulldownKey, 'nfet');
    const analysis = analyzeCmosNetwork(pullup, pulldown, varNames);
    const displayRows = invertOutput
      ? analysis.rows.map((r) => {
          const out = applyOutputStage(r.out);
          return { ...r, out, status: out };
        })
      : analysis.rows;

    const pullupOn = evalSwitchExpr(pullup, inputs);
    const pulldownOn = evalSwitchExpr(pulldown, inputs);
    const stage1Status =
      pullupOn && pulldownOn ? 'SHORT' : !pullupOn && !pulldownOn ? 'FLOAT' : pullupOn ? '1' : '0';
    const finalStatus = applyOutputStage(stage1Status);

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

    renderSchematic(pullup, pulldown, pullupOn, pulldownOn, stage1Status, finalStatus);

    ttWrap.innerHTML = '';
    ttWrap.append(
      el('div', { className: 'panel-title', textContent: invertOutput ? '2-Stage CMOS Truth Table (Y = !W)' : 'CMOS Switch Truth Table' }),
      createInteractiveTruthTable({ varNames, rows: displayRows, outputLabel: 'Y' })
    );

    const inStr = `(${varNames.map((v) => `${v}=${inputs[v]}`).join(', ')})`;
    const stage1Node = invertOutput ? 'W' : 'Y';
    const pathMsg =
      stage1Status === 'SHORT'
        ? `Inputs $${inStr}$: Pullup ON & Pulldown ON $\\implies$ Stage 1 $\\text{SHORT}$ ($V_{DD}$ directly to $\\text{GND}$!)${invertOutput ? ', propagates to $Y$.' : '.'}`
        : stage1Status === 'FLOAT'
          ? `Inputs $${inStr}$: Pullup OFF & Pulldown OFF $\\implies$ Stage 1 $\\text{FLOAT}$ (Hi-Z)${invertOutput ? ', propagates to $Y$.' : '.'}`
          : stage1Status === '1'
            ? `Inputs $${inStr}$: Pullup ON, Pulldown OFF $\\implies$ $${stage1Node} = 1$ (driven to $V_{DD}$)${invertOutput ? ' $\\implies$ Stage 2 INV drives $Y = 0$.' : '.'}`
            : `Inputs $${inStr}$: Pullup OFF, Pulldown ON $\\implies$ $${stage1Node} = 0$ (driven to $\\text{GND}$)${invertOutput ? ' $\\implies$ Stage 2 INV drives $Y = 1$.' : '.'}`;

    const pTex = TOPO_LABELS[pullupKey].tex;
    const nTex = TOPO_LABELS[pulldownKey].tex;
    const dualMsg = analysis.isValidComplementary
      ? invertOutput
        ? `2-stage CMOS: Stage 1 ($${pTex}$ / $${nTex}$) is complementary inverting; Stage 2 INV makes $Y = \\overline{W}$ (non-inverting, 2 stages).`
        : `Duality check: Pullup PFET ($${pTex}$) $\\leftrightarrow$ Pulldown NFET ($${nTex}$) are complementary duals (0 SHORT, 0 FLOAT).`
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
          const gotOut = res.rows.map((r) => applyOutputStage(r.out)).join('');
          if (gotOut === target.expectedOut) {
            return {
              ok: true,
              msg: invertOutput
                ? `Correct! 2-stage complementary CMOS (Stage 1 + INV) produces Y = ${gotOut}.`
                : `Correct! Complementary CMOS dual produces Y = ${gotOut}.`
            };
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
