/* Exercise 2: Dynamic Discipline Timing Budget (c5s1v5 & c5s1v6) */
import { el, THEME } from '../../core/dom.js';
import { svgEl } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { checkSequentialTiming, maxLogicPd } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const PRESETS = [
  {
    id: 'lec',
    label: 'Lecture Example (c5s1v6)',
    tClk: 10,
    tCdReg: 1,
    tPdReg: 2,
    tCdLogic: 1,
    tPdLogic: 6,
    tSetup: 2,
    tHold: 2
  },
  {
    id: 'safe',
    label: 'Margin-Safe Path',
    tClk: 12,
    tCdReg: 1.5,
    tPdReg: 2.5,
    tCdLogic: 2,
    tPdLogic: 5.5,
    tSetup: 1.5,
    tHold: 2
  },
  {
    id: 'break_hold',
    label: 'Break It: Hold-Time Race-Through',
    tClk: 12,
    tCdReg: 0.5,
    tPdReg: 2,
    tCdLogic: 0.5,
    tPdLogic: 5,
    tSetup: 2,
    tHold: 2
  },
  {
    id: 'break_setup',
    label: 'Break It: Setup-Time Clock Too Fast',
    tClk: 8.5,
    tCdReg: 1,
    tPdReg: 2,
    tCdLogic: 2,
    tPdLogic: 6,
    tSetup: 2,
    tHold: 2
  }
];

const PARAM_DEFS = [
  { key: 'tClk', label: 't_CLK (Period)', min: 1, max: 30, step: 0.5 },
  { key: 'tCdReg', label: 't_CD,reg', min: 0, max: 10, step: 0.25 },
  { key: 'tPdReg', label: 't_PD,reg', min: 0.5, max: 12, step: 0.25 },
  { key: 'tCdLogic', label: 't_CD,logic', min: 0, max: 10, step: 0.25 },
  { key: 'tPdLogic', label: 't_PD,logic', min: 0, max: 20, step: 0.25 },
  { key: 'tSetup', label: 't_SETUP', min: 0, max: 8, step: 0.25 },
  { key: 'tHold', label: 't_HOLD', min: 0, max: 8, step: 0.25 }
];

const BUDGET_PROBLEMS = [
  { tCdReg: 1, tPdReg: 2, tPdLogic: 6, tSetup: 2, tHold: 2 },
  { tCdReg: 0.5, tPdReg: 2.5, tPdLogic: 7, tSetup: 1.5, tHold: 2.5 },
  { tCdReg: 1.5, tPdReg: 3, tPdLogic: 8.5, tSetup: 2, tHold: 3 },
  { tCdReg: 2, tPdReg: 2, tPdLogic: 5.5, tSetup: 1.5, tHold: 1.5 }
];

