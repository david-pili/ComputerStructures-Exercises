/* Exercise 1: Semaphore (wait/signal) & Bounded-Buffer Interleaving Stepper (c19s1v1 - c19s1v5) */
import { el, btn } from '../../core/dom.js';
import { simulateSemaphoreTrace } from '../../core/concurrency.js';
import { checkNumeric } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createCycleGrid } from '../../components/cycle-grid.js';

const MODE_PRESETS = [
  {
    id: 'bounded-buffer',
    label: 'Bounded-Buffer Producer/Consumer',
    shortLabel: 'Bounded Buffer',
    note: 'Producer waits on spaces and mutex, executes PUT, then signals mutex and chars; Consumer waits on chars and mutex, executes GET, then signals mutex and spaces.'
  },
  {
    id: 'atomic-mutex',
    label: 'Atomic Mutex Bank Debit',
    shortLabel: 'Atomic Mutex',
    note: 'lock = 1 serializes the LD/SUB/ST critical section so T0 debits 100 USD -> 50 USD before T1 enters and debits 50 USD -> 0 USD.'
  },
  {
    id: 'race-no-lock',
    label: 'Break It: Race Without Lock',
    shortLabel: 'Race Without Lock',
    note: 'Without mutual exclusion, T0 and T1 both load 100 USD before either stores; T1 overwrites T0\'s debit with stale 50 USD (LOST_UPDATE).'
  },
  {
    id: 'lost-wakeup',
    label: 'Break It: Non-Atomic wait / Lost Wakeup',
    shortLabel: 'Lost Wakeup',
    note: 'Splitting wait(spaces) into separate check (CHK) and decrement (DEC) steps lets P0 and P1 both pass on 1 remaining space, driving spaces = -1.'
  },
  {
    id: 'deadlock',
    label: 'Break It: Circular-Wait Deadlock',
    shortLabel: 'Circular Deadlock',
    note: 'T0 acquires lockA and T1 acquires lockB; when each waits on the other\'s held lock, both enter a permanent circular-wait deadlock (DEADLK).'
  }
];

const BUFFER_CAPACITIES = [1, 2, 4];

const LEGEND_ITEMS = [
  { kind: 'active', label: 'ACTIVE (Proceeds / Signals)' },
  { kind: 'wait', label: 'WAIT (Blocked in Queue)' },
  { kind: 'err', label: 'ERR / DEADLK (Violation)' }
];

const CHALLENGE_BOUND_VARIANTS = [
  {
    prompt:
      'An empty N = 4 circular buffer uses semaphores spaces, chars, and mutex to synchronize multiple producers and consumers. Enter (a) initial spaces, (b) initial chars, (c) initial mutex, and (d) the offset K such that the i-th signal(spaces) precedes the (i + K)-th wait(spaces).',
    labels: ['Initial spaces:', 'Initial chars:', 'Initial mutex:', 'Offset K:'],
    expected: [4, 0, 1, 4],
    explanation:
      'For N = 4 initially empty, spaces = 4, chars = 0, and mutex = 1; since spaces starts at K = 4, the i-th signal(spaces) precedes the (i + 4)-th wait(spaces).'
  },
  {
    prompt:
      'An empty N = 8 circular buffer uses semaphores spaces, chars, and mutex. Enter (a) initial spaces, (b) initial chars, (c) initial mutex, and (d) the offset K such that the i-th signal(chars) precedes the (i + K)-th wait(chars).',
    labels: ['Initial spaces:', 'Initial chars:', 'Initial mutex:', 'Offset K:'],
    expected: [8, 0, 1, 0],
    explanation:
      'For N = 8 initially empty, spaces = 8, chars = 0, and mutex = 1; because chars starts at K = 0, the i-th signal(chars) must precede the i-th wait(chars) (K = 0).'
  },
  {
    prompt:
      'An empty N = 6 FIFO buffer uses semaphores spaces, chars, and mutex. Enter (a) initial spaces, (b) initial chars, (c) initial mutex, and (d) the quiescent invariant sum spaces + chars when no thread is mid-update.',
    labels: ['Initial spaces:', 'Initial chars:', 'Initial mutex:', 'spaces + chars:'],
    expected: [6, 0, 1, 6],
    explanation:
      'For N = 6 initially empty, spaces = 6, chars = 0, mutex = 1, and at every quiescent point spaces + chars = N = 6.'
  },
  {
    prompt:
      'An empty N = 3 circular buffer lets the producer run ahead of the consumer. Enter (a) initial spaces, (b) initial chars, (c) initial mutex, and (d) the bound K such that the i-th RCV must precede the (i + K)-th SEND.',
    labels: ['Initial spaces:', 'Initial chars:', 'Initial mutex:', 'Bound K:'],
    expected: [3, 0, 1, 3],
    explanation:
      'With N = 3 slots, spaces = 3, chars = 0, mutex = 1, and the i-th RCV precedes the (i + 3)-th SEND (producer can be at most 3 items ahead).'
  }
];

