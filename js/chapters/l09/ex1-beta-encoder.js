/* Exercise 1: 32-Bit Beta Instruction Encoder/Decoder (c9s1v5 - c9s1v7) */
import { el, btn, THEME } from '../../core/dom.js';
import { BETA_OPCODES, encodeBeta, decodeBeta, sext16 } from '../../core/beta.js';
import { toHex, evalExpr, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createBitfieldView } from '../../components/bitfield.js';

const REG_ALIAS_NAMES = {
  27: 'BP',
  28: 'LP',
  29: 'SP',
  30: 'XP',
  31: 'ZERO'
};

const NAME_TO_REG = {
  BP: 27,
  LP: 28,
  SP: 29,
  XP: 30,
  ZERO: 31
};

const ENCODER_PRESETS = [
  { id: 'add', label: 'ADD(R1, R2, R3)', word: encodeBeta({ op: 'ADD', ra: 1, rb: 2, rc: 3 }) },
  { id: 'addc', label: 'ADDC(R1, -3, R3)', word: encodeBeta({ op: 'ADDC', ra: 1, literal: -3, rc: 3 }) },
  { id: 'ld', label: 'LD(R31, 0x1008, R0)', word: encodeBeta({ op: 'LD', ra: 31, literal: 0x1008, rc: 0 }) },
  { id: 'st', label: 'ST(R0, 0x100C, R31)', word: encodeBeta({ op: 'ST', rc: 0, literal: 0x100c, ra: 31 }) },
  { id: 'bne', label: 'BNE(R1, -3, R31)', word: encodeBeta({ op: 'BNE', ra: 1, literal: -3, rc: 31 }) },
  { id: 'jmp', label: 'JMP(R28, R31)', word: encodeBeta({ op: 'JMP', ra: 28, rc: 31 }) }
];

const OPCODE_GROUPS = [
  {
    label: 'Memory & Control (MEM / BR / JMP)',
    ops: ['LD', 'ST', 'LDR', 'BEQ', 'BNE', 'JMP']
  },
  {
    label: 'ALU Register-Register (OP)',
    ops: ['ADD', 'SUB', 'MUL', 'DIV', 'CMPEQ', 'CMPLT', 'CMPLE', 'AND', 'OR', 'XOR', 'XNOR', 'SHL', 'SHR', 'SRA']
  },
  {
    label: 'ALU With 16-bit Constant (OPC)',
    ops: [
      'ADDC',
      'SUBC',
      'MULC',
      'DIVC',
      'CMPEQC',
      'CMPLTC',
      'CMPLEC',
      'ANDC',
      'ORC',
      'XORC',
      'XNORC',
      'SHLC',
      'SHRC',
      'SRAC'
    ]
  }
];

const FORMAT_LABELS = {
  OP: 'OP (Register ALU)',
  OPC: 'OPC (ALU w/ Const)',
  MEM: 'MEM (Load / Store)',
  BR: 'BR (PC-Rel Branch)',
  JMP: 'JMP (Register Jump)',
  ILLOP: 'ILLOP (Illegal Opcode)'
};

const OP_SYMBOLS = {
  ADD: '+',
  ADDC: '+',
  SUB: '-',
  SUBC: '-',
  MUL: '*',
  MULC: '*',
  DIV: '/',
  DIVC: '/',
  CMPEQ: '==',
  CMPEQC: '==',
  CMPLT: '<',
  CMPLTC: '<',
  CMPLE: '<=',
  CMPLEC: '<=',
  AND: '&',
  ANDC: '&',
  OR: '|',
  ORC: '|',
  XOR: '^',
  XORC: '^',
  XNOR: '~^',
  XNORC: '~^',
  SHL: '<<',
  SHLC: '<<',
  SHR: '>>',
  SHRC: '>>',
  SRA: '>>>',
  SRAC: '>>>'
};

const ENCODE_PROBLEMS = [
  { op: 'SUB', ra: 4, rb: 5, rc: 6 },
  { op: 'ADDC', ra: 2, literal: -12, rc: 7 },
  { op: 'LD', ra: 29, literal: 8, rc: 3 },
  { op: 'ST', rc: 4, literal: -4, ra: 29 },
  { op: 'BEQ', ra: 31, literal: -2, rc: 28 },
  { op: 'XORC', ra: 1, literal: -1, rc: 1 },
  { op: 'SHL', ra: 3, rb: 4, rc: 5 },
  { op: 'JMP', ra: 28, rc: 31 }
];