const INPUT_TIMING_PROBLEMS = [
  { tClk: 12, tPdReg: 2, tSetup: 2, tPdLogic: 6, tCdLogic: 1, tHold: 2 },
  { tClk: 15, tPdReg: 2.5, tSetup: 1.5, tPdLogic: 8, tCdLogic: 1.5, tHold: 2.5 },
  { tClk: 10, tPdReg: 1.5, tSetup: 1.5, tPdLogic: 5, tCdLogic: 1, tHold: 2 },
  { tClk: 14, tPdReg: 2, tSetup: 2, tPdLogic: 7.5, tCdLogic: 0.5, tHold: 1.5 }
];

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = {
    tClk: 10,
    tCdReg: 1,
    tPdReg: 2,
    tCdLogic: 1,
    tPdLogic: 6,
    tSetup: 2,
    tHold: 2
  };

  const presetBar = createToggleBar(
    PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'lec',
      onSelect: (id) => {
        const preset = PRESETS.find((p) => p.id === id);
        if (!preset) return;
        PARAM_DEFS.forEach(({ key }) => {
          state[key] = preset[key];
          inputRefs[key].range.value = String(state[key]);
          inputRefs[key].num.value = String(state[key]);
        });
        render();
      }
    }
  );

  // Persistent numeric & range controls mounted once outside dynamic containers
  const inputRefs = {};
  const controlsCard = el('div', { className: 'switch-card' }, [
    el('div', { className: 'panel-title', textContent: 'Path Timing Parameters (ns)' })
  ]);

  PARAM_DEFS.forEach(({ key, label, min, max, step }) => {
    const range = el('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(state[key]),
      'aria-label': `${label} slider`
    });
    const num = el('input', {
      type: 'number',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(state[key]),
      className: 'input-xs',
      'aria-label': `${label} (ns)`
    });

    const syncVal = (raw, fromNum = false) => {
      if (raw === '') return;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) return;
      const val = Math.max(0, parsed);
      state[key] = val;
      range.value = String(Math.min(max, Math.max(min, val)));
      if (!fromNum) num.value = String(val);
      presetBar.setActive(null);
      render();
    };

    range.addEventListener('input', () => syncVal(range.value, false));
    num.addEventListener('input', () => syncVal(num.value, true));

    inputRefs[key] = { range, num };
    controlsCard.append(
      el('div', { className: 'switch-row' }, [
        el('span', { className: 'text-sm fw-bold mono', textContent: label }),
        el('div', { className: 'inline-label' }, [
          range,
          num,
          el('span', { className: 'text-sm text-muted', textContent: 'ns' })
        ])
      ])
    );
  });

  const schematicWrap = el('div', { className: 'svg-wrap' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function renderSchematic(timing) {
    const svg = svgEl('svg', { viewBox: '0 0 600 218', width: '100%', height: '218', class: 'centered-svg' });

    const setupBad = !timing.setupOk;
    const holdBad = !timing.holdOk;
    const anyBad = setupBad || holdBad;

    const pathColor = anyBad ? THEME.red : THEME.green;
    const pathFill = anyBad ? THEME.redSoft : THEME.greenSoft;

    // Signal wires: REG1 -> Comb Logic -> REG2
    svg.appendChild(svgEl('line', { x1: 128, y1: 82, x2: 222, y2: 82, stroke: pathColor, 'stroke-width': anyBad ? 3 : 2.4 }));
    svg.appendChild(svgEl('polygon', { points: '222,82 214,77 214,87', fill: pathColor }));
    svg.appendChild(
      svgEl(
        'text',
        { x: 175, y: 73, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        'Q_R1'
      )
    );

    svg.appendChild(svgEl('line', { x1: 378, y1: 82, x2: 472, y2: 82, stroke: pathColor, 'stroke-width': anyBad ? 3 : 2.4 }));
    svg.appendChild(svgEl('polygon', { points: '472,82 464,77 464,87', fill: pathColor }));
    svg.appendChild(
      svgEl(
        'text',
        { x: 425, y: 73, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        'STAR (D_R2)'
      )
    );

    // REG1 block
    svg.appendChild(
      svgEl('rect', {
        x: 38,
        y: 38,
        width: 90,
        height: 88,
        rx: 8,
        fill: holdBad || setupBad ? pathFill : THEME.white,
        stroke: pathColor,
        'stroke-width': 2.2
      })
    );
    svg.appendChild(
      svgEl('polygon', { points: '76,126 83,115 90,126', fill: 'none', stroke: THEME.amberDark, 'stroke-width': 1.6 })
    );
    svg.appendChild(
      svgEl('text', { x: 83, y: 63, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink }, 'REG1')
    );
    svg.appendChild(
      svgEl('text', { x: 83, y: 82, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: holdBad ? THEME.redDark : THEME.muted }, `t_CD: ${fmt(state.tCdReg)} ns`)
    );
    svg.appendChild(
      svgEl('text', { x: 83, y: 98, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: setupBad ? THEME.redDark : THEME.muted }, `t_PD: ${fmt(state.tPdReg)} ns`)
    );

    // Comb Logic block
    svg.appendChild(
      svgEl('rect', {
        x: 222,
        y: 36,
        width: 156,
        height: 92,
        rx: 18,
        fill: anyBad ? pathFill : THEME.amberPale,
        stroke: anyBad ? THEME.red : THEME.amber,
        'stroke-width': 2.2
      })
    );
    svg.appendChild(
      svgEl('text', { x: 300, y: 62, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink }, 'Comb. Logic')
    );
    svg.appendChild(
      svgEl('text', { x: 300, y: 82, 'text-anchor': 'middle', 'font-size': '10.5', 'font-family': 'monospace', fill: holdBad ? THEME.redDark : THEME.muted }, `t_CD,logic: ${fmt(state.tCdLogic)} ns`)
    );
    svg.appendChild(
      svgEl('text', { x: 300, y: 100, 'text-anchor': 'middle', 'font-size': '10.5', 'font-family': 'monospace', fill: setupBad ? THEME.redDark : THEME.muted }, `t_PD,logic: ${fmt(state.tPdLogic)} ns`)
    );

    // REG2 block
    svg.appendChild(
      svgEl('rect', {
        x: 472,
        y: 38,
        width: 90,
        height: 88,
        rx: 8,
        fill: anyBad ? pathFill : THEME.white,
        stroke: pathColor,
        'stroke-width': 2.2
      })
    );
    svg.appendChild(
      svgEl('polygon', { points: '510,126 517,115 524,126', fill: 'none', stroke: THEME.amberDark, 'stroke-width': 1.6 })
    );
    svg.appendChild(
      svgEl('text', { x: 517, y: 63, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink }, 'REG2')
    );
    svg.appendChild(
      svgEl('text', { x: 517, y: 82, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: setupBad ? THEME.redDark : THEME.muted }, `t_SETUP: ${fmt(state.tSetup)} ns`)
    );
    svg.appendChild(
      svgEl('text', { x: 517, y: 98, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: holdBad ? THEME.redDark : THEME.muted }, `t_HOLD: ${fmt(state.tHold)} ns`)
    );

    // Shared CLK line
    svg.appendChild(svgEl('line', { x1: 38, y1: 154, x2: 517, y2: 154, stroke: THEME.amberDark, 'stroke-width': 2 }));
    svg.appendChild(svgEl('line', { x1: 83, y1: 126, x2: 83, y2: 154, stroke: THEME.amberDark, 'stroke-width': 2 }));
    svg.appendChild(svgEl('line', { x1: 517, y1: 126, x2: 517, y2: 154, stroke: THEME.amberDark, 'stroke-width': 2 }));
    svg.appendChild(
      svgEl('text', { x: 300, y: 148, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.amberDark }, `Shared CLK (t_CLK = ${fmt(state.tClk)} ns)`)
    );

    // HOLD & SETUP status pills inside SVG
    const badges = [
      {
        x: 38,
        w: 248,
        bad: holdBad,
        text: holdBad ? 'HOLD VIOLATED (Race-Through!)' : 'HOLD OK (No Race-Through)'
      },
      {
        x: 314,
        w: 248,
        bad: setupBad,
        text: setupBad ? 'SETUP VIOLATED (Clock Too Fast!)' : 'SETUP OK (Meets t_CLK)'
      }
    ];

    badges.forEach((b) => {
      svg.appendChild(
        svgEl('rect', {
          x: b.x,
          y: 174,
          width: b.w,
          height: 30,
          rx: 6,
          fill: b.bad ? THEME.redSoft : THEME.greenSoft,
          stroke: b.bad ? THEME.red : THEME.green,
          'stroke-width': 1.6
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: b.x + b.w / 2,
            y: 193,
            'text-anchor': 'middle',
            'font-size': '11',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: b.bad ? THEME.redDark : THEME.greenDark
          },
          b.text
        )
      );
    });

    schematicWrap.innerHTML = '';
    schematicWrap.append(svg);
  }

  function render() {
    const timing = checkSequentialTiming(state);
    const maxPd = maxLogicPd(state);

    renderSchematic(timing);

    const lines = [];
    if (state.tCdReg > state.tPdReg || state.tCdLogic > state.tPdLogic) {
      lines.push('Physical note: Contamination delay should satisfy $t_{CD} \\le t_{PD}$ for every component.');
    }

    lines.push(
      `Setup check: $t_{CLK} \\ge t_{PD,\\text{reg}} + t_{PD,\\text{logic}} + t_{\\text{SETUP}} \\implies ${fmt(state.tPdReg)} + ${fmt(state.tPdLogic)} + ${fmt(state.tSetup)} = ${fmt(timing.minTClk)}\\text{ ns}$ vs. $t_{CLK} = ${fmt(state.tClk)}\\text{ ns}$ (slack $= ${fmt(timing.setupSlack)}\\text{ ns}$) — ${timing.setupOk ? 'OK' : 'FAIL'}`
    );
    lines.push(
      `Logic delay budget: $t_{PD,\\text{logic},\\max} = t_{CLK} - t_{PD,\\text{reg}} - t_{\\text{SETUP}} = ${fmt(state.tClk)} - ${fmt(state.tPdReg)} - ${fmt(state.tSetup)} = ${fmt(maxPd)}\\text{ ns}$`
    );
    lines.push(
      `Hold check: $t_{CD,\\text{reg}} + t_{CD,\\text{logic}} \\ge t_{\\text{HOLD}} \\implies ${fmt(state.tCdReg)} + ${fmt(state.tCdLogic)} = ${fmt(timing.minHoldBudget)}\\text{ ns}$ vs. $t_{\\text{HOLD}} = ${fmt(state.tHold)}\\text{ ns}$ (slack $= ${fmt(timing.holdSlack)}\\text{ ns}$) — ${timing.holdOk ? 'OK' : 'FAIL'}`
    );

    if (!timing.holdOk) {
      lines.push('Hold failure insight: New data races through to REG2 before $t_{\\text{HOLD}}$ elapses. Slowing down $t_{CLK}$ will NOT fix a hold violation — increase $t_{CD,\\text{logic}}$ (e.g., add buffers) or reduce $t_{\\text{HOLD}}$.');
    } else if (!timing.setupOk) {
      lines.push('Setup failure insight: Signal arrives at REG2 too close to the next rising clock edge. Increase $t_{CLK}$ to at least $t_{CLK,\\min}$ or shorten the critical path $t_{PD,\\text{logic}}$.');
    }

    formulaBox.update(lines);

    const maxFreq = timing.minTClk > 0 ? `${fmt(1000 / timing.minTClk, 1)} MHz` : 'N/A';
    const curFreq = state.tClk > 0 ? `${fmt(1000 / state.tClk, 1)} MHz` : 'N/A';
    const overallStatus = timing.valid
      ? 'PASS (Valid)'
      : !timing.setupOk && !timing.holdOk
        ? 'FAIL (Setup & Hold)'
        : !timing.holdOk
          ? 'FAIL (Hold Race)'
          : 'FAIL (Setup Too Fast)';

    stats.update([
      { label: 'Max Safe Frequency', value: maxFreq },
      { label: 'Current Clock Freq', value: curFreq },
      { label: 'Overall Discipline', value: overallStatus },
      { label: 'Shift-Reg Safe (t_CD,logic=0)?', value: state.tCdReg >= state.tHold ? 'Yes' : 'No (Needs Buffer)' }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['reg_budget', 'input_budget'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex2')
  });

  function pickChallenges() {
    const p1 = pickRandom(BUDGET_PROBLEMS);
    const minCdLogic = Math.max(0, p1.tHold - p1.tCdReg);
    const minTClk = p1.tPdReg + p1.tPdLogic + p1.tSetup;

    const p2 = pickRandom(INPUT_TIMING_PROBLEMS);
    const expectedMaxPd = maxLogicPd(p2);
    const expectedInSetup = p2.tPdLogic + p2.tSetup;

    const inpMinCd = el('input', { type: 'text', placeholder: 'Min t_CD,logic (ns)', className: 'input-sm' });
    const inpMinClk = el('input', { type: 'text', placeholder: 'Min t_CLK (ns)', className: 'input-sm' });

    const inpMaxPd = el('input', { type: 'text', placeholder: 'Max t_PD,logic (ns)', className: 'input-sm' });
    const inpInSetup = el('input', { type: 'text', placeholder: 't_SETUP,in (ns)', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'reg_budget',
        prompt: `1) Register-to-Register Timing (c5s1v6): A synchronous path has t_CD,reg = ${p1.tCdReg} ns, t_PD,reg = ${p1.tPdReg} ns, t_PD,logic = ${p1.tPdLogic} ns, t_SETUP = ${p1.tSetup} ns, and t_HOLD = ${p1.tHold} ns. What is the minimum required t_CD,logic and the minimum clock period t_CLK,min (in ns)?`,
        controls: [inpMinCd, inpMinClk],
        check: () => {
          const r1 = checkNumeric(inpMinCd.value, minCdLogic, 0.01);
          const r2 = checkNumeric(inpMinClk.value, minTClk, 0.01);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! Hold requires t_CD,logic >= ${p1.tHold} - ${p1.tCdReg} = ${minCdLogic} ns, and Setup requires t_CLK >= ${p1.tPdReg} + ${p1.tPdLogic} + ${p1.tSetup} = ${minTClk} ns.`
            };
          }
          return {
            ok: false,
            msg: `Check both inequalities: t_CD,logic >= max(0, t_HOLD - t_CD,reg), and t_CLK,min = t_PD,reg + t_PD,logic + t_SETUP.`
          };
        }
      },
      {
        key: 'input_budget',
        prompt: `2) Logic Budget & External Input Setup (c5s1v6): A system uses t_CLK = ${p2.tClk} ns, t_PD,reg = ${p2.tPdReg} ns, t_SETUP = ${p2.tSetup} ns, and a logic block with t_PD,logic = ${p2.tPdLogic} ns. Enter (a) the maximum allowed t_PD,logic for the given t_CLK and (b) the external input setup time t_SETUP,in required before the rising clock edge (in ns):`,
        controls: [inpMaxPd, inpInSetup],
        check: () => {
          const r1 = checkNumeric(inpMaxPd.value, expectedMaxPd, 0.01);
          const r2 = checkNumeric(inpInSetup.value, expectedInSetup, 0.01);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! Max logic delay = ${p2.tClk} - ${p2.tPdReg} - ${p2.tSetup} = ${expectedMaxPd} ns, and external input setup time t_SETUP,in = ${p2.tPdLogic} + ${p2.tSetup} = ${expectedInSetup} ns.`
            };
          }
          return {
            ok: false,
            msg: `Check formulas: t_PD,logic,max = t_CLK - t_PD,reg - t_SETUP, and external input setup time t_SETUP,in = t_PD,logic + t_SETUP.`
          };
        }
      }
    ]);
  }

  const workbenchGrid = el('div', { className: 'vtc-grid' }, [schematicWrap, controlsCard]);
  root.append(presetBar.el, workbenchGrid, formulaBox.el, stats.el, challenges.el);
  render();
  pickChallenges();
}
