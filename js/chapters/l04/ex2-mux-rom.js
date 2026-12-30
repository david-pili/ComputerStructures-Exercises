/* Exercise 2: MUX & ROM Universal Logic Implementer (c4s1v2, c4s1v3, c4s1v6, c4s1v7) */
import { el, btn, svgEl, setFeedback, THEME } from '../../core/dom.js';
import { checkNumeric, pickRandom } from '../../core/math.js';
import { evalBoolExpr, generateTruthTable } from '../../core/logic.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createInteractiveTruthTable } from '../../components/truth-table.js';

const VARS = ['A', 'B', 'C'];
const MUX4_CHOICES = ['0', '1', 'C', "C'"];

const TARGET_PRESETS = [
  { id: 'cout', label: 'Full Adder COUT', expr: 'A*B + B*C + A*C' },
  { id: 'xor3', label: '3-Input XOR', expr: 'A ^ B ^ C' },
  { id: 'muxex', label: "A'B + AC", expr: "A'B + AC" },
  { id: 'alt', label: "A'C' + BC", expr: "A'C' + BC" }
];

const MUX_CHALLENGES = [
  { label: "F(A, B, C) = A'B + AC", expr: "A'B + AC" },
  { label: "F(A, B, C) = AB' + BC", expr: "AB' + BC" },
  { label: 'F(A, B, C) = A ^ B ^ C (3-input XOR)', expr: 'A ^ B ^ C' },
  { label: 'F(A, B, C) = AB + BC + AC (Carry-Out)', expr: 'A*B + B*C + A*C' }
];

const ROM_CHALLENGES = [
  { n: 4, m: 3, addrBits: '1010', desc: '4-input, 3-output ROM at address (A,B,C,D) = 1010' },
  { n: 3, m: 2, addrBits: '110', desc: '3-input, 2-output Full-Adder ROM at (A,B,CI) = 110' },
  { n: 5, m: 4, addrBits: '01101', desc: '5-input, 4-output ROM at address 01101' }
];

function foldedTokenToLatex(tok) {
  if (tok === "C'") return '\\bar{C}';
  return tok;
}

function nextMux4Choice(cur) {
  const idx = MUX4_CHOICES.indexOf(cur);
  return MUX4_CHOICES[(idx + 1) % MUX4_CHOICES.length];
}