const DECODE_PROBLEMS = [
  { op: 'ADD', ra: 3, rb: 4, rc: 5 },
  { op: 'ADDC', ra: 2, literal: -4, rc: 4 },
  { op: 'SUBC', ra: 6, literal: 16, rc: 1 },
  { op: 'LD', ra: 29, literal: -8, rc: 2 },
  { op: 'ST', rc: 5, literal: 12, ra: 31 },
  { op: 'BNE', ra: 1, literal: -3, rc: 31 },
  { op: 'CMPLTC', ra: 2, literal: 10, rc: 0 },
  { op: 'JMP', ra: 28, rc: 31 }
];

function regLabel(r) {
  return REG_ALIAS_NAMES[r] ? `R${r} (${REG_ALIAS_NAMES[r]})` : `R${r}`;
}

function describeSemantics(dec) {
  if (dec.format === 'ILLOP') return 'Trap to ILLOP vector';
  if (dec.format === 'OP') {
    const sym = OP_SYMBOLS[dec.opName] || dec.opName;
    return `R${dec.rc} <- R${dec.ra} ${sym} R${dec.rb}`;
  }
  if (dec.format === 'OPC') {
    const sym = OP_SYMBOLS[dec.opName] || dec.opName;
    return `R${dec.rc} <- R${dec.ra} ${sym} (${dec.literalSigned})`;
  }
  if (dec.opName === 'LD') return `R${dec.rc} <- Mem[R${dec.ra} + (${dec.literalSigned})]`;
  if (dec.opName === 'ST') return `Mem[R${dec.ra} + (${dec.literalSigned})] <- R${dec.rc}`;
  if (dec.opName === 'LDR') return `R${dec.rc} <- Mem[(PC+4) + 4*(${dec.literalSigned})]`;
  if (dec.opName === 'BEQ') return `R${dec.rc} <- PC+4; branch if R${dec.ra} == 0`;
  if (dec.opName === 'BNE') return `R${dec.rc} <- PC+4; branch if R${dec.ra} != 0`;
  if (dec.opName === 'JMP') return `R${dec.rc} <- PC+4; PC <- R${dec.ra}`;
  return dec.asm;
}

function parseRegToken(tok) {
  const s = String(tok || '').trim().toUpperCase();
  if (s in NAME_TO_REG) return NAME_TO_REG[s];
  const m = s.match(/^R(\d+)$/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 0 && n <= 31) return n;
  }
  return null;
}

