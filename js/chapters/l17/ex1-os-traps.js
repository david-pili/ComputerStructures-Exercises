/* Exercise 1: Timesharing, PCB & SVC Trap Stepper (c17s1v1 - c17s1v5) */
import { el, btn } from '../../core/dom.js';
import { simulateOsTimesharing } from '../../core/memory.js';
import { checkNumeric, toHex } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createCycleGrid } from '../../components/cycle-grid.js';

const BASE_PROCESSES = [
  { name: 'P0', pc: 0x00001000, r0: 10, context: 0 },
  { name: 'P1', pc: 0x00002000, r0: 20, context: 1 }
];

const SCENARIO_PRESETS = [
  {
    id: 'clean-rr',
    label: 'Clean Round-Robin (Quantum = 2)',
    quantum: 2,
    steps: 8,
    events: [],
    skipXpAdjustOnIrq: false,
    skipSaveRestore: false,
    note: 'P0 and P1 alternate every 2 user cycles via TIMER_IRQ (0x80000008), saving UserMState PCBs and adjusting XP - 4 before returning with PC[31] = 0.'
  },
  {
    id: 'svc-calls',
    label: 'Completed vs. Retried SVC',
    quantum: 4,
    steps: 8,
    events: [
      { cycle: 2, type: 'SVC_DONE' },
      { cycle: 4, type: 'SVC_RETRY' },
      { cycle: 6, type: 'TIMER_IRQ' }
    ],
    skipXpAdjustOnIrq: false,
    skipSaveRestore: false,
    note: 'C2 executes a completed SVC (illegal opcode 1, trapping via hardware IllOp vector 0x80000004 for OS kernel SVC dispatch) resuming at XP; C4 hits a blocked ReadCh SVC_RETRY resuming at XP - 4 to retry SVC; C6 switches to P1 via TIMER_IRQ (0x80000008).'
  },
  {
    id: 'break-xp',
    label: 'Break It: Missing XP - 4',
    quantum: 2,
    steps: 8,
    events: [],
    skipXpAdjustOnIrq: true,
    skipSaveRestore: false,
    note: 'TIMER_IRQ (and SVC_RETRY) resumes at XP (PC + 4) instead of XP - 4, silently skipping an instruction (SKIPPED_INSTRUCTION).'
  },
  {
    id: 'break-pcb',
    label: 'Break It: Missing PCB Save/Restore',
    quantum: 2,
    steps: 8,
    events: [],
    skipXpAdjustOnIrq: false,
    skipSaveRestore: true,
    note: 'Context switch omits UserMState <-> PCB save/restore, leaking P0\'s r0 into P1\'s PCB (CORRUPTED_PCB_STATE).'
  },
  {
    id: 'break-priv',
    label: 'Break It: User-Mode Priv Op',
    quantum: 4,
    steps: 7,
    events: [
      { cycle: 2, type: 'PRIV_OP' },
      { cycle: 5, type: 'TIMER_IRQ' }
    ],
    skipXpAdjustOnIrq: false,
    skipSaveRestore: false,
    note: 'User program with PC[31] = 0 attempts a privileged operation at C2, trapping to 0x80000004 (PRIV_OP) and switching to P1.'
  }
];

const LEGEND_ITEMS = [
  { kind: 'user', label: 'USER (PC[31]=0)' },
  { kind: 'kernel', label: 'KERNEL (PC[31]=1)' },
  { kind: 'wait', label: 'WAIT (Saved PCB)' },
  { kind: 'err', label: 'ERR (Fault / Bug)' }
];