function solveMux4Input(v0, v1) {
  if (v0 === 0 && v1 === 0) return '0';
  if (v0 === 1 && v1 === 1) return '1';
  if (v0 === 0 && v1 === 1) return 'C';
  return "C'";
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  let mode = 'mux4';
  let targetValues = generateTruthTable(VARS, TARGET_PRESETS[0].expr).map((r) => r.out);
  let mux4Inputs = [0, 1, 2, 3].map((k) => solveMux4Input(targetValues[2 * k], targetValues[2 * k + 1]));
  let mux8Inputs = targetValues.slice();
  let romBits = targetValues.slice();
  let probe = { A: 1, B: 0, C: 1 };
  let swapSelect = false;

  const modeBar = createToggleBar(
    [
      { value: 'mux4', label: '4:1 MUX (Folded C)' },
      { value: 'mux8', label: '8:1 MUX (Lookup)' },
      { value: 'rom', label: '3-to-8 ROM (Decoder + Array)' }
    ],
    {
      initialValue: 'mux4',
      onSelect: (m) => {
        mode = m;
        renderWorkbench();
      }
    }
  );

  const presetBar = el('div', { className: 'toolbar' }, [
    ...TARGET_PRESETS.map((p) =>
      btn(p.label, () => {
        targetValues = generateTruthTable(VARS, p.expr).map((r) => r.out);
        autoWireToTarget();
        swapSelect = false;
        renderWorkbench();
      })
    ),
    btn('Auto-Wire to Target', () => {
      swapSelect = false;
      autoWireToTarget();
      renderWorkbench();
    }),
    btn('Break It: Swap Select (A\u2194B)', () => {
      swapSelect = !swapSelect;
      renderWorkbench();
    }),
    btn('Break It: Flip D2 / M5', () => {
      if (mode === 'mux4') mux4Inputs[2] = nextMux4Choice(mux4Inputs[2]);
      else if (mode === 'mux8') mux8Inputs[5] ^= 1;
      else romBits[5] ^= 1;
      renderWorkbench();
    })
  ]);

  const probeBar = el('div', { className: 'toolbar' });
  const circuitWrap = el('div', { className: 'panel' });
  const wiringWrap = el('div', { className: 'panel' });
  const targetTtWrap = el('div', { className: 'panel' });
  const implTtWrap = el('div', { className: 'panel' });
  const verifyFeedback = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function autoWireToTarget() {
    mux4Inputs = [0, 1, 2, 3].map((k) => solveMux4Input(targetValues[2 * k], targetValues[2 * k + 1]));
    mux8Inputs = targetValues.slice();
    romBits = targetValues.slice();
  }

  function evalCircuitRow(inputs) {
    const aEff = swapSelect ? inputs.B : inputs.A;
    const bEff = swapSelect ? inputs.A : inputs.B;
    const cVal = inputs.C;
    if (mode === 'mux4') {
      const sel = (aEff << 1) | bEff;
      return evalBoolExpr(mux4Inputs[sel], { C: cVal });
    }
    const idx = (aEff << 2) | (bEff << 1) | cVal;
    if (mode === 'mux8') return mux8Inputs[idx];
    return romBits[idx];
  }

  function renderProbeBar() {
    probeBar.innerHTML = '';
    probeBar.append(el('span', { className: 'inline-label fw-bold', textContent: 'Probe Inputs:' }));
    VARS.forEach((v) => {
      probeBar.append(
        btn(
          `${v} = ${probe[v]}`,
          () => {
            probe[v] ^= 1;
            renderWorkbench();
          },
          { active: probe[v] === 1 }
        )
      );
    });
    if (swapSelect) {
      probeBar.append(el('span', { className: 'badge-err', textContent: 'FAULT: A & B select pins swapped!' }));
    }
  }

  function renderMux4Svg(activeSel, yVal) {
    const svg = svgEl('svg', { viewBox: '0 0 380 230', width: '100%', height: '230', class: 'centered-svg' });

    // MUX trapezoid
    svg.appendChild(
      svgEl('polygon', {
        points: '155,25 255,55 255,165 155,195',
        fill: THEME.amberPale,
        stroke: THEME.amberEdge,
        'stroke-width': '2.5'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 205, y: 112, 'text-anchor': 'middle', 'font-size': '14', 'font-weight': '700', fill: THEME.ink },
        '4:1 MUX'
      )
    );

    const ys = [48, 86, 134, 172];
    ys.forEach((y, k) => {
      const isAct = k === activeSel;
      const g = svgEl('g', { cursor: 'pointer' });
      g.addEventListener('click', () => {
        mux4Inputs[k] = nextMux4Choice(mux4Inputs[k]);
        renderWorkbench();
      });

      g.appendChild(
        svgEl('line', {
          x1: 78,
          y1: y,
          x2: 155,
          y2: y,
          stroke: isAct ? THEME.green : THEME.slateLight,
          'stroke-width': isAct ? '3.5' : '2'
        })
      );
      g.appendChild(
        svgEl('rect', {
          x: 18,
          y: y - 13,
          width: 60,
          height: 26,
          rx: 5,
          fill: isAct ? THEME.greenSoft : THEME.white,
          stroke: isAct ? THEME.green : THEME.slate,
          'stroke-width': isAct ? '2' : '1.5'
        })
      );
      g.appendChild(
        svgEl(
          'text',
          { x: 48, y: y + 4, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
          `D${k}=${mux4Inputs[k]}`
        )
      );
      g.appendChild(
        svgEl(
          'text',
          { x: 146, y: y + 4, 'text-anchor': 'end', 'font-size': '11', 'font-family': 'monospace', fill: THEME.muted },
          k.toString(2).padStart(2, '0')
        )
      );
      svg.appendChild(g);
    });

    // Active internal route
    svg.appendChild(
      svgEl('line', {
        x1: 155,
        y1: ys[activeSel],
        x2: 255,
        y2: 110,
        stroke: THEME.green,
        'stroke-width': '3',
        'stroke-dasharray': '5,3'
      })
    );

    // Output Y
    svg.appendChild(
      svgEl('line', {
        x1: 255,
        y1: 110,
        x2: 325,
        y2: 110,
        stroke: yVal ? THEME.amberDark : THEME.slate,
        'stroke-width': '3'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 334, y: 114, 'font-size': '13', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        `Y=${yVal}`
      )
    );

    // Select lines
    const s1Lbl = swapSelect ? 'B' : 'A';
    const s0Lbl = swapSelect ? 'A' : 'B';
    const s1Val = probe[s1Lbl];
    const s0Val = probe[s0Lbl];
    [[188, `S1:${s1Lbl}=${s1Val}`], [225, `S0:${s0Lbl}=${s0Val}`]].forEach(([sx, txt]) => {
      svg.appendChild(
        svgEl('line', {
          x1: sx,
          y1: 205,
          x2: sx,
          y2: sx === 188 ? 185 : 174,
          stroke: swapSelect ? THEME.red : THEME.blue,
          'stroke-width': '2'
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: sx, y: 220, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: swapSelect ? THEME.red : THEME.blue },
          txt
        )
      );
    });

    return svg;
  }

  function renderMux8Svg(activeSel, yVal) {
    const svg = svgEl('svg', { viewBox: '0 0 380 265', width: '100%', height: '265', class: 'centered-svg' });

    svg.appendChild(
      svgEl('polygon', {
        points: '145,16 255,58 255,190 145,232',
        fill: THEME.amberPale,
        stroke: THEME.amberEdge,
        'stroke-width': '2.5'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 200, y: 128, 'text-anchor': 'middle', 'font-size': '14', 'font-weight': '700', fill: THEME.ink },
        '8:1 MUX'
      )
    );

    for (let k = 0; k < 8; k++) {
      const y = 30 + k * 27;
      const isAct = k === activeSel;
      const g = svgEl('g', { cursor: 'pointer' });
      g.addEventListener('click', () => {
        mux8Inputs[k] ^= 1;
        renderWorkbench();
      });

      g.appendChild(
        svgEl('line', {
          x1: 72,
          y1: y,
          x2: 145,
          y2: y,
          stroke: isAct ? THEME.green : THEME.slateLight,
          'stroke-width': isAct ? '3' : '1.8'
        })
      );
      g.appendChild(
        svgEl('rect', {
          x: 16,
          y: y - 10,
          width: 56,
          height: 20,
          rx: 4,
          fill: isAct ? THEME.greenSoft : THEME.white,
          stroke: isAct ? THEME.green : THEME.slate,
          'stroke-width': isAct ? '2' : '1.2'
        })
      );
      g.appendChild(
        svgEl(
          'text',
          { x: 44, y: y + 4, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
          `D${k}=${mux8Inputs[k]}`
        )
      );
      svg.appendChild(g);
    }

    svg.appendChild(
      svgEl('line', {
        x1: 145,
        y1: 30 + activeSel * 27,
        x2: 255,
        y2: 124,
        stroke: THEME.green,
        'stroke-width': '2.8',
        'stroke-dasharray': '5,3'
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: 255,
        y1: 124,
        x2: 325,
        y2: 124,
        stroke: yVal ? THEME.amberDark : THEME.slate,
        'stroke-width': '3'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 332, y: 128, 'font-size': '13', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        `Y=${yVal}`
      )
    );

    const selText = swapSelect
      ? `Select (B,A,C) = ${probe.B}${probe.A}${probe.C}`
      : `Select (A,B,C) = ${probe.A}${probe.B}${probe.C}`;
    svg.appendChild(
      svgEl(
        'text',
        { x: 200, y: 254, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: swapSelect ? THEME.red : THEME.blue },
        selText
      )
    );

    return svg;
  }

  function renderRomSvg(activeAddr, yVal) {
    const svg = svgEl('svg', { viewBox: '0 0 380 260', width: '100%', height: '260', class: 'centered-svg' });

    // Decoder block
    svg.appendChild(
      svgEl('rect', {
        x: 20,
        y: 22,
        width: 96,
        height: 214,
        rx: 8,
        fill: THEME.amberPale,
        stroke: THEME.amberEdge,
        'stroke-width': '2'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 68, y: 124, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.ink },
        '3-to-8'
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 68, y: 140, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.ink },
        'Decoder'
      )
    );

    // Output vertical OR bitline
    svg.appendChild(
      svgEl('line', {
        x1: 258,
        y1: 26,
        x2: 258,
        y2: 230,
        stroke: yVal ? THEME.green : THEME.slate,
        'stroke-width': '3'
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: 258,
        y1: 128,
        x2: 324,
        y2: 128,
        stroke: yVal ? THEME.green : THEME.slate,
        'stroke-width': '3'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 332, y: 132, 'font-size': '13', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        `Y=${yVal}`
      )
    );

    for (let k = 0; k < 8; k++) {
      const y = 34 + k * 27;
      const isAct = k === activeAddr;
      const bit = romBits[k];

      svg.appendChild(
        svgEl('line', {
          x1: 116,
          y1: y,
          x2: 258,
          y2: y,
          stroke: isAct ? THEME.green : THEME.slateLight,
          'stroke-width': isAct ? '3' : '1.5'
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          { x: 148, y: y - 4, 'font-size': '10', 'font-family': 'monospace', fill: isAct ? THEME.greenDark : THEME.muted },
          `W${k} (${k.toString(2).padStart(3, '0')})`
        )
      );

      const cell = svgEl('g', { cursor: 'pointer' });
      cell.addEventListener('click', () => {
        romBits[k] ^= 1;
        renderWorkbench();
      });
      cell.appendChild(
        svgEl('rect', {
          x: 243,
          y: y - 10,
          width: 30,
          height: 20,
          rx: 4,
          fill: bit ? THEME.amberSoft : THEME.white,
          stroke: isAct ? THEME.green : THEME.slate,
          'stroke-width': isAct ? '2' : '1.3'
        })
      );
      cell.appendChild(
        svgEl(
          'text',
          { x: 258, y: y + 4, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
          String(bit)
        )
      );
      svg.appendChild(cell);
    }

    const addrText = swapSelect
      ? `Addr (B,A,C) = ${probe.B}${probe.A}${probe.C}`
      : `Addr (A,B,C) = ${probe.A}${probe.B}${probe.C}`;
    svg.appendChild(
      svgEl(
        'text',
        { x: 68, y: 252, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: swapSelect ? THEME.red : THEME.blue },
        addrText
      )
    );

    return svg;
  }

  function renderWiringControls() {
    wiringWrap.innerHTML = '';
    if (mode === 'mux4') {
      wiringWrap.append(
        el('div', { className: 'panel-title', textContent: '4:1 MUX Data Inputs (click to cycle 0 \u2192 1 \u2192 C \u2192 C\')' }),
        el(
          'div',
          { className: 'switch-card' },
          [0, 1, 2, 3].map((k) => {
            const ab = k.toString(2).padStart(2, '0');
            return el('div', { className: 'switch-row' }, [
              el('span', { className: 'mono fw-bold', textContent: `D${k} (AB=${ab})` }),
              el(
                'div',
                { className: 'inline-label' },
                MUX4_CHOICES.map((ch) =>
                  btn(
                    ch,
                    () => {
                      mux4Inputs[k] = ch;
                      renderWorkbench();
                    },
                    { active: mux4Inputs[k] === ch }
                  )
                )
              )
            ]);
          })
        )
      );
    } else if (mode === 'mux8') {
      wiringWrap.append(
        el('div', { className: 'panel-title', textContent: '8:1 MUX Lookup Inputs D0..D7 (click to toggle 0/1)' }),
        el(
          'div',
          { className: 'switch-card' },
          [0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
            el('div', { className: 'switch-row' }, [
              el('span', { className: 'mono', textContent: `D${k} (ABC=${k.toString(2).padStart(3, '0')})` }),
              btn(
                String(mux8Inputs[k]),
                () => {
                  mux8Inputs[k] ^= 1;
                  renderWorkbench();
                },
                { active: mux8Inputs[k] === 1 }
              )
            ])
          )
        )
      );
    } else {
      wiringWrap.append(
        el('div', { className: 'panel-title', textContent: 'ROM Programmable Bit Array M0..M7 (click to toggle 0/1)' }),
        el(
          'div',
          { className: 'switch-card' },
          [0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
            el('div', { className: 'switch-row' }, [
              el('span', { className: 'mono', textContent: `Wordline W${k} (m${k}=${k.toString(2).padStart(3, '0')})` }),
              btn(
                `M${k} = ${romBits[k]}`,
                () => {
                  romBits[k] ^= 1;
                  renderWorkbench();
                },
                { active: romBits[k] === 1 }
              )
            ])
          )
        )
      );
    }
  }

  function renderWorkbench() {
    renderProbeBar();

    const aEff = swapSelect ? probe.B : probe.A;
    const bEff = swapSelect ? probe.A : probe.B;
    const activeSel4 = (aEff << 1) | bEff;
    const activeSel8 = (aEff << 2) | (bEff << 1) | probe.C;
    const probeOut = evalCircuitRow(probe);

    circuitWrap.innerHTML = '';
    const titleTxt =
      mode === 'mux4'
        ? '4:1 MUX Schematic (click D0..D3 on diagram to cycle)'
        : mode === 'mux8'
          ? '8:1 MUX Schematic (click D0..D7 on diagram to toggle)'
          : '3-to-8 ROM Schematic (click M0..M7 cells to program)';
    circuitWrap.append(
      el('div', { className: 'panel-title', textContent: titleTxt }),
      el(
        'div',
        { className: 'svg-wrap' },
        mode === 'mux4'
          ? renderMux4Svg(activeSel4, probeOut)
          : mode === 'mux8'
            ? renderMux8Svg(activeSel8, probeOut)
            : renderRomSvg(activeSel8, probeOut)
      )
    );

    renderWiringControls();

    // Target and Implemented truth tables
    const targetRows = generateTruthTable(VARS, (_, idx) => targetValues[idx]);
    const mismatches = [];
    const implRows = targetRows.map((row, idx) => {
      const actual = evalCircuitRow(row.inputs);
      const ok = actual === row.out;
      if (!ok) mismatches.push(idx);
      return {
        index: idx,
        inputs: row.inputs,
        out: actual,
        status: ok ? String(actual) : 'MISMATCH'
      };
    });

    // Note: createInteractiveTruthTable treats status '0'/'1' as green ok badge;
    // for mismatches we leave status null or custom so we don't print 'SHORT'.
    const cleanImplRows = implRows.map((r) => ({
      index: r.index,
      inputs: r.inputs,
      out: r.out,
      status: r.status === 'MISMATCH' ? null : r.status
    }));

    targetTtWrap.innerHTML = '';
    targetTtWrap.append(
      el('div', { className: 'panel-title', textContent: 'Target Truth Table (click F* to toggle 0/1)' }),
      createInteractiveTruthTable({
        varNames: VARS,
        rows: targetRows,
        editable: true,
        showIndex: true,
        outputLabel: 'F*',
        onToggleRow: (m) => {
          targetValues[m] ^= 1;
          renderWorkbench();
        }
      })
    );

    implTtWrap.innerHTML = '';
    implTtWrap.append(
      el('div', { className: 'panel-title', textContent: 'Implemented Circuit Output (Y)' }),
      createInteractiveTruthTable({
        varNames: VARS,
        rows: cleanImplRows,
        editable: false,
        showIndex: true,
        outputLabel: 'Y'
      })
    );

    if (mismatches.length === 0) {
      verifyFeedback.className = 'feedback';
      verifyFeedback.textContent = '';
    } else {
      const badList = mismatches.map((m) => 'm' + m).join(', ');
      setFeedback(
        verifyFeedback,
        false,
        `Mismatch on ${mismatches.length} row(s): ${badList} (actual Y differs from target F*).`
      );
    }

    // Decomposed formula-sum readout
    if (mode === 'mux4') {
      const s1 = swapSelect ? 'B' : 'A';
      const s0 = swapSelect ? 'A' : 'B';
      const terms = [
        `\\bar{${s1}}\\bar{${s0}}(${foldedTokenToLatex(mux4Inputs[0])})`,
        `\\bar{${s1}}${s0}(${foldedTokenToLatex(mux4Inputs[1])})`,
        `${s1}\\bar{${s0}}(${foldedTokenToLatex(mux4Inputs[2])})`,
        `${s1}${s0}(${foldedTokenToLatex(mux4Inputs[3])})`
      ];
      formulaBox.update([
        `4:1 MUX Expansion: $Y = ${terms.join(' + ')}$`,
        `Active Probe $(A,B,C)=(${probe.A},${probe.B},${probe.C})$: select $(${s1},${s0}) = ${aEff}${bEff}_2 \\implies Y = D_{${activeSel4}} = ${foldedTokenToLatex(mux4Inputs[activeSel4])} = ${probeOut}$`
      ]);
    } else if (mode === 'mux8') {
      const activeTerms = mux8Inputs
        .map((v, k) => (v ? `m_{${k}}` : null))
        .filter(Boolean);
      const sLbl = swapSelect ? '(B,A,C)' : '(A,B,C)';
      formulaBox.update([
        `8:1 MUX Lookup: $Y = ${activeTerms.length > 0 ? activeTerms.join(' + ') : '0'}$`,
        `Active Probe $(A,B,C)=(${probe.A},${probe.B},${probe.C})$: select $${sLbl} = ${aEff}${bEff}${probe.C}_2 = ${activeSel8} \\implies Y = D_{${activeSel8}} = ${probeOut}$`
      ]);
    } else {
      const sLbl = swapSelect ? '(B,A,C)' : '(A,B,C)';
      const activeW = romBits
        .map((v, k) => (v ? `W_{${k}}` : null))
        .filter(Boolean);
      formulaBox.update([
        `Address Decoder: $${sLbl} = ${aEff}${bEff}${probe.C}_2 = ${activeSel8} \\implies W_{${activeSel8}} = 1$ (all other $W_{j \\ne ${activeSel8}} = 0$)`,
        `OR-Array Readout: $Y = ${activeW.length > 0 ? activeW.join(' + ') : '0'} \\implies Y = M_{${activeSel8}} = ${probeOut}$`
      ]);
    }

    stats.update([
      {
        label: 'Architecture',
        value: mode === 'mux4' ? '4:1 MUX' : mode === 'mux8' ? '8:1 MUX' : '3-to-8 ROM'
      },
      {
        label: 'Capacity',
        value: mode === 'mux4' ? '4 folded pins' : mode === 'mux8' ? '8 data pins' : '8 x 1 = 8 bits'
      },
      {
        label: 'Rows Matched',
        value: `${8 - mismatches.length} / 8`
      },
      {
        label: 'Leniency / Fault',
        value: swapSelect ? 'Select Swapped' : mode === 'rom' ? 'Non-lenient (Decoder)' : 'Normal Wiring'
      }
    ]);
  }

  let curMux = MUX_CHALLENGES[0];
  let curRom = ROM_CHALLENGES[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['mux4', 'rom'],
    onNewProblems: () => {
      curMux = pickRandom(MUX_CHALLENGES);
      curRom = pickRandom(ROM_CHALLENGES);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex2')
  });

  function renderChallenges() {
    const inpBits = el('input', { type: 'text', placeholder: 'Total bits', className: 'input-sm' });
    const inpWordline = el('input', { type: 'text', placeholder: 'Wordline k', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'mux4',
        prompt: `1) Folded 4:1 MUX Synthesis: Wire the 4:1 MUX (select S1=A, S0=B) using {0, 1, C, C'} to implement ${curMux.label}.`,
        extraButtons: [
          btn('Load Challenge to 4:1 MUX', () => {
            mode = 'mux4';
            modeBar.setActive('mux4');
            swapSelect = false;
            targetValues = generateTruthTable(VARS, curMux.expr).map((r) => r.out);
            mux4Inputs = ['0', '0', '0', '0'];
            renderWorkbench();
          })
        ],
        buttonText: 'Check 4:1 MUX Wiring',
        check: () => {
          if (mode !== 'mux4') {
            return { ok: false, msg: 'Switch to 4:1 MUX mode (or click "Load Challenge to 4:1 MUX") first.' };
          }
          if (swapSelect) {
            return { ok: false, msg: 'Disable the "Swap Select (A<->B)" fault so S1=A and S0=B.' };
          }
          const expected = generateTruthTable(VARS, curMux.expr);
          const bad = [];
          expected.forEach((row, idx) => {
            if (evalCircuitRow(row.inputs) !== row.out) bad.push(`m${idx}`);
          });
          return bad.length === 0
            ? { ok: true, msg: `4:1 MUX wiring [${mux4Inputs.join(', ')}] implements ${curMux.label} across all 8 rows!` }
            : { ok: false, msg: `Incorrect output at row(s): ${bad.join(', ')}. Inspect each AB pair (00, 01, 10, 11) as a function of C.` };
        }
      },
      {
        key: 'rom',
        prompt: `2) ROM Capacity & Decoder: For a ${curRom.desc}, enter total array bits (2^N * M) and the active decoder wordline k:`,
        controls: [inpBits, inpWordline],
        check: () => {
          const expBits = (1 << curRom.n) * curRom.m;
          const expWord = parseInt(curRom.addrBits, 2);
          const r1 = checkNumeric(inpBits.value, expBits, 0);
          const r2 = checkNumeric(inpWordline.value, expWord, 0);
          return r1.ok && r2.ok
            ? { ok: true, msg: `Correct! 2^${curRom.n} * ${curRom.m} = ${expBits} bits, and ${curRom.addrBits}_2 selects wordline W${expWord}.` }
            : { ok: false, msg: `Check array size = 2^N * M (here 2^${curRom.n} * ${curRom.m}) and convert binary ${curRom.addrBits} to decimal.` };
        }
      }
    ]);
  }

  root.append(
    modeBar.el,
    presetBar,
    probeBar,
    el('div', { className: 'vtc-grid' }, [circuitWrap, wiringWrap]),
    el('div', { className: 'cmos-grid' }, [targetTtWrap, implTtWrap]),
    verifyFeedback,
    formulaBox.el,
    stats.el,
    challenges.el
  );

  renderWorkbench();
  renderChallenges();
}