const CHALLENGE_DIAG_VARIANTS = [
  {
    question:
      'Threads T0 and T1 both run LD(balance), SUB 50, ST(balance) concurrently on a 100 USD account with no lock semaphore. Both load 100 USD and store 50 USD, leaving 50 USD instead of 0 USD. Diagnose the bug and identify the proper fix:',
    primaryLabel: 'Observed Fault:',
    primaryOptions: [
      { value: 'LOST_UPDATE', label: 'LOST_UPDATE (unprotected critical section race)' },
      { value: 'DEADLOCK', label: 'DEADLOCK (circular wait)' },
      { value: 'NEGATIVE_SEMAPHORE', label: 'NEGATIVE_SEMAPHORE (non-atomic wait)' }
    ],
    primaryExpected: 'LOST_UPDATE',
    secondaryLabel: 'Correct Fix:',
    secondaryOptions: [
      { value: 'MUTEX_LOCK_1', label: 'Protect LD/SUB/ST with lock = 1 (wait/signal)' },
      { value: 'GLOBAL_LOCK_ORDER', label: 'Reorder multiple account locks' },
      { value: 'INIT_SPACES_0', label: 'Initialize lock = 0 before starting' }
    ],
    secondaryExpected: 'MUTEX_LOCK_1',
    explanation:
      'Interleaving LD/SUB/ST without mutual exclusion causes a LOST_UPDATE race; wrapping the critical section with wait(lock)/signal(lock) (lock = 1) yields 0 USD.'
  },
  {
    question:
      'A user-mode wait(spaces) routine checks spaces > 0 and decrements spaces in two separate non-atomic steps. P0 and P1 both observe spaces = 1, proceed, and decrement spaces to -1. Diagnose the bug and identify how semaphores avoid it:',
    primaryLabel: 'Observed Fault:',
    primaryOptions: [
      { value: 'NEGATIVE_SEMAPHORE', label: 'NEGATIVE_SEMAPHORE (non-atomic wait / lost wakeup)' },
      { value: 'LOST_UPDATE', label: 'LOST_UPDATE (bank balance race)' },
      { value: 'DEADLOCK', label: 'DEADLOCK (circular wait)' }
    ],
    primaryExpected: 'NEGATIVE_SEMAPHORE',
    secondaryLabel: 'Bootstrapping Fix:',
    secondaryOptions: [
      { value: 'ATOMIC_SVC_TCLR', label: 'Uninterruptible kernel SVC or atomic TCLR instruction' },
      { value: 'REMOVE_MUTEX', label: 'Remove mutex from producer and consumer' },
      { value: 'INCREASE_N', label: 'Double buffer capacity N without changing wait()' }
    ],
    secondaryExpected: 'ATOMIC_SVC_TCLR',
    explanation:
      'Non-atomic check-then-decrement drives S < 0 (NEGATIVE_SEMAPHORE) and violates mutual/resource bounds; wait/signal must run atomically via an uninterruptible kernel SVC or hardware test-and-clear (TCLR).'
  },
  {
    question:
      'In a two-account transfer, T0 acquires lockA then waits for lockB while T1 acquires lockB then waits for lockA. Both threads stall forever. Diagnose the failure and choose the standard avoidance strategy:',
    primaryLabel: 'Observed Fault:',
    primaryOptions: [
      { value: 'DEADLOCK', label: 'DEADLOCK (hold-and-wait + circular wait)' },
      { value: 'LOST_UPDATE', label: 'LOST_UPDATE (stale balance write)' },
      { value: 'NEGATIVE_SEMAPHORE', label: 'NEGATIVE_SEMAPHORE (S < 0)' }
    ],
    primaryExpected: 'DEADLOCK',
    secondaryLabel: 'Deadlock Avoidance:',
    secondaryOptions: [
      { value: 'GLOBAL_LOCK_ORDER', label: 'Global lock ordering (acquire lockA before lockB)' },
      { value: 'NON_ATOMIC_WAIT', label: 'Use non-atomic check-then-decrement' },
      { value: 'SET_LOCKS_0', label: 'Initialize lockA = 0 and lockB = 0' }
    ],
    secondaryExpected: 'GLOBAL_LOCK_ORDER',
    explanation:
      'Acquiring locks in opposite orders creates a circular wait (DEADLOCK); enforcing a global ordering on lock acquisition prevents cycles.'
  },
  {
    question:
      'Inside an OS kernel SVC handler for wait(S), the kernel finds S = 0. How does the kernel guarantee atomicity and ensure the calling process retries wait(S) once woken by signal(S)?',
    primaryLabel: 'Atomicity Source:',
    primaryOptions: [
      { value: 'KERNEL_UNINTERRUPTIBLE', label: 'Kernel mode (PC[31]=1) runs uninterruptibly' },
      { value: 'USER_SPIN_LD_ST', label: 'User-mode LD/SUB/ST loop without TCLR' },
      { value: 'DISABLE_SIGNALS', label: 'Skip signal(S) when buffer is empty' }
    ],
    primaryExpected: 'KERNEL_UNINTERRUPTIBLE',
    secondaryLabel: 'Retry Mechanism:',
    secondaryOptions: [
      { value: 'SLEEP_XP_MINUS_4', label: 'Sleep process & set resume PC = XP - 4 to retry SVC' },
      { value: 'RESUME_AT_XP', label: 'Return directly to XP to skip the wait SVC' },
      { value: 'DEC_NEGATIVE', label: 'Decrement S to -1 and continue immediately' }
    ],
    secondaryExpected: 'SLEEP_XP_MINUS_4',
    explanation:
      'Kernel SVC handlers run with PC[31] = 1 (interrupts disabled) for atomicity; when S = 0, the kernel marks the process asleep and adjusts XP - 4 so the wait SVC re-executes on wakeup.'
  }
];

