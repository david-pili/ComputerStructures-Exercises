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
    branchPolicy: 'speculate',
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
    branchPolicy: 'speculate',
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
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'ADDC(R1, 1, R2)',
      'SUBC(R2, 1, R3)',
      'MUL(R2, R3, R4)'
    ]
  },
  {
    id: 'load-use',
    label: 'Break It: Load-Use (2-Cycle Stall)',
    bypass: true,
    loadUseStall: true,
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2)',
      'ADD(R2, R3, R4)',
      'SUB(R4, R5, R6)'
    ]
  },
  {
    id: 'load-use-scheduled',
    label: 'Load-Use Scheduled (2 Insns, 0 Stalls)',
    bypass: true,
    loadUseStall: true,
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2)',
      'MUL(R3, R4, R5)',
      'XOR(R6, R7, R8)',
      'SUBC(R2, 1, R9)'
    ]
  },
  {
    id: 'stale-load',
    label: 'Break It: Stale Load-Use (Stall OFF)',
    bypass: true,
    loadUseStall: false,
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2)',
      'ADD(R2, R3, R4)',
      'SUB(R4, R5, R6)'
    ]
  },
  {
    id: 'branch-always-stall',
    label: 'Branch: Always Stall (IRSrc_IF=1, 4/3 CPI)',
    bypass: true,
    loadUseStall: true,
    branchPolicy: 'always-stall',
    branchTakenPenalty: 1,
    lines: [
      'ADDC(R3, -1, R3)',
      'MUL(R4, R5, R6)',
      'BNE(R3, loop, R31) // not taken'
    ]
  },
  {
    id: 'branch-flush',
    label: 'Branch: Taken Flush (Speculate PC+4)',
    bypass: true,
    loadUseStall: true,
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'BNE(R1, loop, R31) // taken',
      'ADD(R2, R3, R4)',
      'SUB(R5, R6, R7)'
    ]
  },
  {
    id: 'exceptions-downstream',
    label: 'Exceptions: Downstream-Wins (MEM > RF)',
    bypass: true,
    loadUseStall: true,
    branchPolicy: 'speculate',
    branchTakenPenalty: 1,
    lines: [
      'LD(R1, 0, R2) // fault:MEM',
      'ILLOP // fault:RF',
      'ADD(R3, R4, R5)'
    ]
  }
];

const BRANCH_POLICY_LABELS = Object.freeze({
  speculate: 'Speculate PC+4',
  'always-stall': 'Always Stall (IRSrc_IF=1)',
  'delay-slot': 'Delay Slot (0 Flush)'
});

const LEGEND_ITEMS = [
  { kind: 'if', label: 'IF' },
  { kind: 'rf', label: 'RF' },
  { kind: 'alu', label: 'ALU' },
  { kind: 'mem', label: 'MEM' },
  { kind: 'wb', label: 'WB' },
  { kind: 'bypass', label: 'RF + BYPASS' },
  { kind: 'stall', label: 'STALL' },
  { kind: 'flush', label: 'FLUSH' },
  { kind: 'kernel', label: 'BNE→XP / TRAP' },
  { kind: 'err', label: 'FAULT / STALE' }
];

const CHALLENGE_CPI_VARIANTS = [
  {
    kind: 'bypass-on-off',
    branchPolicy: 'speculate',
    program: [
      'LD(R1, 0, R2)',
      'ADD(R2, R3, R4)',
      'SUB(R4, R5, R6)'
    ],
    note: 'Includes a 2-cycle load-use hazard (LD -> ADD until BYPASS_WB) and an ALU dependency (ADD -> SUB).'
  },
  {
    kind: 'bypass-on-off',
    branchPolicy: 'speculate',
    program: [
      'ADDC(R1, 8, R2)',
      'LD(R2, 0, R3)',
      'MUL(R3, R4, R5)',
      'OR(R6, R7, R8)'
    ],
    note: 'Includes an ALU-to-LD address dependency (BYPASS_ALU) and a 2-cycle load-use hazard (LD -> MUL until BYPASS_WB).'
  },
  {
    kind: 'bypass-on-off',
    branchPolicy: 'speculate',
    program: [
      'LD(R1, 4, R2)',
      'ADDC(R5, 1, R6)',
      'ADD(R2, R6, R7)'
    ],
    note: 'One independent instruction (ADDC) sits between LD and ADD, leaving 1 stall cycle before BYPASS_WB (two independent instructions are required for 0 stalls).'
  },
  {
    kind: 'always-stall-loop',
    branchPolicy: 'always-stall',
    program: [
      'ADDC(R3, -1, R3)',
      'MUL(R4, R5, R6)',
      'BNE(R3, loop, R31) // not taken'
    ],
    note: '3-instruction loop executed with Branch Policy = Always Stall (IRSrc_IF = 1) and Bypassing ON.'
  }
];

