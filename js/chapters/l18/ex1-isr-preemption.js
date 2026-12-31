/* Exercise 1: Weak vs. Strong Priority Preemption & Deadline Budget (c18s1v4 - c18s1v7) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { computeIsrBudgets, simulateIsrSchedule } from '../../core/memory.js';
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

const PRESETS = [
  {
    id: 'lecture',
    label: 'Disk / Printer / Keyboard (L18 Lecture)',
    mode: 'strong',
    unitLabel: '100 us',
    focusTaskId: 'Disk',
    note: 'Lecture timing (1 tick = 100 us): Keyboard starts at t=0, high-priority Disk arrives at t=1 (D=8), Printer at t=2. Compare Strong preemption vs. Weak blocking.',
    tasks: [
      { id: 'Disk', name: 'Disk', serviceTime: 5, period: null, deadline: 8, priority: 3, arrival: 1 },
      { id: 'Printer', name: 'Printer', serviceTime: 4, period: null, deadline: 15, priority: 2, arrival: 2 },
      { id: 'Keyboard', name: 'Keyboard', serviceTime: 8, period: null, deadline: 20, priority: 1, arrival: 0 }
    ]
  },
  {
    id: 'break-it',
    label: 'Break It: Weak Priority Inversion',
    mode: 'weak',
    unitLabel: 'tick',
    focusTaskId: 'Disk',
    note: 'Break It: Lower-priority Printer (PRI 2, C=4) begins at t=0 just before Disk (PRI 3, C=5, D=7) arrives at t=1. Under Weak priority, Disk cannot preempt and hits MISS at t=8. Flip to Strong Priority to rescue it!',
    tasks: [
      { id: 'Printer', name: 'Printer', serviceTime: 4, period: null, deadline: 15, priority: 2, arrival: 0 },
      { id: 'Disk', name: 'Disk', serviceTime: 5, period: null, deadline: 7, priority: 3, arrival: 1 },
      { id: 'Keyboard', name: 'Keyboard', serviceTime: 4, period: null, deadline: 20, priority: 1, arrival: 2 }
    ]
  },
  {
    id: 'iss',
    label: 'ISS Control (SSG / G / CP)',
    mode: 'weak',
    unitLabel: 'ms',
    focusTaskId: 'G',
    note: 'ISS periodic control tasks (c18s1v7): G (D=20, T=40), SSG (D=25, T=30), CP (D=100, T=100). Test Earliest-Deadline priorities (G=3 > SSG=2 > CP=1) vs. inverted priorities!',
    tasks: [
      { id: 'G', name: 'G (Gyro)', serviceTime: 10, period: 40, deadline: 20, priority: 3, arrival: 1 },
      { id: 'SSG', name: 'SSG (Guidance)', serviceTime: 5, period: 30, deadline: 25, priority: 2, arrival: 1 },
      { id: 'CP', name: 'CP (Cabin)', serviceTime: 10, period: 100, deadline: 100, priority: 1, arrival: 0 }
    ]
  }
];

const LEGEND_ITEMS = [
  { kind: 'isr', label: 'ISR (Running)' },
  { kind: 'wait', label: 'WAIT (Pending)' },
  { kind: 'err', label: 'MISS (Overdue)' }
];

const CHALLENGE_PREEMPTION_VARIANTS = [
  {
    targetId: 'Disk',
    tasks: [
      { id: 'Disk', name: 'Disk', serviceTime: 5, deadline: 8, priority: 3 },
      { id: 'Printer', name: 'Printer', serviceTime: 4, deadline: 15, priority: 2 },
      { id: 'Keyboard', name: 'Keyboard', serviceTime: 4, deadline: 20, priority: 1 }
    ]
  },
  {
    targetId: 'Sensor',
    tasks: [
      { id: 'Sensor', name: 'Sensor', serviceTime: 3, deadline: 6, priority: 3 },
      { id: 'Network', name: 'Network', serviceTime: 5, deadline: 14, priority: 2 },
      { id: 'Audio', name: 'Audio', serviceTime: 6, deadline: 25, priority: 1 }
    ]
  },
  {
    targetId: 'Brake',
    tasks: [
      { id: 'Brake', name: 'Brake', serviceTime: 4, deadline: 7, priority: 3 },
      { id: 'Steering', name: 'Steering', serviceTime: 5, deadline: 16, priority: 2 },
      { id: 'Logger', name: 'Logger', serviceTime: 6, deadline: 30, priority: 1 }
    ]
  },
  {
    targetId: 'Printer',
    tasks: [
      { id: 'Disk', name: 'Disk', serviceTime: 3, deadline: 6, priority: 3 },
      { id: 'Printer', name: 'Printer', serviceTime: 4, deadline: 10, priority: 2 },
      { id: 'Keyboard', name: 'Keyboard', serviceTime: 5, deadline: 25, priority: 1 }
    ]
  }
];

const CHALLENGE_ISS_VARIANTS = [
  {
    systemName: 'ISS Control System',
    unit: 'ms',
    tasks: [
      { id: 'SSG', name: 'SSG', serviceTime: 5, period: 30, deadline: 25, priority: 2 },
      { id: 'G', name: 'G', serviceTime: 10, period: 40, deadline: 20, priority: 3 },
      { id: 'CP', name: 'CP', serviceTime: 10, period: 100, deadline: 100, priority: 1 }
    ]
  },
  {
    systemName: 'Orbital Thermal & Attitude Controller',
    unit: 'ms',
    tasks: [
      { id: 'Thermal', name: 'Thermal', serviceTime: 6, period: 30, deadline: 18, priority: 3 },
      { id: 'Attitude', name: 'Attitude', serviceTime: 8, period: 40, deadline: 24, priority: 2 },
      { id: 'Telemetry', name: 'Telemetry', serviceTime: 15, period: 100, deadline: 100, priority: 1 }
    ]
  },
  {
    systemName: 'Autonomous Rover Controller',
    unit: 'ms',
    tasks: [
      { id: 'Lidar', name: 'Lidar', serviceTime: 4, period: 20, deadline: 12, priority: 3 },
      { id: 'Motor', name: 'Motor', serviceTime: 9, period: 50, deadline: 25, priority: 2 },
      { id: 'Comms', name: 'Comms', serviceTime: 12, period: 100, deadline: 100, priority: 1 }
    ]
  }
];

function cloneTasks(tasks) {
  return tasks.map((t) => ({ ...t }));
}

function assignEarliestDeadlinePriorities(tasks) {
  const sorted = [...tasks].sort((a, b) => a.deadline - b.deadline || a.serviceTime - b.serviceTime);
  const priMap = new Map();
  const topPri = Math.min(7, sorted.length);
  sorted.forEach((t, idx) => {
    priMap.set(t.id, Math.max(1, topPri - idx));
  });
  return tasks.map((t) => ({ ...t, priority: priMap.get(t.id) }));
}

function findBottleneckTaskId(budgetResult, scheduleResult, preferredId) {
  const missedId = scheduleResult?.missedDeadlines?.[0]?.id;
  if (missedId) return missedId;
  const boundFail = budgetResult?.tasks?.find((t) => !t.meetsDeadline);
  if (boundFail) return boundFail.id;
  if (preferredId && budgetResult?.tasks?.some((t) => t.id === preferredId)) {
    return preferredId;
  }
  return budgetResult?.tasks?.[0]?.id || null;
}

function buildFormulaLines(tasks, budgets, focusId, unitLabel) {
  const lines = [];
  const periodicTasks = tasks.filter((t) => Number.isFinite(t.period) && t.period > 0);
  if (periodicTasks.length > 0) {
    const terms = periodicTasks.map((t) => `\\frac{${t.serviceTime}}{${t.period}}`);
    const pctTerms = periodicTasks.map((t) => `${fmt((t.serviceTime / t.period) * 100, 2)}\\%`);
    const totalPct = budgets.totalUtilization * 100;
    const statusTxt = budgets.schedulableUtilization ? '\\le 100\\%' : '> 100\\%\\text{ (Overloaded!)}';
    lines.push(
      `$U = \\sum \\frac{C_i}{T_i} = ${terms.join(' + ')} = ${pctTerms.join(' + ')} = ${fmt(totalPct, 2)}\\% ${statusTxt}$ (Idle: $${fmt(Math.max(0, 100 - totalPct), 2)}\\%$).`
    );
  } else {
    const cTerms = tasks.map((t) => `${t.serviceTime}`);
    const totalBurst = tasks.reduce((s, t) => s + t.serviceTime, 0);
    lines.push(
      `Single-shot burst work (non-periodic): $\\sum C_i = ${cTerms.join(' + ')} = ${totalBurst}\\text{ ${unitLabel}}$ ($L_{\\max, i} = D_i - C_i$).`
    );
  }

  const bt = budgets.tasks.find((t) => t.id === focusId) || budgets.tasks[0];
  if (bt) {
    const higherTasks = tasks.filter((other) => other.priority > bt.priority);
    const higherTerms = higherTasks.length > 0 ? higherTasks.map((k) => `${k.serviceTime}`).join(' + ') : '0';
    const verdict = bt.meetsDeadline ? `\\le D = ${bt.deadline}\\text{ (PASS)}` : `> D = ${bt.deadline}\\text{ (MISS!)}`;

    if (budgets.mode === 'weak') {
      const otherMaxTerms = tasks.filter((o) => o.id !== bt.id).map((o) => o.serviceTime);
      const maxTermStr = otherMaxTerms.length > 0 ? `\\max(${otherMaxTerms.join(', ')})` : '0';
      lines.push(
        `Weak bound for ${bt.name} (PRI ${bt.priority}): $L_{\\text{worst}} = \\max_{j \\neq i} C_j + \\sum_{\\text{pri}(k) > \\text{pri}(i)} C_k = ${maxTermStr} + (${higherTerms}) = ${bt.otherMaxService} + ${bt.higherService} = ${bt.worstLatency}$; $R_{\\text{worst}} = ${bt.worstLatency} + ${bt.serviceTime} = ${bt.worstCompletion} ${verdict}$.`
      );
    } else {
      lines.push(
        `Strong single-shot bound for ${bt.name} (PRI ${bt.priority}): $L_{\\text{worst}} = \\sum_{\\text{pri}(k) > \\text{pri}(i)} C_k = ${higherTerms} = ${bt.worstLatency}$; $R_{\\text{single}} = ${bt.worstLatency} + ${bt.serviceTime} = ${bt.singleShotWorstCompletion}$.`
      );
      if (periodicTasks.length > 0 && higherTasks.length > 0) {
        const rVal = bt.periodicWorstCompletion;
        const rDisplay = Number.isFinite(rVal) ? rVal : '\\infty';
        const periodTerms = higherTasks
          .map((hk) => {
            if (!Number.isFinite(rVal)) return `\\lceil R / ${hk.period}\\rceil \\cdot ${hk.serviceTime}`;
            const hits = Number.isFinite(hk.period) && hk.period > 0 ? Math.ceil(rVal / hk.period) : 1;
            return `${hits}\\cdot ${hk.serviceTime}`;
          })
          .join(' + ');
        const perVerdict = bt.meetsDeadline ? `\\le D = ${bt.deadline}\\text{ (PASS)}` : `> D = ${bt.deadline}\\text{ (MISS!)}`;
        lines.push(
          `Periodic preemption fixed-point for ${bt.name}: $R = C_i + \\sum_{\\text{pri}(k)>\\text{pri}(i)} \\lceil R / T_k \\rceil C_k = ${bt.serviceTime} + (${periodTerms}) = ${rDisplay} ${perVerdict}$.`
        );
      }
    }
  }
  return lines;
}

export function initEx1(ctx) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const initialPreset = PRESETS[1];
  const state = {
    presetId: initialPreset.id,
    mode: initialPreset.mode,
    unitLabel: initialPreset.unitLabel,
    note: initialPreset.note,
    tasks: cloneTasks(initialPreset.tasks),
    focusTaskId: initialPreset.focusTaskId,
    revealMode: 'full',
    activeTick: 0,
    lastBudgets: null,
    lastSchedule: null
  };

  let challengePreemptIdx = 0;
  let challengeIssIdx = 0;

  const presetBar = createToggleBar(
    PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: state.presetId,
      onSelect: (id) => {
        const preset = PRESETS.find((p) => p.id === id);
        if (!preset) return;
        stepper.stop();
        state.presetId = preset.id;
        state.mode = preset.mode;
        state.unitLabel = preset.unitLabel;
        state.note = preset.note;
        state.tasks = cloneTasks(preset.tasks);
        state.focusTaskId = preset.focusTaskId;
        state.activeTick = 0;
        modeBar.setActive(state.mode);
        syncControlInputsFromState();
        recomputeAndRender();
      }
    }
  );

  const modeBar = createToggleBar(
    [
      { value: 'weak', label: 'Weak Priority (Non-Preemptive)' },
      { value: 'strong', label: 'Strong Priority (Preemptive PC[31:29] PRI)' }
    ],
    {
      initialValue: state.mode,
      onSelect: (m) => {
        stepper.stop();
        state.mode = m;
        recomputeAndRender();
      }
    }
  );

  const revealModeBtn = btn('', () => {
    state.revealMode = state.revealMode === 'full' ? 'progressive' : 'full';
    syncControlButtons();
    renderDynamic();
  });

  const edPriBtn = btn('Assign Earliest-Deadline PRI', () => {
    stepper.stop();
    state.tasks = assignEarliestDeadlinePriorities(state.tasks);
    syncControlInputsFromState();
    recomputeAndRender();
  });

  const policyBar = el('div', { className: 'toolbar' }, [
    modeBar.el,
    revealModeBtn,
    edPriBtn
  ]);

  const noteBanner = el('div', { className: 'panel text-sm' });

  // Persistent task rows (mounted once so <select> and <input> never lose focus)
  const taskRowHandles = [0, 1, 2].map((idx) => {
    const nameEl = el('span', { className: 'mono fw-bold' });
    const serviceEl = el('span', { className: 'mono' });
    const periodEl = el('span', { className: 'mono' });
    const deadlineEl = el('span', { className: 'mono' });
    const maxLatEl = el('span', { className: 'mono' });

    const priSelect = el(
      'select',
      { 'aria-label': `Task ${idx + 1} PRI` },
      [7, 6, 5, 4, 3, 2, 1, 0].map((v) =>
        el('option', { value: String(v), textContent: `PRI ${v}` })
      )
    );
    priSelect.addEventListener('change', () => {
      stepper.stop();
      if (!state.tasks[idx]) return;
      state.tasks[idx].priority = Number(priSelect.value);
      recomputeAndRender();
    });

    const arrInput = el('input', {
      type: 'number',
      min: '0',
      max: '40',
      step: '1',
      className: 'input-xs',
      'aria-label': `Task ${idx + 1} arrival tick`
    });
    arrInput.addEventListener('input', () => {
      stepper.stop();
      if (!state.tasks[idx]) return;
      const parsed = Math.trunc(Number(arrInput.value));
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 40) {
        state.tasks[idx].arrival = parsed;
        recomputeAndRender();
      }
    });

    const statusEl = el('span');
    const inspectBtn = btn('Inspect', () => {
      if (!state.tasks[idx]) return;
      state.focusTaskId = state.tasks[idx].id;
      renderDynamic();
    });

    return {
      idx,
      nameEl,
      serviceEl,
      periodEl,
      deadlineEl,
      maxLatEl,
      priSelect,
      arrInput,
      statusEl,
      inspectBtn
    };
  });

  const taskConfigTable = createDataTable({
    headers: ['Device / Task', 'Service (C)', 'Period (T)', 'Deadline (D)', 'Max Lat (D-C)', 'Priority (PRI)', 'Arrival Tick', 'Worst-Case Bound', 'Formula'],
    rows: taskRowHandles.map((h) => [
      h.nameEl,
      h.serviceEl,
      h.periodEl,
      h.deadlineEl,
      h.maxLatEl,
      h.priSelect,
      h.arrInput,
      h.statusEl,
      h.inspectBtn
    ])
  });

  const taskConfigPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'ISR Task Parameters & Live Priority / Arrival Controls' }),
    taskConfigTable
  ]);

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 600,
    onStep: () => {
      const total = state.lastSchedule ? state.lastSchedule.numCycles : 0;
      if (total <= 0) {
        stepper.stop();
        syncStepper();
        return;
      }
      if (state.activeTick < total - 1) {
        state.activeTick++;
        renderDynamic();
      }
      if (state.activeTick >= total - 1 && stepper.isPlaying()) {
        stepper.stop();
        syncStepper();
      }
    },
    onBack: () => {
      stepper.stop();
      if (state.activeTick > 0) {
        state.activeTick--;
        renderDynamic();
      }
    },
    onReset: () => {
      state.activeTick = 0;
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
  const statCards = createStatCards();
  const formulaBox = createFormulaBox();
  const tickDetailPanel = el('div', { className: 'panel mt-sm' });
  const completionPanel = el('div', { className: 'panel mt-sm' });

  const challengeGroup = createChallengeGroup({
    title: 'Check Your Understanding: Weak vs. Strong Preemption & Real-Time Budgets',
    newButtonLabel: 'New Problems',
    onNewProblems: () => {
      challengePreemptIdx = (challengePreemptIdx + 1) % CHALLENGE_PREEMPTION_VARIANTS.length;
      challengeIssIdx = (challengeIssIdx + 1) % CHALLENGE_ISS_VARIANTS.length;
      buildChallenges();
    },
    requiredKeys: ['weak-vs-strong', 'iss-util-budget'],
    onAllPassed: () => ctx.markDone('ex1')
  });

  root.append(
    presetBar.el,
    policyBar,
    noteBanner,
    taskConfigPanel,
    el('div', { className: 'toolbar' }, [stepper.el]),
    legendStrip,
    gridHost,
    statCards.el,
    formulaBox.el,
    tickDetailPanel,
    completionPanel,
    challengeGroup.el
  );

  function syncControlButtons() {
    revealModeBtn.textContent = `Reveal: ${state.revealMode === 'full' ? 'Full Timeline' : 'Progressive'}`;
    revealModeBtn.classList.toggle('btn-active', state.revealMode === 'progressive');
  }

  function syncControlInputsFromState() {
    taskRowHandles.forEach((h) => {
      const t = state.tasks[h.idx];
      if (!t) return;
      h.nameEl.textContent = t.name;
      h.serviceEl.textContent = `${t.serviceTime}`;
      h.periodEl.textContent = t.period ? `${t.period}` : '—';
      h.deadlineEl.textContent = `${t.deadline}`;
      h.maxLatEl.textContent = `${t.deadline - t.serviceTime}`;
      h.priSelect.value = String(t.priority);
      h.arrInput.value = String(t.arrival);
    });
  }

  function syncStepper() {
    const total = state.lastSchedule ? state.lastSchedule.numCycles : 0;
    stepper.sync({
      stepLabel: 'Next Tick',
      stepDisabled: total === 0 || state.activeTick >= total - 1,
      backDisabled: total === 0 || state.activeTick <= 0,
      playDisabled: total === 0,
      atEnd: total > 0 && state.activeTick >= total - 1
    });
  }

  function recomputeAndRender() {
    const budgets = computeIsrBudgets(state.tasks, { mode: state.mode });
    const arrivals = state.tasks.map((t) => ({ id: t.id, arrival: t.arrival }));
    const schedule = simulateIsrSchedule({
      tasks: state.tasks,
      arrivals,
      mode: state.mode
    });

    state.lastBudgets = budgets;
    state.lastSchedule = schedule;

    if (schedule.numCycles <= 0) {
      state.activeTick = 0;
    } else if (state.activeTick >= schedule.numCycles) {
      state.activeTick = schedule.numCycles - 1;
    }

    state.focusTaskId = findBottleneckTaskId(budgets, schedule, state.focusTaskId);
    renderDynamic();
  }

  function renderDynamic() {
    const budgets = state.lastBudgets;
    const sched = state.lastSchedule;
    syncControlButtons();
    syncStepper();

    noteBanner.textContent = state.note;

    if (!budgets || !sched) return;

    // Update read-only cells inside persistent task table without touching <select>/<input>
    taskRowHandles.forEach((h) => {
      const t = state.tasks[h.idx];
      if (!t) return;
      const bt = budgets.tasks.find((b) => b.id === t.id);
      if (bt) {
        h.statusEl.className = bt.meetsDeadline ? 'badge-ok' : 'badge-err';
        h.statusEl.textContent = bt.meetsDeadline
          ? `PASS (${bt.worstCompletion} <= ${t.deadline})`
          : `MISS (${bt.worstCompletion} > ${t.deadline})`;
      }
      h.inspectBtn.classList.toggle('btn-active', t.id === state.focusTaskId);
    });

    const isProgressive = state.revealMode === 'progressive';
    const visibleRows = isProgressive
      ? sched.rows.map((r) => ({
          ...r,
          cells: r.cells.filter((c) => c.cycle <= state.activeTick)
        }))
      : sched.rows;
    const shownCycles = isProgressive ? Math.max(1, state.activeTick + 1) : sched.numCycles;

    gridHost.innerHTML = '';
    gridHost.append(
      createCycleGrid({
        rows: visibleRows,
        numCycles: shownCycles,
        activeCycle: state.activeTick,
        cyclePrefix: 't',
        onCellClick: (_rowIdx, cycle) => {
          stepper.stop();
          state.activeTick = cycle;
          renderDynamic();
        }
      })
    );

    const visiblePreemptions = isProgressive
      ? sched.preemptions.filter((p) => p.tick <= state.activeTick)
      : sched.preemptions;
    const visibleMisses = isProgressive
      ? sched.missedDeadlines.filter((m) => state.activeTick >= m.missedAt)
      : sched.missedDeadlines;
    const visibleCompletions = isProgressive
      ? sched.completions.filter((c) => c.finish - 1 <= state.activeTick)
      : sched.completions;

    const schedulableText = isProgressive
      ? visibleMisses.length > 0
        ? `No (Miss at t${visibleMisses[0].missedAt})`
        : state.activeTick >= sched.numCycles - 1
          ? 'Yes (All Met)'
          : `On Track (to t${state.activeTick})`
      : sched.missedDeadlines.length === 0 && budgets.allMeetDeadlines
        ? 'Yes (All Met)'
        : sched.missedDeadlines.length > 0
          ? `No (${sched.missedDeadlines.length} Missed)`
          : 'Bound Exceeded';

    statCards.update([
      {
        label: 'Priority Mode',
        value: state.mode === 'weak' ? 'Weak (Non-Preempt)' : 'Strong (PC[31:29])'
      },
      {
        label: isProgressive ? `Preemptions (to t${state.activeTick})` : 'Preemptions',
        value: visiblePreemptions.length
      },
      {
        label: isProgressive ? `Missed (to t${state.activeTick})` : 'Missed Deadlines',
        value: visibleMisses.length
      },
      {
        label: 'Schedulable?',
        value: schedulableText
      }
    ]);

    formulaBox.update(buildFormulaLines(state.tasks, budgets, state.focusTaskId, state.unitLabel));

    // Active tick detail inspector
    tickDetailPanel.innerHTML = '';
    tickDetailPanel.append(
      el('div', { className: 'panel-title', textContent: `Tick t${state.activeTick} CPU & Priority State` })
    );

    let runningTask = null;
    const waitingTasks = [];
    const overdueTasks = [];
    sched.rows.forEach((row, rIdx) => {
      const cell = (row.cells || []).find((c) => c.cycle === state.activeTick);
      if (!cell) return;
      const taskObj = state.tasks[rIdx];
      if (cell.kind === 'isr') {
        runningTask = { row, task: taskObj, cell };
      } else if (cell.kind === 'wait') {
        waitingTasks.push({ row, task: taskObj, cell });
      } else if (cell.kind === 'err') {
        if (cell.title && cell.title.includes('running ISR')) {
          runningTask = { row, task: taskObj, cell };
        }
        overdueTasks.push({ row, task: taskObj, cell });
      }
    });

    const cpuPriText =
      state.mode === 'weak'
        ? runningTask
          ? `PC[31]=1 (Uninterruptible Kernel ISR: ${runningTask.task.name})`
          : 'PC[31]=0 (Idle / User Mode)'
        : runningTask
          ? `PC[31:29] PRI = ${runningTask.task.priority} (${runningTask.task.name})`
          : 'PC[31:29] PRI = 0 (User / Idle)';

    const chips = [
      el('span', { className: 'signal-chip', textContent: cpuPriText })
    ];

    if (waitingTasks.length > 0) {
      chips.push(
        el('span', {
          className: 'signal-chip',
          textContent: `Pending: ${waitingTasks.map((w) => `${w.task.name} (P_dev=${w.task.priority})`).join(', ')}`
        })
      );
    }

    const tickPreempt = sched.preemptions.find((p) => p.tick === state.activeTick);
    if (tickPreempt) {
      chips.push(
        el('span', {
          className: 'badge-warn',
          textContent: `PREEMPT: ${tickPreempt.preemptorId} (P_dev=${tickPreempt.toPriority}) > PRI ${tickPreempt.fromPriority} (${tickPreempt.preemptedId})`
        })
      );
    }

    if (overdueTasks.length > 0) {
      chips.push(
        el('span', {
          className: 'badge-err',
          textContent: `DEADLINE MISS: ${overdueTasks.map((o) => o.task.name).join(', ')}`
        })
      );
    }

    tickDetailPanel.append(el('div', { className: 'toolbar' }, chips));

    // Completion log
    completionPanel.innerHTML = '';
    completionPanel.append(
      el('div', {
        className: 'panel-title',
        textContent: isProgressive
          ? `Completed Jobs (through t${state.activeTick})`
          : `Schedule Completion Summary (${sched.completions.length} job${sched.completions.length === 1 ? '' : 's'})`
      })
    );

    if (visibleCompletions.length === 0) {
      completionPanel.append(
        el('div', {
          className: 'text-sm text-muted',
          textContent: isProgressive
            ? `No ISR has finished execution by tick t${state.activeTick}. Step forward to observe completions.`
            : 'No completed jobs in this schedule.'
        })
      );
    } else {
      completionPanel.append(
        createDataTable({
          headers: ['Task', 'Arrival', 'Start', 'Finish', 'Latency', 'Completion Time', 'Deadline (D)', 'Result'],
          rows: visibleCompletions.map((c) => {
            const tObj = state.tasks.find((t) => t.id === c.id);
            return [
              el('span', { className: 'mono fw-bold', textContent: tObj ? tObj.name : c.id }),
              el('span', { className: 'mono', textContent: `t${c.arrival}` }),
              el('span', { className: 'mono', textContent: `t${c.start}` }),
              el('span', { className: 'mono', textContent: `t${c.finish}` }),
              el('span', { className: 'mono', textContent: `${c.latency}` }),
              el('span', { className: 'mono', textContent: `${c.completionTime}` }),
              el('span', { className: 'mono', textContent: `${c.deadline}` }),
              el('span', {
                className: c.met ? 'badge-ok' : 'badge-err',
                textContent: c.met ? 'MET' : 'MISSED'
              })
            ];
          })
        })
      );
    }
  }

  function buildChallenges() {
    const v1 = CHALLENGE_PREEMPTION_VARIANTS[challengePreemptIdx];
    const weakBudgets = computeIsrBudgets(v1.tasks, { mode: 'weak' });
    const strongBudgets = computeIsrBudgets(v1.tasks, { mode: 'strong' });
    const targetWeak = weakBudgets.tasks.find((t) => t.id === v1.targetId);
    const targetStrong = strongBudgets.tasks.find((t) => t.id === v1.targetId);

    const expectedOutcome =
      !targetWeak.meetsDeadline && targetStrong.meetsDeadline
        ? 'weak-miss-strong-pass'
        : targetWeak.meetsDeadline && targetStrong.meetsDeadline
          ? 'both-pass'
          : targetWeak.meetsDeadline && !targetStrong.meetsDeadline
            ? 'weak-pass-strong-miss'
            : 'both-miss';

    const p1WeakIn = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'weak R',
      'aria-label': 'Weak priority worst-case completion time'
    });
    const p1StrongIn = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'strong R',
      'aria-label': 'Strong priority worst-case completion time'
    });
    const p1OutcomeSelect = el('select', { 'aria-label': 'Deadline outcome comparison' }, [
      el('option', { value: '', textContent: 'Select outcome...' }),
      el('option', { value: 'weak-miss-strong-pass', textContent: 'Weak Misses, Strong Meets' }),
      el('option', { value: 'both-pass', textContent: 'Both Meet Deadline' }),
      el('option', { value: 'weak-pass-strong-miss', textContent: 'Weak Meets, Strong Misses' }),
      el('option', { value: 'both-miss', textContent: 'Both Miss Deadline' })
    ]);

    const taskSummary1 = v1.tasks
      .map((t) => `${t.name} (C=${t.serviceTime}, D=${t.deadline}, PRI=${t.priority})`)
      .join('; ');
    const p1Prompt = el('div', null, [
      el('div', {
        textContent: `1. Single-shot devices: ${taskSummary1}. Compute the worst-case completion time R_worst for ${v1.targetId} (D=${targetWeak.deadline}) under Weak vs. Strong priority, and select whether it meets its deadline:`
      })
    ]);

    const v2 = CHALLENGE_ISS_VARIANTS[challengeIssIdx];
    const issBudgets = computeIsrBudgets(v2.tasks, { mode: 'weak' });
    const expectedUtilPct = issBudgets.totalUtilization * 100;
    const earliestTask = [...issBudgets.tasks].sort((a, b) => a.deadline - b.deadline)[0];
    const expectedMaxLat = earliestTask.maxAllowableLatency;
    const expectedTopId = earliestTask.id;

    const p2UtilIn = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: 'e.g. 51.67',
      'aria-label': 'Total CPU utilization percentage'
    });
    const p2LatIn = el('input', {
      type: 'text',
      className: 'input-xs',
      placeholder: 'L_max',
      'aria-label': 'Maximum allowable latency for tightest deadline task'
    });
    const p2TopSelect = el('select', { 'aria-label': 'Highest priority task under Earliest-Deadline' }, [
      el('option', { value: '', textContent: 'Select task...' }),
      ...v2.tasks.map((t) => el('option', { value: t.id, textContent: t.name }))
    ]);

    const taskSummary2 = v2.tasks
      .map((t) => `${t.name} (C=${t.serviceTime} ${v2.unit}, T=${t.period} ${v2.unit}, D=${t.deadline} ${v2.unit})`)
      .join('; ');
    const p2Prompt = el('div', null, [
      el('div', {
        textContent: `2. Periodic ${v2.systemName}: ${taskSummary2}. Compute (a) total CPU utilization U (in %), (b) the tightest maximum allowable latency L_max = D - C across all tasks, and (c) which task gets highest priority under Earliest-Deadline:`
      })
    ]);

    challengeGroup.setItems([
      {
        key: 'weak-vs-strong',
        prompt: p1Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Weak R_worst:', p1WeakIn]),
          el('label', { className: 'inline-label' }, ['Strong R_worst:', p1StrongIn]),
          el('label', { className: 'inline-label' }, ['Deadline:', p1OutcomeSelect])
        ],
        check: () => {
          const wCheck = checkNumeric(p1WeakIn.value, targetWeak.worstCompletion, 0.01);
          const sCheck = checkNumeric(p1StrongIn.value, targetStrong.worstCompletion, 0.01);
          const oOk = p1OutcomeSelect.value === expectedOutcome;
          if (wCheck.ok && sCheck.ok && oOk) {
            return {
              ok: true,
              msg: `Correct! Weak R_worst = ${targetWeak.otherMaxService} + ${targetWeak.higherService} + ${targetWeak.serviceTime} = ${targetWeak.worstCompletion} (> ${targetWeak.deadline}, miss); Strong R_worst = ${targetStrong.higherService} + ${targetStrong.serviceTime} = ${targetStrong.worstCompletion} (<= ${targetStrong.deadline}, met).`
            };
          }
          const hints = [];
          if (!wCheck.ok) {
            hints.push('Weak R_worst = max_{j != i} C_j + sum_{pri(k) > pri(i)} C_k + C_i.');
          }
          if (!sCheck.ok) {
            hints.push('Strong R_worst = sum_{pri(k) > pri(i)} C_k + C_i (lower-priority tasks cannot block).');
          }
          if (!oOk) {
            hints.push(`Compare both R_worst values against D = ${targetWeak.deadline}.`);
          }
          return { ok: false, msg: hints.join(' ') };
        }
      },
      {
        key: 'iss-util-budget',
        prompt: p2Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Total U (%):', p2UtilIn]),
          el('label', { className: 'inline-label' }, [`Max L_max (${v2.unit}):`, p2LatIn]),
          el('label', { className: 'inline-label' }, ['Earliest-Deadline Top:', p2TopSelect])
        ],
        check: () => {
          const uCheck = checkNumeric(p2UtilIn.value, expectedUtilPct, 0.25);
          const lCheck = checkNumeric(p2LatIn.value, expectedMaxLat, 0.01);
          const tOk = p2TopSelect.value === expectedTopId;
          if (uCheck.ok && lCheck.ok && tOk) {
            return {
              ok: true,
              msg: `Correct! U = ${fmt(expectedUtilPct, 2)}% (idle ${fmt(100 - expectedUtilPct, 2)}%); ${earliestTask.name} has the earliest deadline D=${earliestTask.deadline} and tightest L_max = ${earliestTask.deadline} - ${earliestTask.serviceTime} = ${expectedMaxLat} ${v2.unit}.`
            };
          }
          const hints = [];
          if (!uCheck.ok) {
            hints.push('Compute U (%) = 100 * sum(C_i / T_i) across all three tasks.');
          }
          if (!lCheck.ok) {
            hints.push('Compute L_max = D_i - C_i for each task and report the smallest value.');
          }
          if (!tOk) {
            hints.push('Earliest-Deadline assigns highest priority to the task with the smallest deadline D_i.');
          }
          return { ok: false, msg: hints.join(' ') };
        }
      }
    ]);
  }

  syncControlInputsFromState();
  recomputeAndRender();
  buildChallenges();
}
