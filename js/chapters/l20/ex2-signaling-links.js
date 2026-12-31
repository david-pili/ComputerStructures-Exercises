/* Exercise 2: Transmission-Line Termination & 8b/10b Serial Link Lab (c20s1v1, c20s1v2, c20s1v4, c20s1v5) */
import { el, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { computeWirePropagation, computeSerialLinkRate } from '../../core/concurrency.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const WIRE_PRESETS = [
  { id: 'matched', label: 'Matched PCB (50 Ω, 18 cm)', lengthCm: 18, speedCmPerNs: 18, z0: 50, rTerm: 50, bitPeriodNs: 2.0 },
  { id: 'mismatch', label: 'Mismatched Load (150 Ω)', lengthCm: 27, speedCmPerNs: 18, z0: 50, rTerm: 150, bitPeriodNs: 2.0 },
  { id: 'open_break', label: 'Break It: Unterminated Open (∞)', lengthCm: 27, speedCmPerNs: 18, z0: 50, rTerm: Infinity, bitPeriodNs: 1.5 },
  { id: 'short_break', label: 'Break It: Shorted End (0 Ω)', lengthCm: 18, speedCmPerNs: 18, z0: 50, rTerm: 0, bitPeriodNs: 1.5 }
];

const RTERM_OPTIONS = [
  { value: '50', label: '50 Ω (Matched to Z0=50)' },
  { value: '100', label: '100 Ω (Matched to Z0=100)' },
  { value: '150', label: '150 Ω (High mismatch)' },
  { value: '25', label: '25 Ω (Low mismatch)' },
  { value: '0', label: '0 Ω (Short to GND)' },
  { value: 'open', label: '∞ Ω (Unterminated Open)' }
];

const LINK_PRESETS = [
  { id: 'pcie_x8', label: 'PCIe v2 x8 (5 Gb/s, 8b/10b)', lanes: 8, rawGbps: 5, coded: true },
  { id: 'pcie_x1', label: 'PCIe v2 x1 (5 Gb/s, 8b/10b)', lanes: 1, rawGbps: 5, coded: true },
  { id: 'qpi_x20', label: 'QPI x20 (6.4 Gb/s)', lanes: 20, rawGbps: 6.4, coded: true },
  { id: 'uncoded_break', label: 'Break It: Uncoded 0x00 Stream', lanes: 8, rawGbps: 5, coded: false }
];

const WIRE_CHALLENGE_POOL = [
  { lengthCm: 36, speedCmPerNs: 18, z0: 50, rTerm: 50 },
  { lengthCm: 27, speedCmPerNs: 18, z0: 50, rTerm: 150 },
  { lengthCm: 45, speedCmPerNs: 18, z0: 50, rTerm: 100 },
  { lengthCm: 18, speedCmPerNs: 18, z0: 50, rTerm: Infinity },
  { lengthCm: 36, speedCmPerNs: 18, z0: 100, rTerm: 50 },
  { lengthCm: 54, speedCmPerNs: 18, z0: 50, rTerm: 0 }
];

const LINK_CHALLENGE_POOL = [
  { lanes: 8, rawGbps: 5, codingEfficiency: 0.8 },
  { lanes: 4, rawGbps: 5, codingEfficiency: 0.8 },
  { lanes: 16, rawGbps: 5, codingEfficiency: 0.8 },
  { lanes: 2, rawGbps: 2.5, codingEfficiency: 0.8 },
  { lanes: 1, rawGbps: 5, codingEfficiency: 0.8 }
];

const WIRE_SVG_W = 480;
const WIRE_SVG_H = 248;
const LINK_SVG_W = 480;
const LINK_SVG_H = 192;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function rTermToSelectVal(rt) {
  if (rt === Infinity || rt === 'open') return 'open';
  const s = String(rt);
  return RTERM_OPTIONS.some((o) => o.value === s) ? s : '50';
}

