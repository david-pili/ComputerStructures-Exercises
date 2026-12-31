/* Exercise 1: Dynamic Power (C V_DD^2 f) & Adder Architecture Tradeoff Lab (c8s1v1 - c8s1v5) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { computeDynamicPower, computeAdderMetrics } from '../../core/timing.js';
import { createFormulaBox, createStatCards, createToggleBar, createChallengeGroup } from '../../components/ui.js';

const TDP_BUDGET_W = 100;
const PWR_PX = 56;
const PWR_PY = 20;
const PWR_W = 340;
const PWR_H = 190;
const PWR_VMAX = 3.5;

const POWER_PRESETS = [
  { id: 'lec', label: 'Lecture CPU (100 W)', alpha: 1.0, capNf: 100, Vdd: 1.0, fGhz: 1.0 },
  { id: 'mobile', label: 'Clock-Gated Mobile', alpha: 0.25, capNf: 100, Vdd: 0.8, fGhz: 1.0 },
  { id: 'legacy', label: '3.3V Legacy Process', alpha: 0.5, capNf: 20, Vdd: 3.3, fGhz: 0.5 },
  { id: 'break-oc', label: 'Break It: Overclocking vs. V_DD Scaling', alpha: 1.0, capNf: 100, Vdd: 1.5, fGhz: 2.5, variant: 'ghost' }
];

const POWER_SLIDER_DEFS = [
  { key: 'alpha', label: 'alpha', min: 0.05, max: 1.0, step: 0.05, unit: '' },
  { key: 'capNf', label: 'C (nF)', min: 10, max: 200, step: 5, unit: ' nF' },
  { key: 'Vdd', label: 'V_DD', min: 0.5, max: 3.5, step: 0.1, unit: ' V' },
  { key: 'fGhz', label: 'f (GHz)', min: 0.2, max: 4.0, step: 0.1, unit: ' GHz' }
];

const ADDER_WIDTHS = [8, 16, 32, 64];
const ADDER_BLOCK_SIZES = [1, 2, 4, 8, 16];
const ADDER_XMAX = 200;
const ADDER_YMAX = 140;
const ADDER_PX = 58;
const ADDER_PY = 22;
const ADDER_W = 376;
const ADDER_H = 204;

const ADDER_ARCHS = [
  {
    type: 'ripple',
    short: 'RCA',
    label: 'Ripple-Carry',
    color: THEME.red,
    order: 'O(N) delay, O(N) area',
    note: 'Carries ripple serially from bit 0 to N-1; compact area but linear critical path.'
  },
  {
    type: 'carry-select',
    short: 'CSA',
    label: 'Carry-Select',
    color: THEME.blue,
    order: 'O(B + N/B) delay',
    note: 'Precomputes carry-in 0 and 1 per B-bit block in parallel, trading duplicate upper FAs + MUXes for speed.'
  },
  {
    type: 'carry-lookahead',
    short: 'CLA',
    label: 'Carry-Lookahead',
    color: THEME.green,
    order: 'O(log N) delay, O(N) area',
    note: 'GP tree up and C tree down compute all carries in 2*ceil(log2 N) gate delays.'
  }
];

const POWER_CHALLENGE_POOL = [
  { alpha: 1.0, capNf: 100, Vdd1: 1.0, f1: 1.0, Vdd2: 1.5, f2: 2.0 },
  { alpha: 0.5, capNf: 80, Vdd1: 2.0, f1: 0.5, Vdd2: 1.0, f2: 1.0 },
  { alpha: 0.4, capNf: 50, Vdd1: 1.0, f1: 1.5, Vdd2: 1.2, f2: 2.5 },
  { alpha: 0.25, capNf: 120, Vdd1: 3.0, f1: 0.4, Vdd2: 1.0, f2: 1.2 },
  { alpha: 0.5, capNf: 40, Vdd1: 1.2, f1: 1.0, Vdd2: 0.8, f2: 1.5 }
];

const ADDER_CHALLENGE_POOL = [
  { width: 32, blockSize: 4 },
  { width: 32, blockSize: 8 },
  { width: 16, blockSize: 4 },
  { width: 64, blockSize: 8 },
  { width: 64, blockSize: 4 }
];

function nicePowerCeil(val) {
  const candidates = [150, 200, 300, 500, 800, 1200, 2000, 3500, 5000, 10000];
  for (let i = 0; i < candidates.length; i++) {
    if (val <= candidates[i]) return candidates[i];
  }
  return Math.ceil(val / 1000) * 1000;
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const powerState = {
    alpha: 1.0,
    capNf: 100,
    Vdd: 1.0,
    fGhz: 1.0,
    presetId: 'lec'
  };

  const adderState = {
    width: 32,
    blockSize: 4,
    focusedArch: null,
    breakWorstCase: false
  };

  /* ------------------------------------------------------------------------
   * Part A: Dynamic Power Explorer (C V_DD^2 f)
   * ------------------------------------------------------------------------ */
  const presetButtons = new Map();
  const presetBar = el(
    'div',
    { className: 'toolbar' },
    POWER_PRESETS.map((p) => {
      const b = btn(
        p.label,
        () => applyPowerPreset(p),
        { variant: p.variant || undefined, active: p.id === powerState.presetId }
      );
      presetButtons.set(p.id, b);
      return b;
    })
  );

  const powerControlsPanel = el('div', { className: 'panel' });
  const sliderRefs = {};

  POWER_SLIDER_DEFS.forEach(({ key, label, min, max, step, unit }) => {
    const inp = el('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(powerState[key]),
      'aria-label': label
    });
    const readout = el('span', { className: 'mono text-right', textContent: `${fmt(powerState[key], 2)}${unit}` });
    inp.addEventListener('input', () => {
      powerState[key] = Number(inp.value);
      powerState.presetId = null;
      readout.textContent = `${fmt(powerState[key], 2)}${unit}`;
      presetButtons.forEach((b) => b.classList.remove('btn-active'));
      renderPower();
    });
    sliderRefs[key] = { inp, readout, unit };
    powerControlsPanel.append(el('div', { className: 'slider-row' }, [el('strong', { textContent: label }), inp, readout]));
  });

  const powerSvgWrap = el('div', { className: 'svg-wrap' });
  const powerLegend = el('div', { className: 'kmap-group-legend mt-xs' }, [
    el('span', { className: 'badge-err', textContent: 'Solid Curve: Quadratic V_DD^2 Scaling' }),
    el('span', { className: 'gate-pill', textContent: 'Blue Dashed: Linear f Scaling (from 1V)' }),
    el('span', { className: 'badge-warn', textContent: '100 W TDP Limit' })
  ]);
  const powerStats = createStatCards();
  const powerDiag = el('div', { className: 'feedback' });
  const powerFormula = createFormulaBox();

  const powerGrid = el('div', { className: 'vtc-grid' }, [
    el('div', null, [powerSvgWrap, powerLegend]),
    el('div', null, [powerControlsPanel, powerStats.el, powerDiag])
  ]);

  const powerPanel = el('section', { className: 'panel' }, [
    el('h4', { className: 'panel-title', textContent: 'Part A: Dynamic Power Explorer (Click curve or adjust sliders)' }),
    presetBar,
    powerGrid,
    powerFormula.el
  ]);

  function applyPowerPreset(preset) {
    powerState.alpha = preset.alpha;
    powerState.capNf = preset.capNf;
    powerState.Vdd = preset.Vdd;
    powerState.fGhz = preset.fGhz;
    powerState.presetId = preset.id;
    Object.keys(sliderRefs).forEach((k) => {
      sliderRefs[k].inp.value = String(powerState[k]);
      sliderRefs[k].readout.textContent = `${fmt(powerState[k], 2)}${sliderRefs[k].unit}`;
    });
    presetButtons.forEach((b, id) => b.classList.toggle('btn-active', id === preset.id));
    renderPower();
  }

  function renderPowerSvg(currentP) {
    const { alpha, capNf, Vdd, fGhz } = powerState;
    const C = capNf * 1e-9;
    const f = fGhz * 1e9;
    const pMaxQuad = computeDynamicPower({ alpha, C, Vdd: PWR_VMAX, f });
    const pMaxLin = computeDynamicPower({ alpha, C, Vdd: 1.0, f: f * PWR_VMAX });
    const yMax = nicePowerCeil(Math.max(TDP_BUDGET_W * 1.2, currentP * 1.15, pMaxQuad * 0.85, pMaxLin));

    const xOf = (v) => PWR_PX + (Math.max(0, Math.min(PWR_VMAX, v)) / PWR_VMAX) * PWR_W;
    const yOf = (p) => PWR_PY + PWR_H - (Math.max(0, Math.min(yMax, p)) / yMax) * PWR_H;

    const svg = svgEl('svg', { viewBox: '0 0 420 260', width: '100%', height: '260', class: 'centered-svg' });

    svg.appendChild(
      svgEl('rect', {
        x: PWR_PX,
        y: PWR_PY,
        width: PWR_W,
        height: PWR_H,
        fill: THEME.white,
        stroke: THEME.slate,
        'stroke-width': '1.5'
      })
    );

    // Horizontal grid ticks
    for (let i = 0; i <= 4; i++) {
      const pTick = (yMax * i) / 4;
      const gy = yOf(pTick);
      if (i > 0 && i < 4) {
        svg.appendChild(svgEl('line', { x1: PWR_PX, y1: gy, x2: PWR_PX + PWR_W, y2: gy, stroke: THEME.gridLine, 'stroke-width': '1' }));
      }
      svg.appendChild(svgEl('text', { x: PWR_PX - 7, y: gy + 4, 'text-anchor': 'end', 'font-size': '10', fill: THEME.muted }, `${Math.round(pTick)}`));
    }

    // Vertical grid ticks (V_DD)
    for (let v = 0; v <= 3.5; v += 0.5) {
      const gx = xOf(v);
      if (v > 0 && v < 3.5) {
        svg.appendChild(svgEl('line', { x1: gx, y1: PWR_PY, x2: gx, y2: PWR_PY + PWR_H, stroke: THEME.gridLine, 'stroke-width': '1' }));
      }
      svg.appendChild(svgEl('text', { x: gx, y: PWR_PY + PWR_H + 15, 'text-anchor': 'middle', 'font-size': '10', fill: THEME.muted }, fmt(v, 1)));
    }

    // 100 W TDP thermal limit line
    const yTdp = yOf(TDP_BUDGET_W);
    svg.appendChild(
      svgEl('line', {
        x1: PWR_PX,
        y1: yTdp,
        x2: PWR_PX + PWR_W,
        y2: yTdp,
        stroke: THEME.amberEdge,
        'stroke-width': '1.5',
        'stroke-dasharray': '5,4'
      })
    );
    svg.appendChild(
      svgEl('text', { x: PWR_PX + 6, y: yTdp - 5, 'font-size': '10', 'font-weight': '700', fill: THEME.amberDark }, '100 W TDP')
    );

    // Linear frequency-scaling reference line (holding V_DD = 1.0 V, scaling f by V/1.0)
    const linPts = [];
    for (let i = 0; i <= 35; i++) {
      const v = (i / 35) * PWR_VMAX;
      const pLin = computeDynamicPower({ alpha, C, Vdd: 1.0, f: f * v });
      if (pLin <= yMax * 1.05) {
        linPts.push(`${xOf(v).toFixed(1)},${yOf(pLin).toFixed(1)}`);
      }
    }
    if (linPts.length >= 2) {
      svg.appendChild(
        svgEl('polyline', {
          points: linPts.join(' '),
          fill: 'none',
          stroke: THEME.blue,
          'stroke-width': '2',
          'stroke-dasharray': '6,4'
        })
      );
    }

    // Quadratic V_DD^2 power curve
    const quadPts = [];
    for (let i = 0; i <= 70; i++) {
      const v = (i / 70) * PWR_VMAX;
      const pv = computeDynamicPower({ alpha, C, Vdd: v, f });
      if (pv <= yMax) {
        quadPts.push(`${xOf(v).toFixed(1)},${yOf(pv).toFixed(1)}`);
      } else {
        const vClip = Math.sqrt(yMax / Math.max(1e-12, alpha * C * f));
        if (vClip <= PWR_VMAX) {
          quadPts.push(`${xOf(vClip).toFixed(1)},${yOf(yMax).toFixed(1)}`);
        }
        break;
      }
    }
    if (quadPts.length >= 2) {
      svg.appendChild(
        svgEl('polyline', {
          points: quadPts.join(' '),
          fill: 'none',
          stroke: THEME.red,
          'stroke-width': '2.8'
        })
      );
    }

    // Operating point marker
    const px = xOf(Vdd);
    const py = yOf(currentP);
    const overTdp = currentP > TDP_BUDGET_W + 1e-6;
    svg.appendChild(svgEl('line', { x1: px, y1: PWR_PY + PWR_H, x2: px, y2: py, stroke: THEME.slate, 'stroke-width': '1.2', 'stroke-dasharray': '3,3' }));
    svg.appendChild(svgEl('line', { x1: PWR_PX, y1: py, x2: px, y2: py, stroke: THEME.slate, 'stroke-width': '1.2', 'stroke-dasharray': '3,3' }));
    svg.appendChild(
      svgEl('circle', {
        cx: px,
        cy: py,
        r: 6,
        fill: overTdp ? THEME.red : THEME.green,
        stroke: THEME.white,
        'stroke-width': '2'
      })
    );
    const lblX = Vdd > 2.4 ? px - 9 : px + 9;
    const anchor = Vdd > 2.4 ? 'end' : 'start';
    const lblY = py < PWR_PY + 20 ? py + 15 : py - 8;
    svg.appendChild(
      svgEl(
        'text',
        { x: lblX, y: lblY, 'text-anchor': anchor, 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: overTdp ? THEME.redDark : THEME.greenDark },
        `(${fmt(Vdd, 1)}V, ${fmt(currentP, 1)}W)`
      )
    );

    // Axis titles
    svg.appendChild(
      svgEl('text', { x: PWR_PX + PWR_W / 2, y: 248, 'text-anchor': 'middle', 'font-size': '11.5', 'font-weight': '700', fill: THEME.text }, 'Supply Voltage V_DD (V)')
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 16, y: PWR_PY + PWR_H / 2, 'text-anchor': 'middle', 'font-size': '11.5', 'font-weight': '700', fill: THEME.text, transform: `rotate(-90 16 ${PWR_PY + PWR_H / 2})` },
        'Dynamic Power P (W)'
      )
    );

    svg.addEventListener('click', (ev) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((ev.clientX - rect.left) / rect.width) * 420;
      const rawV = ((svgX - PWR_PX) / PWR_W) * PWR_VMAX;
      const clamped = Math.max(0.5, Math.min(3.5, Math.round(rawV * 10) / 10));
      powerState.Vdd = clamped;
      powerState.presetId = null;
      sliderRefs.Vdd.inp.value = String(clamped);
      sliderRefs.Vdd.readout.textContent = `${fmt(clamped, 2)} V`;
      presetButtons.forEach((b) => b.classList.remove('btn-active'));
      renderPower();
    });

    powerSvgWrap.innerHTML = '';
    powerSvgWrap.append(svg);
  }

  function renderPower() {
    const { alpha, capNf, Vdd, fGhz, presetId } = powerState;
    const C = capNf * 1e-9;
    const f = fGhz * 1e9;
    const P = computeDynamicPower({ alpha, C, Vdd, f });
    const energyNj = alpha * capNf * Vdd * Vdd;
    const vddFactor = Vdd * Vdd;

    renderPowerSvg(P);

    let thermalLabel = 'Within 100 W TDP';
    if (P > TDP_BUDGET_W + 1e-6) thermalLabel = 'OVER 100 W TDP';
    else if (P <= 25) thermalLabel = 'Mobile / Low Power';

    powerStats.update([
      { label: 'Thermal Regime', value: thermalLabel },
      { label: 'Energy / Cycle', value: `${fmt(energyNj, 2)} nJ` },
      { label: 'V_DD^2 Multiplier', value: `${fmt(vddFactor, 2)}x vs 1V` }
    ]);

    if (presetId === 'break-oc' || P > TDP_BUDGET_W + 1e-6) {
      powerDiag.className = 'feedback show err';
      powerDiag.textContent =
        `Thermal limit exceeded (${fmt(P, 2)} W > 100 W TDP): raising V_DD to ${fmt(Vdd, 2)} V multiplies power by V_DD^2 = ${fmt(vddFactor, 2)}x, compounding with f = ${fmt(fGhz, 1)} GHz. Reducing V_DD or gating alpha cuts dissipation rapidly.`;
    } else {
      powerDiag.className = 'feedback';
      powerDiag.textContent = '';
    }

    powerFormula.update([
      `Dynamic power: $P_{\\text{dyn}} = \\alpha \\cdot C \\cdot V_{DD}^2 \\cdot f = ${fmt(alpha, 2)} \\cdot (${fmt(capNf, 0)}\\text{ nF}) \\cdot (${fmt(Vdd, 2)}\\text{ V})^2 \\cdot (${fmt(fGhz, 1)}\\text{ GHz}) = ${fmt(P, 2)}\\text{ W}$`
    ]);
  }

  /* ------------------------------------------------------------------------
   * Part B: Adder Architecture Comparator (Ripple, Carry-Select, Lookahead)
   * ------------------------------------------------------------------------ */
  const widthBar = createToggleBar(
    ADDER_WIDTHS.map((w) => ({ value: w, label: `${w}-bit` })),
    {
      initialValue: adderState.width,
      onSelect: (w) => {
        adderState.width = w;
        if (adderState.blockSize > w) {
          adderState.blockSize = w;
          blockSelect.value = String(w);
        }
        Array.from(blockSelect.options).forEach((opt) => {
          opt.disabled = Number(opt.value) > w;
        });
        adderState.breakWorstCase = false;
        renderAdders();
      }
    }
  );

  const blockSelect = el(
    'select',
    { id: 'adder-block-select', 'aria-label': 'Carry-select block size B' },
    ADDER_BLOCK_SIZES.map((b) => {
      const opt = el('option', { value: String(b), textContent: `B = ${b}` });
      if (b === adderState.blockSize) opt.selected = true;
      return opt;
    })
  );
  blockSelect.addEventListener('change', () => {
    adderState.blockSize = Number(blockSelect.value);
    adderState.breakWorstCase = false;
    renderAdders();
  });

  const breakRippleBtn = btn(
    'Break It: Ripple Worst-Case (-1 + 1)',
    () => {
      adderState.width = 64;
      adderState.focusedArch = 'ripple';
      adderState.breakWorstCase = true;
      widthBar.setActive(64);
      Array.from(blockSelect.options).forEach((opt) => {
        opt.disabled = Number(opt.value) > 64;
      });
      renderAdders();
    },
    { variant: 'ghost' }
  );

  const adderToolbar = el('div', { className: 'toolbar' }, [
    el('span', { className: 'inline-label' }, ['Width N:', widthBar.el]),
    el('label', { className: 'inline-label', for: 'adder-block-select' }, ['Carry-Select Block:', blockSelect]),
    breakRippleBtn
  ]);

  const adderSvgWrap = el('div', { className: 'svg-wrap' });
  const adderLegend = el('div', { className: 'kmap-group-legend mt-xs' }, [
    el('span', { className: 'badge-err', textContent: 'Ripple-Carry O(N)' }),
    el('span', { className: 'badge-warn', textContent: 'Carry-Select O(B + N/B)' }),
    el('span', { className: 'badge-ok', textContent: 'Carry-Lookahead O(log N)' })
  ]);
  const adderStats = createStatCards();
  const adderDiag = el('div', { className: 'feedback' });
  const adderFormula = createFormulaBox();

  const adderGrid = el('div', { className: 'vtc-grid' }, [
    el('div', null, [adderSvgWrap, adderLegend]),
    el('div', null, [adderStats.el, adderDiag])
  ]);

  const adderPanel = el('section', { className: 'panel' }, [
    el('h4', { className: 'panel-title', textContent: 'Part B: Adder Architecture Comparator (Click any architecture point on chart)' }),
    adderToolbar,
    adderGrid,
    adderFormula.el
  ]);

  function renderAdderSvg(metricsByType) {
    const { width, blockSize, focusedArch } = adderState;
    const xOf = (a) => ADDER_PX + (Math.max(0, Math.min(ADDER_XMAX, a)) / ADDER_XMAX) * ADDER_W;
    const yOf = (t) => ADDER_PY + ADDER_H - (Math.max(0, Math.min(ADDER_YMAX, t)) / ADDER_YMAX) * ADDER_H;

    const svg = svgEl('svg', { viewBox: '0 0 475 270', width: '100%', height: '270', class: 'centered-svg' });

    svg.appendChild(
      svgEl('rect', {
        x: ADDER_PX,
        y: ADDER_PY,
        width: ADDER_W,
        height: ADDER_H,
        fill: THEME.white,
        stroke: THEME.slate,
        'stroke-width': '1.5'
      })
    );

    // Grid lines
    for (let x = 0; x <= ADDER_XMAX; x += 50) {
      const gx = xOf(x);
      if (x > 0 && x < ADDER_XMAX) {
        svg.appendChild(svgEl('line', { x1: gx, y1: ADDER_PY, x2: gx, y2: ADDER_PY + ADDER_H, stroke: THEME.gridLine, 'stroke-width': '1' }));
      }
      svg.appendChild(svgEl('text', { x: gx, y: ADDER_PY + ADDER_H + 15, 'text-anchor': 'middle', 'font-size': '10', fill: THEME.muted }, `${x}`));
    }
    for (let y = 0; y <= ADDER_YMAX; y += 35) {
      const gy = yOf(y);
      if (y > 0 && y < ADDER_YMAX) {
        svg.appendChild(svgEl('line', { x1: ADDER_PX, y1: gy, x2: ADDER_PX + ADDER_W, y2: gy, stroke: THEME.gridLine, 'stroke-width': '1' }));
      }
      svg.appendChild(svgEl('text', { x: ADDER_PX - 7, y: gy + 4, 'text-anchor': 'end', 'font-size': '10', fill: THEME.muted }, `${y}`));
    }

    // Scaling trajectories across N in {8, 16, 32, 64}
    ADDER_ARCHS.forEach((arch) => {
      const isFocused = focusedArch === arch.type;
      const pts = ADDER_WIDTHS.map((w) => {
        const m = computeAdderMetrics({ width: w, type: arch.type, blockSize: Math.min(blockSize, w) });
        return { w, m, cx: xOf(m.area), cy: yOf(m.tpd) };
      });
      svg.appendChild(
        svgEl('polyline', {
          points: pts.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' '),
          fill: 'none',
          stroke: arch.color,
          'stroke-width': isFocused ? '2.5' : '1.5',
          'stroke-dasharray': isFocused ? null : '4,4',
          opacity: focusedArch && !isFocused ? '0.45' : '0.9'
        })
      );

      pts.forEach((p) => {
        if (p.w !== width) {
          svg.appendChild(
            svgEl('circle', {
              cx: p.cx,
              cy: p.cy,
              r: 3.2,
              fill: THEME.white,
              stroke: arch.color,
              'stroke-width': '1.5',
              opacity: focusedArch && !isFocused ? '0.45' : '0.85'
            })
          );
        }
      });
    });

    // Active N clickable markers
    ADDER_ARCHS.forEach((arch, idx) => {
      const m = metricsByType[arch.type];
      const cx = xOf(m.area);
      const cy = yOf(m.tpd);
      const isFocused = focusedArch === arch.type;

      const g = svgEl('g', { cursor: 'pointer' });
      g.addEventListener('click', () => {
        adderState.focusedArch = adderState.focusedArch === arch.type ? null : arch.type;
        adderState.breakWorstCase = false;
        renderAdders();
      });

      g.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: isFocused ? 8.5 : 6.5,
          fill: arch.color,
          stroke: isFocused ? THEME.ink : THEME.white,
          'stroke-width': isFocused ? '2.5' : '2'
        })
      );

      const dx = cx > ADDER_PX + ADDER_W - 125 ? -10 : 10;
      const anchor = dx < 0 ? 'end' : 'start';
      let dy = -9;
      if (arch.type === 'carry-lookahead') {
        dy = -8;
      } else if (arch.type === 'carry-select') {
        dy = -20;
      } else if (cy >= 90) {
        dy = -34;
      }
      g.appendChild(
        svgEl(
          'text',
          {
            x: cx + dx,
            y: cy + dy,
            'text-anchor': anchor,
            'font-size': '10.5',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: arch.color
          },
          `${arch.short} (A=${fmt(m.area, 1)}, t=${m.tpd})`
        )
      );
      svg.appendChild(g);
    });

    // Axis labels
    svg.appendChild(
      svgEl('text', { x: ADDER_PX + ADDER_W / 2, y: 256, 'text-anchor': 'middle', 'font-size': '11.5', 'font-weight': '700', fill: THEME.text }, 'Hardware Area (FA Equivalents)')
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 16, y: ADDER_PY + ADDER_H / 2, 'text-anchor': 'middle', 'font-size': '11.5', 'font-weight': '700', fill: THEME.text, transform: `rotate(-90 16 ${ADDER_PY + ADDER_H / 2})` },
        'Propagation Delay t_PD (gates)'
      )
    );

    adderSvgWrap.innerHTML = '';
    adderSvgWrap.append(svg);
  }

  function renderAdders() {
    const { width, blockSize, focusedArch, breakWorstCase } = adderState;
    const rca = computeAdderMetrics({ width, type: 'ripple', blockSize });
    const csa = computeAdderMetrics({ width, type: 'carry-select', blockSize });
    const cla = computeAdderMetrics({ width, type: 'carry-lookahead', blockSize });
    const metricsByType = { ripple: rca, 'carry-select': csa, 'carry-lookahead': cla };

    renderAdderSvg(metricsByType);

    const fastest = [rca, csa, cla].reduce((best, cur) => (cur.tpd < best.tpd ? cur : best), rca);
    const fastestName = ADDER_ARCHS.find((a) => a.type === fastest.type).label;
    const claSpeedup = rca.tpd / cla.tpd;
    const areaDelayRatio = (cla.area * cla.tpd) / (rca.area * rca.tpd);

    adderStats.update([
      { label: 'Fastest Design', value: fastestName },
      { label: 'CLA vs. RCA Speedup', value: `${fmt(claSpeedup, 2)}x` },
      { label: 'Area-Delay (CLA/RCA)', value: `${fmt(areaDelayRatio, 2)}x` }
    ]);

    if (breakWorstCase) {
      adderDiag.className = 'feedback show err';
      adderDiag.textContent =
        `Worst-case ripple carry (N = ${width}, A = -1, B = +1): every full adder from bit 0 to ${width - 1} waits on the previous carry-out, yielding t_PD = ${rca.tpd} gate delays vs. ${cla.tpd} for Carry-Lookahead (${fmt(claSpeedup, 2)}x slower)!`;
    } else if (focusedArch) {
      const meta = ADDER_ARCHS.find((a) => a.type === focusedArch);
      adderDiag.className = 'feedback show info';
      adderDiag.textContent = `${meta.label} (${meta.order}): ${meta.note}`;
    } else {
      adderDiag.className = 'feedback';
      adderDiag.textContent = '';
    }

    const firstBlock = Math.min(blockSize, width);
    const upperBits = Math.max(0, width - firstBlock);
    const muxPart = csa.stagesOrBlocks <= 1
      ? `${width}`
      : `${width} + ${upperBits} + 0.5(${upperBits} + ${csa.stagesOrBlocks - 1}) = ${fmt(csa.area, 1)}`;

    adderFormula.update([
      `Ripple-Carry ($N=${width}$): $t_{PD} = ${width} \\cdot 2 = ${rca.tpd}$ gates | $\\text{Area} = ${rca.area}$ FA units`,
      `Carry-Select ($K = \\lceil ${width}/${blockSize} \\rceil = ${csa.stagesOrBlocks}$ blocks): $t_{PD} = ${blockSize} \\cdot 2 + ${Math.max(0, csa.stagesOrBlocks - 1)} \\cdot 1 = ${csa.tpd}$ gates | $\\text{Area} = ${muxPart}$`,
      `Carry-Lookahead ($L = ${cla.stagesOrBlocks}$ tree levels): $t_{PD} = 2 \\cdot ${cla.stagesOrBlocks} \\cdot 1 = ${cla.tpd}$ gates | $\\text{Area} = ${width} + ${Math.max(0, width - 1)} = ${cla.area}$`
    ]);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 challenges -> markDone('ex1'))
   * ------------------------------------------------------------------------ */
  let curPowerProb = POWER_CHALLENGE_POOL[0];
  let curAdderProb = ADDER_CHALLENGE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['power', 'adder'],
    onNewProblems: () => {
      curPowerProb = pickRandom(POWER_CHALLENGE_POOL);
      curAdderProb = pickRandom(ADDER_CHALLENGE_POOL);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const p1Exp = computeDynamicPower({
      alpha: curPowerProb.alpha,
      C: curPowerProb.capNf * 1e-9,
      Vdd: curPowerProb.Vdd1,
      f: curPowerProb.f1 * 1e9
    });
    const p2Exp = computeDynamicPower({
      alpha: curPowerProb.alpha,
      C: curPowerProb.capNf * 1e-9,
      Vdd: curPowerProb.Vdd2,
      f: curPowerProb.f2 * 1e9
    });

    const inpP1 = el('input', { type: 'text', placeholder: 'P_1 (W)', className: 'input-sm' });
    const inpP2 = el('input', { type: 'text', placeholder: 'P_2 (W)', className: 'input-sm' });

    const csaExp = computeAdderMetrics({ width: curAdderProb.width, type: 'carry-select', blockSize: curAdderProb.blockSize });
    const claExp = computeAdderMetrics({ width: curAdderProb.width, type: 'carry-lookahead', blockSize: curAdderProb.blockSize });

    const inpCsaTpd = el('input', { type: 'text', placeholder: 'CSA t_PD', className: 'input-sm' });
    const inpClaTpd = el('input', { type: 'text', placeholder: 'CLA t_PD', className: 'input-sm' });
    const inpClaArea = el('input', { type: 'text', placeholder: 'CLA Area', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'power',
        prompt: `1) Dynamic Power Scaling: A chip has activity factor alpha = ${fmt(curPowerProb.alpha, 2)} and C = ${curPowerProb.capNf} nF. Compute P_1 (W) at V_DD = ${fmt(curPowerProb.Vdd1, 1)} V, f = ${fmt(curPowerProb.f1, 1)} GHz, and P_2 (W) after scaling to V_DD' = ${fmt(curPowerProb.Vdd2, 1)} V, f' = ${fmt(curPowerProb.f2, 1)} GHz:`,
        controls: [inpP1, inpP2],
        check: () => {
          const r1 = checkNumeric(inpP1.value, p1Exp, 0.05);
          const r2 = checkNumeric(inpP2.value, p2Exp, 0.05);
          if (r1.ok && r2.ok) {
            return { ok: true, msg: `Correct! P_1 = ${fmt(p1Exp, 2)} W and P_2 = ${fmt(p2Exp, 2)} W.` };
          }
          return {
            ok: false,
            msg: 'Check P = alpha * C_nF * V_DD^2 * f_GHz (remember V_DD is squared!).'
          };
        }
      },
      {
        key: 'adder',
        prompt: `2) Adder Delay & Area (t_FA = 2, t_MUX = 1, t_gate = 1): For N = ${curAdderProb.width} bits with Carry-Select block size B = ${curAdderProb.blockSize}, enter Carry-Select t_PD, Carry-Lookahead t_PD, and Carry-Lookahead Area:`,
        controls: [inpCsaTpd, inpClaTpd, inpClaArea],
        check: () => {
          const r1 = checkNumeric(inpCsaTpd.value, csaExp.tpd, 0.01);
          const r2 = checkNumeric(inpClaTpd.value, claExp.tpd, 0.01);
          const r3 = checkNumeric(inpClaArea.value, claExp.area, 0.01);
          if (r1.ok && r2.ok && r3.ok) {
            return {
              ok: true,
              msg: `Correct! CSA t_PD = ${csaExp.tpd} gates, CLA t_PD = ${claExp.tpd} gates, CLA Area = ${claExp.area} FA units.`
            };
          }
          return {
            ok: false,
            msg: 'Check CSA t_PD = B*t_FA + (ceil(N/B) - 1)*t_MUX, CLA t_PD = 2*ceil(log2 N)*t_gate, and CLA Area = 2N - 1.'
          };
        }
      }
    ]);
  }

  root.append(powerPanel, adderPanel, challenges.el);
  renderPower();
  renderAdders();
  renderChallenges();
}
