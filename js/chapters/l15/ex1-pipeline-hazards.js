/* Exercise 1: 5-Stage (IF/RF/ALU/MEM/WB) Pipeline Hazard Timeline (c15s1v1 - c15s1v6) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { analyzePipelineHazards } from '../../core/pipeline.js';
import { checkNumeric, fmt } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createCycleGrid } from '../../components/cycle-grid.js';

const PROGRAM_PRESETS = [
  {
    id: 'clean',
    label: 'Clean Independent Stream',
    bypass: true,
    loadUseStall: true,
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2)',
      'ADDC(R3, 4, R4)',
      'SUB(R5, R6, R7)',
      'OR(R8, R9, R10)'
    ]
  },
  {
    id: 'raw-bypass',
    label: 'RAW ALU Dependency',
    bypass: true,
    loadUseStall: true,
    branchTakenPenalty: 1,
    lines: [
      'ADDC(R1, 1, R2)',
      'SUBC(R2, 1, R3)',
      'MUL(R2, R3, R4)'
    ]
  },
  {
    id: 'no-bypass',
    label: 'Break It: No Bypass (RAW Stalls)',
    bypass: false,
    loadUseStall: true,
    branchTakenPenalty: 1,
    lines: [
      'ADDC(R1, 1, R2)',
      'SUBC(R2, 1, R3)',
      'MUL(R2, R3, R4)'
    ]
  },
  {
    id: 'load-use',
    label: 'Break It: Load-Use Hazard',
    bypass: true,
    loadUseStall: true,
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2)',
      'ADD(R2, R3, R4)',
      'SUB(R4, R5, R6)'
    ]
  },
  {
    id: 'branch-flush',
    label: 'Break It: Taken Branch Flush',
    bypass: true,
    loadUseStall: true,
    branchTakenPenalty: 1,
    lines: [
      'BNE(R1, loop, R31) // taken',
      'ADD(R2, R3, R4)',
      'SUB(R5, R6, R7)'
    ]
  }
];

const LEGEND_ITEMS = [
  { kind: 'if', label: 'IF' },
  { kind: 'rf', label: 'RF' },
  { kind: 'alu', label: 'ALU' },
  { kind: 'mem', label: 'MEM' },
  { kind: 'wb', label: 'WB' },
  { kind: 'bypass', label: 'RF + BYPASS' },
  { kind: 'stall', label: 'STALL' },
  { kind: 'flush', label: 'FLUSH' }
];

const CHALLENGE_CPI_VARIANTS = [
  {
    program: [
      'LD(R1, 0, R2)',
      'ADD(R2, R3, R4)',
      'SUB(R4, R5, R6)'
    ],
    note: 'Includes a load-use hazard (LD -> ADD) and an ALU dependency (ADD -> SUB).'
  },
  {
    program: [
      'ADDC(R1, 8, R2)',
      'LD(R2, 0, R3)',
      'MUL(R3, R4, R5)',
      'OR(R6, R7, R8)'
    ],
    note: 'Includes an ALU-to-LD address dependency and a load-use hazard (LD -> MUL).'
  },
  {
    program: [
      'LD(R1, 4, R2)',
      'ADDC(R5, 1, R6)',
      'ADD(R2, R6, R7)'
    ],
    note: 'Compiler scheduling places an independent ADDC between LD and ADD.'
  }
];

const CHALLENGE_HAZARD_VARIANTS = [
  {
    program: [
      'ADDC(R1, -1, R1)',
      'BNE(R1, loop, R31) // taken',
      'ADD(R2, R3, R4)'
    ],
    targetConsumerIndex: 1,
    targetReg: 1,
    preferType: 'RAW',
    question: 'With Bypassing ON and Taken Branch Penalty = 1, how is the RAW dependency on R1 for BNE resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    program: [
      'LD(R1, 0, R2)',
      'ADDC(R3, 4, R3)',
      'BEQ(R2, done, R31) // taken',
      'SUB(R4, R5, R6)'
    ],
    targetConsumerIndex: 2,
    targetReg: 2,
    preferType: 'RAW',
    question: 'With Bypassing ON and Taken Branch Penalty = 1, how is the RAW dependency on R2 for BEQ resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    program: [
      'ADDC(R1, 1, R2)',
      'ADD(R3, R4, R5)',
      'SUB(R6, R7, R8)',
      'BNE(R2, loop, R31) // taken',
      'OR(R9, R10, R11)'
    ],
    targetConsumerIndex: 3,
    targetReg: 2,
    preferType: 'RAW',
    question: 'With Bypassing ON and Taken Branch Penalty = 1, how is the RAW dependency on R2 for BNE resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    program: [
      'LD(R1, 0, R2)',
      'BEQ(R2, done, R31) // taken',
      'SUB(R4, R5, R6)'
    ],
    targetConsumerIndex: 1,
    targetReg: 2,
    preferType: 'LOAD_USE',
    question: 'With Bypassing ON and Taken Branch Penalty = 1, how is the initial LOAD_USE hazard on R2 handled when LD is in ALU and BEQ is in RF, and what is the total penalty (N_stall + N_flush)?'
  }
];

function resolutionBadgeClass(resolvedBy) {
  if (resolvedBy === 'FLUSH') return 'badge-err';
  if (resolvedBy === 'STALL') return 'badge-warn';
  return 'badge-ok';
}

function summarizeCycleStages(rows, cycle) {
  const entries = [];
  rows.forEach((row) => {
    const cell = (row.cells || []).find((c) => c.cycle === cycle);
    if (!cell) return;
    entries.push({
      sublabel: row.sublabel || '',
      label: row.label || '',
      text: cell.text,
      kind: cell.kind,
      title: cell.title || ''
    });
  });
  return entries;
}

export function initEx1(ctx) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const initialPreset = PROGRAM_PRESETS[1];
  const state = {
    presetId: initialPreset.id,
    programText: initialPreset.lines.join('\n'),
    bypass: initialPreset.bypass,
    loadUseStall: initialPreset.loadUseStall,
    branchTakenPenalty: initialPreset.branchTakenPenalty,
    revealMode: 'full',
    activeCycle: 1,
    lastResult: null,
    parseError: null
  };

  let cpiChallengeIdx = 0;
  let hazardChallengeIdx = 0;

  const presetBar = createToggleBar(
    PROGRAM_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: state.presetId,
      onSelect: (id) => {
        const preset = PROGRAM_PRESETS.find((p) => p.id === id);
        if (!preset) return;
        stepper.stop();
        state.presetId = preset.id;
        state.programText = preset.lines.join('\n');
        state.bypass = preset.bypass;
        state.loadUseStall = preset.loadUseStall;
        state.branchTakenPenalty = preset.branchTakenPenalty;
        state.activeCycle = 1;
        asmEditor.value = state.programText;
        syncPolicyButtons();
        recomputeAndRender();
      }
    }
  );

  const bypassBtn = btn('', () => {
    stepper.stop();
    state.bypass = !state.bypass;
    syncPolicyButtons();
    recomputeAndRender();
  });

  const loadUseBtn = btn('', () => {
    stepper.stop();
    state.loadUseStall = !state.loadUseStall;
    syncPolicyButtons();
    recomputeAndRender();
  });

  const branchPenaltyBtn = btn('', () => {
    stepper.stop();
    state.branchTakenPenalty = state.branchTakenPenalty === 1 ? 0 : 1;
    syncPolicyButtons();
    recomputeAndRender();
  });

  const revealModeBtn = btn('', () => {
    state.revealMode = state.revealMode === 'full' ? 'progressive' : 'full';
    syncPolicyButtons();
    renderDynamic();
  });

  function syncPolicyButtons() {
    bypassBtn.textContent = `Bypassing: ${state.bypass ? 'ON' : 'OFF'}`;
    bypassBtn.classList.toggle('btn-active', state.bypass);

    loadUseBtn.textContent = `Load-Use Stall: ${state.loadUseStall ? 'ON' : 'OFF'}`;
    loadUseBtn.classList.toggle('btn-active', state.loadUseStall);

    branchPenaltyBtn.textContent = `Branch Taken Penalty: ${state.branchTakenPenalty} cycle${state.branchTakenPenalty === 1 ? '' : 's'}`;
    branchPenaltyBtn.classList.toggle('btn-active', state.branchTakenPenalty === 1);

    revealModeBtn.textContent = `Reveal: ${state.revealMode === 'full' ? 'Full Timeline' : 'Progressive'}`;
    revealModeBtn.classList.toggle('btn-active', state.revealMode === 'progressive');
  }

  const policyBar = el('div', { className: 'toolbar' }, [
    bypassBtn,
    loadUseBtn,
    branchPenaltyBtn,
    revealModeBtn
  ]);

  // Persistent assembly editor mounted once outside dynamic containers
  const asmEditor = el('textarea', {
    className: 'asm-editor',
    'aria-label': 'Beta assembly instructions',
    spellcheck: 'false'
  });
  asmEditor.value = state.programText;

  const parseFeedback = el('div', { className: 'feedback' });

  asmEditor.addEventListener('input', () => {
    stepper.stop();
    state.programText = asmEditor.value;
    state.presetId = 'custom';
    presetBar.setActive(null);
    recomputeAndRender();
  });

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 650,
    onStep: () => {
      const total = state.lastResult ? state.lastResult.numCycles : 0;
      if (total <= 0) {
        stepper.stop();
        syncStepper();
        return;
      }
      if (state.activeCycle < total) {
        state.activeCycle++;
        renderDynamic();
      }
      if (state.activeCycle >= total && stepper.isPlaying()) {
        stepper.stop();
        syncStepper();
      }
    },
    onBack: () => {
      stepper.stop();
      if (state.activeCycle > 1) {
        state.activeCycle--;
        renderDynamic();
      }
    },
    onReset: () => {
      state.activeCycle = 1;
      renderDynamic();
    }
  });

  const legendStrip = el(
    'div',
    { className: 'toolbar' },
    LEGEND_ITEMS.map(({ kind, label }) =>
      el('span', { className: `cycle-cell mono cycle-cell-${kind}`, textContent: label })
    )
  );

  const gridHost = el('div');
  const activeStagePanel = el('div', { className: 'panel mt-sm' });
  const statCards = createStatCards();
  const formulaBox = createFormulaBox();
  const hazardLogHost = el('div', { className: 'panel mt-sm' });

  const workbench = el('div', { className: 'asm-layout' }, [
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'Beta Assembly Program' }),
      asmEditor,
      el('div', {
        className: 'text-sm text-muted mt-xs',
        textContent:
          'Syntax: ADD(R1, R2, R3), ADDC(R1, 4, R2), LD(Ra, off, Rc), ST(Rc, off, Ra), BNE(Ra, lbl, Rc) // taken, NOP().'
      }),
      parseFeedback
    ]),
    el('div', null, [
      el('div', { className: 'toolbar' }, [stepper.el]),
      legendStrip,
      gridHost
    ])
  ]);

  const challengeGroup = createChallengeGroup({
    title: 'Check Your Understanding: Pipeline CPI & Hazard Resolution',
    newButtonLabel: 'New Problems',
    onNewProblems: () => {
      cpiChallengeIdx = (cpiChallengeIdx + 1) % CHALLENGE_CPI_VARIANTS.length;
      hazardChallengeIdx = (hazardChallengeIdx + 1) % CHALLENGE_HAZARD_VARIANTS.length;
      buildChallenges();
    },
    requiredKeys: ['cpi-cycles', 'hazard-res'],
    onAllPassed: () => ctx.markDone('ex1')
  });

  root.append(
    presetBar.el,
    policyBar,
    workbench,
    statCards.el,
    formulaBox.el,
    activeStagePanel,
    hazardLogHost,
    challengeGroup.el
  );

  function syncStepper() {
    const total = state.lastResult ? state.lastResult.numCycles : 0;
    stepper.sync({
      stepLabel: 'Next Cycle',
      stepDisabled: total === 0 || state.activeCycle >= total,
      backDisabled: total === 0 || state.activeCycle <= 1,
      playDisabled: total === 0,
      atEnd: total > 0 && state.activeCycle >= total
    });
  }

  function recomputeAndRender() {
    try {
      const res = analyzePipelineHazards(state.programText, {
        bypass: state.bypass,
        loadUseStall: state.loadUseStall,
        branchTakenPenalty: state.branchTakenPenalty
      });
      state.lastResult = res;
      state.parseError = null;
      parseFeedback.className = 'feedback';
      parseFeedback.textContent = '';

      if (res.numCycles === 0) {
        state.activeCycle = 1;
      } else if (state.activeCycle > res.numCycles) {
        state.activeCycle = res.numCycles;
      } else if (state.activeCycle < 1) {
        state.activeCycle = 1;
      }
    } catch (err) {
      state.parseError = err.message;
      setFeedback(parseFeedback, false, err.message);
    }
    renderDynamic();
  }

  function renderDynamic() {
    const res = state.lastResult;
    syncStepper();

    if (!res || res.numCycles === 0) {
      gridHost.innerHTML = '';
      gridHost.append(
        el('div', {
          className: 'panel text-sm text-muted',
          textContent: state.parseError
            ? 'Fix the syntax error on the left to regenerate the 5-stage pipeline schedule.'
            : 'Enter at least one Beta instruction on the left to simulate the 5-stage pipeline.'
        })
      );
      statCards.update([
        { label: 'Active Cycle', value: '—' },
        { label: 'Total Cycles', value: 0 },
        { label: 'Bypassing', value: state.bypass ? 'ON' : 'OFF' },
        { label: 'Hazard Events', value: 0 }
      ]);
      formulaBox.update([
        '$\\text{CPI} = \\frac{N_{\\text{instr}} + N_{\\text{stall}} + N_{\\text{flush}}}{N_{\\text{instr}}} = \\text{—}$'
      ]);
      activeStagePanel.innerHTML = '';
      activeStagePanel.append(
        el('div', { className: 'panel-title', textContent: 'Active Cycle Stage Snapshot' }),
        el('div', { className: 'text-sm text-muted', textContent: 'No instructions scheduled.' })
      );
      hazardLogHost.innerHTML = '';
      hazardLogHost.append(
        el('div', { className: 'panel-title', textContent: 'Detected Hazard Log' }),
        el('div', { className: 'text-sm text-muted', textContent: 'No hazards detected.' })
      );
      return;
    }

    const isProgressive = state.revealMode === 'progressive';
    const visibleRows = isProgressive
      ? res.rows
          .map((r) => ({
            ...r,
            cells: r.cells.filter((c) => c.cycle <= state.activeCycle)
          }))
          .filter((r) => r.cells.length > 0)
      : res.rows;
    const shownCycles = isProgressive ? Math.max(1, state.activeCycle) : res.numCycles;

    gridHost.innerHTML = '';
    gridHost.append(
      createCycleGrid({
        rows: visibleRows,
        numCycles: shownCycles,
        activeCycle: state.activeCycle,
        cyclePrefix: 'C',
        onCellClick: (_rowIdx, cycle) => {
          stepper.stop();
          state.activeCycle = cycle;
          renderDynamic();
        }
      })
    );

    const activeEntries = summarizeCycleStages(res.rows, state.activeCycle);
    const visibleHazards = isProgressive
      ? res.hazards.filter((h) => h.cycle <= state.activeCycle)
      : res.hazards;
    const progInstrCount = isProgressive
      ? visibleRows.filter((r) => !r.isSquashed).length
      : res.executedCount;
    const progStalls = isProgressive
      ? new Set(
          visibleHazards.filter((h) => h.resolvedBy === 'STALL').map((h) => h.cycle)
        ).size
      : res.stallCycles;
    const progFlushes = isProgressive
      ? visibleRows.reduce(
          (sum, r) => sum + r.cells.filter((c) => c.kind === 'flush').length,
          0
        )
      : res.flushCycles;
    const progCpi =
      progInstrCount > 0 ? (progInstrCount + progStalls + progFlushes) / progInstrCount : 0;

    if (isProgressive) {
      statCards.update([
        {
          label: 'Active Cycle',
          value: `C${state.activeCycle}${state.activeCycle >= res.numCycles ? ' (Done)' : ''}`
        },
        { label: 'Active Stages', value: `${activeEntries.length} / 5` },
        { label: 'Bypassing', value: state.bypass ? 'ON' : 'OFF' },
        { label: `Hazards (to C${state.activeCycle})`, value: visibleHazards.length }
      ]);
    } else {
      statCards.update([
        { label: 'Active Cycle', value: `C${state.activeCycle} / C${res.numCycles}` },
        { label: 'Total Cycles', value: res.numCycles },
        { label: 'Bypassing', value: state.bypass ? 'ON' : 'OFF' },
        { label: 'Hazard Events', value: res.hazards.length }
      ]);
    }

    const cycleHazards = res.hazards.filter((h) => h.cycle === state.activeCycle);
    const hazardSummaryText =
      cycleHazards.length === 0
        ? `Cycle C${state.activeCycle}: No data or control hazards triggered in RF.`
        : `Cycle C${state.activeCycle}: ` +
          cycleHazards
            .map((h) =>
              h.type === 'CONTROL'
                ? `CONTROL (I${h.consumerIndex + 1} taken) -> ${h.resolvedBy}`
                : `${h.type} on R${h.reg} (I${h.producerIndex + 1} in ${h.producerStage} -> I${h.consumerIndex + 1} in RF) -> ${h.resolvedBy}`
            )
            .join(' | ');

    const cpiFormulaLine = isProgressive
      ? `$\\text{CPI (through } C_{${state.activeCycle}}\\text{)} = \\frac{N_{\\text{entered}} + N_{\\text{stall}} + N_{\\text{flush}}}{N_{\\text{entered}}} = \\frac{${progInstrCount} + ${progStalls} + ${progFlushes}}{${progInstrCount}} = ${fmt(progCpi, 3)}$`
      : `$\\text{CPI} = \\frac{N_{\\text{instr}} + N_{\\text{stall}} + N_{\\text{flush}}}{N_{\\text{instr}}} = \\frac{${res.executedCount} + ${res.stallCycles} + ${res.flushCycles}}{${res.executedCount}} = ${fmt(res.cpi, 3)}$`;

    formulaBox.update([cpiFormulaLine, hazardSummaryText]);

    // Active Cycle Stage Snapshot
    activeStagePanel.innerHTML = '';
    activeStagePanel.append(
      el('div', { className: 'panel-title', textContent: `Cycle C${state.activeCycle} Stage Activity` })
    );
    if (activeEntries.length === 0) {
      activeStagePanel.append(
        el('div', { className: 'text-sm text-muted', textContent: 'No active stages in this cycle.' })
      );
    } else {
      activeStagePanel.append(
        el(
          'div',
          { className: 'toolbar' },
          activeEntries.map((e) =>
            el('span', { className: 'signal-chip', title: e.title }, [
              el('span', { className: `cycle-cell mono cycle-cell-${e.kind}`, textContent: e.text }),
              el('span', { textContent: `${e.sublabel}: ${e.label}` })
            ])
          )
        )
      );
    }

    if (cycleHazards.length > 0) {
      activeStagePanel.append(
        el(
          'div',
          { className: 'toolbar mt-xs' },
          cycleHazards.map((h) =>
            el('span', { className: resolutionBadgeClass(h.resolvedBy) }, [
              h.type === 'CONTROL'
                ? `CONTROL -> ${h.resolvedBy} (annuls PC+4 in IF)`
                : `${h.type} R${h.reg} (${h.producerStage} -> RF): ${h.resolvedBy}`
            ])
          )
        )
      );
    }

    // Hazard Log Table
    hazardLogHost.innerHTML = '';
    hazardLogHost.append(
      el('div', {
        className: 'panel-title',
        textContent: isProgressive
          ? `Detected Hazard Log (${visibleHazards.length} event${visibleHazards.length === 1 ? '' : 's'} through C${state.activeCycle})`
          : `Detected Hazard Log (${res.hazards.length} event${res.hazards.length === 1 ? '' : 's'})`
      })
    );

    if (visibleHazards.length === 0) {
      hazardLogHost.append(
        el('div', {
          className: 'text-sm text-muted',
          textContent: isProgressive
            ? `No hazards up to cycle C${state.activeCycle}.`
            : 'Clean stream: zero RAW, load-use, or control hazards detected.'
        })
      );
    } else {
      const table = createDataTable({
        headers: ['Cycle', 'Hazard', 'Producer', 'Consumer (RF)', 'Reg', 'Resolution'],
        rows: visibleHazards.map((h) => {
          const isCurrent = h.cycle === state.activeCycle;
          const jumpBtn = btn(
            `C${h.cycle}`,
            () => {
              stepper.stop();
              state.activeCycle = h.cycle;
              renderDynamic();
            },
            { size: 'sm', active: isCurrent }
          );
          const prodRowIdx = res.rows.findIndex((r) => r.sublabel === `I${h.producerIndex + 1}`);
          const consRowIdx = res.rows.findIndex((r) => r.sublabel === `I${h.consumerIndex + 1}`);
          const prodText =
            h.type === 'CONTROL'
              ? '—'
              : `I${h.producerIndex + 1} (${h.producerStage})${prodRowIdx >= 0 ? ` ${res.rows[prodRowIdx].label}` : ''}`;
          const consText = `I${h.consumerIndex + 1}${consRowIdx >= 0 ? ` ${res.rows[consRowIdx].label}` : ''}`;
          const regText = h.reg !== null && h.reg !== undefined ? `R${h.reg}` : '—';

          return [
            jumpBtn,
            el('span', { className: 'mono fw-bold', textContent: h.type }),
            el('span', { className: 'mono text-sm', textContent: prodText }),
            el('span', { className: 'mono text-sm', textContent: consText }),
            el('span', { className: 'mono', textContent: regText }),
            el('span', { className: resolutionBadgeClass(h.resolvedBy), textContent: h.resolvedBy })
          ];
        })
      });
      hazardLogHost.append(table);
    }
  }

  function buildChallenges() {
    const v1 = CHALLENGE_CPI_VARIANTS[cpiChallengeIdx];
    const onRes = analyzePipelineHazards(v1.program, {
      bypass: true,
      loadUseStall: true,
      branchTakenPenalty: 1
    });
    const offRes = analyzePipelineHazards(v1.program, {
      bypass: false,
      loadUseStall: true,
      branchTakenPenalty: 1
    });

    const p1CyclesIn = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'cycles',
      'aria-label': 'Total cycles with bypassing enabled'
    });
    const p1CpiIn = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: 'e.g. 2.5',
      'aria-label': 'CPI with bypassing disabled'
    });

    const p1Prompt = el('div', null, [
      el('div', {
        textContent:
          '1. For the Beta sequence below (starting from an empty 5-stage pipeline to final WB drain), compute (a) total execution cycles with Bypassing ON (and Load-Use Stall ON), and (b) the effective CPI with Bypassing OFF:'
      }),
      el('pre', { className: 'mono-block mt-xs', textContent: v1.program.join('\n') }),
      el('div', { className: 'text-sm text-muted', textContent: v1.note })
    ]);

    const v2 = CHALLENGE_HAZARD_VARIANTS[hazardChallengeIdx];
    const hRes = analyzePipelineHazards(v2.program, {
      bypass: true,
      loadUseStall: true,
      branchTakenPenalty: 1
    });
    const targetHazard =
      hRes.hazards.find(
        (h) =>
          h.consumerIndex === v2.targetConsumerIndex &&
          h.reg === v2.targetReg &&
          (!v2.preferType || h.type === v2.preferType)
      ) || hRes.hazards[0];

    const expectedResolution = targetHazard.resolvedBy;
    const expectedPenalty = hRes.stallCycles + hRes.flushCycles;

    const p2ResSelect = el('select', { 'aria-label': 'Hazard resolution mechanism' }, [
      el('option', { value: '', textContent: 'Select resolution...' }),
      el('option', { value: 'BYPASS_ALU', textContent: 'BYPASS_ALU (forward from ALU)' }),
      el('option', { value: 'BYPASS_MEM', textContent: 'BYPASS_MEM (forward from MEM)' }),
      el('option', { value: 'BYPASS_WB', textContent: 'BYPASS_WB (forward from WB)' }),
      el('option', { value: 'STALL', textContent: 'STALL (freeze IF/RF + NOP bubble)' })
    ]);

    const p2PenaltyIn = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'cycles',
      'aria-label': 'Total stall plus flush penalty cycles'
    });

    const p2Prompt = el('div', null, [
      el('div', { textContent: `2. ${v2.question}` }),
      el('pre', { className: 'mono-block mt-xs', textContent: v2.program.join('\n') })
    ]);

    challengeGroup.setItems([
      {
        key: 'cpi-cycles',
        prompt: p1Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Cycles (Bypass ON):', p1CyclesIn]),
          el('label', { className: 'inline-label' }, ['CPI (Bypass OFF):', p1CpiIn])
        ],
        check: () => {
          const cCheck = checkNumeric(p1CyclesIn.value, onRes.numCycles, 0.001);
          const cpiCheck = checkNumeric(p1CpiIn.value, offRes.cpi, 0.02);
          if (cCheck.ok && cpiCheck.ok) {
            return {
              ok: true,
              msg: `Correct! Bypass ON takes ${onRes.executedCount} + ${onRes.stallCycles} + 4 = ${onRes.numCycles} cycles; Bypass OFF yields CPI = (${offRes.executedCount} + ${offRes.stallCycles}) / ${offRes.executedCount} = ${fmt(offRes.cpi, 3)}.`
            };
          }
          const parts = [];
          if (!cCheck.ok) {
            parts.push(
              `Bypass ON cycles: count N_instr (${onRes.executedCount}) + N_stall (${onRes.stallCycles}) + 4 fill/drain.`
            );
          }
          if (!cpiCheck.ok) {
            parts.push(
              `Bypass OFF CPI: each dependent consumer stalls up to 3 cycles until WB; use (N_instr + N_stall) / N_instr.`
            );
          }
          return { ok: false, msg: parts.join(' ') };
        }
      },
      {
        key: 'hazard-res',
        prompt: p2Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Resolution:', p2ResSelect]),
          el('label', { className: 'inline-label' }, ['N_stall + N_flush:', p2PenaltyIn])
        ],
        check: () => {
          if (!p2ResSelect.value) {
            return { ok: false, msg: 'Choose a hazard resolution mechanism from the dropdown.' };
          }
          const resOk = p2ResSelect.value === expectedResolution;
          const penCheck = checkNumeric(p2PenaltyIn.value, expectedPenalty, 0.001);
          if (resOk && penCheck.ok) {
            return {
              ok: true,
              msg: `Correct! Resolved by ${expectedResolution}, with ${hRes.stallCycles} stall + ${hRes.flushCycles} flush = ${expectedPenalty} penalty cycle${expectedPenalty === 1 ? '' : 's'}.`
            };
          }
          const hints = [];
          if (!resOk) {
            hints.push(
              'Check which stage holds the producer instruction when the branch enters RF (and whether it is a load in ALU).'
            );
          }
          if (!penCheck.ok) {
            hints.push(
              'Remember: a taken branch annuls 1 wrong-path PC+4 fetch (FLUSH), plus any unavoidable load-use STALL.'
            );
          }
          return { ok: false, msg: hints.join(' ') };
        }
      }
    ]);
  }

  syncPolicyButtons();
  recomputeAndRender();
  buildChallenges();
}