const CHALLENGE_HAZARD_VARIANTS = [
  {
    kind: 'hazard',
    program: [
      'ADDC(R1, -1, R1)',
      'BNE(R1, loop, R31) // taken',
      'ADD(R2, R3, R4)'
    ],
    targetConsumerIndex: 1,
    targetReg: 1,
    preferType: 'RAW',
    question: 'With Bypassing ON and Branch Policy = Speculate PC+4, how is the RAW dependency on R1 for BNE resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    kind: 'hazard',
    program: [
      'LD(R1, 0, R2)',
      'ADDC(R3, 4, R3)',
      'BEQ(R2, done, R31) // taken',
      'SUB(R4, R5, R6)'
    ],
    targetConsumerIndex: 2,
    targetReg: 2,
    preferType: 'RAW',
    question: 'With Bypassing ON and Branch Policy = Speculate PC+4, once the 1-cycle load-use stall finishes, how is the RAW dependency on R2 for BEQ resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    kind: 'hazard',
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
    question: 'With Bypassing ON and Branch Policy = Speculate PC+4, how is the RAW dependency on R2 for BNE resolved in RF, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    kind: 'hazard',
    program: [
      'LD(R1, 0, R2)',
      'BEQ(R2, done, R31) // taken',
      'SUB(R4, R5, R6)'
    ],
    targetConsumerIndex: 1,
    targetReg: 2,
    preferType: 'LOAD_USE',
    question: 'With Bypassing ON and Branch Policy = Speculate PC+4, how is the immediate LOAD_USE hazard on R2 handled while LD is in ALU/MEM, and what is the total penalty (N_stall + N_flush)?'
  },
  {
    kind: 'exception',
    program: [
      'LD(R1, 0, R2) // fault:MEM',
      'ILLOP // fault:RF',
      'ADD(R3, R4, R5)'
    ],
    question: 'Under pipelined exceptions, ILLOP detects an illegal opcode in RF at C3 and LD detects an invalid address in MEM at C4. Which stage wins exception priority, and what happens to ILLOP at C5?'
  }
];

function resolutionBadgeClass(resolvedBy) {
  if (resolvedBy === 'FLUSH' || resolvedBy === 'STALE_LOAD_DATA' || resolvedBy === 'TRAP_BNE_FLUSH') {
    return 'badge-err';
  }
  if (resolvedBy === 'STALL') return 'badge-warn';
  return 'badge-ok';
}

