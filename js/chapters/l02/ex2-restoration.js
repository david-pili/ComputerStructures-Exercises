/* Exercise 2: Signal Restoration Chain (c2s1v2 & c2s3v1) */
import { el, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { simulateRestorationChain, analyzeStaticDiscipline } from '../../core/logic.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createStepperControls,
  createChallengeGroup
} from '../../components/ui.js';

const EX2_VTC_SPEC = { VOL: 0.5, VIL: 1.5, VIH: 3.5, VOH: 4.5, VDD: 5.0 };

const EX2_STAGE_COUNTS = [2, 3, 4, 5];

const RESTORATION_CHALLENGES = [
  { VOL: 0.4, VIL: 1.2, VIH: 3.6, VOH: 4.6, stages: 4, dv: 0.3 },
  { VOL: 0.5, VIL: 1.4, VIH: 3.4, VOH: 4.7, stages: 3, dv: 0.4 },
  { VOL: 0.3, VIL: 1.1, VIH: 3.5, VOH: 4.5, stages: 5, dv: 0.25 },
  { VOL: 0.6, VIL: 1.5, VIH: 3.3, VOH: 4.8, stages: 4, dv: 0.35 }
];

const ex2Clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function chainBandOf(v) {
  if (v <= EX2_VTC_SPEC.VIL) return 'L';
  if (v >= EX2_VTC_SPEC.VIH) return 'H';
  return 'FORBIDDEN';
}

function chainBandLabel(band) {
  if (band === 'L') return 'Digital 0';
  if (band === 'H') return 'Digital 1';
  return 'FORBIDDEN';
}

