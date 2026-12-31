/* Exercise 1: Activation Record & Stack-Frame Tracer (c12s1v1_ver2 - c12s1v5_ver1) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { checkNumeric, pickRandom } from '../../core/math.js';
import { buildStackFrameLayout, simulateCallSequence } from '../../core/beta.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createChallengeGroup
} from '../../components/ui.js';

const INIT_SP = 0x1000;
const INIT_BP = 0x0ff0;
const INIT_LP = 0x0040;
const CALL_PC = 0x0100;
const RETURN_PC = 0x0104;
const ENTRY_PC = 0x0200;
const NESTED_LP = 0x0240;
const RETURN_VAL = 42;

const INIT_REGS = Object.freeze({
  R1: 101,
  R2: 202,
  R3: 303,
  R4: 404
});

const ARG_POOL = [
  { name: 'n', value: 4 },
  { name: 'acc', value: 1 },
  { name: 'scale', value: 3 }
];

const LOCAL_POOL = [
  { name: 'tmp', value: 12 },
  { name: 'sum', value: 24 }
];

const SAVED_REG_POOL = ['R1', 'R2'];

const SLOT_CLASS_BY_KIND = Object.freeze({
  arg: 'stack-slot-arg',
  saved_lp: 'stack-slot-lp',
  saved_bp: 'stack-slot-bp',
  local: 'stack-slot-local',
  saved_reg: 'stack-slot-saved'
});

const OFFSET_CHALLENGES = [
  {
    id: 'off_arg1_size',
    prompt: 'Procedure f(a, b, c) has 3 arguments, 1 local variable, and 2 callee-saved registers (R1, R2). What is the signed byte offset from BP for arg1 (the 2nd argument, b), and what is the total frame size in bytes?',
    label1: 'BP offset of arg1:',
    placeholder1: 'e.g. -16',
    expected1: -16,
    label2: 'Frame size (bytes):',
    placeholder2: 'bytes',
    expected2: 32,
    hint: 'Arguments sit at BP - 12 - 4*k (so arg1 is BP - 16). Total size = 4 * (3 args + 2 saved LP/BP + 1 local + 2 saved regs) = 32 bytes.'
  },
  {
    id: 'off_saved_lp_sp',
    prompt: 'A procedure with 2 arguments, 2 local variables, and 1 callee-saved register (R1) enters its body with BP = 0x1010. What is the memory address of saved LP (hex or decimal), and what is SP after the prologue completes?',
    label1: 'Addr of saved LP:',
    placeholder1: 'e.g. 0x1008',
    expected1: 0x1008,
    label2: 'SP after prologue:',
    placeholder2: 'e.g. 0x101C',
    expected2: 0x101c,
    hint: 'saved LP is at BP - 8 = 0x1010 - 8 = 0x1008. SP = BP + 4 * (2 locals + 1 saved reg) = 0x1010 + 12 = 0x101C.'
  },
  {
    id: 'off_saved_r2_size',
    prompt: 'Procedure g(x) has 1 argument, 2 local variables, and 2 callee-saved registers (R1, R2) pushed in order R1 then R2. What is the signed byte offset from BP for saved R2, and what is the total frame size in bytes?',
    label1: 'BP offset of saved R2:',
    placeholder1: 'e.g. 12',
    expected1: 12,
    label2: 'Frame size (bytes):',
    placeholder2: 'bytes',
    expected2: 28,
    hint: 'Locals take BP + 0 and BP + 4; saved R1 is at BP + 8 and saved R2 is at BP + 12. Total size = 4 * (1 + 2 + 2 + 2) = 28 bytes.'
  },
  {
    id: 'off_arg2_sp',
    prompt: 'A procedure with 3 arguments, 0 local variables, and 2 callee-saved registers has BP = 0x1014 after PROLOGUE. What is the address of arg2 (3rd argument, hex or decimal), and what is SP after PROLOGUE?',
    label1: 'Addr of arg2:',
    placeholder1: 'e.g. 0x1000',
    expected1: 0x1000,
    label2: 'SP after prologue:',
    placeholder2: 'e.g. 0x101C',
    expected2: 0x101c,
    hint: 'arg2 is at BP - 12 - 4*2 = BP - 20 = 0x1014 - 20 = 0x1000. SP = BP + 4 * (0 locals + 2 saved regs) = 0x101C.'
  }
];

const DETECTIVE_OPTIONS = [
  { value: 'clean', label: 'Normal recursive / nested call frame (no fault)' },
  { value: 'missing_restore', label: 'Missing callee-save POP(Rk) — caller register clobbered' },
  { value: 'clobber_lp', label: 'Skipped PUSH(LP) / dangling LP — RTN jumps to wrong PC' },
  { value: 'unbalanced', label: 'Unbalanced stack cleanup — missing MOVE(BP, SP) or DEALLOCATE' }
];

const DETECTIVE_CHALLENGES = [
  {
    id: 'det_call_site',
    prompt: 'Stack Detective (c12s1v5): Execution pauses inside a recursive call. In the original activation record, saved LP = 0x0080 and saved BP = 0x0FF0. Assuming normal linkage, what is the byte address of the BR/CALL instruction that made that original call?',
    expectedKind: 'clean',
    numLabel: 'Calling BR addr:',
    numPlaceholder: 'e.g. 0x007C',
    expectedNum: 0x007c,
    hint: 'BR saves PC + 4 into LP, so the calling BR instruction sits 4 bytes earlier at saved LP - 4 = 0x0080 - 4 = 0x007C.'
  },
  {
    id: 'det_clobber_lp',
    prompt: 'A procedure omitted PUSH(LP) in its prologue, made a nested call whose return address 0x0240 overwrote LP, and then executed RTN (JMP(LP)) instead of returning to the caller at 0x0104. Diagnose the failure and enter the wrong PC that RTN jumps to (hex or decimal).',
    expectedKind: 'clobber_lp',
    numLabel: 'Wrong RTN PC:',
    numPlaceholder: 'e.g. 0x0240',
    expectedNum: 0x0240,
    hint: 'Without saved LP on the stack, the nested call overwrites LP with 0x0240, so RTN jumps to 0x0240 instead of 0x0104.'
  },
  {
    id: 'det_missing_restore',
    prompt: 'Before calling helper(4), the caller held R1 = 101. Inside helper, R1 was saved at BP + 4, overwritten with 777, and the epilogue skipped POP(R1) before running MOVE(BP, SP) and RTN. Diagnose the failure and enter R1 observed by the caller after RTN.',
    expectedKind: 'missing_restore',
    numLabel: 'R1 after RTN:',
    numPlaceholder: 'value',
    expectedNum: 777,
    hint: 'Callee-saves requires restoring all registers except R0; skipping POP(R1) leaves the clobbered value 777 in R1.'
  },
  {
    id: 'det_unbalanced',
    prompt: 'A caller pushed 2 arguments starting from SP = 0x1000, called compute(n, acc), and forgot DEALLOCATE(2) after RTN returned (with balanced callee epilogue). Diagnose the failure and enter the leaked SP value (hex or decimal) left after the call sequence.',
    expectedKind: 'unbalanced',
    numLabel: 'Leaked SP:',
    numPlaceholder: 'e.g. 0x1008',
    expectedNum: 0x1008,
    hint: 'Each pushed argument advances SP by 4 bytes. Omitting DEALLOCATE(2) leaves SP at 0x1000 + 8 = 0x1008 instead of 0x1000.'
  }
];

function fmtHex(val, digits = 8) {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

function fmtBpExpr(offset) {
  if (offset === 0) return 'BP + 0';
  return offset < 0 ? `BP - ${Math.abs(offset)}` : `BP + ${offset}`;
}

function fmtVal(kind, value) {
  if (value === undefined || value === null) return '\u2014';
  if (kind === 'saved_lp' || kind === 'saved_bp') return fmtHex(value);
  return String(value);
}

function nextItem(arr, current) {
  const others = arr.filter((x) => x.id !== current.id);
  return others.length > 0 ? pickRandom(others) : arr[0];
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let numArgs = 2;
  let numLocals = 1;
  let numSaved = 1;
  const breakState = {
    skipRestoreRegs: false,
    clobberLp: false,
    unbalancedCleanup: false
  };

  let simResult = null;
  let layout = null;
  let stepIndex = 0; // 0 = INIT, 1..7 = events
  let selectedSlotAddr = null;

  let curOffsetChallenge = OFFSET_CHALLENGES[0];
  let curDetectiveChallenge = DETECTIVE_CHALLENGES[0];

  /* ------------------------------------------------------------------------
   * Persistent Configurator Controls (never destroyed on re-render)
   * ------------------------------------------------------------------------ */
  const argsSelect = el(
    'select',
    { id: 'l12-args-select', 'aria-label': 'Number of procedure arguments' },
    [1, 2, 3].map((n) => el('option', { value: String(n), textContent: `${n} arg${n > 1 ? 's' : ''}` }))
  );
  argsSelect.value = String(numArgs);

  const localsSelect = el(
    'select',
    { id: 'l12-locals-select', 'aria-label': 'Number of local variables' },
    [0, 1, 2].map((n) => el('option', { value: String(n), textContent: `${n} local${n === 1 ? '' : 's'}` }))
  );
  localsSelect.value = String(numLocals);

  const savedSelect = el(
    'select',
    { id: 'l12-saved-select', 'aria-label': 'Number of callee-saved registers' },
    [0, 1, 2].map((n) => {
      const regs = n === 0 ? 'none' : SAVED_REG_POOL.slice(0, n).join(', ');
      return el('option', { value: String(n), textContent: `${n} saved (${regs})` });
    })
  );
  savedSelect.value = String(numSaved);

  const configToolbar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label', for: 'l12-args-select' }, [
      el('strong', { textContent: 'Args:' }),
      argsSelect
    ]),
    el('label', { className: 'inline-label', for: 'l12-locals-select' }, [
      el('strong', { textContent: 'Locals:' }),
      localsSelect
    ]),
    el('label', { className: 'inline-label', for: 'l12-saved-select' }, [
      el('strong', { textContent: 'Callee-Saved:' }),
      savedSelect
    ])
  ]);

  /* ------------------------------------------------------------------------
   * Break-It Mode Toggles (mounted persistently)
   * ------------------------------------------------------------------------ */
  const cleanBtn = btn('Clean Convention', () => {
    breakState.skipRestoreRegs = false;
    breakState.clobberLp = false;
    breakState.unbalancedCleanup = false;
    syncBreakButtons();
    rebuildSimulation();
  }, { active: true });

  const skipRestoreBtn = btn('(a) Break: Missing Callee-Save Restore', () => {
    breakState.skipRestoreRegs = !breakState.skipRestoreRegs;
    syncBreakButtons();
    rebuildSimulation();
  });

  const clobberLpBtn = btn('(b) Break: Clobbered / Dangling LP', () => {
    breakState.clobberLp = !breakState.clobberLp;
    syncBreakButtons();
    rebuildSimulation();
  });

  const unbalancedBtn = btn('(c) Break: Unbalanced Stack Cleanup', () => {
    breakState.unbalancedCleanup = !breakState.unbalancedCleanup;
    syncBreakButtons();
    rebuildSimulation();
  });

  function syncBreakButtons() {
    const anyBroken =
      breakState.skipRestoreRegs || breakState.clobberLp || breakState.unbalancedCleanup;
    cleanBtn.classList.toggle('btn-active', !anyBroken);
    skipRestoreBtn.classList.toggle('btn-active', breakState.skipRestoreRegs);
    clobberLpBtn.classList.toggle('btn-active', breakState.clobberLp);
    unbalancedBtn.classList.toggle('btn-active', breakState.unbalancedCleanup);
    cleanBtn.setAttribute('aria-pressed', String(!anyBroken));
    skipRestoreBtn.setAttribute('aria-pressed', String(breakState.skipRestoreRegs));
    clobberLpBtn.setAttribute('aria-pressed', String(breakState.clobberLp));
    unbalancedBtn.setAttribute('aria-pressed', String(breakState.unbalancedCleanup));
  }

  const breakToolbar = el('div', { className: 'toolbar' }, [
    el('strong', { className: 'text-sm', textContent: 'Mode:' }),
    cleanBtn,
    skipRestoreBtn,
    clobberLpBtn,
    unbalancedBtn
  ]);

  /* ------------------------------------------------------------------------
   * Stepper Controls & Dynamic Output Containers
   * ------------------------------------------------------------------------ */
  const stepper = createStepperControls({
    intervalMs: 750,
    showBack: true,
    onStep: () => {
      const maxStep = simResult ? simResult.steps.length : 0;
      if (stepIndex < maxStep) {
        stepIndex++;
        selectedSlotAddr = null;
        if (stepIndex >= maxStep) stepper.stop();
        renderView();
      } else {
        stepper.stop();
        syncStepper();
      }
    },
    onBack: () => {
      stepper.stop();
      if (stepIndex > 0) {
        stepIndex--;
        selectedSlotAddr = null;
        renderView();
      }
    },
    onReset: (opts) => {
      if (!opts || !opts.restartForPlay) stepper.stop();
      stepIndex = 0;
      selectedSlotAddr = null;
      renderView();
    }
  });

  const runAllBtn = btn('Run to End', () => {
    stepper.stop();
    stepIndex = simResult ? simResult.steps.length : 0;
    selectedSlotAddr = null;
    renderView();
  });

  const stepToolbar = el('div', { className: 'toolbar' }, [stepper.el, runAllBtn]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();
  const diagBanner = el('div', { className: 'feedback' });
  const regsStrip = el('div', { className: 'panel' });
  const traceTableWrap = el('div');
  const stackTableWrap = el('div');
  const blueprintWrap = el('div', { className: 'mt-sm' });

  const leftCol = el('div', null, [
    regsStrip,
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'Call Sequence Trace (Click Step to Jump)' }),
      traceTableWrap
    ])
  ]);

  const rightCol = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Live Stack Memory (Higher Addresses at Top)' }),
    stackTableWrap,
    blueprintWrap
  ]);

  const tracerGrid = el('div', { className: 'compiler-grid' }, [leftCol, rightCol]);

  /* ------------------------------------------------------------------------
   * Config Listeners
   * ------------------------------------------------------------------------ */
  argsSelect.addEventListener('change', () => {
    numArgs = Number(argsSelect.value);
    rebuildSimulation();
  });
  localsSelect.addEventListener('change', () => {
    numLocals = Number(localsSelect.value);
    rebuildSimulation();
  });
  savedSelect.addEventListener('change', () => {
    numSaved = Number(savedSelect.value);
    rebuildSimulation();
  });

  /* ------------------------------------------------------------------------
   * Simulation Builder
   * ------------------------------------------------------------------------ */
  function buildEventsAndLayout() {
    const args = ARG_POOL.slice(0, numArgs);
    const locals = LOCAL_POOL.slice(0, numLocals);
    const savedRegs = SAVED_REG_POOL.slice(0, numSaved);
    const expectedBaseBp = (INIT_SP + 4 * (numArgs + 2)) >>> 0;

    const frameLayout = buildStackFrameLayout({
      args,
      locals,
      savedRegs,
      baseBp: expectedBaseBp
    });

    const clobberRegs = {};
    if (savedRegs.length > 0) {
      savedRegs.forEach((r, idx) => {
        clobberRegs[r] = 777 + idx * 111;
      });
    } else if (breakState.skipRestoreRegs) {
      clobberRegs.R1 = 777;
    }

    const events = [
      { type: 'PUSH_ARGS', args },
      { type: 'CALL', target: 'compute', returnPc: RETURN_PC, entryPc: ENTRY_PC },
      {
        type: 'PROLOGUE',
        locals,
        savedRegs,
        skipSaveLp: breakState.clobberLp,
        skipSaveBp: false
      },
      {
        type: 'BODY',
        clobberLp: breakState.clobberLp,
        newLp: NESTED_LP,
        clobberRegs,
        returnValue: RETURN_VAL
      },
      {
        type: 'EPILOGUE',
        skipRestoreRegs: breakState.skipRestoreRegs,
        skipDeallocateLocals: breakState.unbalancedCleanup && numLocals > 0,
        skipRestoreLp: breakState.clobberLp
      },
      { type: 'RTN' },
      {
        type: 'DEALLOCATE_ARGS',
        count: breakState.unbalancedCleanup ? 0 : numArgs
      }
    ];

    const result = simulateCallSequence(events, {
      sp: INIT_SP,
      bp: INIT_BP,
      lp: INIT_LP,
      pc: CALL_PC,
      r0: 0,
      regs: { ...INIT_REGS }
    });

    // Augment DEALLOCATE_ARGS step if unbalanced cleanup left words on stack
    const deallocStep = result.steps[result.steps.length - 1];
    if (deallocStep && deallocStep.type === 'DEALLOCATE_ARGS' && deallocStep.sp !== INIT_SP) {
      const leakedWords = deallocStep.stack.length;
      const imbalanceFault = {
        stepIndex: deallocStep.stepIndex,
        phase: 'DEALLOCATE_ARGS',
        code: 'STACK_IMBALANCE',
        message: `Unbalanced stack cleanup: SP remained ${deallocStep.spHex} instead of ${fmtHex(INIT_SP)} (${leakedWords} word${leakedWords === 1 ? '' : 's'} / ${leakedWords * 4} bytes leaked).`
      };
      deallocStep.faults.push(imbalanceFault);
      result.faults.push(imbalanceFault);
      result.ok = false;
      if (breakState.unbalancedCleanup) {
        deallocStep.description = `DEALLOCATE omitted! SP stuck at ${deallocStep.spHex} (${leakedWords} leaked word${leakedWords === 1 ? '' : 's'})`;
      }
    }

    return { frameLayout, result, args, locals, savedRegs };
  }

  let activeSpec = null;

  function rebuildSimulation() {
    stepper.stop();
    const built = buildEventsAndLayout();
    layout = built.frameLayout;
    simResult = built.result;
    activeSpec = built;
    stepIndex = 0;
    selectedSlotAddr = null;
    renderView();
  }

  function getCurrentState() {
    if (stepIndex === 0) {
      return {
        stepIndex: -1,
        type: 'INIT',
        description: 'Entry state before caller pushes arguments.',
        sp: INIT_SP,
        spHex: fmtHex(INIT_SP),
        bp: INIT_BP,
        bpHex: fmtHex(INIT_BP),
        lp: INIT_LP,
        lpHex: fmtHex(INIT_LP),
        pc: CALL_PC,
        pcHex: fmtHex(CALL_PC),
        r0: 0,
        regs: { ...INIT_REGS },
        stack: [],
        faults: []
      };
    }
    return simResult.steps[stepIndex - 1];
  }

  function getCumulativeFaults() {
    if (!simResult || stepIndex === 0) return [];
    const out = [];
    for (let i = 0; i < stepIndex; i++) {
      simResult.steps[i].faults.forEach((f) => out.push(f));
    }
    return out;
  }

  function syncStepper() {
    const maxStep = simResult ? simResult.steps.length : 0;
    const nextType = stepIndex < maxStep ? simResult.steps[stepIndex].type : null;
    let stepLabel = 'Step';
    if (stepIndex === 0) stepLabel = 'Step: PUSH_ARGS';
    else if (nextType) stepLabel = `Step: ${nextType}`;
    else stepLabel = 'Complete';

    stepper.sync({
      stepLabel,
      stepDisabled: stepIndex >= maxStep,
      backDisabled: stepIndex <= 0,
      playDisabled: false,
      atEnd: stepIndex >= maxStep
    });
    runAllBtn.disabled = stepIndex >= maxStep;
  }

  function renderFormulaAndStats(curState, cumFaults) {
    const aBytes = 4 * numArgs;
    const linkBytes = 8;
    const lBytes = 4 * numLocals;
    const sBytes = 4 * numSaved;

    const frameFormula =
      `$\\text{Frame size} = 4 \\times (\\underbrace{${numArgs}}_{\\text{args}} + \\underbrace{2}_{\\text{LP, BP}} + \\underbrace{${numLocals}}_{\\text{locals}} + \\underbrace{${numSaved}}_{\\text{saved regs}}) = ${aBytes} + ${linkBytes} + ${lBytes} + ${sBytes} = ${layout.frameSizeBytes}\\text{ bytes}\\; (${layout.frameWords}\\text{ words})$`;

    // Pick inspected slot: clicked slot if on live stack, else top live slot, else arg0 in planned layout
    let inspected = null;
    if (selectedSlotAddr !== null) {
      inspected = curState.stack.find((s) => s.address === selectedSlotAddr) || null;
    }
    if (!inspected && curState.stack.length > 0) {
      inspected = curState.stack[curState.stack.length - 1];
    }

    let detailFormula;
    if (selectedSlotAddr !== null && inspected) {
      const bpActive = curState.bp >= INIT_SP;
      const bpRef = bpActive ? curState.bp : layout.baseBp;
      const bpOff = (inspected.address | 0) - (bpRef | 0);
      const spOff = (inspected.address | 0) - (curState.sp | 0);
      const bpOp = bpOff < 0 ? '-' : '+';
      const bpPrefix = bpActive ? '\\text{BP}' : '\\text{BP}_{\\text{frame}}';
      detailFormula =
        inspected.address === curState.bp
          ? `$\\text{offset}(\\text{${inspected.label}}) = ${bpPrefix} + 0\\quad (\\text{SP} - ${Math.abs(spOff)})$`
          : `$\\text{addr}(\\text{${inspected.label}}) = ${bpPrefix} ${bpOp} ${Math.abs(bpOff)} = \\text{${inspected.addressHex}}\\quad (\\text{SP} - ${Math.abs(spOff)})$`;
    } else if (curState.type === 'PROLOGUE') {
      const allocBytes = 4 * (numLocals + numSaved);
      detailFormula =
        `$\\text{Post-prologue delta: } \\text{SP} - \\text{BP} = 4\\cdot(${numLocals} + ${numSaved}) = +${allocBytes}\\text{ bytes}$`;
    } else if (inspected) {
      const bpActive = curState.bp >= INIT_SP;
      const bpRef = bpActive ? curState.bp : layout.baseBp;
      const bpOff = (inspected.address | 0) - (bpRef | 0);
      const spOff = (inspected.address | 0) - (curState.sp | 0);
      const bpOp = bpOff < 0 ? '-' : '+';
      const bpPrefix = bpActive ? '\\text{BP}' : '\\text{BP}_{\\text{frame}}';
      detailFormula =
        inspected.address === curState.bp
          ? `$\\text{offset}(\\text{${inspected.label}}) = ${bpPrefix} + 0\\quad (\\text{SP} - ${Math.abs(spOff)})$`
          : `$\\text{addr}(\\text{${inspected.label}}) = ${bpPrefix} ${bpOp} ${Math.abs(bpOff)} = \\text{${inspected.addressHex}}\\quad (\\text{SP} - ${Math.abs(spOff)})$`;
    } else {
      const arg0 = layout.slots.find((s) => s.kind === 'arg' && s.index === 0) || layout.slots[0];
      detailFormula =
        `$\\text{arg}_k\\text{ offset} = \\text{BP} - 12 - 4k \\implies \\text{${arg0.label}} = \\text{${layout.baseBpHex}} - ${Math.abs(arg0.bpOffset)} = \\text{${arg0.addressHex}}$`;
    }

    formulaBox.update([frameFormula, detailFormula]);

    const disciplineText = cumFaults.length === 0 ? 'Clean' : `Fault (${cumFaults.length})`;
    stats.update([
      { label: 'Phase', value: `${stepIndex} / 7 (${curState.type})` },
      { label: 'SP (R29)', value: curState.spHex },
      { label: 'BP (R27)', value: curState.bpHex },
      { label: 'LP (R28)', value: curState.lpHex },
      { label: 'Stack Discipline', value: disciplineText }
    ]);

    if (curState.faults.length > 0) {
      setFeedback(
        diagBanner,
        false,
        `${curState.type} Fault: ${curState.faults.map((f) => f.message).join(' ')}`
      );
    } else if (stepIndex === simResult.steps.length) {
      if (cumFaults.length > 0) {
        setFeedback(
          diagBanner,
          false,
          `Trace finished with ${cumFaults.length} calling-convention fault(s). Review red rows above.`
        );
      } else {
        setFeedback(
          diagBanner,
          true,
          `Call completed cleanly! SP restored to ${curState.spHex}, BP restored to ${curState.bpHex}, R0 = ${curState.r0}, and R1/R2 preserved.`
        );
      }
    } else if (stepIndex === 0) {
      diagBanner.className = 'feedback';
      diagBanner.textContent = '';
    } else {
      setFeedback(diagBanner, null, `${curState.type}: ${curState.description}`);
    }
  }

  function renderRegisterStrip(curState) {
    regsStrip.innerHTML = '';
    regsStrip.append(el('div', { className: 'panel-title', textContent: 'Execution Registers (Non-Stack)' }));

    const row = el('div', { className: 'symbol-table' });
    const pcWrong = curState.type === 'RTN' && curState.pc !== RETURN_PC;
    row.append(
      el('span', { className: pcWrong ? 'reg-pill reg-pill-clobbered' : 'reg-pill' }, [
        `PC = ${curState.pcHex}`
      ])
    );

    const r0Live = curState.r0 !== 0;
    row.append(
      el('span', { className: r0Live ? 'reg-pill reg-pill-live' : 'reg-pill' }, [
        `R0 (ret) = ${curState.r0}`
      ])
    );

    ['R1', 'R2'].forEach((rKey) => {
      const val = curState.regs[rKey];
      const changed = val !== INIT_REGS[rKey];
      const clobberedOnReturn =
        (curState.type === 'RTN' || curState.type === 'DEALLOCATE_ARGS') && changed;
      const inBody = curState.type === 'BODY' && changed;
      let cls = 'reg-pill';
      if (clobberedOnReturn) cls = 'reg-pill reg-pill-clobbered';
      else if (inBody) cls = 'reg-pill reg-pill-live';
      row.append(el('span', { className: cls, textContent: `${rKey} = ${val}` }));
    });

    const lpClobbered =
      (curState.type === 'BODY' && breakState.clobberLp) ||
      ((curState.type === 'EPILOGUE' || curState.type === 'RTN' || curState.type === 'DEALLOCATE_ARGS') &&
        curState.lp !== RETURN_PC &&
        curState.lp !== INIT_LP);
    row.append(
      el('span', { className: lpClobbered ? 'reg-pill reg-pill-clobbered' : 'reg-pill' }, [
        `LP (R28) = ${curState.lpHex}`
      ])
    );

    regsStrip.append(row);
  }

  function getStepInstructionText(type) {
    const saved = activeSpec.savedRegs;
    if (type === 'PUSH_ARGS') {
      return `PUSH(arg${numArgs - 1}) .. PUSH(arg0)`;
    }
    if (type === 'CALL') {
      return 'BR(compute, LP)';
    }
    if (type === 'PROLOGUE') {
      const parts = [
        breakState.clobberLp ? '[skip PUSH(LP)]' : 'PUSH(LP)',
        'PUSH(BP)',
        'MOVE(SP, BP)'
      ];
      if (numLocals > 0) parts.push(`ALLOCATE(${numLocals})`);
      saved.forEach((r) => parts.push(`PUSH(${r})`));
      return parts.join('; ');
    }
    if (type === 'BODY') {
      const parts = [`CMOVE(${RETURN_VAL}, R0)`];
      if (saved.length > 0 || breakState.skipRestoreRegs) {
        parts.push(`modify ${saved.length > 0 ? saved.join(', ') : 'R1'}`);
      }
      if (breakState.clobberLp) parts.push('BR(helper, LP)');
      return parts.join('; ');
    }
    if (type === 'EPILOGUE') {
      const parts = [];
      for (let i = saved.length - 1; i >= 0; i--) {
        parts.push(breakState.skipRestoreRegs ? `[skip POP(${saved[i]})]` : `POP(${saved[i]})`);
      }
      parts.push(
        breakState.unbalancedCleanup && numLocals > 0 ? '[skip MOVE(BP, SP)]' : 'MOVE(BP, SP)'
      );
      parts.push('POP(BP)');
      parts.push(breakState.clobberLp ? '[skip POP(LP)]' : 'POP(LP)');
      return parts.join('; ');
    }
    if (type === 'RTN') {
      return 'RTN  (JMP(LP))';
    }
    return breakState.unbalancedCleanup
      ? `[skip DEALLOCATE(${numArgs})]`
      : `DEALLOCATE(${numArgs})`;
  }

  function renderTraceTable() {
    traceTableWrap.innerHTML = '';
    const tbl = el('table', { className: 'data-table' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: '#' }),
          el('th', { textContent: 'Phase' }),
          el('th', { textContent: 'Beta Sequence' }),
          el('th', { textContent: 'Status' })
        ])
      ])
    );

    const tbody = el('tbody');
    simResult.steps.forEach((st, idx) => {
      const targetStep = idx + 1;
      const isCurrent = targetStep === stepIndex;
      const isPast = targetStep <= stepIndex;
      const hasFault = isPast && st.faults.length > 0;

      let rowCls = '';
      if (hasFault) rowCls = 'stack-fault-row';
      else if (isCurrent) rowCls = 'asm-row-active';

      const statusNode = !isPast
        ? el('span', { className: 'text-muted', textContent: 'pending' })
        : st.faults.length > 0
        ? el('span', { className: 'badge-err', textContent: st.faults[0].code })
        : el('span', { className: 'badge-ok', textContent: 'OK' });

      const tr = el(
        'tr',
        {
          className: rowCls,
          onClick: () => {
            stepper.stop();
            stepIndex = targetStep;
            selectedSlotAddr = null;
            renderView();
          }
        },
        [
          el('td', { className: 'mono', textContent: String(targetStep) }),
          el('td', { className: 'mono fw-bold', textContent: st.type }),
          el('td', { className: 'mono text-sm', textContent: getStepInstructionText(st.type) }),
          el('td', null, statusNode)
        ]
      );
      tbody.append(tr);
    });

    tbl.append(tbody);
    traceTableWrap.append(el('div', { className: 'table-wrap' }, [tbl]));
  }

  function isSlotFaulty(slot, curState) {
    if (curState.faults.length === 0) return false;
    if (
      (curState.type === 'EPILOGUE' || curState.type === 'RTN') &&
      slot.kind === 'saved_reg' &&
      breakState.skipRestoreRegs
    ) {
      return true;
    }
    if (
      (curState.type === 'EPILOGUE' || curState.type === 'RTN') &&
      slot.kind === 'local' &&
      breakState.unbalancedCleanup &&
      numLocals > 0
    ) {
      return true;
    }
    if (curState.type === 'DEALLOCATE_ARGS' && curState.sp !== INIT_SP) {
      return true;
    }
    return false;
  }

  function renderStackTable(curState) {
    stackTableWrap.innerHTML = '';
    stackTableWrap.append(
      el('div', {
        className: 'text-sm text-muted mb-sm',
        textContent:
          'Stack grows upward toward higher addresses. SP points to the first unused word; click any allocated row to inspect its BP/SP offset.'
      })
    );

    const tbl = el('table', { className: 'stack-frame-table' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: 'Pointers' }),
          el('th', { textContent: 'Address' }),
          el('th', { textContent: 'BP Offset' }),
          el('th', { textContent: 'Slot' }),
          el('th', { textContent: 'Value' })
        ])
      ])
    );

    const tbody = el('tbody');

    // Top row: SP points to the first unused word
    const spBadges = [el('span', { className: 'stack-ptr-badge', textContent: 'SP' })];
    if (curState.bp === curState.sp) {
      spBadges.push(el('span', { className: 'stack-ptr-badge', textContent: 'BP' }));
    }
    tbody.append(
      el('tr', { className: curState.type === 'DEALLOCATE_ARGS' && curState.sp !== INIT_SP ? 'stack-fault-row' : '' }, [
        el('td', null, spBadges),
        el('td', { className: 'mono', textContent: curState.spHex }),
        el('td', {
          className: 'mono text-muted',
          textContent: curState.bp >= INIT_SP ? fmtBpExpr((curState.sp | 0) - (curState.bp | 0)) : 'next free'
        }),
        el('td', { className: 'text-muted', textContent: '[first unused word]' }),
        el('td', { className: 'mono text-muted', textContent: '\u2014' })
      ])
    );

    // Allocated words from highest address down to INIT_SP
    const bpActive = curState.bp >= INIT_SP;
    for (let i = curState.stack.length - 1; i >= 0; i--) {
      const slot = curState.stack[i];
      const baseCls = SLOT_CLASS_BY_KIND[slot.kind] || '';
      const faulty = isSlotFaulty(slot, curState);
      const isSelected = selectedSlotAddr === slot.address;
      const rowClasses = [baseCls];
      if (faulty) rowClasses.push('stack-fault-row');
      if (isSelected) rowClasses.push('asm-row-active');

      const ptrCellChildren = [];
      if (curState.bp === slot.address) {
        ptrCellChildren.push(el('span', { className: 'stack-ptr-badge', textContent: 'BP' }));
      }
      if (slot.kind === 'saved_lp') {
        ptrCellChildren.push(el('span', { className: 'text-sm text-muted', textContent: 'ret addr' }));
      }

      const bpOffsetStr = bpActive
        ? fmtBpExpr((slot.address | 0) - (curState.bp | 0))
        : slot.kind === 'arg'
        ? 'caller-pushed'
        : 'pre-BP';

      tbody.append(
        el(
          'tr',
          {
            className: rowClasses.join(' '),
            onClick: () => {
              selectedSlotAddr = slot.address;
              renderFormulaAndStats(curState, getCumulativeFaults());
              renderStackTable(curState);
            }
          },
          [
            el('td', null, ptrCellChildren),
            el('td', { className: 'mono', textContent: slot.addressHex }),
            el('td', { className: 'mono', textContent: bpOffsetStr }),
            el('td', { className: 'fw-bold', textContent: slot.label }),
            el('td', { className: 'mono', textContent: fmtVal(slot.kind, slot.value) })
          ]
        )
      );
    }

    // Show caller's frame anchor below 0x1000 when BP points there
    if (curState.bp < INIT_SP) {
      tbody.append(
        el('tr', null, [
          el('td', null, [el('span', { className: 'stack-ptr-badge', textContent: 'BP' })]),
          el('td', { className: 'mono', textContent: curState.bpHex }),
          el('td', { className: 'mono text-muted', textContent: 'BP + 0' }),
          el('td', { className: 'text-muted', textContent: '[caller activation record]' }),
          el('td', { className: 'mono text-muted', textContent: '...' })
        ])
      );
    }

    tbl.append(tbody);
    stackTableWrap.append(el('div', { className: 'table-wrap' }, [tbl]));

    // Compact planned frame blueprint from buildStackFrameLayout()
    blueprintWrap.innerHTML = '';
    const chips = layout.slots
      .slice()
      .reverse()
      .map((s) =>
        el('span', {
          className: 'symbol-badge',
          textContent: `${s.bpExpr}: ${s.label}`
        })
      );
    blueprintWrap.append(
      el('div', { className: 'text-sm fw-bold mb-sm', textContent: `Planned Frame Blueprint (BP = ${layout.baseBpHex}):` }),
      el('div', { className: 'symbol-table' }, chips)
    );
  }

  function renderView() {
    const curState = getCurrentState();
    const cumFaults = getCumulativeFaults();
    syncStepper();
    renderFormulaAndStats(curState, cumFaults);
    renderRegisterStrip(curState);
    renderTraceTable();
    renderStackTable(curState);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 items matching .concepts-box)
   * ------------------------------------------------------------------------ */
  const challengeGroup = createChallengeGroup({
    title: 'Activation Record & Stack Detective Challenges',
    newButtonLabel: 'New Problems',
    requiredKeys: ['k1', 'k2'],
    onNewProblems: () => {
      curOffsetChallenge = nextItem(OFFSET_CHALLENGES, curOffsetChallenge);
      curDetectiveChallenge = nextItem(DETECTIVE_CHALLENGES, curDetectiveChallenge);
      populateChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function populateChallenges() {
    const ch1 = curOffsetChallenge;
    const offInput1 = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: ch1.placeholder1,
      'aria-label': ch1.label1
    });
    const offInput2 = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: ch1.placeholder2,
      'aria-label': ch1.label2
    });

    const ch2 = curDetectiveChallenge;
    const detSelect = el(
      'select',
      { 'aria-label': 'Select stack diagnosis' },
      DETECTIVE_OPTIONS.map((opt) => el('option', { value: opt.value, textContent: opt.label }))
    );
    const detInput = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: ch2.numPlaceholder,
      'aria-label': ch2.numLabel
    });

    challengeGroup.setItems([
      {
        key: 'k1',
        prompt: `1. ${ch1.prompt}`,
        controls: [
          el('span', { className: 'inline-label' }, [
            el('strong', { textContent: ch1.label1 }),
            offInput1
          ]),
          el('span', { className: 'inline-label' }, [
            el('strong', { textContent: ch1.label2 }),
            offInput2
          ])
        ],
        check: () => {
          const r1 = checkNumeric(offInput1.value, ch1.expected1, 0.001);
          const r2 = checkNumeric(offInput2.value, ch1.expected2, 0.001);
          if (!r1.ok || !r2.ok) {
            return { ok: false, msg: `Not quite. ${ch1.hint}` };
          }
          return { ok: true, msg: `Correct! ${ch1.hint}` };
        }
      },
      {
        key: 'k2',
        prompt: `2. ${ch2.prompt}`,
        controls: [
          detSelect,
          el('span', { className: 'inline-label' }, [
            el('strong', { textContent: ch2.numLabel }),
            detInput
          ])
        ],
        check: () => {
          const kindOk = detSelect.value === ch2.expectedKind;
          const numRes = checkNumeric(detInput.value, ch2.expectedNum, 0.001);
          if (!kindOk || !numRes.ok) {
            return { ok: false, msg: `Not quite. ${ch2.hint}` };
          }
          return { ok: true, msg: `Correct! ${ch2.hint}` };
        }
      }
    ]);
  }

  /* ------------------------------------------------------------------------
   * Mount Everything
   * ------------------------------------------------------------------------ */
  root.append(
    configToolbar,
    breakToolbar,
    stepToolbar,
    formulaBox.el,
    stats.el,
    diagBanner,
    tracerGrid,
    challengeGroup.el
  );

  syncBreakButtons();
  rebuildSimulation();
  populateChallenges();
}
