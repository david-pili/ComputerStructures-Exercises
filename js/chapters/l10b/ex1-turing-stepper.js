/* Exercise 1: Turing Machine Tape & State Stepper + Halting Paradox (c10s1v5 - c10s1v7) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { pickRandom } from '../../core/math.js';
import { stepTuringMachine } from '../../core/beta.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const LOOP_CAP = 24;
const BLANK = '_';

const MACHINES = {
  inc: {
    id: 'inc',
    label: 'Binary Incrementer',
    shortName: 'Increment (+1)',
    initialState: 'SCAN',
    defaultTape: '1011',
    alphabet: ['0', '1', '_'],
    presets: ['1011', '111', '1000', '0'],
    description: 'Scans right across bits to the blank, then steps left flipping 1\u21920 until a 0 or blank flips to 1.',
    transitions: {
      SCAN: {
        '0': { write: '0', move: 'R', next: 'SCAN' },
        '1': { write: '1', move: 'R', next: 'SCAN' },
        '_': { write: '_', move: 'L', next: 'ADD1' }
      },
      ADD1: {
        '1': { write: '0', move: 'L', next: 'ADD1' },
        '0': { write: '1', move: 'N', next: 'HALT' },
        '_': { write: '1', move: 'N', next: 'HALT' }
      }
    }
  },
  add: {
    id: 'add',
    label: 'Unary Addition',
    shortName: 'Unary Add (+)',
    initialState: 'SEEK_PLUS',
    defaultTape: '11+111',
    alphabet: ['1', '+', '_'],
    presets: ['11+111', '1+1', '111+11', '11+'],
    description: 'Replaces "+" with "1" to join the two unary runs, scans to the right end, and erases one trailing "1".',
    transitions: {
      SEEK_PLUS: {
        '1': { write: '1', move: 'R', next: 'SEEK_PLUS' },
        '+': { write: '1', move: 'R', next: 'SEEK_END' },
        '_': { write: '_', move: 'N', next: 'HALT' }
      },
      SEEK_END: {
        '1': { write: '1', move: 'R', next: 'SEEK_END' },
        '_': { write: '_', move: 'L', next: 'ERASE' }
      },
      ERASE: {
        '1': { write: '_', move: 'N', next: 'HALT' },
        '_': { write: '_', move: 'N', next: 'HALT' }
      }
    }
  },
  paren: {
    id: 'paren',
    label: 'Palindrome Checker',
    shortName: 'Palindrome',
    initialState: 'START',
    defaultTape: '1001',
    alphabet: ['0', '1', '_'],
    presets: ['1001', '101', '110', '0110'],
    description: 'Matches outer symbols inward across arbitrary tape length (a task impossible for fixed-state FSMs).',
    transitions: {
      START: {
        '0': { write: '_', move: 'R', next: 'MATCH0' },
        '1': { write: '_', move: 'R', next: 'MATCH1' },
        '_': { write: '_', move: 'N', next: 'ACCEPT' }
      },
      MATCH0: {
        '0': { write: '0', move: 'R', next: 'MATCH0' },
        '1': { write: '1', move: 'R', next: 'MATCH0' },
        '_': { write: '_', move: 'L', next: 'CHECK0' }
      },
      CHECK0: {
        '0': { write: '_', move: 'L', next: 'REWIND' },
        '_': { write: '_', move: 'N', next: 'ACCEPT' },
        '1': { write: '1', move: 'N', next: 'REJECT' }
      },
      MATCH1: {
        '0': { write: '0', move: 'R', next: 'MATCH1' },
        '1': { write: '1', move: 'R', next: 'MATCH1' },
        '_': { write: '_', move: 'L', next: 'CHECK1' }
      },
      CHECK1: {
        '1': { write: '_', move: 'L', next: 'REWIND' },
        '_': { write: '_', move: 'N', next: 'ACCEPT' },
        '0': { write: '0', move: 'N', next: 'REJECT' }
      },
      REWIND: {
        '0': { write: '0', move: 'L', next: 'REWIND' },
        '1': { write: '1', move: 'L', next: 'REWIND' },
        '_': { write: '_', move: 'R', next: 'START' }
      }
    }
  },
  loop: {
    id: 'loop',
    label: 'Break It: Infinite Loop',
    shortName: 'Infinite Loop',
    initialState: 'SEEK_2',
    defaultTape: '101',
    alphabet: ['0', '1', '_'],
    presets: ['101', '000', '_'],
    description: 'Searches rightward for symbol "2" across an unbounded binary/blank tape — the head walks forever without halting.',
    transitions: {
      SEEK_2: {
        '0': { write: '1', move: 'R', next: 'SEEK_2' },
        '1': { write: '0', move: 'R', next: 'SEEK_2' },
        '_': { write: '0', move: 'R', next: 'SEEK_2' }
      }
    }
  },
  paradox: {
    id: 'paradox',
    label: 'Break It: Halting Paradox (P(P))',
    shortName: 'Halting Paradox',
    initialState: 'QUERY',
    defaultTape: 'T',
    alphabet: ['I', 'P', 'R', 'T'],
    presets: [],
    description: 'Diagonal wrapper Troublesome(P) calls putative oracle Halts(P, P) and does the opposite, breaking when P = T.',
    transitions: {}
  }
};

const PARADOX_PROGRAMS = [
  { id: 'I', name: 'Inc (M0)', alwaysHalts: true, summary: 'Always halts (+1)' },
  { id: 'P', name: 'Palin (M1)', alwaysHalts: true, summary: 'Always halts (accept/reject)' },
  { id: 'R', name: 'Runaway (M2)', alwaysHalts: false, summary: 'Always loops forever' },
  { id: 'T', name: 'Troublesome (T)', alwaysHalts: null, summary: 'Inverts Halts(P, P)' }
];

const TM_TRACE_PROBLEMS = [
  {
    machineId: 'inc',
    inputTape: '1011',
    ask: 'tape',
    expected: '1100',
    prompt: 'Run the Binary Incrementer on initial tape "1011" (head at index 0, state SCAN). What is the final non-blank tape string when it reaches HALT?'
  },
  {
    machineId: 'inc',
    inputTape: '111',
    ask: 'tape',
    expected: '1000',
    prompt: 'Run the Binary Incrementer on initial tape "111" (head at index 0, state SCAN, carrying left into index -1). What is the final non-blank tape string at HALT?'
  },
  {
    machineId: 'add',
    inputTape: '11+111',
    ask: 'tape',
    expected: '11111',
    prompt: 'Run Unary Addition on initial tape "11+111" (head at index 0, state SEEK_PLUS). What is the final non-blank tape string when it halts?'
  },
  {
    machineId: 'add',
    inputTape: '111+1',
    ask: 'tape',
    expected: '1111',
    prompt: 'Run Unary Addition on initial tape "111+1" (head at index 0, state SEEK_PLUS). What is the final non-blank tape string when it halts?'
  },
  {
    machineId: 'paren',
    inputTape: '1001',
    ask: 'haltState',
    expected: 'ACCEPT',
    prompt: 'Run the Palindrome Checker on initial tape "1001" (head at index 0, state START). Does it halt in ACCEPT or REJECT?'
  },
  {
    machineId: 'paren',
    inputTape: '110',
    ask: 'haltState',
    expected: 'REJECT',
    prompt: 'Run the Palindrome Checker on initial tape "110" (head at index 0, state START). Does it halt in ACCEPT or REJECT?'
  }
];

const COMPUTABILITY_PROBLEMS = [
  {
    id: 'fsm_limit',
    prompt: 'Why cannot any Finite State Machine (FSM) decide arbitrarily long balanced-parenthesis or palindrome strings, whereas a Turing Machine can?',
    options: [
      { value: 'finite', label: 'FSMs have a fixed finite number of states and cannot perform unbounded counting' },
      { value: 'clock', label: 'FSMs lack a clock input to synchronize transitions' },
      { value: 'binary', label: 'FSMs can only read 1-bit symbols, not multi-bit symbols' },
      { value: 'slow', label: 'FSMs have higher propagation delay than Turing Machines' }
    ],
    answer: 'finite',
    explain: 'An FSM stores history only in its finite states, so inputs requiring counts larger than its state count defeat it; a TM adds an unbounded tape.'
  },
  {
    id: 'utm_args',
    prompt: 'In a Universal Turing Machine T_U(k, j), what do the two arguments k and j encode on the tape?',
    options: [
      { value: 'prog_data', label: 'k encodes the transition table ("program") of TM T_k, and j encodes its input data' },
      { value: 'clock_mem', label: 'k is the clock frequency and j is the tape cell width in bytes' },
      { value: 'halt_loop', label: 'k is the halt count and j is the loop bound' },
      { value: 'two_tapes', label: 'k and j are two separate output integers that T_U adds together' }
    ],
    answer: 'prog_data',
    explain: 'T_U interprets an encoded program k alongside input data j — the foundational paradigm for stored-program computers.'
  },
  {
    id: 'isa_univ',
    prompt: 'According to lecture c10s1v6, what minimal capabilities make a stored-program ISA like Beta Turing-universal (within finite memory)?',
    options: [
      { value: 'branch_arith', label: 'Conditional branches and simple arithmetic' },
      { value: 'float_simd', label: 'Floating-point division and hardware SIMD vector units' },
      { value: 'cache_tlb', label: 'Multi-level caches and a hardware TLB' },
      { value: 'pipelining', label: 'A 5-stage pipeline with register bypassing' }
    ],
    answer: 'branch_arith',
    explain: 'Conditional branches plus simple arithmetic suffice to emulate a Universal Turing Machine (up to finite memory limits).'
  },
  {
    id: 'halting_true',
    prompt: 'In the Halting diagonalization proof, suppose putative oracle Halts(M, x) claims Halts(T, T) = Halt. What does T(T) = Troublesome(T) actually do?',
    options: [
      { value: 'loops', label: 'T(T) enters an infinite loop, contradicting Halts(T, T) = Halt' },
      { value: 'halts', label: 'T(T) immediately halts, confirming Halts(T, T) = Halt' },
      { value: 'erases', label: 'T(T) erases the tape and outputs 0 before halting' },
      { value: 'rejects', label: 'T(T) returns REJECT in finite time' }
    ],
    answer: 'loops',
    explain: 'Troublesome(P) is constructed to loop forever whenever Halts(P, P) returns Halt, producing an immediate contradiction on P = T.'
  },
  {
    id: 'halting_false',
    prompt: 'Suppose putative oracle Halts(M, x) instead claims Halts(T, T) = Loop. What does T(T) = Troublesome(T) actually do?',
    options: [
      { value: 'halts', label: 'T(T) halts immediately, contradicting Halts(T, T) = Loop' },
      { value: 'loops', label: 'T(T) loops forever, confirming Halts(T, T) = Loop' },
      { value: 'hangs', label: 'T(T) hangs waiting for a second oracle' },
      { value: 'invalid', label: 'T(T) encounters a missing transition error' }
    ],
    answer: 'halts',
    explain: 'When Halts(T, T) predicts Loop, Troublesome(T) branches to HALT, contradicting the oracle prediction.'
  }
];

function stringToSparseTape(str, allowedAlphabet) {
  const tape = {};
  const clean = String(str || '').trim();
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch !== BLANK && (!allowedAlphabet || allowedAlphabet.includes(ch))) {
      tape[i] = ch;
    } else if (ch !== BLANK && allowedAlphabet && !allowedAlphabet.includes(ch)) {
      tape[i] = ch;
    }
  }
  return tape;
}

function cloneTmState(tm) {
  return {
    state: tm.state,
    head: tm.head,
    blank: tm.blank || BLANK,
    tape: { ...(tm.tape || {}) },
    readSym: tm.readSym,
    rule: tm.rule ? { ...tm.rule } : null,
    halted: Boolean(tm.halted),
    error: tm.error || null
  };
}

function readTapeSym(tape, idx) {
  return Object.prototype.hasOwnProperty.call(tape, idx) && tape[idx] !== undefined && tape[idx] !== null
    ? String(tape[idx])
    : BLANK;
}

function extractNonBlankString(tape) {
  const indices = Object.keys(tape)
    .map(Number)
    .filter((k) => Number.isInteger(k) && tape[k] !== undefined && tape[k] !== BLANK)
    .sort((a, b) => a - b);
  if (indices.length === 0) return '';
  const lo = indices[0];
  const hi = indices[indices.length - 1];
  let out = '';
  for (let i = lo; i <= hi; i++) {
    out += readTapeSym(tape, i);
  }
  return out;
}

function countNonBlank(tape) {
  return Object.keys(tape).filter((k) => tape[k] !== undefined && tape[k] !== BLANK).length;
}

function buildParadoxTransitions(oracleClaimsTTLoops) {
  const tBranch = oracleClaimsTTLoops ? 'ORACLE_LOOP' : 'ORACLE_HALT';
  return {
    QUERY: {
      'I': { write: 'I', move: 'R', next: 'ORACLE_HALT' },
      'P': { write: 'P', move: 'R', next: 'ORACLE_HALT' },
      'R': { write: 'R', move: 'R', next: 'ORACLE_LOOP' },
      'T': { write: 'T', move: 'R', next: tBranch }
    },
    ORACLE_HALT: {
      '_': { write: 'L', move: 'N', next: 'TRAP_LOOP' },
      'H': { write: 'L', move: 'N', next: 'TRAP_LOOP' },
      'L': { write: 'L', move: 'N', next: 'TRAP_LOOP' }
    },
    ORACLE_LOOP: {
      '_': { write: 'H', move: 'N', next: 'HALT' },
      'H': { write: 'H', move: 'N', next: 'HALT' },
      'L': { write: 'H', move: 'N', next: 'HALT' }
    },
    TRAP_LOOP: {
      'L': { write: 'L', move: 'N', next: 'TRAP_LOOP' }
    }
  };
}

function renderParadoxFlowSvg(selectedP, oracleClaimsTTLoops, curState) {
  const svgW = 640;
  const svgH = 190;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${svgW} ${svgH}`,
    width: '100%',
    height: String(svgH),
    class: 'centered-svg'
  });

  const defs = svgEl('defs');
  [
    { id: 'tm-arr-slate', fill: THEME.slate },
    { id: 'tm-arr-amber', fill: THEME.amberDark },
    { id: 'tm-arr-red', fill: THEME.red }
  ].forEach(({ id, fill }) => {
    const m = svgEl('marker', { id, markerWidth: '8', markerHeight: '8', refX: '7', refY: '4', orient: 'auto' });
    m.appendChild(svgEl('path', { d: 'M0,1 L7,4 L0,7 z', fill }));
    defs.appendChild(m);
  });
  svg.appendChild(defs);

  const oracleSaysHalt =
    selectedP === 'I' || selectedP === 'P' ? true : selectedP === 'R' ? false : !oracleClaimsTTLoops;
  const isParadox = selectedP === 'T';

  function box(x, y, w, h, title, sub, stroke, fill) {
    const g = svgEl('g');
    g.appendChild(svgEl('rect', { x, y, width: w, height: h, rx: 8, fill, stroke, 'stroke-width': 2 }));
    g.appendChild(
      svgEl('text', {
        x: x + w / 2,
        y: y + h / 2 - 4,
        'text-anchor': 'middle',
        'font-size': 12,
        'font-weight': 'bold',
        fill: THEME.ink
      }, title)
    );
    g.appendChild(
      svgEl('text', {
        x: x + w / 2,
        y: y + h / 2 + 12,
        'text-anchor': 'middle',
        'font-size': 10.5,
        fill: THEME.muted
      }, sub)
    );
    svg.appendChild(g);
  }

  // Outer Troublesome(P) boundary
  svg.appendChild(
    svgEl('rect', {
      x: 130,
      y: 12,
      width: 496,
      height: 166,
      rx: 10,
      fill: THEME.white,
      stroke: isParadox ? THEME.redBorder : THEME.slateLight,
      'stroke-width': 1.5,
      'stroke-dasharray': '5,4'
    })
  );
  svg.appendChild(
    svgEl('text', { x: 144, y: 29, 'font-size': 11, 'font-weight': 'bold', fill: isParadox ? THEME.redDark : THEME.slate },
      `Troublesome(${selectedP}) = T(${selectedP})`)
  );

  // Input P box
  box(14, 70, 92, 50, `Input P = ${selectedP}`, selectedP === 'T' ? 'Self-Ref T' : 'Program', THEME.blue, THEME.blueSoft);

  // Arrow Input -> Oracle
  svg.appendChild(
    svgEl('line', {
      x1: 106,
      y1: 95,
      x2: 152,
      y2: 95,
      stroke: THEME.slate,
      'stroke-width': 2,
      'marker-end': 'url(#tm-arr-slate)'
    })
  );

  // Putative Oracle box
  const queryActive = curState === 'QUERY';
  box(
    154,
    64,
    162,
    62,
    `Halts(${selectedP}, ${selectedP})`,
    'Putative Oracle T_H',
    queryActive ? THEME.amberDark : THEME.blue,
    queryActive ? THEME.amberPale : THEME.blueSoft
  );

  // Upper branch: Oracle says HALT -> Troublesome LOOPS
  const topStroke = oracleSaysHalt ? (isParadox ? THEME.red : THEME.amberDark) : THEME.edgeGray;
  const topMarker = oracleSaysHalt ? (isParadox ? 'url(#tm-arr-red)' : 'url(#tm-arr-amber)') : 'url(#tm-arr-slate)';
  svg.appendChild(
    svgEl('path', {
      d: 'M 316 82 L 410 56',
      fill: 'none',
      stroke: topStroke,
      'stroke-width': oracleSaysHalt ? 2.5 : 1.4,
      'marker-end': topMarker
    })
  );
  svg.appendChild(
    svgEl('text', { x: 356, y: 58, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 'bold', fill: topStroke }, 'Halt (true)')
  );

  box(
    412,
    34,
    194,
    48,
    'Infinite Loop!',
    isParadox ? 'Contradicts Halts(T,T)=Halt' : `T(${selectedP}) diverges`,
    oracleSaysHalt ? (isParadox ? THEME.red : THEME.amberDark) : THEME.slateLight,
    oracleSaysHalt ? (isParadox ? THEME.redSoft : THEME.amberPale) : THEME.white
  );

  // Lower branch: Oracle says LOOP -> Troublesome HALTS
  const botStroke = !oracleSaysHalt ? (isParadox ? THEME.red : THEME.green) : THEME.edgeGray;
  const botMarker = !oracleSaysHalt ? (isParadox ? 'url(#tm-arr-red)' : 'url(#tm-arr-amber)') : 'url(#tm-arr-slate)';
  svg.appendChild(
    svgEl('path', {
      d: 'M 316 108 L 410 134',
      fill: 'none',
      stroke: botStroke,
      'stroke-width': !oracleSaysHalt ? 2.5 : 1.4,
      'marker-end': botMarker
    })
  );
  svg.appendChild(
    svgEl('text', { x: 356, y: 142, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 'bold', fill: botStroke }, 'Loop (false)')
  );

  box(
    412,
    112,
    194,
    48,
    'Return & HALT!',
    isParadox ? 'Contradicts Halts(T,T)=Loop' : `T(${selectedP}) halts`,
    !oracleSaysHalt ? (isParadox ? THEME.red : THEME.green) : THEME.slateLight,
    !oracleSaysHalt ? (isParadox ? THEME.redSoft : THEME.greenSoft) : THEME.white
  );

  return svg;
}

export function initEx1(ctx) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let modeId = 'inc';
  let customTapeText = MACHINES.inc.defaultTape;
  let paradoxArg = 'T';
  let oracleClaimsTTLoops = false; // false => Halts(T, T) claims Halt; true => Halts(T, T) claims Loop

  function makeInitialHistory() {
    const machine = MACHINES[modeId];
    if (modeId === 'paradox') {
      return [
        {
          tm: {
            state: 'QUERY',
            head: 0,
            blank: BLANK,
            tape: { 0: paradoxArg },
            readSym: paradoxArg,
            rule: null,
            halted: false,
            error: null
          },
          prevState: null,
          prevHead: null,
          readSym: paradoxArg,
          rule: null
        }
      ];
    }
    const tape = stringToSparseTape(customTapeText, machine.alphabet);
    const readSym = readTapeSym(tape, 0);
    return [
      {
        tm: {
          state: machine.initialState,
          head: 0,
          blank: BLANK,
          tape,
          readSym,
          rule: null,
          halted: false,
          error: null
        },
        prevState: null,
        prevHead: null,
        readSym,
        rule: null
      }
    ];
  }

  let history = makeInitialHistory();

  function activeTransitions() {
    if (modeId === 'paradox') return buildParadoxTransitions(oracleClaimsTTLoops);
    return MACHINES[modeId].transitions;
  }

  const stepper = createStepperControls({
    showPlay: true,
    showBack: true,
    intervalMs: 480,
    onStep: () => {
      const cur = history[history.length - 1];
      const stepsDone = history.length - 1;
      if (cur.tm.halted || stepsDone >= LOOP_CAP) {
        stepper.stop();
        render();
        return;
      }
      const nextTm = stepTuringMachine(cur.tm, activeTransitions());
      history.push({
        tm: nextTm,
        prevState: cur.tm.state,
        prevHead: cur.tm.head,
        readSym: nextTm.readSym,
        rule: nextTm.rule
      });
      if (nextTm.halted || history.length - 1 >= LOOP_CAP) {
        stepper.stop();
      }
      render();
    },
    onBack: () => {
      stepper.stop();
      if (history.length > 1) {
        history.pop();
        render();
      }
    },
    onReset: (opts = {}) => {
      if (!opts.restartForPlay) stepper.stop();
      history = makeInitialHistory();
      render();
    }
  });

  // Persistent controls outside dynamic containers
  const machineBar = createToggleBar(
    Object.values(MACHINES).map((m) => ({ value: m.id, label: m.label })),
    {
      initialValue: modeId,
      onSelect: (val) => {
        stepper.stop();
        modeId = val;
        if (val !== 'paradox') {
          customTapeText = MACHINES[val].defaultTape;
          tapeInput.value = customTapeText;
        }
        history = makeInitialHistory();
        render();
      }
    }
  );

  const tapeInput = el('input', {
    type: 'text',
    className: 'input-md',
    value: customTapeText,
    'aria-label': 'Initial tape symbols'
  });

  const applyTape = () => {
    stepper.stop();
    const cleaned = tapeInput.value.trim();
    customTapeText = cleaned || BLANK;
    history = makeInitialHistory();
    render();
  };

  tapeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyTape();
  });

  const presetWrap = el('span', { className: 'inline-label' });

  const tapeInputBar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label fw-bold', textContent: 'Initial Tape:' }, [tapeInput]),
    btn('Load Tape', applyTape, { variant: 'primary' }),
    presetWrap
  ]);

  const stepperBar = el('div', { className: 'toolbar' }, [stepper.el]);

  const tapePanel = el('div', { className: 'panel' });
  const paradoxPanel = el('div', { className: 'panel hidden' });
  const tablePanel = el('div', { className: 'panel' });
  const formulaBox = createFormulaBox();
  const statCards = createStatCards();

  function renderPresetButtons() {
    presetWrap.innerHTML = '';
    const m = MACHINES[modeId];
    if (!m.presets || m.presets.length === 0) return;
    m.presets.forEach((p) => {
      presetWrap.append(
        btn(p === '_' ? 'Blank (_)' : p, () => {
          stepper.stop();
          customTapeText = p;
          tapeInput.value = p;
          history = makeInitialHistory();
          render();
        }, { active: customTapeText === p })
      );
    });
  }

  function cycleCellSymbol(idx) {
    if (modeId === 'paradox') return;
    stepper.stop();
    const machine = MACHINES[modeId];
    const alpha = machine.alphabet;
    const cur = history[history.length - 1];
    const curSym = readTapeSym(cur.tm.tape, idx);
    const pos = alpha.indexOf(curSym);
    const nextSym = alpha[(pos + 1) % alpha.length];

    const updatedTape = { ...cur.tm.tape };
    if (nextSym === BLANK) delete updatedTape[idx];
    else updatedTape[idx] = nextSym;

    if (history.length === 1) {
      customTapeText = extractNonBlankString(updatedTape) || BLANK;
      tapeInput.value = customTapeText;
      history[0].tm.tape = updatedTape;
      history[0].tm.readSym = readTapeSym(updatedTape, history[0].tm.head);
    } else {
      const nextTm = cloneTmState(cur.tm);
      nextTm.tape = updatedTape;
      nextTm.readSym = readTapeSym(updatedTape, nextTm.head);
      nextTm.error = null;
      history.push({
        tm: nextTm,
        prevState: cur.tm.state,
        prevHead: cur.tm.head,
        readSym: nextTm.readSym,
        rule: null
      });
    }
    render();
  }

  function renderTapePanel(cur, stepsDone, hitLoopCap) {
    tapePanel.innerHTML = '';
    const machine = MACHINES[modeId];
    const tm = cur.tm;
    const curRead = readTapeSym(tm.tape, tm.head);

    const pillClass = tm.halted ? 'tm-state-pill halted' : 'tm-state-pill';
    const statusText = hitLoopCap
      ? `State: ${tm.state} (Loop Cap ${LOOP_CAP})`
      : tm.halted
        ? `State: ${tm.state} (HALTED)`
        : `State: ${tm.state}`;

    const tapeKeys = Object.keys(tm.tape)
      .map(Number)
      .filter((k) => Number.isInteger(k) && tm.tape[k] !== BLANK);

    const minCell = modeId === 'paradox'
      ? 0
      : Math.min(0, tm.head - 1, ...(tapeKeys.length ? [Math.min(...tapeKeys) - 1] : [0]));
    const maxCell = modeId === 'paradox'
      ? 1
      : Math.max(3, customTapeText.length, tm.head + 1, ...(tapeKeys.length ? [Math.max(...tapeKeys) + 1] : [3]));

    const cells = [];
    for (let idx = minCell; idx <= maxCell; idx++) {
      const sym = readTapeSym(tm.tape, idx);
      const isHead = idx === tm.head;
      const cls = [
        'tm-cell',
        sym === BLANK ? 'tm-cell-blank' : '',
        isHead ? 'tm-cell-head tm-head' : ''
      ]
        .filter(Boolean)
        .join(' ');

      const cellChildren = [];
      if (isHead) {
        cellChildren.push(el('span', { className: 'tm-head-badge', textContent: '\u25bc HEAD' }));
      }
      cellChildren.push(
        el('span', { className: 'tm-cell-sym', textContent: sym }),
        el('span', { className: 'tm-cell-idx', textContent: String(idx) })
      );

      if (modeId === 'paradox') {
        cells.push(el('div', { className: cls }, cellChildren));
      } else {
        cells.push(
          el('button', {
            type: 'button',
            className: cls,
            title: `Cell ${idx}: click to cycle symbol (${machine.alphabet.join(' \u2192 ')})`,
            onClick: () => cycleCellSymbol(idx)
          }, cellChildren)
        );
      }
    }

    const headerRow = el('div', { className: 'toolbar' }, [
      el('span', { className: pillClass, textContent: statusText }),
      el('span', { className: 'text-sm text-muted', textContent: machine.description })
    ]);

    const tapeStrip = el('div', { className: 'tm-tape-strip tm-tape' }, cells);

    const hintNode = modeId === 'paradox'
      ? el('div', { className: 'text-sm text-muted mt-xs', textContent: 'Cell 0 holds input program P; Cell 1 records Troublesome(P) outcome (H = Halt, L = Loop).' })
      : el('div', { className: 'text-sm text-muted mt-xs', textContent: `Click any cell to cycle symbols (${machine.alphabet.join(' \u2192 ')}); currently reading "${curRead}".` });

    const extraBadges = [];
    if (hitLoopCap) {
      extraBadges.push(
        el('div', { className: 'mt-xs' }, [
          el('span', {
            className: 'badge-err',
            textContent: `Loop Cap Reached (${LOOP_CAP} steps) \u2014 Head walks without reaching HALT!`
          })
        ])
      );
    } else if (tm.error) {
      extraBadges.push(
        el('div', { className: 'mt-xs' }, [
          el('span', { className: 'badge-err', textContent: tm.error })
        ])
      );
    }

    tapePanel.append(
      el('div', { className: 'panel-title', textContent: 'Turing Machine Tape & Head Pointer' }),
      headerRow,
      tapeStrip,
      hintNode,
      ...extraBadges
    );
  }

  function renderParadoxPanel(cur) {
    paradoxPanel.innerHTML = '';
    if (modeId !== 'paradox') {
      paradoxPanel.classList.add('hidden');
      return;
    }
    paradoxPanel.classList.remove('hidden');

    const argBtns = el('div', { className: 'toolbar' }, [
      el('span', { className: 'inline-label fw-bold', textContent: 'Feed input P to Troublesome(P):' }),
      ...PARADOX_PROGRAMS.map((p) =>
        btn(p.name, () => {
          stepper.stop();
          paradoxArg = p.id;
          history = makeInitialHistory();
          render();
        }, { active: paradoxArg === p.id })
      )
    ]);

    const oracleBtns = el('div', { className: 'toolbar' }, [
      el('span', { className: 'inline-label fw-bold', textContent: 'Putative Oracle Claim for Halts(T, T):' }),
      btn('Oracle claims Halts(T, T) = Halt', () => {
        stepper.stop();
        oracleClaimsTTLoops = false;
        history = makeInitialHistory();
        render();
      }, { active: !oracleClaimsTTLoops }),
      btn('Oracle claims Halts(T, T) = Loop', () => {
        stepper.stop();
        oracleClaimsTTLoops = true;
        history = makeInitialHistory();
        render();
      }, { active: oracleClaimsTTLoops })
    ]);

    // 4x4 Halting Diagonalization Matrix: M(x)
    const inputs = ['I', 'P', 'R', 'T'];
    const rows = PARADOX_PROGRAMS.map((prog) => {
      const cells = inputs.map((inp) => {
        const isDiag = prog.id === inp;
        if (prog.id !== 'T') {
          const val = prog.alwaysHalts ? 'Halt' : 'Loop';
          return {
            className: isDiag ? 'mono text-center cell-highlight' : 'mono text-center',
            text: isDiag ? `${val} (diag)` : val
          };
        }
        // Row T(x) = Troublesome(x) inverts diagonal of column x
        if (inp === 'I' || inp === 'P') {
          return { className: 'mono text-center', text: 'Loop (opposite)' };
        }
        if (inp === 'R') {
          return { className: 'mono text-center', text: 'Halt (opposite)' };
        }
        // Diagonal cell (T, T)
        const conflictText = oracleClaimsTTLoops
          ? 'Oracle: Loop \u21d2 T(T) HALTS!'
          : 'Oracle: Halt \u21d2 T(T) LOOPS!';
        return { className: 'mono text-center badge-err', text: conflictText };
      });
      return [{ className: 'fw-bold', text: prog.name }, ...cells];
    });

    const matrixTable = createDataTable({
      headers: [
        'Machine M \\ Input x',
        { className: 'text-center', text: 'x = Inc' },
        { className: 'text-center', text: 'x = Palin' },
        { className: 'text-center', text: 'x = Runaway' },
        { className: 'text-center', text: 'x = T' }
      ],
      rows
    });

    paradoxPanel.append(
      el('div', { className: 'panel-title', textContent: 'Halting-Problem Diagonalization Matrix & Troublesome(P) Paradox (c10s1v7)' }),
      argBtns,
      oracleBtns,
      el('div', { className: 'svg-wrap mb-sm' }, [
        renderParadoxFlowSvg(paradoxArg, oracleClaimsTTLoops, cur.tm.state)
      ]),
      matrixTable
    );
  }

  function renderTransitionTable(cur) {
    tablePanel.innerHTML = '';
    const transitions = activeTransitions();
    const curState = cur.tm.state;
    const curRead = readTapeSym(cur.tm.tape, cur.tm.head);

    const rows = [];
    Object.entries(transitions).forEach(([state, symMap]) => {
      Object.entries(symMap).forEach(([readSym, rule]) => {
        const isMatch = !cur.tm.halted && state === curState && (readSym === curRead || (readSym === '*' && !(curRead in symMap)));
        const rowClass = isMatch ? 'tm-rule-active' : '';
        rows.push({
          rowClass,
          cells: [state, readSym, rule.write, rule.move, rule.next]
        });
      });
    });

    const tbl = el('table', { className: 'data-table' }, [
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: 'State' }),
          el('th', { className: 'text-center', textContent: 'Read' }),
          el('th', { className: 'text-center', textContent: 'Write' }),
          el('th', { className: 'text-center', textContent: 'Move' }),
          el('th', { textContent: 'Next State' })
        ])
      ]),
      el(
        'tbody',
        null,
        rows.map((r) =>
          el(
            'tr',
            { className: r.rowClass },
            r.cells.map((val, cIdx) =>
              el('td', {
                className: cIdx >= 1 && cIdx <= 3 ? 'mono text-center' : 'mono',
                textContent: val
              })
            )
          )
        )
      )
    ]);

    const title = modeId === 'paradox'
      ? 'Troublesome(P) Simulation Transition Table'
      : `${MACHINES[modeId].label} \u2014 State Transition Table (highlighted = next matching rule)`;

    tablePanel.append(
      el('div', { className: 'panel-title', textContent: title }),
      el('div', { className: 'table-wrap' }, [tbl])
    );
  }

  function texEsc(s) {
    return String(s).replace(/_/g, '\\_');
  }

  function renderReadouts(cur, stepsDone, hitLoopCap) {
    const tm = cur.tm;
    const curRead = readTapeSym(tm.tape, tm.head);
    const transitions = activeTransitions();
    const stateMap = transitions[tm.state];
    const nextRule = !tm.halted && stateMap ? (stateMap[curRead] ?? stateMap['*'] ?? null) : null;

    // Formula box: transition tuple + semantic tape interpretation (no duplication with stats)
    const lines = [];
    if (stepsDone > 0 && cur.rule) {
      lines.push(
        `Last transition: $\\delta(\\text{${texEsc(cur.prevState)}},\\; \\texttt{${texEsc(cur.readSym)}}) \\to (\\text{write }\\texttt{${texEsc(cur.rule.write)}},\\; \\text{move }${cur.rule.move},\\; \\text{next }\\text{${texEsc(cur.rule.next)}})$`
      );
    } else {
      lines.push(`Initial state: $\\text{${texEsc(tm.state)}}$ reading symbol $\\texttt{${texEsc(curRead)}}$.`);
    }

    if (tm.halted) {
      lines.push(`Terminal state reached: $\\text{${texEsc(tm.state)}}$${tm.error ? ` (${tm.error})` : ''}.`);
    } else if (hitLoopCap) {
      lines.push(`Diverging execution: machine remains in $\\text{${texEsc(tm.state)}}$ and never reaches $\\text{HALT}$.`);
    } else if (nextRule) {
      lines.push(
        `Next matching rule: $\\delta(\\text{${texEsc(tm.state)}},\\; \\texttt{${texEsc(curRead)}}) \\to (\\text{write }\\texttt{${texEsc(nextRule.write)}},\\; \\text{move }${nextRule.move},\\; \\text{next }\\text{${texEsc(nextRule.next)}})$`
      );
    }

    if (modeId === 'inc') {
      const bits = extractNonBlankString(tm.tape) || '0';
      if (/^[01]+$/.test(bits)) {
        lines.push(`Binary tape value: $\\texttt{${bits}}_2 = ${parseInt(bits, 2)}_{10}$`);
      }
    } else if (modeId === 'add') {
      const raw = extractNonBlankString(tm.tape) || '';
      const ones = (raw.match(/1/g) || []).length;
      lines.push(`Tape marks: $\\texttt{${texEsc(raw || BLANK)}}$ (${ones} tally mark${ones === 1 ? '' : 's'})`);
    } else if (modeId === 'paradox') {
      if (paradoxArg === 'T') {
        lines.push(
          oracleClaimsTTLoops
            ? 'Diagonal contradiction: $\\text{Halts}(T, T) = \\text{Loop} \\implies T(T) \\text{ Halts}$ (contradicts oracle!)'
            : 'Diagonal contradiction: $\\text{Halts}(T, T) = \\text{Halt} \\implies T(T) \\text{ Loops}$ (contradicts oracle!)'
        );
      } else {
        const pInfo = PARADOX_PROGRAMS.find((p) => p.id === paradoxArg);
        const opp = pInfo.alwaysHalts ? 'Loops' : 'Halts';
        lines.push(`Wrapper action: $\\text{${pInfo.name}}$ ${pInfo.alwaysHalts ? 'halts' : 'loops'} $\\implies T(${paradoxArg})$ ${opp}.`);
      }
    }

    formulaBox.update(lines);

    // Stats grid: distinct summary metrics (never duplicating transition tuple or arithmetic value)
    statCards.update([
      { label: 'Machine Mode', value: MACHINES[modeId].shortName },
      { label: 'Steps Executed', value: modeId === 'loop' || (modeId === 'paradox' && !tm.halted) ? `${stepsDone} / ${LOOP_CAP}` : String(stepsDone) },
      { label: 'Head Index', value: String(tm.head) },
      { label: 'Non-Blank Cells', value: String(countNonBlank(tm.tape)) }
    ]);
  }

  function render() {
    const cur = history[history.length - 1];
    const stepsDone = history.length - 1;
    const hitLoopCap = !cur.tm.halted && stepsDone >= LOOP_CAP;

    tapeInputBar.classList.toggle('hidden', modeId === 'paradox');
    renderPresetButtons();

    stepper.sync({
      stepLabel: hitLoopCap ? 'Loop Cap' : cur.tm.halted ? 'Halted' : `Step (${stepsDone + 1})`,
      stepDisabled: cur.tm.halted || hitLoopCap,
      backDisabled: stepsDone <= 0,
      playDisabled: cur.tm.halted || hitLoopCap,
      atEnd: cur.tm.halted || hitLoopCap
    });

    renderTapePanel(cur, stepsDone, hitLoopCap);
    renderParadoxPanel(cur);
    renderTransitionTable(cur);
    renderReadouts(cur, stepsDone, hitLoopCap);
  }

  // Graded Challenges
  const challengeGroup = createChallengeGroup({
    title: 'Graded Challenges: Turing Machines & Computability',
    newButtonLabel: 'New Problems',
    requiredKeys: ['trace', 'theory'],
    onNewProblems: () => buildChallenges(),
    onAllPassed: () => ctx.markDone('ex1')
  });

  let currentTrace = null;
  let currentTheory = null;

  function buildChallenges() {
    const traceCandidates = TM_TRACE_PROBLEMS.filter((p) => p !== currentTrace);
    const theoryCandidates = COMPUTABILITY_PROBLEMS.filter((p) => p !== currentTheory);
    currentTrace = pickRandom(traceCandidates);
    currentTheory = pickRandom(theoryCandidates);

    const traceInput = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: currentTrace.ask === 'haltState' ? 'ACCEPT or REJECT' : 'e.g. 1100',
      'aria-label': 'Final Turing Machine result'
    });

    const theorySelect = el('select', { 'aria-label': 'Computability concept answer' }, [
      el('option', { value: '', textContent: '-- Select answer --' }),
      ...currentTheory.options.map((opt) => el('option', { value: opt.value, textContent: opt.label }))
    ]);

    challengeGroup.setItems([
      {
        key: 'trace',
        prompt: `1. ${currentTrace.prompt}`,
        controls: [
          traceInput,
          btn('Load in Stepper', () => {
            stepper.stop();
            modeId = currentTrace.machineId;
            machineBar.setActive(modeId);
            customTapeText = currentTrace.inputTape;
            tapeInput.value = customTapeText;
            history = makeInitialHistory();
            render();
          }, { variant: 'ghost' })
        ],
        check: () => {
          const got = traceInput.value.trim().toUpperCase();
          if (!got) {
            return { ok: null, msg: 'Enter the final output before checking (or click "Load in Stepper" to trace it).' };
          }
          const ok = got === currentTrace.expected;
          return ok
            ? { ok: true, msg: `Correct! ${MACHINES[currentTrace.machineId].label} on "${currentTrace.inputTape}" produces ${currentTrace.expected}.` }
            : { ok: false, msg: `Not quite (got "${got}"). Try stepping "${currentTrace.inputTape}" in the ${MACHINES[currentTrace.machineId].label} workbench.` };
        }
      },
      {
        key: 'theory',
        prompt: `2. ${currentTheory.prompt}`,
        controls: [theorySelect],
        check: () => {
          const got = theorySelect.value;
          if (!got) return { ok: null, msg: 'Select an option first.' };
          if (got === currentTheory.answer) {
            return { ok: true, msg: `Correct! ${currentTheory.explain}` };
          }
          return { ok: false, msg: 'Not quite — review the Key Concepts box or test the Halting Paradox mode above.' };
        }
      }
    ]);
  }

  root.append(
    machineBar.el,
    tapeInputBar,
    stepperBar,
    tapePanel,
    paradoxPanel,
    formulaBox.el,
    statCards.el,
    tablePanel,
    challengeGroup.el
  );

  buildChallenges();
  render();
}