function texText(str) {
  return String(str).replace(/_/g, '\\_');
}

function faultBadgeClass(type) {
  if (type === 'DEADLOCK' || type === 'LOST_UPDATE' || type === 'NEGATIVE_SEMAPHORE') {
    return 'badge-err';
  }
  return 'badge-warn';
}

function formatOpLabel(step) {
  if (!step) return 'IDLE';
  if (step.sem) return `${step.action}(${step.sem})`;
  return step.action;
}

function getThreadStatusesAtCycle(rows, cycle) {
  return rows.map((row) => {
    const cell = (row.cells || []).find((c) => c.cycle === cycle);
    if (!cell) {
      return { thread: row.label, kind: 'idle', text: 'READY', title: `${row.label} idle on this step` };
    }
    return {
      thread: row.label,
      kind: cell.kind || 'active',
      text: cell.text,
      title: cell.title || cell.text
    };
  });
}

function describeStepDetail(step) {
  if (!step) return '';
  if (step.fault) return step.fault.detail;
  if (step.blocked) return `${step.thread} blocked waiting for ${step.sem} = 0`;
  if (step.action === 'PUT') return `Inserted item into buffer (occupancy = ${step.bufferCount})`;
  if (step.action === 'GET') return `Removed item from buffer (occupancy = ${step.bufferCount})`;
  if (step.action === 'LD_BAL') return `Loaded shared balance = ${step.balance} USD into thread register`;
  if (step.action === 'SUB_ST_BAL') return `Debited 50 USD and stored balance = ${step.balance} USD`;
  if (step.action === 'WAIT_CHECK') return `Non-atomic check saw ${step.sem} = ${step.semaphores[step.sem]} > 0`;
  if (step.action === 'WAIT_DEC') return `Non-atomic decrement set ${step.sem} = ${step.semaphores[step.sem]}`;
  if (step.action === 'WAIT') return `Acquired ${step.sem} -> ${step.sem} = ${step.semaphores[step.sem]}`;
  if (step.action === 'SIGNAL') return `Signaled ${step.sem} -> ${step.sem} = ${step.semaphores[step.sem]}`;
  return step.action;
}