const CHALLENGE_TRAP_VARIANTS = [
  {
    kind: 'TIMER_IRQ',
    proc: 'P0',
    pcTrap: 0x00001008,
    xpExpected: 0x0000100c,
    resumeExpected: 0x00001008,
    prompt:
      'Process P0 is executing an instruction at PC = 0x1008 when an external TIMER_IRQ arrives. Compute (a) the XP value saved by hardware and (b) the resume PC after the OS completes the interrupt handler.'
  },
  {
    kind: 'SVC_DONE',
    proc: 'P1',
    pcTrap: 0x00002010,
    xpExpected: 0x00002014,
    resumeExpected: 0x00002014,
    prompt:
      'Process P1 executes an SVC(ReadCh) instruction at PC = 0x2010, and a character is immediately available so the kernel completes the SVC (updating saved R0 in UserMState). Compute (a) saved XP and (b) the resume PC.'
  },
  {
    kind: 'SVC_RETRY',
    proc: 'P0',
    pcTrap: 0x00001024,
    xpExpected: 0x00001028,
    resumeExpected: 0x00001024,
    prompt:
      'Process P0 executes SVC(ReadCh) at PC = 0x1024, but no character is ready so the handler takes the SVC_RETRY path (I_Wait). Compute (a) saved XP and (b) the resume PC when P0 next runs.'
  },
  {
    kind: 'TIMER_IRQ',
    proc: 'P1',
    pcTrap: 0x00003040,
    xpExpected: 0x00003044,
    resumeExpected: 0x00003040,
    prompt:
      'Process P1 is interrupted by TIMER_IRQ while executing ST(R0, 0, R1) at PC = 0x3040 (hardware forces MWR = 0 to abort the store). Compute (a) saved XP and (b) the resume PC.'
  }
];

const CHALLENGE_DIAG_VARIANTS = [
  {
    question:
      'After a TIMER_IRQ interrupts P0 at PC = 0x1008, P0 later resumes at PC = 0x100C, skipping the instruction at 0x1008. Diagnose the fault and identify the hardware vector for TIMER_IRQ:',
    faultExpected: 'SKIPPED_INSTRUCTION',
    secondLabel: 'TIMER_IRQ vector:',
    secondOptions: [
      { value: '0x80000004', label: '0x80000004' },
      { value: '0x80000008', label: '0x80000008' },
      { value: '0x8000000C', label: '0x8000000C' },
      { value: '0x00000008', label: '0x00000008 (PC[31]=0)' }
    ],
    secondExpected: '0x80000008',
    explanation:
      'Omitting XP - 4 on TIMER_IRQ causes SKIPPED_INSTRUCTION (resuming at XP instead of XP - 4); TIMER_IRQ enters kernel mode at 0x80000008.'
  },
  {
    question:
      'During a context switch from P0 (R0 = 12) to P1 (whose saved R0 was 20), P1 resumes with R0 = 12. Diagnose the fault and state PC[31] while Scheduler() executes:',
    faultExpected: 'CORRUPTED_PCB_STATE',
    secondLabel: 'PC[31] in Kernel:',
    secondOptions: [
      { value: '0', label: '0 (User Mode)' },
      { value: '1', label: '1 (Kernel Mode)' }
    ],
    secondExpected: '1',
    explanation:
      'Skipping UserMState <-> PCB save/restore causes CORRUPTED_PCB_STATE (leaking P0\'s registers into P1); Scheduler() executes in Kernel mode with PC[31] = 1.'
  },
  {
    question:
      'While running with PC[31] = 0, user process P0 attempts a privileged kernel-only operation at PC = 0x1004. Identify the resulting fault and the trap vector hardware jumps to:',
    faultExpected: 'PRIV_OP',
    secondLabel: 'Trap vector:',
    secondOptions: [
      { value: '0x80000000', label: '0x80000000 (Reset)' },
      { value: '0x80000004', label: '0x80000004 (IllOp / Priv)' },
      { value: '0x80000008', label: '0x80000008 (Timer IRQ)' }
    ],
    secondExpected: '0x80000004',
    explanation:
      'A privileged operation in user mode (PC[31] = 0) raises PRIV_OP and vectors to 0x80000004 with PC[31] = 1.'
  },
  {
    question:
      'A process executes SVC(ReadCh) at PC = 0x100C when no input is ready, and the OS forgets to subtract 4 from XP before calling Scheduler(). Diagnose the fault and state PC[31] after returning to user mode:',
    faultExpected: 'SKIPPED_INSTRUCTION',
    secondLabel: 'PC[31] after JMP(XP):',
    secondOptions: [
      { value: '0', label: '0 (User Mode)' },
      { value: '1', label: '1 (Kernel Mode)' }
    ],
    secondExpected: '0',
    explanation:
      'A retried SVC (SVC_RETRY) must subtract 4 from XP so the SVC re-executes; omitting XP - 4 causes SKIPPED_INSTRUCTION. Returning via JMP(XP) clears PC[31] back to 0 (User Mode).'
  }
];

function hex8(val) {
  return toHex(val >>> 0, 8);
}