function simulateAnalogChain({ vin0, stages, noiseSequence }) {
  const list = [];
  const forbiddenStages = [];
  let vin = vin0;
  for (let i = 0; i < stages; i++) {
    const vinBand = chainBandOf(vin);
    const vout = ex2Clamp(vin, 0, EX2_VTC_SPEC.VDD);
    const noise = Number.isFinite(noiseSequence[i]) ? noiseSequence[i] : 0;
    const vAfterNoise = ex2Clamp(vout + noise, 0, EX2_VTC_SPEC.VDD);
    const afterNoiseBand = chainBandOf(vAfterNoise);
    const inForbidden = vinBand === 'FORBIDDEN' || afterNoiseBand === 'FORBIDDEN';
    if (inForbidden) forbiddenStages.push(i + 1);
    list.push({
      stage: i + 1,
      vin,
      vinBand,
      vout,
      voutBand: chainBandOf(vout),
      noise,
      vAfterNoise,
      afterNoiseBand,
      inForbidden
    });
    vin = vAfterNoise;
  }
  const finalVoltage = list.length > 0 ? list[list.length - 1].vAfterNoise : ex2Clamp(vin0, 0, EX2_VTC_SPEC.VDD);
  const finalBand = chainBandOf(finalVoltage);
  return {
    stages: list,
    finalVoltage,
    finalBand,
    stayedValid: chainBandOf(vin0) !== 'FORBIDDEN' && forbiddenStages.length === 0,
    forbiddenStages
  };
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = {
    mode: 'digital',
    stages: 4,
    vin0: 1.2,
    dv: -0.6,
    noisePattern: 'all',
    activeStep: 4
  };

  let stepper = null;

  const modeBar = createToggleBar(
    [
      { value: 'digital', label: 'Digital Chain (Restoring)' },
      { value: 'analog', label: 'Analog Chain (Drift)' },
      { value: 'break', label: 'Break It: Noise > N_M' }
    ],
    {
      initialValue: state.mode,
      onSelect: (val) => {
        if (stepper) stepper.stop();
        state.mode = val;
        if (val === 'break') {
          state.stages = 4;
          state.vin0 = 1.5;
          state.dv = -1.2;
          state.noisePattern = 'stage1';
          state.activeStep = 4;
          syncPersistentControls();
        } else if (val === 'analog') {
          state.vin0 = 0.4;
          state.dv = 0.4;
          state.noisePattern = 'all';
          state.activeStep = state.stages;
          syncPersistentControls();
        }
        render();
      }
    }
  );

  // Persistent controls (mounted once outside dynamic containers)
  const stageSelect = el(
    'select',
    { 'aria-label': 'Number of stages' },
    EX2_STAGE_COUNTS.map((n) => el('option', { value: String(n), textContent: `${n} stages` }))
  );
  stageSelect.value = String(state.stages);
  stageSelect.addEventListener('change', () => {
    if (stepper) stepper.stop();
    state.stages = Number(stageSelect.value);
    state.activeStep = Math.min(state.activeStep, state.stages);
    render();
  });

  const patternSelect = el('select', { 'aria-label': 'Noise injection pattern' }, [
    el('option', { value: 'all', textContent: 'Every Stage (+ΔV)' }),
    el('option', { value: 'stage1', textContent: 'Stage 1 Spike Only' })
  ]);
  patternSelect.value = state.noisePattern;
  patternSelect.addEventListener('change', () => {
    state.noisePattern = patternSelect.value;
    render();
  });

  const vin0Slider = el('input', {
    type: 'range',
    min: '0',
    max: '5',
    step: '0.1',
    value: String(state.vin0),
    'aria-label': 'Initial voltage V0'
  });
  const vin0Val = el('span', { className: 'mono text-right', textContent: `${fmt(state.vin0, 2)} V` });
  vin0Slider.addEventListener('input', () => {
    state.vin0 = Number(vin0Slider.value);
    vin0Val.textContent = `${fmt(state.vin0, 2)} V`;
    render();
  });

  const dvSlider = el('input', {
    type: 'range',
    min: '-2',
    max: '2',
    step: '0.1',
    value: String(state.dv),
    'aria-label': 'Per-stage noise ΔV'
  });
  const dvVal = el('span', { className: 'mono text-right', textContent: `${state.dv >= 0 ? '+' : ''}${fmt(state.dv, 2)} V` });
  dvSlider.addEventListener('input', () => {
    state.dv = Number(dvSlider.value);
    dvVal.textContent = `${state.dv >= 0 ? '+' : ''}${fmt(state.dv, 2)} V`;
    render();
  });

  function syncPersistentControls() {
    stageSelect.value = String(state.stages);
    patternSelect.value = state.noisePattern;
    vin0Slider.value = String(state.vin0);
    vin0Val.textContent = `${fmt(state.vin0, 2)} V`;
    dvSlider.value = String(state.dv);
    dvVal.textContent = `${state.dv >= 0 ? '+' : ''}${fmt(state.dv, 2)} V`;
  }

  stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 650,
    onStep: () => {
      if (state.activeStep < state.stages) {
        state.activeStep++;
        if (state.activeStep >= state.stages) stepper.stop();
        render();
      } else {
        stepper.stop();
        render();
      }
    },
    onBack: () => {
      if (state.activeStep > 0) {
        state.activeStep--;
        render();
      }
    },
    onReset: () => {
      state.activeStep = 0;
      render();
    }
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Stages:', stageSelect]),
      el('label', { className: 'inline-label' }, ['Noise pattern:', patternSelect]),
      stepper.el
    ]),
    el('div', { className: 'slider-row' }, [el('strong', { textContent: 'V_0' }), vin0Slider, vin0Val]),
    el('div', { className: 'slider-row' }, [el('strong', { textContent: 'ΔV' }), dvSlider, dvVal])
  ]);

  const svgWrap = el('div', { className: 'svg-wrap' });
  const stats = createStatCards();
  const formulaBox = createFormulaBox();
  const diagBox = el('div', { className: 'feedback' });

  function buildNoiseSeq() {
    if (state.noisePattern === 'stage1') {
      return Array.from({ length: state.stages }, (_, i) => (i === 0 ? state.dv : 0));
    }
    return Array(state.stages).fill(state.dv);
  }

  function runSim() {
    const noiseSequence = buildNoiseSeq();
    if (state.mode === 'analog') {
      return simulateAnalogChain({ vin0: state.vin0, stages: state.stages, noiseSequence });
    }
    return simulateRestorationChain({ vin0: state.vin0, stages: state.stages, noiseSequence, vtc: EX2_VTC_SPEC });
  }

  function wireColor(band, isAnalog) {
    if (band === 'FORBIDDEN') return THEME.red;
    if (isAnalog) return THEME.amberDark;
    return THEME.green;
  }

  function renderDiagram(sim) {
    const W = 700;
    const H = 185;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: String(H) });
    const n = state.stages;
    const startX = 24;
    const endX = W - 24;
    const stepW = (endX - startX) / (n + 0.6);
    const cy = 92;
    const isAnalog = state.mode === 'analog';

    // Initial input wire V0
    const initBand = chainBandOf(state.vin0);
    const initColor = wireColor(initBand, isAnalog);
    const g0End = startX + stepW * 0.72;
    svg.appendChild(svgEl('line', { x1: startX, y1: cy, x2: g0End, y2: cy, stroke: initColor, 'stroke-width': '3.5' }));
    svg.appendChild(
      svgEl('rect', { x: startX, y: cy - 36, width: 64, height: 22, rx: 5, fill: THEME.white, stroke: initColor, 'stroke-width': '1.5' })
    );
    svg.appendChild(
      svgEl('text', { x: startX + 32, y: cy - 21, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: initColor }, `${fmt(state.vin0, 2)}V`)
    );
    svg.appendChild(
      svgEl('text', { x: startX + 32, y: cy + 20, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: THEME.muted }, 'V_0 in')
    );

    sim.stages.forEach((st, idx) => {
      const gx = startX + stepW * (0.72 + idx);
      const revealed = st.stage <= state.activeStep;
      const isCurrent = st.stage === state.activeStep;
      const gateW = 46;
      const outX = gx + gateW + (isAnalog ? 0 : 10);
      const nextGx = idx === n - 1 ? endX : startX + stepW * (0.72 + idx + 1);

      const gGroup = svgEl('g', { cursor: 'pointer' });
      gGroup.addEventListener('click', () => {
        if (stepper) stepper.stop();
        state.activeStep = st.stage;
        render();
      });

      if (isCurrent) {
        gGroup.appendChild(
          svgEl('rect', {
            x: gx - 6,
            y: cy - 30,
            width: gateW + 22,
            height: 60,
            rx: 8,
            fill: THEME.amberPale,
            stroke: THEME.amber,
            'stroke-width': '2'
          })
        );
      }

      // Gate triangle
      gGroup.appendChild(
        svgEl('polygon', {
          points: `${gx},${cy - 22} ${gx},${cy + 22} ${gx + gateW},${cy}`,
          fill: revealed ? THEME.white : THEME.slateLight,
          stroke: revealed ? THEME.ink : THEME.slate,
          'stroke-width': '2'
        })
      );
      if (!isAnalog) {
        gGroup.appendChild(
          svgEl('circle', {
            cx: gx + gateW + 5,
            cy,
            r: 5,
            fill: revealed ? THEME.white : THEME.slateLight,
            stroke: revealed ? THEME.ink : THEME.slate,
            'stroke-width': '2'
          })
        );
      }
      gGroup.appendChild(
        svgEl(
          'text',
          { x: gx + 16, y: cy + 4, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: THEME.ink },
          isAnalog ? 'CPY' : `G${st.stage}`
        )
      );

      // Output wire (gate out + noise -> wire voltage)
      if (revealed) {
        const wColor = wireColor(st.afterNoiseBand, isAnalog);
        const midWireX = (outX + nextGx) / 2;
        svg.appendChild(svgEl('line', { x1: outX, y1: cy, x2: nextGx, y2: cy, stroke: wColor, 'stroke-width': '3.5' }));

        // Noise injection marker
        if (Math.abs(st.noise) > 1e-6) {
          const sign = st.noise >= 0 ? '+' : '';
          svg.appendChild(
            svgEl('circle', { cx: midWireX, cy, r: 5, fill: THEME.amberSoft, stroke: THEME.amberDark, 'stroke-width': '1.5' })
          );
          svg.appendChild(
            svgEl(
              'text',
              { x: midWireX, y: cy + 20, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.amberDark },
              `${sign}${fmt(st.noise, 2)}V`
            )
          );
        }

        // Voltage pill after noise
        const pillX = midWireX - 30;
        svg.appendChild(
          svgEl('rect', { x: pillX, y: cy - 36, width: 60, height: 22, rx: 5, fill: THEME.white, stroke: wColor, 'stroke-width': '1.5' })
        );
        svg.appendChild(
          svgEl(
            'text',
            { x: midWireX, y: cy - 21, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', 'font-family': 'monospace', fill: wColor },
            `${fmt(st.vAfterNoise, 2)}V`
          )
        );
        svg.appendChild(
          svgEl(
            'text',
            { x: midWireX, y: cy - 44, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: THEME.muted },
            `out ${fmt(st.vout, 2)}V`
          )
        );
      } else {
        svg.appendChild(
          svgEl('line', { x1: outX, y1: cy, x2: nextGx, y2: cy, stroke: THEME.slateLight, 'stroke-width': '2.5', 'stroke-dasharray': '5,4' })
        );
        svg.appendChild(
          svgEl(
            'text',
            { x: (outX + nextGx) / 2, y: cy - 12, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.slate },
            '?'
          )
        );
      }

      svg.appendChild(gGroup);
    });

    svgWrap.innerHTML = '';
    svgWrap.append(svg);
  }

  function render() {
    const sim = runSim();
    const isAnalog = state.mode === 'analog';
    const d = analyzeStaticDiscipline(EX2_VTC_SPEC);
    renderDiagram(sim);

    stepper.sync({
      stepLabel: state.activeStep >= state.stages ? 'Done' : `Step ${state.activeStep + 1}`,
      stepDisabled: state.activeStep >= state.stages,
      backDisabled: state.activeStep <= 0,
      atEnd: state.activeStep >= state.stages
    });

    const curStage = state.activeStep > 0 ? sim.stages[state.activeStep - 1] : null;
    const curBand = curStage ? curStage.afterNoiseBand : chainBandOf(state.vin0);
    const revealedBroken = sim.stages.slice(0, state.activeStep).some((s) => s.inForbidden);

    let integrityLabel = 'Restored (Valid)';
    if (isAnalog) {
      integrityLabel = revealedBroken || chainBandOf(state.vin0) === 'FORBIDDEN'
        ? 'Analog Drift (FORBIDDEN)'
        : 'Analog Drift (Unrestored)';
    } else if (revealedBroken || chainBandOf(state.vin0) === 'FORBIDDEN') {
      integrityLabel = 'CORRUPTED (Forbidden)';
    }

    stats.update([
      { label: 'Chain Integrity', value: integrityLabel },
      { label: 'Revealed Stage', value: `${state.activeStep} / ${state.stages}` },
      { label: 'Initial Logic (V_0)', value: chainBandLabel(chainBandOf(state.vin0)) },
      { label: 'Current Logic', value: chainBandLabel(curBand) }
    ]);

    if (!isAnalog && (revealedBroken || chainBandOf(state.vin0) === 'FORBIDDEN')) {
      diagBox.className = 'feedback show err';
      diagBox.textContent =
        chainBandOf(state.vin0) === 'FORBIDDEN'
          ? `V_0 = ${fmt(state.vin0, 2)} V starts inside the forbidden zone (${EX2_VTC_SPEC.VIL}..${EX2_VTC_SPEC.VIH} V).`
          : `Noise pushed the wire into the forbidden zone (${EX2_VTC_SPEC.VIL}..${EX2_VTC_SPEC.VIH} V) at stage(s): ${sim.forbiddenStages.filter((s) => s <= state.activeStep).join(', ')}.`;
    } else {
      diagBox.className = 'feedback';
      diagBox.textContent = '';
    }

    const lines = [];
    if (isAnalog) {
      const revealed = sim.stages.slice(0, state.activeStep);
      const totalNoise = revealed.reduce((acc, s) => acc + s.noise, 0);
      const sumTerms = revealed
        .map((s, idx) => {
          const absVal = fmt(Math.abs(s.noise), 2);
          if (idx === 0) return s.noise < 0 ? `-${absVal}` : absVal;
          return s.noise < 0 ? `- ${absVal}` : `+ ${absVal}`;
        })
        .join(' ');
      const noiseDecomp = revealed.length > 1
        ? `\\sum \\Delta V_k = ${sumTerms} = ${totalNoise >= 0 ? '+' : ''}${fmt(totalNoise, 2)}\\text{ V}`
        : `\\sum \\Delta V_k = ${totalNoise >= 0 ? '+' : ''}${fmt(totalNoise, 2)}\\text{ V}`;
      lines.push(
        `Analog COPY rule: $V_{\\text{out},k} = V_{\\text{in},k} + \\Delta V_k$ (zero restoration; $${noiseDecomp}$)`
      );
    } else {
      lines.push(
        `Digital spec: $V_{OL}=${EX2_VTC_SPEC.VOL},\\; V_{IL}=${EX2_VTC_SPEC.VIL},\\; V_{IH}=${EX2_VTC_SPEC.VIH},\\; V_{OH}=${EX2_VTC_SPEC.VOH}\\text{ V} \\implies N_{ML}=${fmt(d.NML, 2)}\\text{ V},\\; N_{MH}=${fmt(d.NMH, 2)}\\text{ V}$`
      );
    }

    if (state.activeStep === 0) {
      lines.push(`Initial input: $V_0 = ${fmt(state.vin0, 2)}\\text{ V}$ (${chainBandLabel(chainBandOf(state.vin0))}). Click Step or Auto-play to trace each gate.`);
    } else {
      sim.stages.slice(0, state.activeStep).forEach((s) => {
        const sign = s.noise >= 0 ? '+' : '';
        const op = isAnalog ? '\\text{COPY}' : '\\text{INV}';
        const statusTxt = s.afterNoiseBand === 'FORBIDDEN' ? ' \\;\\text{[FORBIDDEN]}' : ` \\;\\text{[${chainBandLabel(s.afterNoiseBand)}]}`;
        lines.push(
          `Stage ${s.stage}: $V_{\\text{in}}=${fmt(s.vin, 2)}\\text{ V} \\xrightarrow{${op}} V_{\\text{out}}=${fmt(s.vout, 2)}\\text{ V} \\xrightarrow{${sign}${fmt(s.noise, 2)}} V_{\\text{wire}}=${fmt(s.vAfterNoise, 2)}\\text{ V}${statusTxt}$`
        );
      });
    }
    formulaBox.update(lines);
  }

  let curProb = RESTORATION_CHALLENGES[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problem',
    requiredKeys: ['break-chain', 'calc'],
    onNewProblems: () => {
      curProb = pickRandom(RESTORATION_CHALLENGES);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex2')
  });

  function renderChallenges() {
    const inpNm = el('input', { type: 'text', placeholder: 'Max |ΔV| (V)', className: 'input-sm' });
    const inpDrift = el('input', { type: 'text', placeholder: 'Total drift (V)', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'break-chain',
        prompt: '1) Break the Chain: Select a 4-stage Digital Chain (not Analog) with V_0 = 1.5 V, Noise pattern = Stage 1 Spike Only, and negative noise ΔV < 0 large enough to push Stage 1 into the forbidden zone. Step to Stage 4 and verify.',
        buttonText: 'Verify Stage-1 Breakdown',
        check: () => {
          if (state.mode === 'analog') {
            return { ok: false, msg: 'Switch to Digital Chain or Break It mode (not Analog).' };
          }
          if (state.stages !== 4) {
            return { ok: false, msg: `Set Stages to 4 (currently ${state.stages}).` };
          }
          if (Math.abs(state.vin0 - 1.5) > 0.05) {
            return { ok: false, msg: `Set V_0 = 1.5 V (currently ${fmt(state.vin0, 2)} V).` };
          }
          if (state.noisePattern !== 'stage1') {
            return { ok: false, msg: 'Set Noise pattern to Stage 1 Spike Only.' };
          }
          if (state.activeStep !== 4) {
            return { ok: false, msg: `Step through to Stage 4 (currently at Stage ${state.activeStep}).` };
          }
          const sim = runSim();
          if (state.dv < 0 && sim.forbiddenStages.includes(1)) {
            return { ok: true, msg: `Verified! Stage 1 dropped from 4.50 V to ${fmt(sim.stages[0].vAfterNoise, 2)} V (< V_IH = 3.50 V), breaking the static discipline.` };
          }
          return { ok: false, msg: `With ΔV = ${fmt(state.dv, 2)} V, Stage 1 wire is ${fmt(sim.stages[0].vAfterNoise, 2)} V. Apply ΔV < -1.0 V to cross below V_IH = 3.50 V.` };
        }
      },
      {
        key: 'calc',
        prompt: `2) Restoration vs. Drift: For V_OL = ${fmt(curProb.VOL, 2)} V, V_IL = ${fmt(curProb.VIL, 2)} V, V_IH = ${fmt(curProb.VIH, 2)} V, V_OH = ${fmt(curProb.VOH, 2)} V, enter (a) max negative noise magnitude |ΔV| tolerated by a worst-case 1 output (V_OH), and (b) total accumulated drift after ${curProb.stages} analog COPY stages each adding +${fmt(curProb.dv, 2)} V:`,
        controls: [inpNm, inpDrift],
        check: () => {
          const expNmh = curProb.VOH - curProb.VIH;
          const expDrift = curProb.stages * curProb.dv;
          const r1 = checkNumeric(inpNm.value, expNmh, 0.02);
          const r2 = checkNumeric(inpDrift.value, expDrift, 0.02);
          if (r1.ok && r2.ok) {
            return { ok: true, msg: `Correct! N_MH = ${fmt(expNmh, 2)} V, and ${curProb.stages} analog stages drift by +${fmt(expDrift, 2)} V.` };
          }
          return {
            ok: false,
            msg: 'Check (a) N_MH = V_OH - V_IH and (b) cumulative analog drift = K * ΔV.'
          };
        }
      }
    ]);
  }

  root.append(modeBar.el, controlsPanel, svgWrap, stats.el, diagBox, formulaBox.el, challenges.el);
  render();
  renderChallenges();
}