function formatHazardSummary(h) {
  if (h.type === 'CONTROL') {
    return `CONTROL (I${h.consumerIndex + 1}, ${h.branchPolicy || 'speculate'}) -> ${h.resolvedBy}`;
  }
  if (h.type === 'EXCEPTION' || h.type === 'INTERRUPT') {
    const over =
      h.overridden && h.overridden.length > 0
        ? ` [overrides ${h.overridden.map((o) => `${o.kind}@${o.stage}`).join(', ')}]`
        : '';
    return `${h.type} in ${h.stage} (I${h.consumerIndex + 1}) -> ${h.resolvedBy}${over}`;
  }
  if (h.type === 'LOAD_USE_HAZARD_CORRUPT') {
    return `STALE_LOAD_DATA on R${h.reg} (I${h.producerIndex + 1} in ${h.producerStage} before WB -> I${h.consumerIndex + 1} in RF)`;
  }
  return `${h.type} on R${h.reg} (I${h.producerIndex + 1} in ${h.producerStage} -> I${h.consumerIndex + 1} in RF) -> ${h.resolvedBy}`;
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
    branchPolicy: initialPreset.branchPolicy,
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
        state.branchPolicy = preset.branchPolicy || 'speculate';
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

  const branchPolicySelect = el(
    'select',
    { 'aria-label': 'Branch Policy' },
    [
      el('option', { value: 'speculate', textContent: 'Speculate PC+4 (taken=1 flush)' }),
      el('option', { value: 'always-stall', textContent: 'Always Stall (IRSrc_IF=1, 1 flush)' }),
      el('option', { value: 'delay-slot', textContent: 'Delay Slot (0 flush)' })
    ]
  );
  branchPolicySelect.addEventListener('change', () => {
    stepper.stop();
    state.branchPolicy = branchPolicySelect.value;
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

    branchPolicySelect.value = state.branchPolicy;

    revealModeBtn.textContent = `Reveal: ${state.revealMode === 'full' ? 'Full Timeline' : 'Progressive'}`;
    revealModeBtn.classList.toggle('btn-active', state.revealMode === 'progressive');
  }

  const policyBar = el('div', { className: 'toolbar' }, [
    bypassBtn,
    loadUseBtn,
    el('label', { className: 'inline-label' }, ['Branch Policy:', branchPolicySelect]),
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
  const diagnosticBanner = el('div', { className: 'feedback' });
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
          'Syntax: ADD(R1,R2,R3), ADDC(R1,4,R2), LD(Ra,off,Rc), ST(Rc,off,Ra), BNE(Ra,lbl,Rc) // taken, ILLOP // fault:RF, // fault:MEM, // irq:C2.'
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
    diagnosticBanner,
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
        branchPolicy: state.branchPolicy,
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
      diagnosticBanner.className = 'feedback';
      diagnosticBanner.textContent = '';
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
        { label: 'Branch Policy', value: BRANCH_POLICY_LABELS[state.branchPolicy] || state.branchPolicy },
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
    const visibleExceptions = isProgressive
      ? (res.exceptions || []).filter((ex) => ex.cycle <= state.activeCycle)
      : res.exceptions || [];
    const visibleCorrupt = visibleHazards.filter(
      (h) => h.resolvedBy === 'STALE_LOAD_DATA'
    );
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

    if (visibleCorrupt.length > 0) {
      const corruptCyclesList = [...new Set(visibleCorrupt.map((h) => `C${h.cycle}`))].join(', ');
      setFeedback(
        diagnosticBanner,
        false,
        `STALE_LOAD_DATA (${corruptCyclesList}): Load-Use Stall is OFF, so a consumer in RF read stale/address data before LD reached WB (${visibleCorrupt.length} corrupt read${visibleCorrupt.length === 1 ? '' : 's'}). Enable Load-Use Stall or schedule 2 independent instructions after LD.`
      );
    } else if (visibleExceptions.length > 0) {
      const lastEx = visibleExceptions[visibleExceptions.length - 1];
      const overrideNote =
        lastEx.overridden && lastEx.overridden.length > 0
          ? ` Downstream-wins priority overrode ${lastEx.overridden.map((o) => `${o.kind} at ${o.stage} (I${o.instrIndex + 1})`).join(', ')}.`
          : '';
      setFeedback(
        diagnosticBanner,
        'info',
        `${lastEx.kind} in ${lastEx.stage} at C${lastEx.cycle} (I${lastEx.instrIndex + 1}): rewritten to magic BNE (XP <- PC+4), upstream stages flushed, branching to ${lastEx.kind === 'IRQ' ? '0x80000008' : '0x80000004'}.${overrideNote}`
      );
    } else {
      diagnosticBanner.className = 'feedback';
      diagnosticBanner.textContent = '';
    }

    const branchPolicyShort = BRANCH_POLICY_LABELS[state.branchPolicy] || state.branchPolicy;

    if (isProgressive) {
      statCards.update([
        {
          label: 'Active Cycle',
          value: `C${state.activeCycle}${state.activeCycle >= res.numCycles ? ' (Done)' : ''}`
        },
        { label: 'Active Stages', value: `${activeEntries.length} / 5` },
        { label: 'Branch Policy', value: branchPolicyShort },
        {
          label: visibleCorrupt.length > 0 ? 'Stale Load Reads' : `Hazards (to C${state.activeCycle})`,
          value: visibleCorrupt.length > 0 ? `${visibleCorrupt.length} (STALE)` : visibleHazards.length
        }
      ]);
    } else {
      statCards.update([
        { label: 'Active Cycle', value: `C${state.activeCycle} / C${res.numCycles}` },
        { label: 'Total Cycles', value: res.numCycles },
        { label: 'Branch Policy', value: branchPolicyShort },
        {
          label: res.corruptCycles > 0 ? 'Stale Load Reads' : 'Hazard Events',
          value: res.corruptCycles > 0 ? `${res.corruptCycles} (STALE)` : res.hazards.length
        }
      ]);
    }

    const cycleHazards = res.hazards.filter((h) => h.cycle === state.activeCycle);
    const hazardSummaryText =
      cycleHazards.length === 0
        ? `Cycle C${state.activeCycle}: No data, control, or exception hazards triggered.`
        : `Cycle C${state.activeCycle}: ` +
          cycleHazards.map(formatHazardSummary).join(' | ');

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
              formatHazardSummary(h)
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
            : 'Clean stream: zero RAW, load-use, control, or exception hazards detected.'
        })
      );
    } else {
      const table = createDataTable({
        headers: ['Cycle', 'Hazard', 'Producer / Stage', 'Consumer / Faulting', 'Reg', 'Resolution'],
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
          const isTrap = h.type === 'EXCEPTION' || h.type === 'INTERRUPT';
          const prodText =
            h.type === 'CONTROL'
              ? `RF (${h.branchPolicy || 'speculate'})`
              : isTrap
                ? `${h.stage}${h.overridden?.length ? ` (> ${h.overridden.map((o) => o.stage).join(',')})` : ''}`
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
    const items = [];

    if (v1.kind === 'always-stall-loop') {
      const alwaysRes = analyzePipelineHazards(v1.program, {
        bypass: true,
        loadUseStall: true,
        branchPolicy: 'always-stall'
      });
      const loopCpi =
        (alwaysRes.executedCount + alwaysRes.stallCycles + alwaysRes.flushCycles) /
        alwaysRes.executedCount;

      const p1CyclesIn = el('input', {
        type: 'text',
        className: 'input-xs',
        placeholder: 'cycles',
        'aria-label': 'Total cycles under Always Stall'
      });
      const p1CpiIn = el('input', {
        type: 'text',
        className: 'input-sm',
        placeholder: 'e.g. 4/3',
        'aria-label': 'Effective CPI under Always Stall'
      });

      const p1Prompt = el('div', null, [
        el('div', {
          textContent:
            '1. For the 3-instruction loop body below using Branch Policy = Always Stall (IRSrc_IF = 1, Bypassing ON), compute (a) total execution cycles from empty pipeline to final WB drain, and (b) the effective CPI = (N_instr + N_stall + N_flush) / N_instr:'
        }),
        el('pre', { className: 'mono-block mt-xs', textContent: v1.program.join('\n') }),
        el('div', { className: 'text-sm text-muted', textContent: v1.note })
      ]);

      items.push({
        key: 'cpi-cycles',
        prompt: p1Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Cycles (Always Stall):', p1CyclesIn]),
          el('label', { className: 'inline-label' }, ['CPI (Always Stall):', p1CpiIn])
        ],
        check: () => {
          const cCheck = checkNumeric(p1CyclesIn.value, alwaysRes.numCycles, 0.001);
          const cpiCheck = checkNumeric(p1CpiIn.value, loopCpi, 0.02);
          if (cCheck.ok && cpiCheck.ok) {
            return {
              ok: true,
              msg: `Correct! Always Stall (IRSrc_IF=1) inserts 1 flush bubble even on an untaken branch: ${alwaysRes.executedCount} + ${alwaysRes.flushCycles} + 4 = ${alwaysRes.numCycles} cycles, and CPI = (${alwaysRes.executedCount} + ${alwaysRes.flushCycles}) / ${alwaysRes.executedCount} = 4/3 (${fmt(loopCpi, 3)}).`
            };
          }
          const parts = [];
          if (!cCheck.ok) {
            parts.push(
              `Cycles: N_instr (${alwaysRes.executedCount}) + N_flush (${alwaysRes.flushCycles}) + 4 fill/drain.`
            );
          }
          if (!cpiCheck.ok) {
            parts.push(
              'Under Always Stall (IRSrc_IF=1), every branch inserts 1 FLUSH bubble regardless of taken/untaken, giving (3 + 1)/3 = 4/3 (or 1.333).'
            );
          }
          return { ok: false, msg: parts.join(' ') };
        }
      });
    } else {
      const onRes = analyzePipelineHazards(v1.program, {
        bypass: true,
        loadUseStall: true,
        branchPolicy: v1.branchPolicy || 'speculate',
        branchTakenPenalty: 1
      });
      const offRes = analyzePipelineHazards(v1.program, {
        bypass: false,
        loadUseStall: true,
        branchPolicy: v1.branchPolicy || 'speculate',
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

      items.push({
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
              msg: `Correct! Bypass ON takes ${onRes.executedCount} + ${onRes.stallCycles} + 4 = ${onRes.numCycles} cycles (2-cycle load-use rule with BYPASS_WB); Bypass OFF yields CPI = (${offRes.executedCount} + ${offRes.stallCycles}) / ${offRes.executedCount} = ${fmt(offRes.cpi, 3)}.`
            };
          }
          const parts = [];
          if (!cCheck.ok) {
            parts.push(
              `Bypass ON cycles: count N_instr (${onRes.executedCount}) + N_stall (${onRes.stallCycles}, 2 stalls for immediate load-use until BYPASS_WB) + 4 fill/drain.`
            );
          }
          if (!cpiCheck.ok) {
            parts.push(
              `Bypass OFF CPI: each dependent consumer stalls up to 3 cycles until WB; use (N_instr + N_stall) / N_instr.`
            );
          }
          return { ok: false, msg: parts.join(' ') };
        }
      });
    }

    const v2 = CHALLENGE_HAZARD_VARIANTS[hazardChallengeIdx];
    if (v2.kind === 'exception') {
      const exRes = analyzePipelineHazards(v2.program, {
        bypass: true,
        loadUseStall: true,
        branchPolicy: 'speculate'
      });
      const memWinEx = exRes.exceptions.find((e) => e.stage === 'MEM') || exRes.exceptions[exRes.exceptions.length - 1];

      const p2StageSelect = el('select', { 'aria-label': 'Winning exception stage' }, [
        el('option', { value: '', textContent: 'Select winning stage...' }),
        el('option', { value: 'MEM', textContent: 'MEM (LD — downstream wins)' }),
        el('option', { value: 'RF', textContent: 'RF (ILLOP — detected earlier)' }),
        el('option', { value: 'IF', textContent: 'IF (ADD — youngest)' })
      ]);
      const p2FateSelect = el('select', { 'aria-label': 'Fate of ILLOP at cycle C5' }, [
        el('option', { value: '', textContent: 'Select ILLOP fate...' }),
        el('option', { value: 'FLUSH', textContent: 'FLUSH / NOP (annulled; LD becomes magic BNE->XP)' }),
        el('option', { value: 'BNE', textContent: 'BNE->XP (ILLOP commits XP; LD finishes WB)' }),
        el('option', { value: 'STALL', textContent: 'STALL (frozen in ALU)' })
      ]);

      const p2Prompt = el('div', null, [
        el('div', { textContent: `2. ${v2.question}` }),
        el('pre', { className: 'mono-block mt-xs', textContent: v2.program.join('\n') })
      ]);

      items.push({
        key: 'hazard-res',
        prompt: p2Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Winning Stage:', p2StageSelect]),
          el('label', { className: 'inline-label' }, ['ILLOP Fate:', p2FateSelect])
        ],
        check: () => {
          if (!p2StageSelect.value || !p2FateSelect.value) {
            return { ok: false, msg: 'Select both the winning exception stage and the fate of ILLOP.' };
          }
          const stageOk = p2StageSelect.value === (memWinEx?.stage || 'MEM');
          const fateOk = p2FateSelect.value === 'FLUSH';
          if (stageOk && fateOk) {
            return {
              ok: true,
              msg: 'Correct! Under downstream-wins priority (MEM > ALU > RF > IF), older LD in MEM overrides younger ILLOP in RF at C4: LD becomes magic BNE->XP (saving XP <- PC+4) and ILLOP is annulled (FLUSH -> NOP).'
            };
          }
          const hints = [];
          if (!stageOk) {
            hints.push('Remember: an older instruction further down the pipeline (MEM) takes precedence over a younger upstream instruction (RF), even if RF detected its fault earlier.');
          }
          if (!fateOk) {
            hints.push('Once LD in MEM faults, all instructions behind it in the pipeline (including ILLOP) must be annulled (FLUSH -> NOP).');
          }
          return { ok: false, msg: hints.join(' ') };
        }
      });
    } else {
      const hRes = analyzePipelineHazards(v2.program, {
        bypass: true,
        loadUseStall: true,
        branchPolicy: 'speculate',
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

      items.push({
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
              'Check which stage holds the producer when the consumer reads in RF (remember: LD data only becomes available in WB for BYPASS_WB).'
            );
          }
          if (!penCheck.ok) {
            hints.push(
              'Remember: a taken branch annuls 1 wrong-path PC+4 fetch (FLUSH), plus any load-use STALL cycles (2 if immediate, 1 if separated by 1 instruction).'
            );
          }
          return { ok: false, msg: hints.join(' ') };
        }
      });
    }

    challengeGroup.setItems(items);
  }

  syncPolicyButtons();
  recomputeAndRender();
  buildChallenges();
}