function drawWireSvg(svg, wire, bitPeriodNs) {
  const { lengthCm, speedCmPerNs, z0, rTerm, flightTimeNs, gamma, matched } = wire;

  // Top section: Transmission line schematic
  svg.appendChild(
    svgEl('rect', { x: 24, y: 18, width: 72, height: 38, rx: 6, fill: THEME.blueSoft, stroke: THEME.blue, 'stroke-width': '1.8' })
  );
  svg.appendChild(
    svgEl('text', { x: 60, y: 35, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.ink }, 'Driver')
  );
  svg.appendChild(
    svgEl('text', { x: 60, y: 49, 'text-anchor': 'middle', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, 'V_step = 1V')
  );

  // Wire / transmission line body
  svg.appendChild(
    svgEl('rect', {
      x: 112,
      y: 26,
      width: 220,
      height: 22,
      rx: 4,
      fill: matched ? THEME.greenSoft : THEME.amberPale,
      stroke: matched ? THEME.greenDark : THEME.amberDark,
      'stroke-width': '1.8'
    })
  );
  svg.appendChild(
    svgEl('line', { x1: 96, y1: 37, x2: 112, y2: 37, stroke: THEME.ink, 'stroke-width': '2' })
  );
  svg.appendChild(
    svgEl('line', { x1: 332, y1: 37, x2: 368, y2: 37, stroke: THEME.ink, 'stroke-width': '2' })
  );
  svg.appendChild(
    svgEl('text', { x: 222, y: 41, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
      `L=${fmt(lengthCm, 1)}cm, Z0=${z0}Ω, v=${fmt(speedCmPerNs, 1)}cm/ns`
    )
  );

  // Termination block at receiver
  const termLabel = rTerm === Infinity ? 'OPEN (∞)' : `${rTerm} Ω`;
  const termFill = matched ? THEME.greenSoft : THEME.redSoft;
  const termStroke = matched ? THEME.greenDark : THEME.red;
  svg.appendChild(
    svgEl('rect', { x: 368, y: 18, width: 90, height: 38, rx: 6, fill: termFill, stroke: termStroke, 'stroke-width': '1.8' })
  );
  svg.appendChild(
    svgEl('text', { x: 413, y: 34, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: THEME.ink },
      `R_T = ${termLabel}`
    )
  );
  svg.appendChild(
    svgEl('text', { x: 413, y: 48, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', 'font-family': 'monospace', fill: matched ? THEME.greenDark : THEME.redDark },
      `Γ = ${fmt(gamma, 2)}`
    )
  );

  // Bottom section: Receiver voltage step & echo waveform
  const gx = 54;
  const gy = 82;
  const gw = 402;
  const gh = 132;

  svg.appendChild(
    svgEl('rect', { x: gx, y: gy, width: gw, height: gh, rx: 4, fill: THEME.white, stroke: THEME.slateLight, 'stroke-width': '1.2' })
  );

  // Forbidden transition band [0.35 .. 0.65] -> V in [0 .. 2.0] mapped to gh
  const vMax = 2.0;
  const yOfV = (v) => gy + gh - (clamp(v, -0.2, vMax) / vMax) * gh;

  svg.appendChild(
    svgEl('rect', {
      x: gx,
      y: yOfV(0.65).toFixed(1),
      width: gw,
      height: (yOfV(0.35) - yOfV(0.65)).toFixed(1),
      fill: THEME.redSoft,
      opacity: '0.55'
    })
  );
  svg.appendChild(
    svgEl('line', { x1: gx, y1: yOfV(1.0).toFixed(1), x2: gx + gw, y2: yOfV(1.0).toFixed(1), stroke: THEME.gridLine, 'stroke-dasharray': '4,3', 'stroke-width': '1.2' })
  );

  const tFlight = Math.max(0.25, flightTimeNs);
  const tEnd = Math.max(6 * tFlight, 4);
  const xOfT = (t) => gx + (clamp(t, 0, tEnd) / tEnd) * gw;

  // Simulate incident + reflected bounces with source impedance ~ Z0/3 or lossless multi-bounce
  const pts = [];
  const samples = 240;
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * tEnd;
    let v = 0;
    if (t >= tFlight) {
      // Incident wave arrives at tFlight; at open/mismatched receiver, V_rx jumps by (1 + Gamma)
      // Subsequent round-trips reflect from source (assumed mild mismatch gamma_s = -0.5 for open-line ringing visualization)
      const gammaSrc = matched ? 0 : -0.5;
      v = 1 + gamma;
      let bounceCoeff = gamma * gammaSrc;
      for (let b = 1; b <= 8; b++) {
        const tb = (2 * b + 1) * tFlight;
        if (t >= tb) {
          v += bounceCoeff * (1 + gamma);
          bounceCoeff *= gamma * gammaSrc;
        }
      }
    }
    // Also superimpose a short bit pulse drop if bitPeriodNs < settling time to illustrate runt/ISI
    if (t >= tFlight + bitPeriodNs) {
      v -= 0.85 * (1 + gamma * 0.4);
      v = Math.max(0, v);
    }
    pts.push(`${xOfT(t).toFixed(1)},${yOfV(v).toFixed(1)}`);
  }

  svg.appendChild(
    svgEl('polyline', {
      points: pts.join(' '),
      fill: 'none',
      stroke: matched ? THEME.greenDark : THEME.red,
      'stroke-width': '2.4'
    })
  );

  // Axis labels
  svg.appendChild(
    svgEl('text', { x: gx - 6, y: yOfV(1.0) + 3, 'text-anchor': 'end', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, '1.0V')
  );
  svg.appendChild(
    svgEl('text', { x: gx - 6, y: yOfV(0.0) + 3, 'text-anchor': 'end', 'font-size': '9', 'font-family': 'monospace', fill: THEME.muted }, '0V')
  );
  svg.appendChild(
    svgEl('text', { x: gx + 6, y: yOfV(0.5) + 3, 'font-size': '8.5', 'font-weight': '700', fill: THEME.redDark }, 'Threshold / Runt Band')
  );
  svg.appendChild(
    svgEl('text', { x: xOfT(tFlight), y: gy - 5, 'text-anchor': 'middle', 'font-size': '9', 'font-weight': '700', fill: THEME.blue },
      `t_flight = ${fmt(flightTimeNs, 2)}ns`
    )
  );
  svg.appendChild(
    svgEl('text', { x: gx + gw / 2, y: WIRE_SVG_H - 8, 'text-anchor': 'middle', 'font-size': '10', fill: THEME.muted },
      matched
        ? `Matched (Γ = 0): clean 1.0V step at receiver after ${fmt(flightTimeNs, 2)} ns with zero echoes`
        : `Mismatched (Γ = ${fmt(gamma, 2)}): reflections bounce every 2·t_flight = ${fmt(2 * flightTimeNs, 2)} ns`
    )
  );
}

function drawLinkSvg(svg, coded, lanes, effectiveGBps) {
  // Differential signaling + 8b/10b transition guarantee visualization
  const bits = coded
    ? ['1', '0', '1', '1', '1', '1', '1', '0', '0', '1', '0', '1'] // 8b/10b max run = 5, transition <= 6 bits
    : ['0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0']; // Uncoded all zeros -> PLL drift!

  const gx = 72;
  const gw = 384;
  const bitW = gw / bits.length;

  svg.appendChild(
    svgEl('text', { x: 240, y: 18, 'text-anchor': 'middle', 'font-size': '10.5', 'font-weight': '700', fill: THEME.ink },
      coded
        ? `Differential Pair + 8b/10b Line Code (${lanes} lane${lanes > 1 ? 's' : ''} → ${fmt(effectiveGBps, 2)} GB/s effective)`
        : 'Break It: Uncoded 0x00 Stream (No Transitions → PLL Clock Drift!)'
    )
  );

  // Draw V+ and V- waveforms
  const yPlusHigh = 38;
  const yPlusLow = 64;
  const yMinusHigh = 80;
  const yMinusLow = 106;

  svg.appendChild(svgEl('text', { x: 64, y: 55, 'text-anchor': 'end', 'font-size': '10', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.blue }, 'V+'));
  svg.appendChild(svgEl('text', { x: 64, y: 97, 'text-anchor': 'end', 'font-size': '10', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.purple }, 'V-'));

  let ptsP = [];
  let ptsM = [];
  let transitions = 0;

  bits.forEach((b, i) => {
    const x0 = gx + i * bitW;
    const x1 = x0 + bitW;
    const yp = b === '1' ? yPlusHigh : yPlusLow;
    const ym = b === '1' ? yMinusLow : yMinusHigh;
    if (i > 0 && bits[i] !== bits[i - 1]) transitions += 1;

    ptsP.push(`${x0.toFixed(1)},${yp}`, `${x1.toFixed(1)},${yp}`);
    ptsM.push(`${x0.toFixed(1)},${ym}`, `${x1.toFixed(1)},${ym}`);

    svg.appendChild(
      svgEl('line', { x1: x0.toFixed(1), y1: 30, x2: x0.toFixed(1), y2: 148, stroke: THEME.gridLine, 'stroke-width': '1' })
    );
    svg.appendChild(
      svgEl('text', { x: (x0 + bitW / 2).toFixed(1), y: 126, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', 'font-family': 'monospace', fill: coded ? THEME.ink : THEME.red },
        b
      )
    );
    if (i > 0 && bits[i] !== bits[i - 1]) {
      svg.appendChild(
        svgEl('circle', { cx: x0.toFixed(1), cy: 51, r: '3.5', fill: THEME.greenDark })
      );
    }
  });

  svg.appendChild(svgEl('polyline', { points: ptsP.join(' '), fill: 'none', stroke: THEME.blue, 'stroke-width': '2.2' }));
  svg.appendChild(svgEl('polyline', { points: ptsM.join(' '), fill: 'none', stroke: THEME.purple, 'stroke-width': '2.2' }));

  // PLL lock bar
  svg.appendChild(
    svgEl('rect', {
      x: gx,
      y: 138,
      width: gw,
      height: 24,
      rx: 5,
      fill: coded ? THEME.greenSoft : THEME.redSoft,
      stroke: coded ? THEME.greenDark : THEME.red,
      'stroke-width': '1.4'
    })
  );
  svg.appendChild(
    svgEl('text', {
      x: gx + gw / 2,
      y: 154,
      'text-anchor': 'middle',
      'font-size': '10',
      'font-weight': '700',
      fill: coded ? THEME.greenDark : THEME.redDark
    },
    coded
      ? `PLL Clock Recovery LOCKED (${transitions} transitions shown; max run = 5 bits, sync <= 6 bit times)`
      : 'PLL Clock Recovery LOST: 12 consecutive 0s (> 6 bit limit) cause receiver sampling drift!'
    )
  );
  svg.appendChild(
    svgEl('text', { x: 240, y: LINK_SVG_H - 8, 'text-anchor': 'middle', 'font-size': '9.5', fill: THEME.muted },
      'Differential receiver samples (V+ - V-), rejecting common-mode noise on the pair'
    )
  );
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = {
    lengthCm: 18,
    speedCmPerNs: 18,
    z0: 50,
    rTerm: 50,
    bitPeriodNs: 2.0,
    lanes: 8,
    rawGbps: 5,
    coded: true
  };

  /* ------------------------------------------------------------------------
   * Part A Persistent Controls (Transmission Line & Termination)
   * ------------------------------------------------------------------------ */
  const wirePresetBar = createToggleBar(
    WIRE_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'matched',
      onSelect: (id) => {
        const p = WIRE_PRESETS.find((x) => x.id === id);
        if (!p) return;
        state.lengthCm = p.lengthCm;
        state.speedCmPerNs = p.speedCmPerNs;
        state.z0 = p.z0;
        state.rTerm = p.rTerm;
        state.bitPeriodNs = p.bitPeriodNs;
        syncWireControls();
        render();
      }
    }
  );

  const lengthRange = el('input', { type: 'range', min: '9', max: '72', step: '3', value: String(state.lengthCm), 'aria-label': 'Trace length (cm)' });
  const lengthNum = el('input', { type: 'number', className: 'input-xs', min: '1', max: '200', step: '1', value: String(state.lengthCm), 'aria-label': 'Trace length cm numeric' });
  const z0Select = el('select', { 'aria-label': 'Characteristic impedance Z0' }, [
    el('option', { value: '50', textContent: '50 Ω (Single-ended PCB)' }),
    el('option', { value: '100', textContent: '100 Ω (Differential LVDS)' })
  ]);
  const rTermSelect = el(
    'select',
    { 'aria-label': 'Termination resistance RT' },
    RTERM_OPTIONS.map((o) => el('option', { value: o.value, textContent: o.label }))
  );
  const bitPeriodRange = el('input', { type: 'range', min: '0.5', max: '4.0', step: '0.25', value: String(state.bitPeriodNs), 'aria-label': 'Bit period (ns)' });
  const bitPeriodLabel = el('span', { className: 'mono text-sm', textContent: `${fmt(state.bitPeriodNs, 2)} ns` });

  function syncWireControls() {
    lengthRange.value = String(clamp(state.lengthCm, 9, 72));
    lengthNum.value = String(state.lengthCm);
    z0Select.value = String(state.z0);
    rTermSelect.value = rTermToSelectVal(state.rTerm);
    bitPeriodRange.value = String(state.bitPeriodNs);
    bitPeriodLabel.textContent = `${fmt(state.bitPeriodNs, 2)} ns`;
  }

  lengthRange.addEventListener('input', () => {
    state.lengthCm = Number(lengthRange.value);
    lengthNum.value = String(state.lengthCm);
    wirePresetBar.setActive(null);
    render();
  });
  lengthNum.addEventListener('input', () => {
    const v = Number(lengthNum.value);
    if (!Number.isFinite(v) || v < 0) return;
    state.lengthCm = Math.min(200, v);
    lengthRange.value = String(clamp(v, 9, 72));
    wirePresetBar.setActive(null);
    render();
  });
  z0Select.addEventListener('change', () => {
    state.z0 = Number(z0Select.value);
    wirePresetBar.setActive(null);
    render();
  });
  rTermSelect.addEventListener('change', () => {
    const v = rTermSelect.value;
    state.rTerm = v === 'open' ? Infinity : Number(v);
    wirePresetBar.setActive(null);
    render();
  });
  bitPeriodRange.addEventListener('input', () => {
    state.bitPeriodNs = Number(bitPeriodRange.value);
    bitPeriodLabel.textContent = `${fmt(state.bitPeriodNs, 2)} ns`;
    wirePresetBar.setActive(null);
    render();
  });

  const wireSvgWrap = el('div', { className: 'svg-wrap' });
  const wireDiagBox = el('div', { className: 'feedback' });

  const partAPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part A: Transmission Line, Termination & Reflections (c20s1v2)' }),
    wirePresetBar.el,
    el('div', { className: 'slider-row' }, [
      el('span', { className: 'bar-label', textContent: 'Wire Length L' }),
      lengthRange,
      el('span', { className: 'inline-label' }, [lengthNum, el('span', { className: 'text-sm text-muted', textContent: 'cm' })])
    ]),
    el('div', { className: 'slider-row' }, [
      el('span', { className: 'bar-label', textContent: 'Bit Period' }),
      bitPeriodRange,
      bitPeriodLabel
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Z_0:', z0Select]),
      el('label', { className: 'inline-label' }, ['Termination R_T:', rTermSelect])
    ]),
    wireSvgWrap,
    wireDiagBox
  ]);

  /* ------------------------------------------------------------------------
   * Part B Persistent Controls (Differential 8b/10b & Multi-Lane PCIe)
   * ------------------------------------------------------------------------ */
  const linkPresetBar = createToggleBar(
    LINK_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'pcie_x8',
      onSelect: (id) => {
        const p = LINK_PRESETS.find((x) => x.id === id);
        if (!p) return;
        state.lanes = p.lanes;
        state.rawGbps = p.rawGbps;
        state.coded = p.coded;
        syncLinkControls();
        render();
      }
    }
  );

  const lanesInput = el('input', { type: 'number', className: 'input-xs', min: '1', max: '32', step: '1', value: String(state.lanes), 'aria-label': 'Number of serial lanes' });
  const rateInput = el('input', { type: 'number', className: 'input-xs', min: '0.5', max: '32', step: '0.5', value: String(state.rawGbps), 'aria-label': 'Raw lane rate Gb/s' });
  const codingToggle = createToggleBar(
    [
      { value: '8b10b', label: '8b/10b Line Code (80% eff.)' },
      { value: 'uncoded', label: 'Break It: Uncoded Stream' }
    ],
    {
      initialValue: '8b10b',
      onSelect: (val) => {
        state.coded = val === '8b10b';
        linkPresetBar.setActive(null);
        render();
      }
    }
  );

  function syncLinkControls() {
    lanesInput.value = String(state.lanes);
    rateInput.value = String(state.rawGbps);
    codingToggle.setActive(state.coded ? '8b10b' : 'uncoded');
  }

  lanesInput.addEventListener('input', () => {
    const v = Math.trunc(Number(lanesInput.value));
    if (!Number.isInteger(v) || v < 1) return;
    state.lanes = clamp(v, 1, 32);
    linkPresetBar.setActive(null);
    render();
  });

  rateInput.addEventListener('input', () => {
    const v = Number(rateInput.value);
    if (!Number.isFinite(v) || v <= 0) return;
    state.rawGbps = Math.min(32, v);
    linkPresetBar.setActive(null);
    render();
  });

  const linkSvgWrap = el('div', { className: 'svg-wrap' });

  const partBPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Part B: Differential 8b/10b Encoding & Multi-Lane Serial Links (c20s1v4 – c20s1v5)' }),
    linkPresetBar.el,
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Lanes W:', lanesInput]),
      el('label', { className: 'inline-label' }, ['Raw Lane Rate (Gb/s):', rateInput]),
      codingToggle.el
    ]),
    linkSvgWrap
  ]);

  /* ------------------------------------------------------------------------
   * Single Source of Truth Readouts (FormulaBox + Distinct StatCards)
   * ------------------------------------------------------------------------ */
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function render() {
    const wire = computeWirePropagation({
      lengthCm: state.lengthCm,
      speedCmPerNs: state.speedCmPerNs,
      z0: state.z0,
      rTerm: state.rTerm
    });
    const eff = state.coded ? 0.8 : 1.0;
    const link = computeSerialLinkRate({
      lanes: state.lanes,
      rawGbps: state.rawGbps,
      codingEfficiency: eff
    });

    const wireSvg = svgEl('svg', {
      viewBox: `0 0 ${WIRE_SVG_W} ${WIRE_SVG_H}`,
      width: '100%',
      height: String(WIRE_SVG_H),
      class: 'centered-svg'
    });
    drawWireSvg(wireSvg, wire, state.bitPeriodNs);
    wireSvgWrap.innerHTML = '';
    wireSvgWrap.append(wireSvg);

    const isRuntRisk = !wire.matched && (wire.settlingTimeNs === Infinity || state.bitPeriodNs < wire.settlingTimeNs);
    if (wire.matched) {
      wireDiagBox.className = 'feedback show ok';
      wireDiagBox.textContent = `Matched termination (R_T = Z_0 = ${wire.z0} Ω): Γ = 0, so the voltage step is fully absorbed on arrival with zero echoes.`;
    } else if (wire.rTerm === Infinity) {
      wireDiagBox.className = 'feedback show err';
      wireDiagBox.textContent = `Unterminated open wire (Γ = +1): the step doubles and bounces indefinitely every ${fmt(wire.roundTripNs, 2)} ns, creating ringing and runt pulses if T_bit = ${fmt(state.bitPeriodNs, 2)} ns!`;
    } else if (wire.rTerm === 0) {
      wireDiagBox.className = 'feedback show err';
      wireDiagBox.textContent = `Shorted receiver (Γ = -1): inverted reflection cancels the step back down the wire and prevents clean logic levels.`;
    } else {
      wireDiagBox.className = `feedback show ${isRuntRisk ? 'err' : 'info'}`;
      wireDiagBox.textContent = `Impedance mismatch (Γ = ${fmt(wire.gamma, 3)}): echo amplitude is ${fmt(wire.echoAmplitudeRatio * 100, 1)}% per bounce (${wire.echoDecayBounces} bounces to <5%, settling ${fmt(wire.settlingTimeNs, 2)} ns).`;
    }

    const linkSvg = svgEl('svg', {
      viewBox: `0 0 ${LINK_SVG_W} ${LINK_SVG_H}`,
      width: '100%',
      height: String(LINK_SVG_H),
      class: 'centered-svg'
    });
    drawLinkSvg(linkSvg, state.coded, link.lanes, link.effectiveGBps);
    linkSvgWrap.innerHTML = '';
    linkSvgWrap.append(linkSvg);

    const rTermTex = wire.rTerm === Infinity ? '\\infty' : String(wire.rTerm);
    const gammaTex = wire.rTerm === Infinity
      ? '\\lim_{R_T\\to\\infty}\\frac{R_T - Z_0}{R_T + Z_0} = +1'
      : `\\frac{${rTermTex} - ${wire.z0}}{${rTermTex} + ${wire.z0}} = ${fmt(wire.gamma, 3)}`;

    formulaBox.update([
      `Wire flight & reflection: $t_{\\text{flight}} = \\frac{L}{v} = \\frac{${fmt(wire.lengthCm, 1)}}{${fmt(wire.speedCmPerNs, 1)}} = ${fmt(wire.flightTimeNs, 2)}\\text{ ns},\\quad \\Gamma = ${gammaTex}$`,
      `Multi-lane serial throughput: $\\text{Rate}_{\\text{raw}} = ${link.lanes} \\cdot ${fmt(link.rawGbps, 2)} = ${fmt(link.rawTotalGbps, 2)}\\text{ Gb/s},\\quad \\text{BW}_{\\text{eff}} = \\frac{${fmt(eff, 2)} \\cdot ${fmt(link.rawTotalGbps, 2)}}{8} = ${fmt(link.effectiveGBps, 2)}\\text{ GB/s}$`
    ]);

    stats.update([
      { label: 'Round-Trip Delay (2 t_flight)', value: `${fmt(wire.roundTripNs, 2)} ns` },
      { label: 'Echo Bounces (< 5%)', value: wire.echoDecayBounces === Infinity ? 'Infinite' : String(wire.echoDecayBounces) },
      { label: '8b/10b Sync Bound', value: state.coded ? 'Run <= 5 / Sync <= 6b' : 'Uncoded (Drift!)' },
      { label: 'PLL Clock Lock', value: state.coded ? 'Locked (80% eff.)' : 'Lost on 0x00!' }
    ]);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 challenges -> markDone('ex2'))
   * ------------------------------------------------------------------------ */
  let curWireProb = WIRE_CHALLENGE_POOL[0];
  let curLinkProb = LINK_CHALLENGE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['wire_termination', 'pcie_bandwidth'],
    onNewProblems: () => {
      curWireProb = pickRandom(WIRE_CHALLENGE_POOL);
      curLinkProb = pickRandom(LINK_CHALLENGE_POOL);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex2')
  });

  function renderChallenges() {
    const wExp = computeWirePropagation(curWireProb);
    const lExp = computeSerialLinkRate(curLinkProb);

    const inpFlight = el('input', { type: 'text', className: 'input-sm', placeholder: 't_flight (ns)' });
    const inpGamma = el('input', { type: 'text', className: 'input-sm', placeholder: 'Gamma' });

    const inpBw = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 4' });
    const inpMaxBits = el('input', { type: 'text', className: 'input-xs', placeholder: 'bits' });

    const rtLabel = curWireProb.rTerm === Infinity ? '∞ Ω (unterminated open)' : `${curWireProb.rTerm} Ω`;

    challenges.setItems([
      {
        key: 'wire_termination',
        prompt: `1) Transmission Line & Reflection: A PCB trace of length L = ${curWireProb.lengthCm} cm has propagation speed v = ${curWireProb.speedCmPerNs} cm/ns, characteristic impedance Z_0 = ${curWireProb.z0} Ω, and termination R_T = ${rtLabel}. Enter one-way flight time t_flight (ns) and reflection coefficient Γ:`,
        controls: [
          el('span', { className: 'inline-label' }, ['t_flight (ns):', inpFlight]),
          el('span', { className: 'inline-label' }, ['Γ:', inpGamma])
        ],
        check: () => {
          const r1 = checkNumeric(inpFlight.value, wExp.flightTimeNs, 0.02);
          const r2 = checkNumeric(inpGamma.value, wExp.gamma, 0.02);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! t_flight = ${curWireProb.lengthCm}/${curWireProb.speedCmPerNs} = ${fmt(wExp.flightTimeNs, 2)} ns and Γ = ${fmt(wExp.gamma, 3)}.`
            };
          }
          return {
            ok: false,
            msg: `Use t_flight = L / v and Γ = (R_T - Z_0) / (R_T + Z_0) (note Γ = +1 as R_T -> ∞).`
          };
        }
      },
      {
        key: 'pcie_bandwidth',
        prompt: `2) 8b/10b Multi-Lane Serial Link: A PCIe-style link uses ${curLinkProb.lanes} differential lane${curLinkProb.lanes > 1 ? 's' : ''}, each signaling at ${curLinkProb.rawGbps} Gb/s raw with 8b/10b encoding (80% efficiency). Enter the effective payload bandwidth in GB/s and the maximum number of bit times between guaranteed transitions:`,
        controls: [
          el('span', { className: 'inline-label' }, ['Effective BW (GB/s):', inpBw]),
          el('span', { className: 'inline-label' }, ['Max bits to transition:', inpMaxBits])
        ],
        check: () => {
          const r1 = checkNumeric(inpBw.value, lExp.effectiveGBps, 0.02);
          const r2 = checkNumeric(inpMaxBits.value, lExp.maxTransitionIntervalBits, 0.01);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! ${curLinkProb.lanes} * ${curLinkProb.rawGbps} * 0.8 = ${fmt(lExp.effectiveGbps, 1)} Gb/s = ${fmt(lExp.effectiveGBps, 2)} GB/s, and 8b/10b guarantees a transition at least every 6 bit times (max run 5).`
            };
          }
          return {
            ok: false,
            msg: `Compute BW_eff = (lanes * raw_Gbps * 0.8) / 8 GB/s, and recall 8b/10b guarantees a transition within 6 bit times.`
          };
        }
      }
    ]);
  }

  root.append(partAPanel, partBPanel, formulaBox.el, stats.el, challenges.el);
  syncWireControls();
  syncLinkControls();
  render();
  renderChallenges();
}