function parseAsmAnswer(raw) {
  const m = String(raw || '').trim().match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/);
  if (!m) return null;
  const mnem = m[1].toUpperCase();
  const canonical = mnem === 'SAR' ? 'SRA' : mnem === 'SARC' ? 'SRAC' : mnem;
  if (!(canonical in BETA_OPCODES)) return null;
  const args = m[2].split(',').map((s) => s.trim()).filter(Boolean);
  const opcode = BETA_OPCODES[canonical];

  if (opcode >= 0x20 && opcode <= 0x2e) {
    if (args.length !== 3) return null;
    const ra = parseRegToken(args[0]);
    const rb = parseRegToken(args[1]);
    const rc = parseRegToken(args[2]);
    if (ra === null || rb === null || rc === null) return null;
    return encodeBeta({ op: canonical, ra, rb, rc });
  }
  if (canonical === 'JMP') {
    if (args.length !== 1 && args.length !== 2) return null;
    const ra = parseRegToken(args[0]);
    const rc = args.length === 2 ? parseRegToken(args[1]) : 31;
    if (ra === null || rc === null) return null;
    return encodeBeta({ op: canonical, ra, rc });
  }
  if (canonical === 'ST') {
    if (args.length !== 3) return null;
    const rc = parseRegToken(args[0]);
    const ra = parseRegToken(args[2]);
    if (rc === null || ra === null) return null;
    try {
      const lit = evalExpr(args[1]);
      if (!Number.isInteger(lit) || lit < -32768 || lit > 65535) return null;
      return encodeBeta({ op: canonical, rc, ra, literal: lit });
    } catch (e) {
      return null;
    }
  }
  if (canonical === 'LDR') {
    if (args.length !== 2) return null;
    const rc = parseRegToken(args[1]);
    if (rc === null) return null;
    try {
      const lit = evalExpr(args[0]);
      if (!Number.isInteger(lit) || lit < -32768 || lit > 65535) return null;
      return encodeBeta({ op: canonical, ra: 31, rc, literal: lit });
    } catch (e) {
      return null;
    }
  }
  if (args.length !== 3) return null;
  const ra = parseRegToken(args[0]);
  const rc = parseRegToken(args[2]);
  if (ra === null || rc === null) return null;
  try {
    const lit = evalExpr(args[1]);
    if (!Number.isInteger(lit) || lit < -32768 || lit > 65535) return null;
    return encodeBeta({ op: canonical, ra, rc, literal: lit });
  } catch (e) {
    return null;
  }
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let word32 = ENCODER_PRESETS[0].word;

  const presetBar = createToggleBar(
    ENCODER_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'add',
      onSelect: (id) => {
        const p = ENCODER_PRESETS.find((item) => item.id === id);
        if (!p) return;
        word32 = p.word >>> 0;
        syncControlsFromWord();
        render();
      }
    }
  );

  // Persistent controls mounted once outside dynamic containers
  const opSelect = el('select', { 'aria-label': 'Beta opcode' });
  OPCODE_GROUPS.forEach((grp) => {
    const og = el('optgroup', { label: grp.label });
    grp.ops.forEach((name) => {
      og.append(
        el('option', {
          value: name,
          textContent: `${name} (${toHex(BETA_OPCODES[name], 6)})`
        })
      );
    });
    opSelect.append(og);
  });
  opSelect.append(el('option', { value: 'ILLOP', disabled: 'disabled', textContent: 'ILLOP (unmapped opcode)' }));

  function makeRegSelect(labelText) {
    const sel = el('select', { 'aria-label': labelText });
    for (let r = 0; r < 32; r++) {
      sel.append(el('option', { value: String(r), textContent: regLabel(r) }));
    }
    return sel;
  }

  const rcSelect = makeRegSelect('Destination / Store register RC');
  const raSelect = makeRegSelect('Source register RA');
  const rbSelect = makeRegSelect('Second source register RB');

  const litInput = el('input', {
    type: 'text',
    className: 'input-sm',
    value: '0',
    placeholder: '-32768..32767 or 0x...',
    'aria-label': '16-bit signed literal'
  });

  const hexInput = el('input', {
    type: 'text',
    className: 'input-sm',
    value: toHex(word32, 32),
    placeholder: '0x80611000',
    'aria-label': '32-bit hex instruction word'
  });

  function applyFromControls() {
    const opName = opSelect.value;
    if (opName === 'ILLOP') return;
    const rc = Number(rcSelect.value) & 0x1f;
    const ra = Number(raSelect.value) & 0x1f;
    const rb = Number(rbSelect.value) & 0x1f;

    let lit = 0;
    try {
      const parsed = evalExpr(litInput.value);
      if (Number.isInteger(parsed)) {
        lit = parsed;
      }
    } catch (e) {
      lit = decodeBeta(word32).literalSigned;
    }

    word32 = encodeBeta({ op: opName, rc, ra, rb, literal: lit });
    presetBar.setActive(null);
    updateControlStates(decodeBeta(word32));
    hexInput.value = toHex(word32, 32);
    render();
  }

  opSelect.addEventListener('change', applyFromControls);
  rcSelect.addEventListener('change', applyFromControls);
  raSelect.addEventListener('change', applyFromControls);
  rbSelect.addEventListener('change', applyFromControls);
  litInput.addEventListener('input', () => {
    const dec = decodeBeta(word32);
    if (dec.format === 'OP' || dec.format === 'ILLOP') return;
    try {
      const parsed = evalExpr(litInput.value);
      if (Number.isInteger(parsed) && parsed >= -32768 && parsed <= 65535) {
        word32 = encodeBeta({
          op: dec.opName,
          rc: dec.rc,
          ra: dec.ra,
          literal: parsed
        });
        presetBar.setActive(null);
        hexInput.value = toHex(word32, 32);
        render();
      }
    } catch (e) {
      // Wait for complete valid literal while user is typing
    }
  });

  function loadHexWord() {
    try {
      const val = evalExpr(hexInput.value);
      if (Number.isInteger(val) && val >= 0 && val <= 0xffffffff) {
        word32 = val >>> 0;
        presetBar.setActive(null);
        syncControlsFromWord();
        render();
      }
    } catch (e) {
      // Ignore incomplete hex string
    }
  }

  hexInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadHexWord();
  });

  function updateControlStates(dec) {
    const isOp = dec.format === 'OP';
    const isJmp = dec.format === 'JMP';
    const isIllop = dec.format === 'ILLOP';
    rbSelect.disabled = !isOp;
    litInput.disabled = isOp || isJmp || isIllop;
    rcSelect.disabled = false;
    raSelect.disabled = false;
  }

  function syncControlsFromWord() {
    const dec = decodeBeta(word32);
    opSelect.value = dec.format === 'ILLOP' ? 'ILLOP' : dec.opName;
    rcSelect.value = String(dec.rc);
    raSelect.value = String(dec.ra);
    rbSelect.value = String(dec.rb);
    litInput.value = dec.format === 'MEM' && dec.literalSigned >= 256 ? toHex(dec.imm16, 16) : String(dec.literalSigned);
    hexInput.value = toHex(word32, 32);
    updateControlStates(dec);
  }

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Instruction Fields & Raw Word Loader' }),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Opcode:', opSelect]),
      el('label', { className: 'inline-label' }, ['RC:', rcSelect]),
      el('label', { className: 'inline-label' }, ['RA:', raSelect]),
      el('label', { className: 'inline-label' }, ['RB:', rbSelect]),
      el('label', { className: 'inline-label' }, ['Literal (C):', litInput])
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['32-bit Hex Word:', hexInput]),
      btn('Load Word', loadHexWord, { variant: 'primary' }),
      btn('Clear Bits (0x00000000)', () => {
        word32 = 0;
        presetBar.setActive(null);
        syncControlsFromWord();
        render();
      }, { variant: 'ghost' })
    ])
  ]);

  const bitfieldHost = el('div');
  const bitfieldPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Interactive 32-Bit Instruction Word (click any bit to flip)' }),
    bitfieldHost
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function render() {
    const dec = decodeBeta(word32);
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
        color: dec.format === 'JMP' ? THEME.slate : THEME.purple,
        valueText: dec.format === 'JMP' ? 'unused by JMP' : `sext16 = ${dec.literalSigned}`
      });
    }

    bitfieldHost.innerHTML = '';
    bitfieldHost.append(
      createBitfieldView({
        width: 32,
        value: word32,
        fields,
        interactive: true,
        onToggleBit: (pos) => {
          word32 = (word32 ^ (1 << pos)) >>> 0;
          presetBar.setActive(null);
          syncControlsFromWord();
          render();
        }
      })
    );

    const opHex = toHex(dec.opcode, 6);
    const unused11 = word32 & 0x7ff;
    const lines = [];

    if (dec.format === 'OP') {
      const baseSlice = `\\text{Word} = (\\text{${opHex}} \\ll 26) \\mid (${dec.rc} \\ll 21) \\mid (${dec.ra} \\ll 16) \\mid (${dec.rb} \\ll 11)`;
      lines.push(unused11 !== 0 ? `$${baseSlice} \\mid \\text{${toHex(unused11, 12)}}$` : `$${baseSlice}$`);
      lines.push(
        unused11 === 0
          ? 'Unused bits $[10:0] = \\text{0x000}$ (standard OP encoding).'
          : `Warning: Unused bits $[10:0] = \\text{${toHex(unused11, 12)}}$ should normally be $0$ for OP instructions.`
      );
    } else {
      const immHex = toHex(dec.imm16, 16);
      lines.push(
        `$\\text{Word} = (\\text{${opHex}} \\ll 26) \\mid (${dec.rc} \\ll 21) \\mid (${dec.ra} \\ll 16) \\mid \\text{${immHex}}$`
      );
      if (dec.format === 'JMP') {
        lines.push('Jump format ignores bits $[15:0]$ (conventionally $0$) and sets $\\text{PC} \\leftarrow \\text{Reg}[R_A]$.');
      } else if (dec.format === 'ILLOP') {
        lines.push(`Unmapped 6-bit opcode $\\text{${opHex}}$ triggers an illegal-instruction trap (ILLOP).`);
      } else {
        const signBit = (dec.imm16 >> 15) & 1;
        const sextHex = toHex(dec.literalSigned >>> 0, 32);
        const signNote =
          signBit === 1
            ? `${dec.imm16} - 2^{16} = ${dec.literalSigned}`
            : `${dec.literalSigned}`;
        lines.push(
          `$\\text{sext}_{16}(\\text{${immHex}}) = \\text{${sextHex}} = ${signNote}$ (bit $15 = ${signBit}$ replicated to $[31:16]$).`
        );
      }
    }

    formulaBox.update(lines);

    stats.update([
      { label: 'Format', value: FORMAT_LABELS[dec.format] || dec.format },
      { label: 'Hex Word', value: toHex(word32, 32) },
      { label: 'Disassembly', value: dec.asm },
      { label: 'Datapath Action', value: describeSemantics(dec) }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['encode_bits', 'decode_hex'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const encSpec = pickRandom(ENCODE_PROBLEMS);
    const encTargetWord = encodeBeta(encSpec);
    const encTargetDec = decodeBeta(encTargetWord);

    const decSpec = pickRandom(DECODE_PROBLEMS);
    const decTargetWord = encodeBeta(decSpec);
    const decTargetInfo = decodeBeta(decTargetWord);
    const decTargetHex = toHex(decTargetWord, 32);

    const decInp = el('input', {
      type: 'text',
      className: 'input-md',
      placeholder: 'e.g. ADDC(R2, -4, R4)'
    });

    challenges.setItems([
      {
        key: 'encode_bits',
        prompt: `1) Configure the 32-bit interactive bitfield above (by clicking bits or using the field controls) to encode ${encTargetDec.asm}:`,
        buttonText: 'Check Encoded Word',
        check: () => {
          const cur = decodeBeta(word32);
          if (word32 === encTargetWord) {
            return {
              ok: true,
              msg: `Correct! ${encTargetDec.asm} encodes to ${toHex(encTargetWord, 32)}.`
            };
          }
          if (
            cur.opcode === encTargetDec.opcode &&
            cur.rc === encTargetDec.rc &&
            cur.ra === encTargetDec.ra &&
            cur.rb === encTargetDec.rb &&
            cur.format === 'OP'
          ) {
            return {
              ok: false,
              msg: `Fields match ${encTargetDec.asm}, but unused bits [10:0] are non-zero (${toHex(word32 & 0x7ff, 12)}). Clear them to 0.`
            };
          }
          return {
            ok: false,
            msg: `Current word is ${toHex(word32, 32)} (${cur.asm}); target is ${encTargetDec.asm}.`
          };
        }
      },
      {
        key: 'decode_hex',
        prompt: `2) Disassemble the 32-bit Beta word ${decTargetHex} into functional Beta assembly (e.g. OP(Ra, Rb, Rc) or OPC(Ra, literal, Rc); remember ST(Rc, const, Ra)):`,
        controls: [decInp],
        buttonText: 'Check Disassembly',
        check: () => {
          const parsedWord = parseAsmAnswer(decInp.value);
          if (parsedWord === null) {
            return {
              ok: false,
              msg: 'Enter functional syntax such as ADD(R1, R2, R3), ADDC(R1, -3, R3), or ST(R0, 12, R31).'
            };
          }
          if (parsedWord === decTargetWord) {
            return {
              ok: true,
              msg: `Correct! ${decTargetHex} disassembles to ${decTargetInfo.asm}.`
            };
          }
          const gotDec = decodeBeta(parsedWord);
          return {
            ok: false,
            msg: `${gotDec.asm} encodes to ${toHex(parsedWord, 32)}, not ${decTargetHex}. Check OPCODE[31:26], RC[25:21], RA[20:16], and [15:0].`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, bitfieldPanel, formulaBox.el, stats.el, challenges.el);
  syncControlsFromWord();
  render();
  pickChallenges();
}