export function initEx1(ctx) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    mode: MODE_PRESETS[0].id,
    bufferCap: 2,
    revealMode: 'full',
    activeCycle: 1,
    fullResult: null
  };

  let boundChallengeIdx = 0;
  let diagChallengeIdx = 0;

  // Persistent controls mounted once outside dynamic containers
  const modeBar = createToggleBar(
    MODE_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: state.mode,
      onSelect: (modeId) => {
        stepper.stop();
        state.mode = modeId;
        state.activeCycle = 1;
        syncControls();
        recomputeAndRender();
      }
    }
  );

  const capSelect = el(
    'select',
    { 'aria-label': 'Bounded buffer capacity N' },
    BUFFER_CAPACITIES.map((n) => el('option', { value: String(n), textContent: `N = ${n}` }))
  );
  capSelect.value = String(state.bufferCap);
  capSelect.addEventListener('change', () => {
    stepper.stop();
    state.bufferCap = Number(capSelect.value) || 2;
    state.activeCycle = 1;
    syncControls();
    recomputeAndRender();
  });

  const revealModeBtn = btn('', () => {
    state.revealMode = state.revealMode === 'full' ? 'progressive' : 'full';
    syncControls();
    renderDynamic();
  });

  function syncControls() {
    revealModeBtn.textContent = `Reveal: ${state.revealMode === 'full' ? 'Full Timeline' : 'Progressive'}`;
    revealModeBtn.classList.toggle('btn-active', state.revealMode === 'progressive');
  }

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 650,
    onStep: () => {
      const total = state.fullResult ? state.fullResult.numCycles : 0;
      if (total <= 0) {
        stepper.stop();
        syncStepper();
        return;
      }
      if (state.activeCycle < total) {
        state.activeCycle += 1;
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
        state.activeCycle -= 1;
        renderDynamic();
      }
    },
    onReset: () => {
      state.activeCycle = 1;
      renderDynamic();
    }
  });

  const configBar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label' }, ['Buffer Capacity:', capSelect]),
    revealModeBtn,
    stepper.el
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
  const statePanel = el('div', { className: 'panel mt-sm' });
  const tracePanel = el('div', { className: 'panel mt-sm' });

  const challengeGroup = createChallengeGroup({
    title: 'Check Your Understanding: Semaphore Invariants & Synchronization Failures',
    newButtonLabel: 'New Problems',
    onNewProblems: () => {
      boundChallengeIdx = (boundChallengeIdx + 1) % CHALLENGE_BOUND_VARIANTS.length;
      diagChallengeIdx = (diagChallengeIdx + 1) % CHALLENGE_DIAG_VARIANTS.length;
      buildChallenges();
    },
    requiredKeys: ['sem-bounds', 'sync-diag'],
    onAllPassed: () => ctx.markDone('ex1')
  });

  root.append(
    modeBar.el,
    configBar,
    scenarioNote,
    legendStrip,
    gridHost,
    statCards.el,
    formulaBox.el,
    statePanel,
    tracePanel,
    challengeGroup.el
  );

  function syncStepper() {
    const total = state.fullResult ? state.fullResult.numCycles : 0;
    stepper.sync({
      stepLabel: 'Next Step',
      stepDisabled: total === 0 || state.activeCycle >= total,
      backDisabled: total === 0 || state.activeCycle <= 1,
      playDisabled: total === 0,
      atEnd: total > 0 && state.activeCycle >= total
    });
  }

  function recomputeAndRender() {
    state.fullResult = simulateSemaphoreTrace({
      mode: state.mode,
      bufferCap: state.bufferCap
    });
    if (state.activeCycle > state.fullResult.numCycles) {
      state.activeCycle = state.fullResult.numCycles;
    } else if (state.activeCycle < 1) {
      state.activeCycle = 1;
    }
    const preset = MODE_PRESETS.find((p) => p.id === state.mode);
    scenarioNote.textContent = preset ? preset.note : '';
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

    const stepIdx = Math.min(state.activeCycle, res.steps.length) - 1;
    const curStep = res.steps[stepIdx];
    const isDeadlockBeat = state.activeCycle > res.steps.length && res.deadlocked;
    const visibleSteps = isProgressive
      ? res.steps.filter((s) => s.cycle <= state.activeCycle)
      : res.steps;
    const visibleFaults = isProgressive
      ? res.faults.filter((f) => f.cycle <= state.activeCycle)
      : res.faults;

    const semSnap = curStep ? curStep.semaphores : res.semaphores;
    const bufCount = curStep ? curStep.bufferCount : res.bufferCount;
    const balSnap = curStep ? curStep.balance : res.finalBalance;
    const threadStatuses = getThreadStatusesAtCycle(res.rows, state.activeCycle);
    const blockedCount = threadStatuses.filter((t) => t.kind === 'wait' || t.kind === 'err').length;

    const preset = MODE_PRESETS.find((p) => p.id === state.mode);
    const modeValue =
      state.mode === 'bounded-buffer' || state.mode === 'lost-wakeup'
        ? `${preset.shortLabel} (N=${state.bufferCap})`
        : preset.shortLabel;

    let resourceLabel = 'Buffer Occupancy';
    let resourceValue = `${bufCount} / ${state.bufferCap} slots`;
    if (state.mode === 'atomic-mutex') {
      const activeInCs = threadStatuses.find((t) => t.text === 'LD(100)' || t.text === 'LD(50)' || t.text.startsWith('ST('));
      resourceLabel = 'Critical Section';
      resourceValue = semSnap.lock === 0 ? `Locked (${activeInCs ? activeInCs.thread : 'T0/T1'})` : 'Unlocked (lock=1)';
    } else if (state.mode === 'race-no-lock') {
      resourceLabel = 'Mutual Exclusion';
      resourceValue = 'None (Unprotected)';
    } else if (state.mode === 'deadlock') {
      resourceLabel = 'Blocked Threads';
      resourceValue = `${blockedCount} / ${threadStatuses.length} waiting`;
    }

    const syncStatusValue =
      visibleFaults.length > 0
        ? `${visibleFaults.length} Fault (${visibleFaults[visibleFaults.length - 1].type})`
        : isProgressive && state.activeCycle < res.numCycles
          ? `Clean (to C${state.activeCycle})`
          : 'Invariant Preserved';

    // .stats-grid displays ONLY distinct summary metrics (never duplicating .formula-sum final scalars)
    statCards.update([
      {
        label: 'Active Step',
        value: isProgressive
          ? `C${state.activeCycle}${state.activeCycle >= res.numCycles ? ' (End)' : ''}`
          : `C${state.activeCycle} / C${res.numCycles}`
      },
      { label: 'Active Mode', value: modeValue },
      { label: resourceLabel, value: resourceValue },
      { label: 'Sync Status', value: syncStatusValue }
    ]);

    // Decomposed .formula-sum via createFormulaBox()
    const formulaLines = [];
    if (state.mode === 'bounded-buffer') {
      const spacesVal = semSnap.spaces ?? 0;
      const charsVal = semSnap.chars ?? 0;
      const inFlight = state.bufferCap - spacesVal - charsVal;
      formulaLines.push(
        `$\\text{Precedence Bounds}: \\quad i\\text{-th } \\text{signal}(\\text{chars}) \\prec i\\text{-th } \\text{wait}(\\text{chars}) \\; (K=0), \\qquad i\\text{-th } \\text{signal}(\\text{spaces}) \\prec (i+${state.bufferCap})\\text{-th } \\text{wait}(\\text{spaces}) \\; (K=${state.bufferCap})$`
      );
      formulaLines.push(
        `$\\text{Buffer Conservation}: \\quad \\text{spaces} + \\text{chars} + \\text{in-flight} = ${spacesVal} + ${charsVal} + ${inFlight} = ${state.bufferCap} = N$`
      );
    } else if (state.mode === 'atomic-mutex') {
      const t0Done = visibleSteps.some((s) => s.thread === 'T0' && s.action === 'SUB_ST_BAL') ? 50 : 0;
      const t1Done = visibleSteps.some((s) => s.thread === 'T1' && s.action === 'SUB_ST_BAL') ? 50 : 0;
      formulaLines.push(
        `$\\text{Mutex Bound } (\\text{lock}=1): \\quad i\\text{-th } \\text{signal}(\\text{lock}) \\prec (i+1)\\text{-th } \\text{wait}(\\text{lock}) \\implies \\text{non-overlapping critical sections}$`
      );
      formulaLines.push(
        `$\\text{Serialized Balance (USD)}: \\quad ${res.initialBalance} - ${t0Done} - ${t1Done} = ${balSnap}$`
      );
    } else if (state.mode === 'race-no-lock') {
      const t1Stale = visibleSteps.some((s) => s.fault && s.fault.type === 'LOST_UPDATE');
      if (t1Stale) {
        formulaLines.push(
          `$\\text{Lost Update Race (USD)}: \\quad \\text{T0 writes } 100 - 50 = 50, \\quad \\text{T1 uses stale } 100 \\implies 100 - 50 = 50 \\neq 0$`
        );
      } else {
        const applied = visibleSteps.some((s) => s.action === 'SUB_ST_BAL') ? 50 : 0;
        formulaLines.push(
          `$\\text{Unprotected Critical Section (USD)}: \\quad \\text{Shared Balance} = ${res.initialBalance} - ${applied} = ${balSnap} \\; (\\text{no lock semaphore})$`
        );
      }
    } else if (state.mode === 'lost-wakeup') {
      const spacesVal = semSnap.spaces ?? 0;
      const charsVal = semSnap.chars ?? 0;
      const totalSum = spacesVal + charsVal;
      formulaLines.push(
        `$\\text{Non-Atomic } \\text{wait}(\\text{spaces}): \\quad \\text{CHK}(\\text{spaces} > 0) \\text{ separated from } \\text{DEC}(\\text{spaces}) \\implies \\text{spaces} = ${spacesVal}$`
      );
      formulaLines.push(
        `$\\text{Semaphore Sum}: \\quad \\text{spaces} + \\text{chars} = ${spacesVal} + ${charsVal} = ${totalSum} ${spacesVal < 0 ? '\\;(\\text{violates } S \\ge 0!)' : ''}$`
      );
    } else if (state.mode === 'deadlock') {
      const holdsA = threadStatuses.find((t) => t.thread === 'T0') && (semSnap.lockA ?? 1) === 0;
      const holdsB = threadStatuses.find((t) => t.thread === 'T1') && (semSnap.lockB ?? 1) === 0;
      const hasCycle = visibleFaults.some((f) => f.type === 'DEADLOCK');
      if (hasCycle) {
        formulaLines.push(
          `$\\text{Circular Wait}: \\quad \\text{T0 holds } \\text{lockA} \\prec_{\\text{wait}} \\text{lockB} \\;(\\text{held by T1}) \\quad \\wedge \\quad \\text{T1 holds } \\text{lockB} \\prec_{\\text{wait}} \\text{lockA} \\;(\\text{held by T0})$`
        );
        formulaLines.push(
          `$\\text{Global Ordering Fix}: \\quad \\text{Both threads acquire } \\text{lockA} \\text{ before } \\text{lockB} \\implies \\text{no cycle}$`
        );
      } else {
        formulaLines.push(
          `$\\text{Lock Allocation}: \\quad \\text{lockA} = ${semSnap.lockA ?? 1} \\;(${holdsA ? '\\text{held by T0}' : '\\text{free}'}), \\quad \\text{lockB} = ${semSnap.lockB ?? 1} \\;(${holdsB ? '\\text{held by T1}' : '\\text{free}'})$`
        );
      }
    }
    if (visibleFaults.length > 0 && state.mode !== 'race-no-lock' && state.mode !== 'deadlock') {
      formulaLines.push(
        `$\\text{Fault Detected}: \\quad ${visibleFaults.map((f) => texText(f.type)).join(', ')}$`
      );
    }
    formulaBox.update(formulaLines);

    // Live Semaphore, Buffer & Thread State Visualizer
    statePanel.innerHTML = '';
    statePanel.append(
      el('div', {
        className: 'panel-title',
        textContent: `Live Semaphore & Resource Snapshot (Cycle C${state.activeCycle})`
      })
    );

    const semEntries = Object.entries(semSnap);
    const semStrip = el('div', { className: 'symbol-table' });
    if (semEntries.length === 0) {
      semStrip.append(el('span', { className: 'badge-warn', textContent: 'No semaphores configured (unprotected shared data)' }));
    } else {
      semEntries.forEach(([name, val]) => {
        const cls = val < 0 ? 'badge-err' : val === 0 ? 'badge-warn' : 'badge-ok';
        semStrip.append(el('span', { className: cls, textContent: `${name} = ${val}` }));
      });
    }
    statePanel.append(semStrip);

    if (state.mode === 'bounded-buffer' || state.mode === 'lost-wakeup') {
      const slotTotal = Math.max(state.bufferCap, bufCount);
      const slotsRow = el('div', { className: 'symbol-table mt-xs' }, [
        el('span', { className: 'text-sm fw-bold', textContent: 'FIFO Buffer Slots:' })
      ]);
      for (let i = 0; i < slotTotal; i++) {
        const isOverflow = i >= state.bufferCap;
        const isFull = i < bufCount;
        const slotCls = isOverflow
          ? 'badge-err'
          : isFull
            ? 'gate-pill active'
            : 'gate-pill';
        const label = isOverflow
          ? `OVERFLOW [${i}]`
          : isFull
            ? `Slot ${i}: ITEM`
            : `Slot ${i}: empty`;
        slotsRow.append(el('span', { className: slotCls, textContent: label }));
      }
      statePanel.append(slotsRow);
    }

    const threadRow = el('div', { className: 'symbol-table mt-xs' }, [
      el('span', { className: 'text-sm fw-bold', textContent: 'Threads:' }),
      ...threadStatuses.map((t) => {
        const chipCls =
          t.kind === 'err'
            ? 'signal-chip signal-chip-err'
            : t.kind === 'wait'
              ? 'badge-warn'
              : t.kind === 'active'
                ? 'signal-chip signal-chip-ok'
                : 'signal-chip';
        return el('span', {
          className: chipCls,
          title: t.title,
          textContent: `${t.thread}: ${t.text}`
        });
      })
    ]);
    statePanel.append(threadRow);

    // Event & Fault Trace Table
    tracePanel.innerHTML = '';
    tracePanel.append(
      el('div', {
        className: 'panel-title',
        textContent: isProgressive
          ? `Execution Trace (${visibleSteps.length}${isDeadlockBeat ? ' + 1 DEADLK' : ''} step${visibleSteps.length === 1 ? '' : 's'} through C${state.activeCycle})`
          : `Execution Trace (${res.numCycles} cycle${res.numCycles === 1 ? '' : 's'})`
      })
    );

    const traceRows = visibleSteps.map((s) => {
      const jumpBtn = btn(
        `C${s.cycle}`,
        () => {
          stepper.stop();
          state.activeCycle = s.cycle;
          renderDynamic();
        },
        { size: 'sm', active: s.cycle === state.activeCycle }
      );
      const statusBadge = s.fault
        ? el('span', { className: faultBadgeClass(s.fault.type), textContent: s.fault.type })
        : s.blocked
          ? el('span', { className: 'badge-warn', textContent: 'BLOCKED' })
          : el('span', { className: 'badge-ok', textContent: 'OK' });

      const semText =
        Object.keys(s.semaphores).length > 0
          ? Object.entries(s.semaphores)
              .map(([k, v]) => `${k}=${v}`)
              .join(', ')
          : '—';

      return [
        jumpBtn,
        el('span', { className: 'mono fw-bold', textContent: s.thread }),
        el('span', { className: 'mono', textContent: formatOpLabel(s) }),
        statusBadge,
        el('span', { className: 'mono text-sm', textContent: semText }),
        el('span', { className: 'text-sm', textContent: describeStepDetail(s) })
      ];
    });

    if (res.deadlocked && (!isProgressive || state.activeCycle >= res.numCycles)) {
      const dlCycle = res.numCycles;
      traceRows.push([
        btn(
          `C${dlCycle}`,
          () => {
            stepper.stop();
            state.activeCycle = dlCycle;
            renderDynamic();
          },
          { size: 'sm', active: state.activeCycle === dlCycle }
        ),
        el('span', { className: 'mono fw-bold', textContent: 'T0 & T1' }),
        el('span', { className: 'mono', textContent: 'DEADLK' }),
        el('span', { className: 'badge-err', textContent: 'DEADLOCK' }),
        el('span', { className: 'mono text-sm', textContent: 'lockA=0, lockB=0' }),
        el('span', { className: 'text-sm', textContent: 'Both threads wait indefinitely in a circular hold-and-wait cycle.' })
      ]);
    }

    tracePanel.append(
      createDataTable({
        headers: ['Cycle', 'Thread', 'Operation', 'Outcome', 'Semaphores', 'Detail'],
        rows: traceRows
      })
    );
  }

  function buildChallenges() {
    const bVar = CHALLENGE_BOUND_VARIANTS[boundChallengeIdx];
    const bInputs = bVar.labels.map((lbl) =>
      el('input', {
        type: 'text',
        className: 'input-xs',
        placeholder: '0',
        'aria-label': lbl
      })
    );

    const dVar = CHALLENGE_DIAG_VARIANTS[diagChallengeIdx];
    const primarySelect = el('select', { 'aria-label': dVar.primaryLabel }, [
      el('option', { value: '', textContent: 'Select...' }),
      ...dVar.primaryOptions.map((o) => el('option', { value: o.value, textContent: o.label }))
    ]);
    const secondarySelect = el('select', { 'aria-label': dVar.secondaryLabel }, [
      el('option', { value: '', textContent: 'Select...' }),
      ...dVar.secondaryOptions.map((o) => el('option', { value: o.value, textContent: o.label }))
    ]);

    challengeGroup.setItems([
      {
        key: 'sem-bounds',
        prompt: `1. ${bVar.prompt}`,
        controls: bVar.labels.map((lbl, idx) =>
          el('label', { className: 'inline-label' }, [lbl, bInputs[idx]])
        ),
        check: () => {
          const checks = bInputs.map((inp, idx) => checkNumeric(inp.value, bVar.expected[idx], 0));
          if (checks.every((c) => c.ok)) {
            return { ok: true, msg: `Correct! ${bVar.explanation}` };
          }
          const wrongLabels = bVar.labels.filter((_l, idx) => !checks[idx].ok);
          return {
            ok: false,
            msg: `Check ${wrongLabels.join(', ')}: for an empty N-slot buffer, spaces = N, chars = 0, mutex = 1, and initial K gives the (i + K)-th wait bound.`
          };
        }
      },
      {
        key: 'sync-diag',
        prompt: `2. ${dVar.question}`,
        controls: [
          el('label', { className: 'inline-label' }, [dVar.primaryLabel, primarySelect]),
          el('label', { className: 'inline-label' }, [dVar.secondaryLabel, secondarySelect])
        ],
        check: () => {
          if (!primarySelect.value || !secondarySelect.value) {
            return { ok: false, msg: 'Select both answers before checking.' };
          }
          const pOk = primarySelect.value === dVar.primaryExpected;
          const sOk = secondarySelect.value === dVar.secondaryExpected;
          if (pOk && sOk) {
            return { ok: true, msg: `Correct! ${dVar.explanation}` };
          }
          const hints = [];
          if (!pOk) hints.push(`Re-check ${dVar.primaryLabel.replace(':', '')} using the Key Concepts box.`);
          if (!sOk) hints.push(`Re-check ${dVar.secondaryLabel.replace(':', '')} (mutual exclusion, atomic SVC/TCLR, or global lock ordering).`);
          return { ok: false, msg: hints.join(' ') };
        }
      }
    ]);
  }

  syncControls();
  recomputeAndRender();
  buildChallenges();
}
