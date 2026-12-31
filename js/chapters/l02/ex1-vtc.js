/* Exercise 1: VTC & Static Discipline Explorer (c2s2v1, c2s3v1, c2s4v1 & Problem 1 CMOS VTC Lab) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { analyzeStaticDiscipline, evalVtc, evalPhysicalVtc, checkVtcAgainstDiscipline } from '../../core/logic.js';
import { createFormulaBox, createStatCards, createChallengeGroup } from '../../components/ui.js';

const VTC_PX = 58;
const VTC_PY = 20;
const VTC_PLOT_SIZE = 270;

const VTC_DEVICES = [
  { id: 'cmos_sharp', label: 'Sharp CMOS (5V)', vdd: 5.0 },
  { id: 'cmos_lab', label: 'CMOS VTC Lab (3V)', vdd: 3.0 },
  { id: 'linear_weak', label: 'Break It: Linear |G| < 1 (5V)', vdd: 5.0 }
];

const VTC_PRESETS = [
  { id: 'init', label: 'Initial (Unsolved)', deviceId: 'cmos_sharp', VOL: 0.1, VIL: 0.8, VIH: 4.2, VOH: 4.6, vin: 2.5 },
  { id: 'std', label: 'Standard 5V CMOS', deviceId: 'cmos_sharp', VOL: 0.5, VIL: 1.5, VIH: 3.5, VOH: 4.5, vin: 1.2 },
  { id: 'lab', label: 'Problem 1: CMOS VTC Lab (3V)', deviceId: 'cmos_lab', VOL: 0.3, VIL: 0.9, VIH: 1.25, VOH: 2.7, vin: 0.8 },
  { id: 'tight', label: 'Tight Margins', deviceId: 'cmos_sharp', VOL: 0.4, VIL: 0.8, VIH: 4.2, VOH: 4.6, vin: 2.5 },
  { id: 'break-margin', label: 'Break It: Negative N_ML', deviceId: 'cmos_sharp', VOL: 1.6, VIL: 1.2, VIH: 3.5, VOH: 4.5, vin: 1.4, variant: 'ghost' },
  { id: 'break-gain', label: 'Break It: Gain < 1', deviceId: 'linear_weak', VOL: 0.5, VIL: 1.5, VIH: 3.5, VOH: 4.5, vin: 2.5, variant: 'ghost' }
];

const VTC_CHALLENGE_POOL = [
  { VOL: 0.4, VIL: 1.2, VIH: 3.6, VOH: 4.8 },
  { VOL: 0.5, VIL: 1.0, VIH: 3.0, VOH: 3.5 },
  { VOL: 0.3, VIL: 1.3, VIH: 3.3, VOH: 4.7 },
  { VOL: 0.6, VIL: 1.6, VIH: 3.4, VOH: 4.6 },
  { VOL: 0.5, VIL: 1.5, VIH: 3.5, VOH: 4.5 }
];

const VTC_SLIDER_DEFS = [
  { key: 'VOL', label: 'V_OL', min: 0, max: 5, step: 0.1 },
  { key: 'VIL', label: 'V_IL', min: 0, max: 5, step: 0.1 },
  { key: 'VIH', label: 'V_IH', min: 0, max: 5, step: 0.1 },
  { key: 'VOH', label: 'V_OH', min: 0, max: 5, step: 0.1 },
  { key: 'vin', label: 'V_in', min: 0, max: 5, step: 0.05 }
];

const vtcClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const deviceVdd = (deviceId) => {
  const found = VTC_DEVICES.find((d) => d.id === deviceId);
  return found ? found.vdd : 5.0;
};
const vtcXOf = (v, vdd) => VTC_PX + (vtcClamp(v, 0, vdd) / vdd) * VTC_PLOT_SIZE;
const vtcYOf = (v, vdd) => VTC_PY + VTC_PLOT_SIZE - (vtcClamp(v, 0, vdd) / vdd) * VTC_PLOT_SIZE;

function classifyVtcOutputBand(vout, { VOL, VOH }) {
  if (vout >= VOH - 1e-9) return 'Valid 1 (>= V_OH)';
  if (vout <= VOL + 1e-9) return 'Valid 0 (<= V_OL)';
  return 'FORBIDDEN';
}

function classifyVtcInputLabel(band) {
  if (band === 'L') return 'Digital 0 (<= V_IL)';
  if (band === 'H') return 'Digital 1 (>= V_IH)';
  return 'FORBIDDEN (V_IL..V_IH)';
}

function deviceLabel(deviceId) {
  const found = VTC_DEVICES.find((d) => d.id === deviceId);
  return found ? found.label : deviceId;
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    deviceId: 'cmos_sharp',
    VOL: 0.1,
    VIL: 0.8,
    VIH: 4.2,
    VOH: 4.6,
    vin: 2.5
  };

  const presetButtons = new Map();
  const presetBar = el(
    'div',
    { className: 'toolbar' },
    VTC_PRESETS.map((p) => {
      const b = btn(
        p.label,
        () => applyPreset(p),
        { variant: p.variant || undefined, active: p.id === 'init' }
      );
      presetButtons.set(p.id, b);
      return b;
    })
  );

  const deviceSelect = el(
    'select',
    { 'aria-label': 'Physical VTC device' },
    VTC_DEVICES.map((d) => el('option', { value: d.id, textContent: d.label }))
  );
  deviceSelect.value = state.deviceId;
  deviceSelect.addEventListener('change', () => {
    state.deviceId = deviceSelect.value;
    syncSliderBounds();
    render();
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Device:', deviceSelect])
    ])
  ]);
  const sliderRefs = {};

  VTC_SLIDER_DEFS.forEach(({ key, label, min, max, step }) => {
    const inp = el('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(state[key]),
      'aria-label': label
    });
    const readout = el('span', { className: 'mono text-right', textContent: `${fmt(state[key], 2)} V` });
    inp.addEventListener('input', () => {
      state[key] = Number(inp.value);
      readout.textContent = `${fmt(state[key], 2)} V`;
      if (key !== 'vin') clearActivePreset();
      render();
    });
    sliderRefs[key] = { inp, readout };
    controlsPanel.append(el('div', { className: 'slider-row' }, [el('strong', { textContent: label }), inp, readout]));
  });

  const svgHolder = el('div', { className: 'svg-wrap' });
  const legendRow = el('div', { className: 'kmap-group-legend mt-xs' }, [
    el('span', { className: 'badge-ok', textContent: 'Valid I/O Corners' }),
    el('span', { className: 'badge-err', textContent: 'Forbidden Output Regions' }),
    el('span', { className: 'gate-pill', textContent: 'Dashed: Slope |G| = 1 Ref' })
  ]);
  const svgPanel = el('div', null, [svgHolder, legendRow]);

  const stats = createStatCards();
  const diagBox = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();

  const workbenchGrid = el('div', { className: 'vtc-grid' }, [
    svgPanel,
    el('div', null, [controlsPanel, stats.el, diagBox])
  ]);

  function syncSliderBounds() {
    const vdd = deviceVdd(state.deviceId);
    Object.keys(sliderRefs).forEach((k) => {
      sliderRefs[k].inp.max = String(vdd);
      if (state[k] > vdd) state[k] = vdd;
      sliderRefs[k].inp.value = String(state[k]);
      sliderRefs[k].readout.textContent = `${fmt(state[k], 2)} V`;
    });
  }

  function clearActivePreset() {
    presetButtons.forEach((b) => b.classList.remove('btn-active'));
  }

  function applyPreset(preset) {
    state.deviceId = preset.deviceId || 'cmos_sharp';
    deviceSelect.value = state.deviceId;
    state.VOL = preset.VOL;
    state.VIL = preset.VIL;
    state.VIH = preset.VIH;
    state.VOH = preset.VOH;
    if (preset.vin !== undefined) state.vin = preset.vin;
    syncSliderBounds();
    presetButtons.forEach((b, id) => b.classList.toggle('btn-active', id === preset.id));
    render();
  }

  function renderSvg(discipline, physCheck, probe, vdd) {
    const { VOL, VIL, VIH, VOH, vin } = state;
    const svg = svgEl('svg', { viewBox: '0 0 380 350', width: '100%', height: '350', class: 'centered-svg' });

    // Background plot square
    svg.appendChild(
      svgEl('rect', {
        x: VTC_PX,
        y: VTC_PY,
        width: VTC_PLOT_SIZE,
        height: VTC_PLOT_SIZE,
        fill: THEME.white,
        stroke: THEME.slate,
        'stroke-width': '1.5'
      })
    );

    // Valid & forbidden regions for an inverter obeying the static discipline
    const cVIL = vtcClamp(VIL, 0, vdd);
    const cVIH = vtcClamp(VIH, 0, vdd);
    const cVOL = vtcClamp(VOL, 0, vdd);
    const cVOH = vtcClamp(VOH, 0, vdd);

    if (cVIL > 0) {
      // Digital 0 input [0, VIL]: valid output [VOH, VDD], forbidden output [0, VOH]
      if (cVOH < vdd) {
        svg.appendChild(
          svgEl('rect', {
            x: vtcXOf(0, vdd),
            y: vtcYOf(vdd, vdd),
            width: vtcXOf(cVIL, vdd) - vtcXOf(0, vdd),
            height: vtcYOf(cVOH, vdd) - vtcYOf(vdd, vdd),
            fill: THEME.greenSoft,
            opacity: '0.75'
          })
        );
      }
      if (cVOH > 0) {
        svg.appendChild(
          svgEl('rect', {
            x: vtcXOf(0, vdd),
            y: vtcYOf(cVOH, vdd),
            width: vtcXOf(cVIL, vdd) - vtcXOf(0, vdd),
            height: vtcYOf(0, vdd) - vtcYOf(cVOH, vdd),
            fill: THEME.redSoft,
            opacity: '0.85'
          })
        );
      }
    }

    if (cVIH < vdd) {
      // Digital 1 input [VIH, VDD]: valid output [0, VOL], forbidden output [VOL, VDD]
      if (cVOL > 0) {
        svg.appendChild(
          svgEl('rect', {
            x: vtcXOf(cVIH, vdd),
            y: vtcYOf(cVOL, vdd),
            width: vtcXOf(vdd, vdd) - vtcXOf(cVIH, vdd),
            height: vtcYOf(0, vdd) - vtcYOf(cVOL, vdd),
            fill: THEME.greenSoft,
            opacity: '0.75'
          })
        );
      }
      if (cVOL < vdd) {
        svg.appendChild(
          svgEl('rect', {
            x: vtcXOf(cVIH, vdd),
            y: vtcYOf(vdd, vdd),
            width: vtcXOf(vdd, vdd) - vtcXOf(cVIH, vdd),
            height: vtcYOf(cVOL, vdd) - vtcYOf(vdd, vdd),
            fill: THEME.redSoft,
            opacity: '0.85'
          })
        );
      }
    }

    // Center forbidden input band highlight
    if (cVIL < cVIH) {
      svg.appendChild(
        svgEl('rect', {
          x: vtcXOf(cVIL, vdd),
          y: VTC_PY,
          width: vtcXOf(cVIH, vdd) - vtcXOf(cVIL, vdd),
          height: VTC_PLOT_SIZE,
          fill: THEME.amberPale,
          opacity: '0.35'
        })
      );
    }

    // Grid lines & ticks
    const tickStep = vdd <= 3 ? 0.5 : 1;
    const tickCount = Math.round(vdd / tickStep);
    for (let i = 0; i <= tickCount; i++) {
      const v = i * tickStep;
      const gx = vtcXOf(v, vdd);
      const gy = vtcYOf(v, vdd);
      if (i > 0 && i < tickCount) {
        svg.appendChild(svgEl('line', { x1: gx, y1: VTC_PY, x2: gx, y2: VTC_PY + VTC_PLOT_SIZE, stroke: THEME.slateLight, 'stroke-width': '1' }));
        svg.appendChild(svgEl('line', { x1: VTC_PX, y1: gy, x2: VTC_PX + VTC_PLOT_SIZE, y2: gy, stroke: THEME.slateLight, 'stroke-width': '1' }));
      }
      const lbl = Number.isInteger(v) ? `${v}` : v.toFixed(1);
      svg.appendChild(svgEl('text', { x: gx, y: VTC_PY + VTC_PLOT_SIZE + 16, 'text-anchor': 'middle', 'font-size': '11', fill: THEME.muted }, lbl));
      svg.appendChild(svgEl('text', { x: VTC_PX - 8, y: gy + 4, 'text-anchor': 'end', 'font-size': '11', fill: THEME.muted }, lbl));
    }

    // Threshold guide lines
    const vGuides = [
      { v: cVIL, label: 'V_IL' },
      { v: cVIH, label: 'V_IH' }
    ];
    vGuides.forEach(({ v, label }) => {
      svg.appendChild(svgEl('line', { x1: vtcXOf(v, vdd), y1: VTC_PY, x2: vtcXOf(v, vdd), y2: VTC_PY + VTC_PLOT_SIZE, stroke: THEME.slate, 'stroke-width': '1', 'stroke-dasharray': '3,3' }));
      svg.appendChild(svgEl('text', { x: vtcXOf(v, vdd), y: VTC_PY - 5, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: THEME.ink }, label));
    });

    const hGuides = [
      { v: cVOL, label: 'V_OL' },
      { v: cVOH, label: 'V_OH' }
    ];
    hGuides.forEach(({ v, label }) => {
      svg.appendChild(svgEl('line', { x1: VTC_PX, y1: vtcYOf(v, vdd), x2: VTC_PX + VTC_PLOT_SIZE, y2: vtcYOf(v, vdd), stroke: THEME.slate, 'stroke-width': '1', 'stroke-dasharray': '3,3' }));
      svg.appendChild(svgEl('text', { x: VTC_PX + VTC_PLOT_SIZE + 5, y: vtcYOf(v, vdd) + 3, 'text-anchor': 'start', 'font-size': '10', 'font-weight': '700', fill: THEME.ink }, label));
    });

    // Unity-gain slope = -1 reference line through center of transition box
    const xm = (cVIL + cVIH) / 2;
    const ym = (cVOL + cVOH) / 2;
    const xStart = vtcClamp(xm + ym - vdd, 0, vdd);
    const xEnd = vtcClamp(xm + ym, 0, vdd);
    svg.appendChild(
      svgEl('line', {
        x1: vtcXOf(xStart, vdd),
        y1: vtcYOf(vtcClamp(xm + ym - xStart, 0, vdd), vdd),
        x2: vtcXOf(xEnd, vdd),
        y2: vtcYOf(vtcClamp(xm + ym - xEnd, 0, vdd), vdd),
        stroke: THEME.slate,
        'stroke-width': '1.5',
        'stroke-dasharray': '5,4'
      })
    );

    // Sample fixed physical VTC curve (never stretched to user threshold sliders)
    const xs = [];
    for (let i = 0; i <= 100; i++) xs.push((i / 100) * vdd);
    const pts = xs
      .map((xv) => `${vtcXOf(xv, vdd).toFixed(1)},${vtcYOf(evalPhysicalVtc(xv, state.deviceId).vout, vdd).toFixed(1)}`)
      .join(' ');

    svg.appendChild(
      svgEl('polyline', {
        points: pts,
        fill: 'none',
        stroke: discipline.valid && physCheck.passes ? THEME.green : THEME.red,
        'stroke-width': '3'
      })
    );

    // Interactive probe crosshairs & dot
    const px = vtcXOf(vin, vdd);
    const py = vtcYOf(probe.vout, vdd);
    svg.appendChild(svgEl('line', { x1: px, y1: VTC_PY + VTC_PLOT_SIZE, x2: px, y2: py, stroke: THEME.amberDark, 'stroke-width': '1.5', 'stroke-dasharray': '3,3' }));
    svg.appendChild(svgEl('line', { x1: VTC_PX, y1: py, x2: px, y2: py, stroke: THEME.amberDark, 'stroke-width': '1.5', 'stroke-dasharray': '3,3' }));
    svg.appendChild(svgEl('circle', { cx: px, cy: py, r: 5.5, fill: THEME.amber, stroke: THEME.white, 'stroke-width': '2' }));
    const lblX = vin > vdd * 0.68 ? px - 8 : px + 8;
    const anchor = vin > vdd * 0.68 ? 'end' : 'start';
    const lblY = probe.vout > vdd * 0.86 ? py + 15 : py - 8;
    svg.appendChild(
      svgEl(
        'text',
        { x: lblX, y: lblY, 'text-anchor': anchor, 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.amberDark },
        `(${fmt(vin, 2)}, ${fmt(probe.vout, 2)})`
      )
    );

    // Axis titles
    svg.appendChild(
      svgEl('text', { x: VTC_PX + VTC_PLOT_SIZE / 2, y: 340, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.text }, 'Input Voltage V_in (V)')
    );
    svg.appendChild(
      svgEl(
        'text',
        { x: 16, y: VTC_PY + VTC_PLOT_SIZE / 2, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.text, transform: `rotate(-90 16 ${VTC_PY + VTC_PLOT_SIZE / 2})` },
        'Output Voltage V_out (V)'
      )
    );

    svg.addEventListener('click', (ev) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((ev.clientX - rect.left) / rect.width) * 380;
      const newVin = vtcClamp(((svgX - VTC_PX) / VTC_PLOT_SIZE) * vdd, 0, vdd);
      const snapped = Math.round(newVin * 20) / 20;
      state.vin = snapped;
      sliderRefs.vin.inp.value = String(snapped);
      sliderRefs.vin.readout.textContent = `${fmt(snapped, 2)} V`;
      render();
    });

    svgHolder.innerHTML = '';
    svgHolder.append(svg);
  }

  function render() {
    const { deviceId, VOL, VIL, VIH, VOH, vin } = state;
    const vdd = deviceVdd(deviceId);
    const discipline = analyzeStaticDiscipline({ VOL, VIL, VIH, VOH });
    const physCheck = checkVtcAgainstDiscipline(deviceId, { VOL, VIL, VIH, VOH, VDD: vdd });
    const boxVtc = evalVtc(vin, { VOL, VIL, VIH, VOH, VDD: vdd });
    const probe = evalPhysicalVtc(vin, deviceId);

    renderSvg(discipline, physCheck, probe, vdd);

    const outBand = classifyVtcOutputBand(probe.vout, { VOL, VOH });
    stats.update([
      {
        label: 'Discipline Status',
        value: discipline.valid ? 'VALID' : `INVALID (${discipline.errors.length})`
      },
      {
        label: 'Physical VTC Fit',
        value: physCheck.passes ? 'PASS' : 'FAIL (Forbidden)'
      },
      {
        label: 'Input Band (V_in)',
        value: classifyVtcInputLabel(boxVtc.band)
      },
      {
        label: 'Output Band (V_out)',
        value: outBand
      }
    ]);

    if (!discipline.valid) {
      diagBox.className = 'feedback show err';
      diagBox.textContent = discipline.errors.join(' ');
    } else if (!physCheck.passes) {
      diagBox.className = 'feedback show err';
      diagBox.textContent = physCheck.violations.join(' ');
    } else {
      diagBox.className = 'feedback';
      diagBox.textContent = '';
    }

    const gainStr = Number.isFinite(boxVtc.midGain) ? fmt(boxVtc.midGain, 3) : '-\\infty';
    const physStatus = physCheck.passes ? '\\text{PASS}' : '\\text{FAIL}';
    formulaBox.update([
      `High noise margin: $N_{MH} = V_{OH} - V_{IH} = ${fmt(VOH, 2)} - ${fmt(VIH, 2)} = ${fmt(discipline.NMH, 2)}\\text{ V}$ | Low noise margin: $N_{ML} = V_{IL} - V_{OL} = ${fmt(VIL, 2)} - ${fmt(VOL, 2)} = ${fmt(discipline.NML, 2)}\\text{ V}$`,
      `Forbidden width: $V_{IH} - V_{IL} = ${fmt(VIH, 2)} - ${fmt(VIL, 2)} = ${fmt(discipline.forbiddenWidth, 2)}\\text{ V}$ | Threshold box gain: $G = -\\frac{V_{OH} - V_{OL}}{V_{IH} - V_{IL}} = -\\frac{${fmt(VOH - VOL, 2)}}{${fmt(VIH - VIL, 2)}} = ${gainStr}$`,
      `Physical device (${deviceLabel(deviceId)}): $V_{\\text{out}}(V_{IL}) = ${fmt(physCheck.voutAtVil, 2)}\\text{ V}$, $V_{\\text{out}}(V_{IH}) = ${fmt(physCheck.voutAtVih, 2)}\\text{ V}$, $G_{\\text{phys,mid}} = ${fmt(physCheck.midGain, 2)}$ $\\implies$ $${physStatus}$`,
      `Operating point probe: $V_{\\text{in}} = ${fmt(vin, 2)}\\text{ V} \\implies V_{\\text{out}} = ${fmt(probe.vout, 2)}\\text{ V}$`
    ]);
  }

  let curProblem = VTC_CHALLENGE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problem',
    requiredKeys: ['tune', 'calc'],
    onNewProblems: () => {
      curProblem = pickRandom(VTC_CHALLENGE_POOL);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const inpNmh = el('input', { type: 'text', placeholder: 'N_MH (V)', className: 'input-sm' });
    const inpNml = el('input', { type: 'text', placeholder: 'N_ML (V)', className: 'input-sm' });
    const inpGain = el('input', { type: 'text', placeholder: '|G|', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'tune',
        prompt: '1) Threshold Design: Tune the sliders above so the active physical device VTC fits inside valid green boxes (no forbidden crossings) with noise immunity min(N_MH, N_ML) >= 1.0 V, transition gain magnitude |G| >= 2.0, and V_OL >= 0.2 V.',
        buttonText: 'Verify VTC Thresholds',
        check: () => {
          const d = analyzeStaticDiscipline(state);
          if (!d.valid) return { ok: false, msg: `Invalid static discipline: ${d.errors.join(' ')}` };
          const vdd = deviceVdd(state.deviceId);
          const phys = checkVtcAgainstDiscipline(state.deviceId, { ...state, VDD: vdd });
          if (!phys.passes) {
            return {
              ok: false,
              msg: `Physical device (${deviceLabel(state.deviceId)}) violates thresholds: ${phys.violations.join(' ')}`
            };
          }
          const { midGain } = evalVtc(state.vin, { ...state, VDD: vdd });
          const immunity = Math.min(d.NMH, d.NML);
          if (state.VOL < 0.2 - 1e-6) {
            return { ok: false, msg: `V_OL = ${fmt(state.VOL, 2)} V is below 0.20 V.` };
          }
          if (immunity < 1.0 - 1e-6) {
            return { ok: false, msg: `Noise immunity min(${fmt(d.NMH, 2)}, ${fmt(d.NML, 2)}) = ${fmt(immunity, 2)} V < 1.00 V.` };
          }
          if (Math.abs(midGain) < 2.0 - 1e-6) {
            return { ok: false, msg: `Gain magnitude |G| = ${fmt(Math.abs(midGain), 2)} < 2.00.` };
          }
          return {
            ok: true,
            msg: `Valid on ${deviceLabel(state.deviceId)}! N_MH = ${fmt(d.NMH, 2)} V, N_ML = ${fmt(d.NML, 2)} V, |G| = ${fmt(Math.abs(midGain), 2)}.`
          };
        }
      },
      {
        key: 'calc',
        prompt: `2) Margin & Gain Analyzer: Given V_OL = ${fmt(curProblem.VOL, 1)} V, V_IL = ${fmt(curProblem.VIL, 1)} V, V_IH = ${fmt(curProblem.VIH, 1)} V, V_OH = ${fmt(curProblem.VOH, 1)} V, enter N_MH, N_ML, and transition gain magnitude |G|:`,
        controls: [inpNmh, inpNml, inpGain],
        check: () => {
          const d = analyzeStaticDiscipline(curProblem);
          const { midGain } = evalVtc(0, { ...curProblem, VDD: 5.0 });
          const r1 = checkNumeric(inpNmh.value, d.NMH, 0.02);
          const r2 = checkNumeric(inpNml.value, d.NML, 0.02);
          const r3 = checkNumeric(inpGain.value, Math.abs(midGain), 0.02);
          if (r1.ok && r2.ok && r3.ok) {
            return { ok: true, msg: `Correct! N_MH = ${fmt(d.NMH, 2)} V, N_ML = ${fmt(d.NML, 2)} V, |G| = ${fmt(Math.abs(midGain), 3)}.` };
          }
          return {
            ok: false,
            msg: 'Check N_MH = V_OH - V_IH, N_ML = V_IL - V_OL, and |G| = (V_OH - V_OL) / (V_IH - V_IL).'
          };
        }
      }
    ]);
  }

  root.append(presetBar, workbenchGrid, formulaBox.el, challenges.el);
  render();
  renderChallenges();
}