function texText(str) {
  return String(str).replace(/_/g, '\\_');
}

function faultBadgeClass(type) {
  if (type === 'SKIPPED_INSTRUCTION' || type === 'CORRUPTED_PCB_STATE' || type === 'PRIV_OP') {
    return 'badge-err';
  }
  return 'badge-warn';
}

export function initEx1(ctx) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const initialPreset = SCENARIO_PRESETS[0];
  const state = {
    presetId: initialPreset.id,
    quantum: initialPreset.quantum,
    steps: initialPreset.steps,
    events: initialPreset.events.map((e) => ({ ...e })),
    skipXpAdjustOnIrq: initialPreset.skipXpAdjustOnIrq,
    skipSaveRestore: initialPreset.skipSaveRestore,
    revealMode: 'full',
    activeCycle: 1,
    fullResult: null
  };

  let trapChallengeIdx = 0;
  let diagChallengeIdx = 0;

  // Persistent controls mounted once outside dynamic containers
  const presetBar = createToggleBar(
    SCENARIO_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: state.presetId,
      onSelect: (id) => {
        const preset = SCENARIO_PRESETS.find((p) => p.id === id);
        if (!preset) return;
        stepper.stop();
        state.presetId = preset.id;
        state.quantum = preset.quantum;
        state.steps = preset.steps;
        state.events = preset.events.map((e) => ({ ...e }));
        state.skipXpAdjustOnIrq = preset.skipXpAdjustOnIrq;
        state.skipSaveRestore = preset.skipSaveRestore;
        state.activeCycle = 1;
        quantumSelect.value = String(state.quantum);
        syncControls();
        recomputeAndRender();
      }
    }
  );

  const quantumSelect = el(
    'select',
    { 'aria-label': 'Timesharing quantum (user cycles)' },
    [1, 2, 3, 4, 6].map((q) => el('option', { value: String(q), textContent: `Quantum = ${q}` }))
  );
  quantumSelect.value = String(state.quantum);
  quantumSelect.addEventListener('change', () => {
    stepper.stop();
    state.quantum = Number(quantumSelect.value) || 2;
    state.presetId = 'custom';
    presetBar.setActive(null);
    state.activeCycle = 1;
    syncControls();
    recomputeAndRender();
  });

  const xpAdjustBtn = btn('', () => {
    stepper.stop();
    state.skipXpAdjustOnIrq = !state.skipXpAdjustOnIrq;
    state.presetId = 'custom';
    presetBar.setActive(null);
    syncControls();
    recomputeAndRender();
  });

  const saveRestoreBtn = btn('', () => {
    stepper.stop();
    state.skipSaveRestore = !state.skipSaveRestore;
    state.presetId = 'custom';
    presetBar.setActive(null);
    syncControls();
    recomputeAndRender();
  });

  const revealModeBtn = btn('', () => {
    state.revealMode = state.revealMode === 'full' ? 'progressive' : 'full';
    syncControls();
    renderDynamic();
  });

  function syncControls() {
    xpAdjustBtn.textContent = `XP - 4 Adjust: ${state.skipXpAdjustOnIrq ? 'OFF (Bug)' : 'ON'}`;
    xpAdjustBtn.classList.toggle('btn-active', !state.skipXpAdjustOnIrq);

    saveRestoreBtn.textContent = `PCB Save/Restore: ${state.skipSaveRestore ? 'OFF (Bug)' : 'ON'}`;
    saveRestoreBtn.classList.toggle('btn-active', !state.skipSaveRestore);

    revealModeBtn.textContent = `Reveal: ${state.revealMode === 'full' ? 'Full Timeline' : 'Progressive'}`;
    revealModeBtn.classList.toggle('btn-active', state.revealMode === 'progressive');
  }

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 700,
    onStep: () => {
      const total = state.fullResult ? state.fullResult.numCycles : 0;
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

  const policyBar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label' }, ['Time Slice:', quantumSelect]),
    xpAdjustBtn,
    saveRestoreBtn,
    revealModeBtn
  ]);

  const scenarioNote = el('div', { className: 'text-sm text-muted mb-sm' });

  const legendStrip = el(
    'div',
    { className: 'toolbar' },
    LEGEND_ITEMS.map(({ kind, label }) =>
      el('span', { className: `cycle-cell mono cycle-cell-${kind}`, textContent: label })
    )
  );

  const gridHost = el('div');
  const statCards = createStatCards();
  const formulaBox = createFormulaBox();
  const pcbPanel = el('div', { className: 'panel mt-sm' });
  const eventLogPanel = el('div', { className: 'panel mt-sm' });

  const challengeGroup = createChallengeGroup({
    title: 'Check Your Understanding: XP Return Addresses & OS Fault Diagnosis',
    newButtonLabel: 'New Problems',
    onNewProblems: () => {
      trapChallengeIdx = (trapChallengeIdx + 1) % CHALLENGE_TRAP_VARIANTS.length;
      diagChallengeIdx = (diagChallengeIdx + 1) % CHALLENGE_DIAG_VARIANTS.length;
      buildChallenges();
    },
    requiredKeys: ['xp-resume', 'os-diag'],
    onAllPassed: () => ctx.markDone('ex1')
  });

  root.append(
    presetBar.el,
    policyBar,
    scenarioNote,
    el('div', { className: 'toolbar' }, [stepper.el]),
    legendStrip,
    gridHost,
    statCards.el,
    formulaBox.el,
    pcbPanel,
    eventLogPanel,
    challengeGroup.el
  );

  function syncStepper() {
    const total = state.fullResult ? state.fullResult.numCycles : 0;
    stepper.sync({
      stepLabel: 'Next Cycle',
      stepDisabled: total === 0 || state.activeCycle >= total,
      backDisabled: total === 0 || state.activeCycle <= 1,
      playDisabled: total === 0,
      atEnd: total > 0 && state.activeCycle >= total
    });
  }

  function simOptions(stepsOverride) {
    return {
      processes: BASE_PROCESSES,
      steps: stepsOverride ?? state.steps,
      quantum: state.quantum,
      events: state.events,
      skipXpAdjustOnIrq: state.skipXpAdjustOnIrq,
      skipSaveRestore: state.skipSaveRestore
    };
  }

  function recomputeAndRender() {
    state.fullResult = simulateOsTimesharing(simOptions());
    if (state.activeCycle > state.fullResult.numCycles) {
      state.activeCycle = state.fullResult.numCycles;
    } else if (state.activeCycle < 1) {
      state.activeCycle = 1;
    }
    const presetObj = SCENARIO_PRESETS.find((p) => p.id === state.presetId);
    scenarioNote.textContent = presetObj
      ? presetObj.note
      : `Custom settings: Quantum = ${state.quantum}, XP - 4 Adjust = ${state.skipXpAdjustOnIrq ? 'OFF' : 'ON'}, PCB Save/Restore = ${state.skipSaveRestore ? 'OFF' : 'ON'}.`;
    renderDynamic();
  }

  function renderDynamic() {
    const res = state.fullResult;
    syncStepper();
    if (!res || res.numCycles === 0) return;

    const isProgressive = state.revealMode === 'progressive';
    const shownCycles = isProgressive ? state.activeCycle : res.numCycles;
    const visibleRows = isProgressive
      ? res.rows.map((r) => ({
          ...r,
          cells: r.cells.filter((c) => c.cycle <= state.activeCycle)
        }))
      : res.rows;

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

    const curTrace = res.trace[state.activeCycle - 1];
    const snapAtCycle = simulateOsTimesharing(simOptions(state.activeCycle));
    const visibleTrace = isProgressive
      ? res.trace.filter((t) => t.cycle <= state.activeCycle)
      : res.trace;
    const visibleFaults = isProgressive
      ? res.faults.filter((f) => f.cycle <= state.activeCycle)
      : res.faults;

    // .stats-grid shows ONLY distinct summary metrics (no XP or resumedPC duplicates)
    statCards.update([
      {
        label: 'Active Cycle',
        value: isProgressive
          ? `C${state.activeCycle}${state.activeCycle >= res.numCycles ? ' (Done)' : ''}`
          : `C${state.activeCycle} / C${res.numCycles}`
      },
      {
        label: 'Current Mode',
        value: `${curTrace.mode} (PC[31]=${curTrace.pcBit31})`
      },
      {
        label: 'Active Process',
        value:
          curTrace.mode === 'KERNEL'
            ? `${curTrace.activeProc} (${curTrace.event})`
            : `${curTrace.activeProc} (ctx ${curTrace.context})`
      },
      {
        label: isProgressive ? `Faults (to C${state.activeCycle})` : 'Faults Detected',
        value: visibleFaults.length === 0 ? '0 (Clean)' : String(visibleFaults.length)
      }
    ]);

    // Decomposed .formula-sum via createFormulaBox()
    if (curTrace.mode === 'USER') {
      const nextPc = (curTrace.pc + 4) >>> 0;
      const formulaLines = [
        `$\\text{User Mode } (\\text{PC}[31] = 0): \\quad \\text{PC}_{\\text{exec}} = \\text{${hex8(curTrace.pc)}}, \\quad \\text{PC}_{\\text{next}} = \\text{${hex8(curTrace.pc)}} + 4 = \\text{${hex8(nextPc)}}$`,
        `$\\text{Process } ${curTrace.activeProc}: \\quad \\text{MMU Context} = ${curTrace.context}, \\quad R_0\\text{ (before)} = ${curTrace.r0} \\longrightarrow R_0\\text{ (after)} = ${curTrace.r0 + 1}$`
      ];
      if (curTrace.faults.length > 0) {
        formulaLines.push(
          `$\\text{Observed Fault: } ${curTrace.faults.map((f) => `${texText(f.type)}`).join(', ')}$`
        );
      }
      formulaBox.update(formulaLines);
    } else {
      const trapPc = (curTrace.xpBefore - 4) >>> 0;
      const lines = [
        `$\\text{Trap } (${texText(curTrace.event)}) \\implies \\text{PC}_{\\text{kernel}} = \\text{${hex8(curTrace.pc)}} \\;(\\text{PC}[31] = 1), \\quad \\text{XP} = \\text{PC}_{\\text{trap}} + 4 = \\text{${hex8(trapPc)}} + 4 = \\text{${hex8(curTrace.xpBefore)}}$`
      ];

      if (curTrace.event === 'TIMER_IRQ' || curTrace.event === 'SVC_RETRY') {
        if (state.skipXpAdjustOnIrq) {
          lines.push(
            `$\\text{Bug (Missing } \\text{XP}-4\\text{)}: \\quad \\text{PC}_{\\text{resume}} = \\text{XP} = \\text{${hex8(curTrace.resumedPc)}} \\neq \\text{${hex8(trapPc)}} \\;(\\text{skips instruction!})$`
          );
        } else {
          lines.push(
            `$\\text{Return (Interrupt/Retry)}: \\quad \\text{PC}_{\\text{resume}} = \\text{XP} - 4 = \\text{${hex8(curTrace.xpBefore)}} - 4 = \\text{${hex8(curTrace.resumedPc)}}$`
          );
        }
      } else if (curTrace.event === 'SVC_DONE') {
        lines.push(
          `$\\text{Return (Completed SVC)}: \\quad \\text{PC}_{\\text{resume}} = \\text{XP} = \\text{${hex8(trapPc)}} + 4 = \\text{${hex8(curTrace.resumedPc)}}$`
        );
      } else if (curTrace.event === 'PRIV_OP') {
        lines.push(
          `$\\text{Privilege Violation}: \\quad \\text{PC}[31] = 0 \\text{ cannot execute kernel op at } \\text{${hex8(trapPc)}} \\implies \\text{vector } \\text{0x80000004}$`
        );
      }

      const pcbLeak = curTrace.faults.find((f) => f.type === 'CORRUPTED_PCB_STATE');
      if (pcbLeak) {
        lines.push(
          `$\\text{Bug (Skipped Save/Restore)}: \\quad \\text{${pcbLeak.proc}} \\text{ inherits leaked } R_0 = ${curTrace.r0} \\text{ instead of its saved PCB state!}$`
        );
      }
      formulaBox.update(lines);
    }

    // Live PCB State Table as of activeCycle
    pcbPanel.innerHTML = '';
    pcbPanel.append(
      el('div', {
        className: 'panel-title',
        textContent: `Live PCB & UserMState Snapshot (End of Cycle C${state.activeCycle})`
      })
    );

    const pcbTable = createDataTable({
      headers: ['Process', 'Context', 'Saved / Next PC', 'PC[31] Mode', 'R0', 'Saved XP', 'State / Faults'],
      rows: snapAtCycle.finalPcbs.map((pcb, idx) => {
        const isCurrentTarget = idx === curTrace.procIndex;
        const cycleErr = curTrace.faults.some((f) => f.procIndex === idx);
        const rowFaults = pcb.faults.filter((f) => f.cycle <= state.activeCycle);

        let statusText = 'READY (Saved PCB)';
        let statusClass = 'badge-ok';
        if (cycleErr) {
          statusText = curTrace.faults.filter((f) => f.procIndex === idx).map((f) => f.type).join(', ');
          statusClass = 'badge-err';
        } else if (isCurrentTarget && curTrace.mode === 'KERNEL') {
          statusText = `TRAPPED (${curTrace.event})`;
          statusClass = 'badge-warn';
        } else if (isCurrentTarget && curTrace.mode === 'USER') {
          statusText = 'RUNNING (USER)';
          statusClass = 'badge-ok';
        } else if (rowFaults.length > 0) {
          statusText = `PRIOR FAULT (${rowFaults[rowFaults.length - 1].type})`;
          statusClass = 'badge-warn';
        }

        const modeText =
          isCurrentTarget && curTrace.mode === 'KERNEL'
            ? '0 (PCB) / CPU=1 (KERNEL)'
            : '0 (USER)';

        const cellClass = cycleErr
          ? 'mono asm-row-err'
          : isCurrentTarget
            ? 'mono asm-row-active'
            : 'mono';

        return [
          { text: pcb.name, className: `${cellClass} fw-bold` },
          { text: `ctx ${pcb.context}`, className: cellClass },
          { text: hex8(pcb.pc), className: cellClass },
          { text: modeText, className: cellClass },
          { text: String(pcb.r0), className: cellClass },
          { text: pcb.xp ? hex8(pcb.xp) : '—', className: cellClass },
          el('span', { className: statusClass, textContent: statusText })
        ];
      })
    });
    pcbPanel.append(pcbTable);

    // Trap, Context Switch & Fault Log
    const trapEntries = visibleTrace.filter((t) => t.event !== null || t.faults.length > 0);
    eventLogPanel.innerHTML = '';
    eventLogPanel.append(
      el('div', {
        className: 'panel-title',
        textContent: isProgressive
          ? `Trap & Fault Log (${trapEntries.length} event${trapEntries.length === 1 ? '' : 's'} through C${state.activeCycle})`
          : `Trap & Fault Log (${trapEntries.length} event${trapEntries.length === 1 ? '' : 's'})`
      })
    );

    if (trapEntries.length === 0) {
      eventLogPanel.append(
        el('div', {
          className: 'text-sm text-muted',
          textContent: isProgressive
            ? `No traps or faults observed up to cycle C${state.activeCycle}.`
            : 'No traps or faults recorded.'
        })
      );
    } else {
      const logTable = createDataTable({
        headers: ['Cycle', 'Process', 'Event / Fault', 'Kernel Vector', 'XP -> Resume PC', 'Detail'],
        rows: trapEntries.map((entry) => {
          const isCurrent = entry.cycle === state.activeCycle;
          const jumpBtn = btn(
            `C${entry.cycle}`,
            () => {
              stepper.stop();
              state.activeCycle = entry.cycle;
              renderDynamic();
            },
            { size: 'sm', active: isCurrent }
          );
          const hasFault = entry.faults.length > 0;
          const badgeCls = hasFault ? faultBadgeClass(entry.faults[0].type) : 'badge-ok';
          const eventLabel = hasFault
            ? entry.faults.map((f) => f.type).join(' + ')
            : entry.event;
          const detailText = hasFault
            ? entry.faults.map((f) => f.detail).join('; ')
            : entry.event === 'SVC_DONE'
              ? `Completed SVC for ${entry.activeProc}; resumed at XP`
              : entry.event === 'SVC_RETRY'
                ? `Blocked SVC for ${entry.activeProc}; adjusted XP - 4 to retry`
                : `Timer IRQ saved ${entry.activeProc} PCB at XP - 4 and switched context`;

          return [
            jumpBtn,
            el('span', { className: 'mono fw-bold', textContent: entry.activeProc }),
            el('span', { className: badgeCls, textContent: eventLabel }),
            el('span', { className: 'mono text-sm', textContent: entry.mode === 'KERNEL' ? hex8(entry.pc) : '—' }),
            el('span', {
              className: 'mono text-sm',
              textContent:
                entry.xpBefore !== null ? `${hex8(entry.xpBefore)} -> ${hex8(entry.resumedPc)}` : hex8(entry.pc)
            }),
            el('span', { className: 'text-sm', textContent: detailText })
          ];
        })
      });
      eventLogPanel.append(logTable);
    }
  }

  function buildChallenges() {
    const tVar = CHALLENGE_TRAP_VARIANTS[trapChallengeIdx];
    const xpIn = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: '0x...',
      'aria-label': 'Saved XP address'
    });
    const resumeIn = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: '0x...',
      'aria-label': 'Resume PC address'
    });

    const dVar = CHALLENGE_DIAG_VARIANTS[diagChallengeIdx];
    const faultSelect = el('select', { 'aria-label': 'Diagnosed OS failure mode' }, [
      el('option', { value: '', textContent: 'Select failure mode...' }),
      el('option', { value: 'SKIPPED_INSTRUCTION', textContent: 'SKIPPED_INSTRUCTION (missing XP - 4)' }),
      el('option', { value: 'CORRUPTED_PCB_STATE', textContent: 'CORRUPTED_PCB_STATE (missing save/restore)' }),
      el('option', { value: 'PRIV_OP', textContent: 'PRIV_OP (user-mode privileged op)' })
    ]);
    const secondSelect = el('select', { 'aria-label': dVar.secondLabel }, [
      el('option', { value: '', textContent: 'Select value...' }),
      ...dVar.secondOptions.map((o) => el('option', { value: o.value, textContent: o.label }))
    ]);

    challengeGroup.setItems([
      {
        key: 'xp-resume',
        prompt: `1. ${tVar.prompt}`,
        controls: [
          el('label', { className: 'inline-label' }, ['Saved XP:', xpIn]),
          el('label', { className: 'inline-label' }, ['Resume PC:', resumeIn])
        ],
        check: () => {
          const xpCheck = checkNumeric(xpIn.value, tVar.xpExpected, 0);
          const resCheck = checkNumeric(resumeIn.value, tVar.resumeExpected, 0);
          if (xpCheck.ok && resCheck.ok) {
            const ruleMsg =
              tVar.kind === 'SVC_DONE'
                ? 'completed SVC resumes at XP (= PC_trap + 4).'
                : `${tVar.kind} subtracts 4 so resume PC = XP - 4 (= PC_trap).`;
            return {
              ok: true,
              msg: `Correct! Hardware saves XP = ${hex8(tVar.xpExpected)}, and ${ruleMsg} (${hex8(tVar.resumeExpected)}).`
            };
          }
          const hints = [];
          if (!xpCheck.ok) {
            hints.push(`Hardware always saves XP = PC_trap + 4 (${hex8(tVar.pcTrap)} + 4).`);
          }
          if (!resCheck.ok) {
            hints.push(
              tVar.kind === 'SVC_DONE'
                ? 'For a completed SVC, return directly to XP so the instruction after SVC runs next.'
                : 'For TIMER_IRQ or SVC_RETRY, subtract 4 (XP - 4) so the interrupted/retried instruction executes.'
            );
          }
          return { ok: false, msg: hints.join(' ') };
        }
      },
      {
        key: 'os-diag',
        prompt: `2. ${dVar.question}`,
        controls: [
          el('label', { className: 'inline-label' }, ['Failure Mode:', faultSelect]),
          el('label', { className: 'inline-label' }, [dVar.secondLabel, secondSelect])
        ],
        check: () => {
          if (!faultSelect.value || !secondSelect.value) {
            return { ok: false, msg: 'Select both a failure mode and the second answer before checking.' };
          }
          const fOk = faultSelect.value === dVar.faultExpected;
          const sOk = secondSelect.value === dVar.secondExpected;
          if (fOk && sOk) {
            return { ok: true, msg: `Correct! ${dVar.explanation}` };
          }
          const hints = [];
          if (!fOk) {
            hints.push('Re-check whether the bug comes from missing XP - 4, missing PCB save/restore, or a user-mode privileged op.');
          }
          if (!sOk) {
            hints.push('Check the Key Concepts box for PC[31] (1 = Kernel, 0 = User) and the hardware trap vectors.');
          }
          return { ok: false, msg: hints.join(' ') };
        }
      }
    ]);
  }

  syncControls();
  recomputeAndRender();
  buildChallenges();
}
