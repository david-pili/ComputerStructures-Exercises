/* Exercise 1: Beta Datapath & Control-ROM Workbench (c13s1v1 - c13s1v6) */
import { el, btn, svgEl, setFeedback, THEME } from '../../core/dom.js';
import {
  BETA_CONTROL_TABLE,
  BETA_VECTOR_ILLOP,
  encodeBeta,
  decodeBeta,
  evalBetaControlSignals,
  sext16
} from '../../core/beta.js';
import { toHex, evalExpr, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createBitfieldView } from '../../components/bitfield.js';

const CONTROL_SIGNALS = [
  {
    key: 'PCSEL',
    role: 'Next PC source mux',
    options: [
      { value: 0, label: '0 (PC+4)' },
      { value: 1, label: '1 (Br)' },
      { value: 2, label: '2 (Ra)' },
      { value: 3, label: '3 (0x4)' },
      { value: 4, label: '4 (0x8)' }
    ]
  },
  {
    key: 'RA2SEL',
    role: 'RegFile read port 2',
    options: [
      { value: 0, label: '0 (Rb)' },
      { value: 1, label: '1 (Rc)' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'ASEL',
    role: 'ALU A operand mux',
    options: [
      { value: 0, label: '0 (Ra)' },
      { value: 1, label: '1 (BrAddr)' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'BSEL',
    role: 'ALU B operand mux',
    options: [
      { value: 0, label: '0 (RD2)' },
      { value: 1, label: '1 (sext C)' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'ALUFN',
    role: 'ALU operation',
    options: [
      { value: 'ADD', label: 'ADD' },
      { value: 'SUB', label: 'SUB' },
      { value: 'AND', label: 'AND' },
      { value: 'A', label: 'A' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'WDSEL',
    role: 'Write-back data mux',
    options: [
      { value: 0, label: '0 (PC+4)' },
      { value: 1, label: '1 (ALU)' },
      { value: 2, label: '2 (Mem)' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'WERF',
    role: 'RegFile write enable',
    options: [
      { value: 0, label: '0 (Off)' },
      { value: 1, label: '1 (Write)' }
    ]
  },
  {
    key: 'WR',
    role: 'DataMem write enable',
    options: [
      { value: 0, label: '0 (Read/Off)' },
      { value: 1, label: '1 (Store)' }
    ]
  },
  {
    key: 'MOE',
    role: 'DataMem output enable',
    options: [
      { value: 0, label: '0 (Off)' },
      { value: 1, label: '1 (Read)' },
      { value: '-', label: '- (X)' }
    ]
  },
  {
    key: 'WASEL',
    role: 'Write-address mux',
    options: [
      { value: 0, label: '0 (Rc)' },
      { value: 1, label: '1 (XP)' },
      { value: '-', label: '- (X)' }
    ]
  }
];

const INSTR_PRESETS = [
  {
    id: 'OP',
    label: 'OP (ADD)',
    instrClass: 'OP',
    op: 'ADD',
    word: encodeBeta({ op: 'ADD', ra: 1, rb: 2, rc: 3 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 2 << 11, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.OP, ALUFN: 'ADD' }
  },
  {
    id: 'OPC',
    label: 'OPC (ADDC)',
    instrClass: 'OPC',
    op: 'ADD',
    word: encodeBeta({ op: 'ADDC', ra: 1, literal: 12, rc: 3 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 12, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.OPC, ALUFN: 'ADD' }
  },
  {
    id: 'LD',
    label: 'LD',
    instrClass: 'LD',
    op: null,
    word: encodeBeta({ op: 'LD', ra: 1, literal: 4, rc: 3 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 4, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.LD }
  },
  {
    id: 'ST',
    label: 'ST',
    instrClass: 'ST',
    op: null,
    word: encodeBeta({ op: 'ST', rc: 3, literal: 4, ra: 1 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 4, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.ST }
  },
  {
    id: 'BEQ',
    label: 'BEQ',
    instrClass: 'BEQ',
    op: null,
    word: encodeBeta({ op: 'BEQ', ra: 1, literal: -2, rc: 28 }),
    defaultZ: 1,
    state: { pc: 0x100, ra: 0, rb: 3, rc: 7, rcReg: 28, imm16: (-2) & 0xffff, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.BEQ_Z1 }
  },
  {
    id: 'BNE',
    label: 'BNE',
    instrClass: 'BNE',
    op: null,
    word: encodeBeta({ op: 'BNE', ra: 1, literal: 3, rc: 28 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 28, imm16: 3, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.BNE_Z0 }
  },
  {
    id: 'LDR',
    label: 'LDR',
    instrClass: 'LDR',
    op: null,
    word: encodeBeta({ op: 'LDR', ra: 31, literal: 5, rc: 3 }),
    defaultZ: 1,
    state: { pc: 0x100, ra: 0, rb: 3, rc: 7, rcReg: 3, imm16: 5, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.LDR }
  },
  {
    id: 'JMP',
    label: 'JMP',
    instrClass: 'JMP',
    op: null,
    word: encodeBeta({ op: 'JMP', ra: 1, rc: 28 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 0x240, rb: 3, rc: 7, rcReg: 28, imm16: 0, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.JMP }
  },
  {
    id: 'ILLOP',
    label: 'Break It: Illegal Opcode (ILLOP -> 0x00000004)',
    instrClass: 'ILLOP',
    op: null,
    word: (0x05 << 26) >>> 0,
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 0, memData: 42 },
    signals: { ...BETA_CONTROL_TABLE.ILLOP },
    variant: 'ghost'
  },
  {
    id: 'WRONG_MUX',
    label: 'Break It: Wrong Mux Routing (WDSEL/BSEL/RA2SEL)',
    instrClass: 'OP',
    op: 'ADD',
    word: encodeBeta({ op: 'ADD', ra: 1, rb: 2, rc: 3 }),
    defaultZ: 0,
    state: { pc: 0x100, ra: 10, rb: 3, rc: 7, rcReg: 3, imm16: 2 << 11, memData: 42 },
    signals: {
      PCSEL: 0,
      RA2SEL: 1,
      ASEL: 0,
      BSEL: 1,
      ALUFN: 'ADD',
      WDSEL: 2,
      WERF: 1,
      WR: 0,
      MOE: 1,
      WASEL: 0
    },
    variant: 'ghost'
  }
];

const NEUTRAL_SIGNALS = Object.freeze({
  PCSEL: 0,
  RA2SEL: '-',
  ASEL: '-',
  BSEL: '-',
  ALUFN: '-',
  WDSEL: '-',
  WERF: 0,
  WR: 0,
  MOE: '-',
  WASEL: '-'
});

const ROM_CHALLENGES = [
  {
    presetId: 'LD',
    instrClass: 'LD',
    z: 0,
    op: null,
    desc: 'LD(R1, 4, R3) — load Mem[R1 + 4] into R3 and advance PC to PC+4'
  },
  {
    presetId: 'ST',
    instrClass: 'ST',
    z: 0,
    op: null,
    desc: 'ST(R3, 4, R1) — store R3 into Mem[R1 + 4] without writing the register file'
  },
  {
    presetId: 'BEQ',
    instrClass: 'BEQ',
    z: 1,
    op: null,
    desc: 'BEQ(R1, -2, R28) with Z = 1 (Reg[R1] == 0, branch taken; save PC+4 into R28)'
  },
  {
    presetId: 'BEQ',
    instrClass: 'BEQ',
    z: 0,
    op: null,
    desc: 'BEQ(R1, -2, R28) with Z = 0 (Reg[R1] != 0, branch NOT taken; save PC+4 into R28)'
  },
  {
    presetId: 'BNE',
    instrClass: 'BNE',
    z: 0,
    op: null,
    desc: 'BNE(R1, 3, R28) with Z = 0 (Reg[R1] != 0, branch taken; save PC+4 into R28)'
  },
  {
    presetId: 'LDR',
    instrClass: 'LDR',
    z: 1,
    op: null,
    desc: 'LDR(5, R3) — load Mem[(PC+4) + 4*5] into R3 using the branch adder via ASEL'
  },
  {
    presetId: 'JMP',
    instrClass: 'JMP',
    z: 0,
    op: null,
    desc: 'JMP(R1, R28) — set PC <- Reg[R1] while saving PC+4 into R28'
  },
  {
    presetId: 'ILLOP',
    instrClass: 'ILLOP',
    z: 0,
    op: null,
    desc: 'ILLOP (illegal opcode) — trap to 0x00000004 and save PC+4 into XP (R30)'
  }
];

const FAULT_CHALLENGES = [
  {
    prompt:
      'Executing LD(R1, 4, R3) at PC = 0x100 with R1 = 10, R2 = 3, Mem[14] = 42, Mem[13] = 99, but Control-ROM accidentally drives BSEL = 0 (all other LD signals normal). Which signal is wrong, and what faulty ALU Out address does it compute?',
    badSignal: 'BSEL',
    askLabel: 'Faulty ALU Out (decimal or hex)',
    placeholder: 'e.g. 13',
    expectedVal: 13,
    explain: 'BSEL=0 fed RD2 (R2=3) instead of sext16(4)=4 into ALU.B, producing ALU Out = 10 + 3 = 13 instead of 14.'
  },
  {
    prompt:
      'Executing LD(R1, 4, R3) at PC = 0x100 with R1 = 10, Mem[14] = 42, but Control-ROM accidentally drives WDSEL = 1 (all other LD signals normal). Which signal is wrong, and what faulty value gets written into R3?',
    badSignal: 'WDSEL',
    askLabel: 'Faulty value written to R3',
    placeholder: 'e.g. 14',
    expectedVal: 14,
    explain: 'WDSEL=1 selected ALU Out (10 + 4 = 14, the memory address) instead of WDSEL=2 (Mem[14] = 42).'
  },
  {
    prompt:
      'Executing ST(R3, 4, R1) with R1 = 10, R2 = 3, R3 = 7, but Control-ROM drives RA2SEL = 0 (all other ST signals normal). Which signal is wrong, and what wrong data value gets written to Mem[14]?',
    badSignal: 'RA2SEL',
    askLabel: 'Faulty data written to Mem[14]',
    placeholder: 'e.g. 3',
    expectedVal: 3,
    explain: 'ST requires RA2SEL=1 so read port 2 reads Rc (R3=7); with RA2SEL=0 it read Rb (R2=3) onto DataMem WD.'
  },
  {
    prompt:
      'Executing LDR(5, R3) at PC = 0x100 with R31 = 0, but Control-ROM drives ASEL = 0 (with ALUFN = A, all other LDR signals normal). Which signal is wrong, and what faulty memory address (in hex) does ALU Out send to DataMem?',
    badSignal: 'ASEL',
    askLabel: 'Faulty Mem Address (hex or decimal)',
    placeholder: 'e.g. 0x0',
    expectedVal: 0,
    explain: 'LDR needs ASEL=1 to route the branch adder (0x104 + 20 = 0x118) into ALU.A; ASEL=0 routed Reg[R31] = 0 instead.'
  },
  {
    prompt:
      'Executing BEQ(R1, -2, R28) at PC = 0x100 with Z = 1 (R1 == 0), but Control-ROM drives PCSEL = 0 (all other BEQ signals normal). Which signal is wrong, and what faulty Next PC (in hex) is loaded?',
    badSignal: 'PCSEL',
    askLabel: 'Faulty Next PC (hex)',
    placeholder: 'e.g. 0x104',
    expectedVal: 0x104,
    explain: 'With Z=1, BEQ should take the branch (PCSEL=1 -> 0x104 - 8 = 0x0FC); PCSEL=0 fell through to 0x104.'
  },
  {
    prompt:
      'An illegal opcode traps at PC = 0x100, and Control-ROM sets PCSEL = 3, WDSEL = 0, WERF = 1, WR = 0, but drives WASEL = 0 for instruction word ILLOP with Rc field = 5. Which signal is wrong, and which register number (0..31) gets overwritten instead of XP (R30)?',
    badSignal: 'WASEL',
    askLabel: 'Wrong destination register number (0..31)',
    placeholder: 'e.g. 5',
    expectedVal: 5,
    explain: 'Exceptions must set WASEL=1 so PC+4 saves into XP (R30); WASEL=0 diverted PC+4 into Rc (R5).'
  }
];

function getPresetById(id) {
  return INSTR_PRESETS.find((p) => p.id === id) || INSTR_PRESETS[0];
}

function getExpectedSignals(preset, zVal) {
  if (preset.instrClass === 'BEQ') {
    return { ...(zVal ? BETA_CONTROL_TABLE.BEQ_Z1 : BETA_CONTROL_TABLE.BEQ_Z0) };
  }
  if (preset.instrClass === 'BNE') {
    return { ...(zVal ? BETA_CONTROL_TABLE.BNE_Z1 : BETA_CONTROL_TABLE.BNE_Z0) };
  }
  const base = BETA_CONTROL_TABLE[preset.instrClass];
  return {
    ...base,
    ALUFN: base.ALUFN === 'OP' && preset.op ? preset.op : base.ALUFN
  };
}

function regLabel(r) {
  if (r === 27) return 'R27 (BP)';
  if (r === 28) return 'R28 (LP)';
  if (r === 29) return 'R29 (SP)';
  if (r === 30) return 'R30 (XP)';
  if (r === 31) return 'R31 (ZERO)';
  return `R${r}`;
}

function nextItem(arr, current) {
  const others = arr.filter((x) => x !== current);
  return others.length > 0 ? pickRandom(others) : arr[0];
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let activePresetId = 'OP';
  let zFlag = 0;
  let userSignals = { ...getPresetById('OP').signals };
  let curRomChallenge = ROM_CHALLENGES[0];
  let curFaultChallenge = FAULT_CHALLENGES[0];

  function buildSimState(preset) {
    const base = { ...preset.state };
    if (preset.instrClass === 'BEQ' || preset.instrClass === 'BNE') {
      base.ra = zFlag ? 0 : 10;
    }
    return { ...base, z: zFlag, op: preset.op };
  }

  function loadPreset(id) {
    const preset = getPresetById(id);
    activePresetId = preset.id;
    zFlag = preset.defaultZ;
    userSignals = { ...preset.signals };
    presetBar.setActive(preset.id);
    zBar.setActive(zFlag);
    render();
  }

  const presetBar = createToggleBar(
    INSTR_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: activePresetId,
      onSelect: (id) => loadPreset(id)
    }
  );

  const zBar = createToggleBar(
    [
      { value: 0, label: 'Z = 0 (Reg[Ra] != 0)' },
      { value: 1, label: 'Z = 1 (Reg[Ra] == 0)' }
    ],
    {
      initialValue: zFlag,
      trailing: [
        btn('Load Expected ROM', () => {
          const preset = getPresetById(activePresetId);
          userSignals = getExpectedSignals(preset, zFlag);
          render();
        }),
        btn('Clear to Neutral', () => {
          userSignals = { ...NEUTRAL_SIGNALS };
          render();
        }, { variant: 'ghost' })
      ],
      onSelect: (val) => {
        zFlag = val;
        const preset = getPresetById(activePresetId);
        if (
          (preset.instrClass === 'BEQ' || preset.instrClass === 'BNE') &&
          activePresetId !== 'WRONG_MUX'
        ) {
          userSignals = getExpectedSignals(preset, zFlag);
        }
        render();
      }
    }
  );

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Instruction Class, Break-It Presets & Zero Flag (Z)' }),
    presetBar.el,
    zBar.el
  ]);

  const bitfieldHost = el('div');
  const bitfieldPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Decoded 32-Bit Beta Instruction Word' }),
    bitfieldHost
  ]);

  const romHost = el('div');
  const romPanel = el('div', { className: 'panel' }, [
    el('div', {
      className: 'panel-title',
      textContent: 'Interactive Control-ROM Outputs (click any signal value to toggle)'
    }),
    romHost
  ]);

  const svgWrap = el('div', { className: 'datapath-wrap' });
  const datapathPanel = el('div', { className: 'panel' }, [
    el('div', {
      className: 'panel-title',
      textContent: 'Single-Cycle Beta Datapath (green = active valid path, red = mismatch / hazard)'
    }),
    svgWrap
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();
  const diagBanner = el('div', { className: 'feedback' });

  function renderBitfield(preset) {
    const dec = decodeBeta(preset.word);
    const fields = [
      { name: 'OPCODE', hi: 31, lo: 26, color: THEME.amber, valueText: `${dec.opName} (${dec.format})` },
      { name: 'RC', hi: 25, lo: 21, color: THEME.blue, valueText: regLabel(dec.rc) },
      { name: 'RA', hi: 20, lo: 16, color: THEME.green, valueText: regLabel(dec.ra) }
    ];
    if (dec.format === 'OP') {
      fields.push({ name: 'RB', hi: 15, lo: 11, color: THEME.purple, valueText: regLabel(dec.rb) });
    } else {
      fields.push({
        name: 'literal',
        hi: 15,
        lo: 0,
        color: dec.format === 'JMP' || dec.format === 'ILLOP' ? THEME.slate : THEME.purple,
        valueText:
          dec.format === 'JMP'
            ? 'unused by JMP'
            : dec.format === 'ILLOP'
            ? 'ILLOP vector -> 0x00000004'
            : `sext16 = ${dec.literalSigned}`
      });
    }
    bitfieldHost.innerHTML = '';
    bitfieldHost.append(
      createBitfieldView({
        width: 32,
        value: preset.word,
        fields,
        interactive: false
      })
    );
  }

  function renderControlRom(evalRes) {
    const mismatchMap = new Map(evalRes.mismatches.map((m) => [m.signal, m]));
    const tbl = el('table', { className: 'control-rom-grid' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: 'Signal' }),
          el('th', { textContent: 'Hardware Role' }),
          el('th', { textContent: 'Active Control Setting (click to toggle)' }),
          el('th', { textContent: 'ROM Expected' }),
          el('th', { textContent: 'Check' })
        ])
      ])
    );

    const tbody = el('tbody');
    CONTROL_SIGNALS.forEach(({ key, role, options }) => {
      const currentVal = userSignals[key];
      const expVal = evalRes.expected[key];
      const mm = mismatchMap.get(key);
      const isDontCare = expVal === '-';

      const toggleGroup = el(
        'div',
        { className: 'bitfield-summaries' },
        options.map((opt) =>
          btn(
            opt.label,
            () => {
              userSignals[key] = opt.value;
              render();
            },
            {
              size: 'sm',
              active: currentVal === opt.value
            }
          )
        )
      );

      let statusNode;
      let statusCellClass = 'control-rom-cell';
      if (mm) {
        statusNode = el('span', { className: 'signal-chip signal-chip-err', textContent: `Expected ${expVal}` });
        statusCellClass = 'control-rom-mismatch';
      } else if (isDontCare) {
        statusNode = el('span', { className: 'signal-chip', textContent: "Don't care (-)" });
      } else {
        statusNode = el('span', { className: 'signal-chip signal-chip-ok', textContent: 'OK' });
        statusCellClass = 'control-rom-active';
      }

      tbody.append(
        el('tr', null, [
          el('td', { className: mm ? 'control-rom-mismatch fw-bold' : 'fw-bold', textContent: key }),
          el('td', { className: 'text-muted', textContent: role }),
          el('td', null, toggleGroup),
          el('td', { className: isDontCare ? 'text-muted' : 'fw-bold', textContent: String(expVal) }),
          el('td', { className: statusCellClass }, statusNode)
        ])
      );
    });
    tbl.append(tbody);

    romHost.innerHTML = '';
    romHost.append(el('div', { className: 'table-wrap' }, [tbl]));
  }

  function renderDatapathSvg(preset, simState, evalRes) {
    const svg = svgEl('svg', {
      viewBox: '0 0 780 420',
      width: '100%',
      height: '420',
      class: 'datapath-svg',
      role: 'img',
      'aria-label': 'Single-cycle Beta datapath diagram'
    });

    const defs = svgEl('defs');
    [
      ['arr-gray', THEME.edgeGray],
      ['arr-green', THEME.green],
      ['arr-amber', THEME.amberEdge],
      ['arr-red', THEME.red]
    ].forEach(([id, color]) => {
      const marker = svgEl('marker', {
        id,
        viewBox: '0 0 10 10',
        refX: '8',
        refY: '5',
        markerWidth: '6',
        markerHeight: '6',
        orient: 'auto-start-reverse'
      });
      marker.append(svgEl('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: color }));
      defs.append(marker);
    });
    svg.append(defs);

    const dec = decodeBeta(preset.word);
    const exp = evalRes.expected;
    const eff = evalRes.actualEffect;
    const badSigs = new Set(evalRes.mismatches.map((m) => m.signal));

    const pcselVal = userSignals.PCSEL === '-' ? 0 : Number(userSignals.PCSEL);
    const ra2selVal = userSignals.RA2SEL === '-' ? 0 : Number(userSignals.RA2SEL);
    const aselVal = userSignals.ASEL === '-' ? 0 : Number(userSignals.ASEL);
    const bselVal = userSignals.BSEL === '-' ? 0 : Number(userSignals.BSEL);
    const wdselVal = userSignals.WDSEL === '-' ? 0 : Number(userSignals.WDSEL);
    const waselVal = userSignals.WASEL === '-' ? 0 : Number(userSignals.WASEL);
    const werfVal = Number(userSignals.WERF) || 0;
    const wrVal = Number(userSignals.WR) || 0;
    const moeVal = userSignals.MOE === '-' ? 0 : Number(userSignals.MOE);

    function wireStyle(state) {
      if (state === 'err') return { stroke: THEME.red, marker: 'url(#arr-red)', width: '2.8', opacity: '1' };
      if (state === 'ok') return { stroke: THEME.green, marker: 'url(#arr-green)', width: '2.6', opacity: '1' };
      if (state === 'warn') return { stroke: THEME.amberEdge, marker: 'url(#arr-amber)', width: '2.5', opacity: '1' };
      return { stroke: THEME.edgeGray, marker: 'url(#arr-gray)', width: '1.4', opacity: '0.45' };
    }

    function drawWire(points, state, hasArrow = true) {
      const ws = wireStyle(state);
      svg.append(
        svgEl('polyline', {
          points,
          fill: 'none',
          stroke: ws.stroke,
          'stroke-width': ws.width,
          'stroke-linejoin': 'round',
          opacity: ws.opacity,
          'marker-end': hasArrow ? ws.marker : null
        })
      );
    }

    function drawBlock(x, y, w, h, title, subLines, status = 'idle') {
      let fill = THEME.white;
      let stroke = THEME.slateLight;
      let strokeWidth = '1.6';
      let titleFill = THEME.ink;
      if (status === 'err') {
        fill = THEME.redSoft;
        stroke = THEME.redBorder;
        strokeWidth = '2.4';
        titleFill = THEME.redDark;
      } else if (status === 'ok') {
        fill = THEME.greenSoft;
        stroke = THEME.green;
        strokeWidth = '2.2';
        titleFill = THEME.greenDark;
      } else if (status === 'active') {
        fill = THEME.amberPale;
        stroke = THEME.amberEdge;
        strokeWidth = '2.2';
        titleFill = THEME.amberDark;
      }
      svg.append(
        svgEl('rect', {
          x,
          y,
          width: w,
          height: h,
          rx: '7',
          fill,
          stroke,
          'stroke-width': strokeWidth
        }),
        svgEl(
          'text',
          {
            x: x + w / 2,
            y: y + 17,
            'text-anchor': 'middle',
            'font-size': '11',
            'font-weight': '700',
            fill: titleFill
          },
          title
        )
      );
      subLines.forEach((line, idx) => {
        svg.append(
          svgEl(
            'text',
            {
              x: x + w / 2,
              y: y + 31 + idx * 13,
              'text-anchor': 'middle',
              'font-size': '10',
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: status === 'err' ? THEME.redDark : THEME.muted
            },
            line
          )
        );
      });
    }

    const pcselBad = badSigs.has('PCSEL');
    const ra2selBad = badSigs.has('RA2SEL');
    const aselBad = badSigs.has('ASEL');
    const bselBad = badSigs.has('BSEL');
    const aluBad = badSigs.has('ALUFN') || aselBad || bselBad;
    const memBad = badSigs.has('WR') || badSigs.has('MOE');
    const wdselBad = badSigs.has('WDSEL');
    const waselBad = badSigs.has('WASEL') || badSigs.has('WERF');

    const isBranch = preset.instrClass === 'BEQ' || preset.instrClass === 'BNE';
    const usesBrAdder = pcselVal === 1 || (exp.ASEL === 1 || aselVal === 1);
    const usesAlu = exp.ALUFN !== '-' || wrVal === 1 || moeVal === 1 || wdselVal === 1;
    const usesDataMem = wrVal === 1 || moeVal === 1 || exp.WR === 1 || exp.MOE === 1;
    const usesRa2 = exp.RA2SEL !== '-' || bselVal === 0 || wrVal === 1;

    // 1. Wires: Fetch & PC loop
    drawWire('94,64 94,90', pcselBad ? 'err' : 'ok'); // PCSEL -> PC
    drawWire('94,134 94,158', 'ok'); // PC -> +4
    drawWire('52,113 18,113 18,334 26,334', 'ok'); // PC -> InstMem
    // PC+4 -> BrAdder
    drawWire('94,196 94,224', usesBrAdder ? 'ok' : 'idle');
    // PC+4 -> PCSEL[0]
    drawWire('52,178 32,178 32,16 48,16 48,24', pcselVal === 0 ? (pcselBad ? 'err' : 'ok') : 'idle');
    // BrAdder -> PCSEL[1]
    drawWire('154,248 174,248 174,8 66,8 66,24', pcselVal === 1 ? (pcselBad ? 'err' : 'ok') : 'idle');
    // BrAdder -> ASEL[1]
    drawWire(
      '154,248 182,248 182,102 446,102 446,166 466,166',
      aselVal === 1 ? (aselBad ? 'err' : 'ok') : 'idle'
    );
    // PC+4 -> WDSEL[0]
    drawWire(
      '136,178 190,178 190,404 494,404 494,392',
      wdselVal === 0 && werfVal === 1 ? (wdselBad ? 'err' : 'ok') : 'idle'
    );

    // 2. Instruction Memory -> Control ROM & fields
    drawWire('158,334 198,334 198,54 234,54', 'ok'); // ID -> Control ROM
    drawWire('198,200 222,200', 'ok'); // ID[20:16] -> RA1
    drawWire('198,138 220,138', exp.WASEL !== '-' || waselBad ? (waselBad ? 'err' : 'ok') : 'idle'); // Rc -> WASEL
    drawWire('198,138 198,108 320,108 320,136 330,136', usesRa2 ? (ra2selBad ? 'err' : 'ok') : 'idle'); // Rb/Rc -> RA2SEL
    // sext16(C) -> BSEL[1]
    drawWire(
      '198,292 446,292 446,250 466,250',
      bselVal === 1 ? (bselBad ? 'err' : 'ok') : 'idle'
    );

    // 3. WASEL -> RegFile WA, RA2SEL -> RegFile RA2
    drawWire('264,156 264,180', werfVal === 1 || waselBad ? (waselBad ? 'err' : 'ok') : 'idle');
    drawWire('374,156 374,180', usesRa2 ? (ra2selBad ? 'err' : 'ok') : 'idle');

    // 4. RegFile RD1 -> ASEL[0], Z-NOR, PCSEL[2]
    drawWire('415,204 440,204 440,146 466,146', aselVal === 0 && usesAlu ? (aselBad ? 'err' : 'ok') : 'idle');
    drawWire('430,204 430,328 324,328', isBranch ? 'ok' : 'idle'); // RD1 -> Z NOR
    drawWire('274,312 274,296 206,296 206,72 234,72', isBranch ? 'ok' : 'idle'); // Z -> Control ROM
    drawWire(
      '440,146 440,14 94,14 94,24',
      pcselVal === 2 ? (pcselBad ? 'err' : 'ok') : 'idle'
    );

    // 5. RegFile RD2 -> BSEL[0], DataMem WD
    drawWire('415,244 452,244 452,232 466,232', bselVal === 0 && usesAlu ? (bselBad ? 'err' : 'ok') : 'idle');
    drawWire(
      '436,244 436,278 688,278 688,258',
      wrVal === 1 ? (memBad || ra2selBad ? 'err' : 'ok') : 'idle'
    );

    // 6. ASEL / BSEL -> ALU
    drawWire('540,156 566,184', usesAlu ? (aselBad ? 'err' : 'ok') : 'idle');
    drawWire('540,242 566,218', usesAlu ? (bselBad ? 'err' : 'ok') : 'idle');

    // 7. ALU Out -> DataMem Adr & WDSEL[1]
    drawWire('644,202 664,202', usesDataMem ? (memBad || aluBad ? 'err' : 'ok') : 'idle');
    drawWire(
      '654,202 654,398 544,398 544,392',
      wdselVal === 1 && werfVal === 1 ? (wdselBad || aluBad ? 'err' : 'ok') : 'idle'
    );

    // 8. DataMem RD -> WDSEL[2]
    drawWire(
      '734,258 734,406 590,406 590,392',
      wdselVal === 2 && werfVal === 1 ? (wdselBad || memBad ? 'err' : 'ok') : 'idle'
    );

    // 9. WDSEL -> RegFile WD
    drawWire(
      '470,372 212,372 212,262 224,262',
      werfVal === 1 ? (wdselBad || waselBad ? 'err' : 'ok') : 'idle'
    );

    // Draw Blocks
    drawBlock(
      34,
      24,
      120,
      40,
      `PCSEL = ${userSignals.PCSEL}`,
      [`0:PC+4 1:Br 2:Ra 3:4 4:8`],
      pcselBad ? 'err' : 'ok'
    );
    drawBlock(52, 92, 84, 42, 'PC', [`${toHex(simState.pc, 32)} -> ${eff.nextPcHex}`], pcselBad ? 'err' : 'active');
    drawBlock(52, 160, 84, 36, '+4 Adder', [`${toHex(eff.pcPlus4, 32)}`], 'ok');
    drawBlock(
      42,
      226,
      112,
      44,
      'Branch Adder',
      [`${toHex(eff.branchTarget, 32)}`],
      usesBrAdder ? (pcselBad && pcselVal === 1 ? 'err' : 'ok') : 'idle'
    );
    drawBlock(
      26,
      308,
      132,
      58,
      'Inst Memory',
      [`${dec.asm}`, `${toHex(preset.word, 32)}`],
      'active'
    );

    drawBlock(
      236,
      20,
      268,
      68,
      `Control Logic (ROM) — ${evalRes.instrClass}`,
      [
        `OP=${toHex(dec.opcode, 6)}  Z=${zFlag}  WERF=${userSignals.WERF}  WR=${userSignals.WR}`,
        evalRes.ok ? 'All required signals match ROM' : `${evalRes.mismatches.length} signal mismatch(es)`
      ],
      evalRes.ok ? 'ok' : 'err'
    );

    drawBlock(
      222,
      122,
      86,
      34,
      `WASEL = ${userSignals.WASEL}`,
      [waselVal === 1 ? '1: XP (R30)' : `0: Rc (R${dec.rc})`],
      waselBad ? 'err' : exp.WASEL !== '-' ? 'ok' : 'idle'
    );
    drawBlock(
      332,
      122,
      86,
      34,
      `RA2SEL = ${userSignals.RA2SEL}`,
      [ra2selVal === 1 ? `1: Rc (R${dec.rc})` : `0: Rb (R${dec.rb})`],
      ra2selBad ? 'err' : exp.RA2SEL !== '-' ? 'ok' : 'idle'
    );

    drawBlock(
      226,
      182,
      190,
      106,
      'Register File (32 x 32b)',
      [
        `RA1=R${dec.ra} -> RD1=${simState.ra}`,
        `RA2=${ra2selVal === 1 ? `R${dec.rc}` : `R${dec.rb}`} -> RD2=${eff.rd2}`,
        eff.regWrite ? `WB: ${eff.regWrite.regName} <- ${eff.regWrite.data}` : 'WB: disabled (WERF=0)'
      ],
      waselBad || wdselBad ? 'err' : 'active'
    );

    drawBlock(
      226,
      312,
      96,
      34,
      `Z NOR = ${zFlag}`,
      [zFlag ? 'RD1 == 0' : 'RD1 != 0'],
      isBranch ? 'ok' : 'idle'
    );

    drawBlock(
      468,
      138,
      72,
      36,
      `ASEL = ${userSignals.ASEL}`,
      [`A=${aselVal === 1 ? toHex(eff.aluA, 32) : eff.aluA}`],
      aselBad ? 'err' : exp.ASEL !== '-' ? 'ok' : 'idle'
    );
    drawBlock(
      468,
      224,
      72,
      36,
      `BSEL = ${userSignals.BSEL}`,
      [`B=${eff.aluB}`],
      bselBad ? 'err' : exp.BSEL !== '-' ? 'ok' : 'idle'
    );
    drawBlock(
      568,
      168,
      76,
      72,
      `ALU (${userSignals.ALUFN})`,
      [`Out=${eff.aluOut}`, `${toHex(eff.aluOut >>> 0, 32)}`],
      aluBad ? 'err' : exp.ALUFN !== '-' ? 'ok' : 'idle'
    );

    drawBlock(
      666,
      164,
      98,
      94,
      'Data Memory',
      [
        `WR=${userSignals.WR} MOE=${userSignals.MOE}`,
        eff.memWrite
          ? `ST ${eff.memWrite.addrHex}<-${eff.memWrite.data}`
          : eff.memRead !== null
          ? `LD -> ${eff.memRead}`
          : 'Idle'
      ],
      memBad ? 'err' : usesDataMem ? 'ok' : 'idle'
    );

    drawBlock(
      470,
      352,
      146,
      40,
      `WDSEL = ${userSignals.WDSEL}`,
      [
        wdselVal === 0
          ? `0: PC+4 (${toHex(eff.pcPlus4, 32)})`
          : wdselVal === 1
          ? `1: ALU (${eff.aluOut})`
          : `2: Mem (${eff.memRead !== null ? eff.memRead : 0})`
      ],
      wdselBad ? 'err' : exp.WDSEL !== '-' ? 'ok' : 'idle'
    );

    svgWrap.innerHTML = '';
    svgWrap.append(svg);
  }

  function renderFormulaAndStats(preset, simState, evalRes) {
    const dec = decodeBeta(preset.word);
    const eff = evalRes.actualEffect;
    const pcselVal = userSignals.PCSEL === '-' ? 0 : Number(userSignals.PCSEL);
    const aselVal = userSignals.ASEL === '-' ? 0 : Number(userSignals.ASEL);
    const bselVal = userSignals.BSEL === '-' ? 0 : Number(userSignals.BSEL);
    const wdselVal = userSignals.WDSEL === '-' ? 0 : Number(userSignals.WDSEL);
    const waselVal = userSignals.WASEL === '-' ? 0 : Number(userSignals.WASEL);
    const werfVal = Number(userSignals.WERF) || 0;
    const wrVal = Number(userSignals.WR) || 0;
    const moeVal = userSignals.MOE === '-' ? 0 : Number(userSignals.MOE) || 0;

    let nextPcExpr = `\\text{PC}+4 = ${toHex(eff.pcPlus4, 32)}`;
    if (pcselVal === 1) {
      nextPcExpr = `${toHex(eff.pcPlus4, 32)} + 4\\cdot(${sext16(simState.imm16)}) = ${eff.nextPcHex}`;
    } else if (pcselVal === 2) {
      nextPcExpr = `\\text{Reg}[R_{${dec.ra}}] = ${eff.nextPcHex}`;
    } else if (pcselVal === 3) {
      nextPcExpr = `\\text{ILLOP vector} = ${toHex(BETA_VECTOR_ILLOP, 32)}`;
    } else if (pcselVal === 4) {
      nextPcExpr = `\\text{IRQ vector} = ${eff.nextPcHex}`;
    }

    const aluAStr = aselVal === 1 ? `\\text{BrAddr}=${toHex(eff.aluA, 32)}` : `\\text{Reg}[R_{${dec.ra}}]=${eff.aluA}`;
    const aluBStr = bselVal === 1 ? `\\text{sext}_{16}(\\text{imm})=${eff.aluB}` : `\\text{RD2}=${eff.aluB}`;
    const aluOutStr =
      userSignals.ALUFN === 'A'
        ? `${toHex(eff.aluOut >>> 0, 32)}`
        : `${eff.aluOut}\\ (${toHex(eff.aluOut >>> 0, 32)})`;

    let wbStr = `\\text{WERF}=0\\text{ (no RegFile write)}`;
    if (werfVal === 1) {
      const wdSrc =
        wdselVal === 0
          ? `\\text{PC}+4 = ${toHex(eff.wdData, 32)}`
          : wdselVal === 1
          ? `\\text{ALU Out} = ${eff.wdData}`
          : `\\text{Mem RD} = ${eff.wdData}`;
      const dstName = waselVal === 1 ? '\\text{XP}(R_{30})' : `R_{${dec.rc}}`;
      wbStr = `\\text{WDSEL}=${wdselVal} \\implies ${dstName} \\leftarrow ${wdSrc}`;
    }
    const memStr =
      wrVal === 1
        ? `\\;\\mid\\; \\text{WR}=1 \\implies \\text{Mem}[${eff.memAddrHex}] \\leftarrow ${eff.rd2}`
        : moeVal === 1
        ? `\\;\\mid\\; \\text{MOE}=1 \\implies \\text{Mem}[${eff.memAddrHex}] = ${eff.memRead}`
        : '';

    const lines = [
      `$\\text{Next PC (PCSEL}=${userSignals.PCSEL}\\text{): } ${nextPcExpr}$`,
      `$\\text{ALU Out (ALUFN}=${userSignals.ALUFN}\\text{): } A=(${aluAStr}),\\; B=(${aluBStr}) \\implies ${aluOutStr}$`,
      `Write-back & Mem: $${wbStr}${memStr}$`
    ];

    formulaBox.update(lines);

    if (!evalRes.ok) {
      setFeedback(
        diagBanner,
        false,
        `Control Mismatch (${evalRes.mismatches.map((m) => m.signal).join(', ')}): ` +
          (eff.hazards.length > 0 ? eff.hazards.join(' | ') : evalRes.mismatches.map((m) => m.message).join(' | '))
      );
    } else if (preset.id === 'ILLOP') {
      setFeedback(
        diagBanner,
        null,
        'ILLOP Trap Active: Unmapped opcode diverted PC to 0x00000004 and saved PC+4 into XP (R30) via WASEL=1.'
      );
    } else {
      diagBanner.className = 'feedback';
      diagBanner.textContent = '';
    }

    let memRegEffect = 'ALU -> RegFile';
    if (wrVal === 1 && werfVal === 0) memRegEffect = 'Write DataMem Only';
    else if (wrVal === 1 && werfVal === 1) memRegEffect = 'HAZARD: Write Mem + Reg';
    else if (moeVal === 1 && werfVal === 1) memRegEffect = 'Read DataMem -> Reg';
    else if (preset.instrClass === 'ILLOP' && evalRes.ok) memRegEffect = 'Trap -> 0x04, Save XP';
    else if (isBranchOrJmp(preset.instrClass)) memRegEffect = 'Link PC+4 -> Rc';

    stats.update([
      { label: 'Active Instruction', value: dec.asm },
      { label: 'Control-ROM Row', value: evalRes.instrClass },
      {
        label: 'Signal Mismatches',
        value: evalRes.mismatches.length === 0 ? '0 (Valid)' : `${evalRes.mismatches.length} Error(s)`
      },
      { label: 'Datapath Role', value: memRegEffect }
    ]);
  }

  function isBranchOrJmp(cls) {
    return cls === 'BEQ' || cls === 'BNE' || cls === 'JMP';
  }

  function render() {
    const preset = getPresetById(activePresetId);
    const simState = buildSimState(preset);
    const evalRes = evalBetaControlSignals(preset.instrClass, userSignals, simState);
    renderBitfield(preset);
    renderControlRom(evalRes);
    renderDatapathSvg(preset, simState, evalRes);
    renderFormulaAndStats(preset, simState, evalRes);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['configure_rom', 'diagnose_fault'],
    onNewProblems: () => pickChallenges(true),
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges(advance = false) {
    if (advance) {
      curRomChallenge = nextItem(ROM_CHALLENGES, curRomChallenge);
      curFaultChallenge = nextItem(FAULT_CHALLENGES, curFaultChallenge);
    }
    const ch1 = curRomChallenge;
    const ch2 = curFaultChallenge;

    const faultSigSel = el('select', { 'aria-label': 'Misconfigured control signal' }, [
      el('option', { value: '', textContent: '-- Select Signal --' }),
      ...CONTROL_SIGNALS.map((s) => el('option', { value: s.key, textContent: s.key }))
    ]);
    const faultValInp = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: ch2.placeholder,
      'aria-label': ch2.askLabel
    });

    challenges.setItems([
      {
        key: 'configure_rom',
        prompt: `1) Configure the Control-ROM toggles above for ${ch1.desc} (don't-care '-' signals may remain any value):`,
        buttonText: 'Check Control-ROM',
        extraButtons: [
          btn('Load Target (Blank Signals)', () => {
            const targetPreset = getPresetById(ch1.presetId);
            activePresetId = targetPreset.id;
            zFlag = ch1.z;
            userSignals = { ...NEUTRAL_SIGNALS };
            presetBar.setActive(targetPreset.id);
            zBar.setActive(zFlag);
            render();
          })
        ],
        check: () => {
          const targetPreset = getPresetById(ch1.presetId);
          const targetState = { ...targetPreset.state, z: ch1.z, op: ch1.op };
          const res = evalBetaControlSignals(ch1.instrClass, userSignals, targetState);
          if (res.ok) {
            return {
              ok: true,
              msg: `Correct! All required Control-ROM signals match ${res.instrClass}.`
            };
          }
          return {
            ok: false,
            msg: `Mismatch on ${res.mismatches.map((m) => m.signal).join(', ')}. ${res.mismatches[0].message}.`
          };
        }
      },
      {
        key: 'diagnose_fault',
        prompt: `2) ${ch2.prompt}`,
        controls: [
          el('label', { className: 'inline-label' }, ['Wrong Signal:', faultSigSel]),
          el('label', { className: 'inline-label' }, [`${ch2.askLabel}:`, faultValInp])
        ],
        buttonText: 'Check Diagnosis',
        check: () => {
          if (!faultSigSel.value) {
            return { ok: false, msg: 'Select the misconfigured control signal from the dropdown.' };
          }
          let parsedVal;
          try {
            parsedVal = evalExpr(faultValInp.value);
          } catch (e) {
            return { ok: false, msg: `Enter a valid decimal or hex value (e.g. ${ch2.placeholder}).` };
          }
          if (!Number.isFinite(parsedVal) || !Number.isInteger(parsedVal)) {
            return { ok: false, msg: `Enter an integer decimal or hex value (e.g. ${ch2.placeholder}).` };
          }
          const sigOk = faultSigSel.value === ch2.badSignal;
          const valOk = (parsedVal | 0) === (ch2.expectedVal | 0) || (parsedVal >>> 0) === (ch2.expectedVal >>> 0);
          if (sigOk && valOk) {
            return { ok: true, msg: `Correct! ${ch2.explain}` };
          }
          if (!sigOk && valOk) {
            return {
              ok: false,
              msg: `The faulty value (${faultValInp.value.trim()}) is right, but ${faultSigSel.value} is not the broken signal.`
            };
          }
          if (sigOk && !valOk) {
            return {
              ok: false,
              msg: `You correctly identified ${ch2.badSignal}, but re-check the resulting faulty value in the datapath.`
            };
          }
          return {
            ok: false,
            msg: 'Both the misconfigured signal and faulty datapath value need another look. Trace the muxes from the concepts box.'
          };
        }
      }
    ]);
  }

  root.append(controlsPanel, bitfieldPanel, romPanel, datapathPanel, formulaBox.el, stats.el, diagBanner, challenges.el);
  render();
  pickChallenges(false);
}
