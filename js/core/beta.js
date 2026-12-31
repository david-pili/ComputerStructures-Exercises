/* Pure L09-L10b Beta ISA encoder/decoder, two-pass UASM assembler, and Turing machine stepper */

export const BETA_OPCODES = Object.freeze({
  LD: 0x18,
  ST: 0x19,
  JMP: 0x1b,
  BEQ: 0x1c,
  BNE: 0x1d,
  LDR: 0x1f,

  ADD: 0x20,
  SUB: 0x21,
  MUL: 0x22,
  DIV: 0x23,
  CMPEQ: 0x24,
  CMPLT: 0x25,
  CMPLE: 0x26,
  AND: 0x28,
  OR: 0x29,
  XOR: 0x2a,
  XNOR: 0x2b,
  SHL: 0x2c,
  SHR: 0x2d,
  SRA: 0x2e,

  ADDC: 0x30,
  SUBC: 0x31,
  MULC: 0x32,
  DIVC: 0x33,
  CMPEQC: 0x34,
  CMPLTC: 0x35,
  CMPLEC: 0x36,
  ANDC: 0x38,
  ORC: 0x39,
  XORC: 0x3a,
  XNORC: 0x3b,
  SHLC: 0x3c,
  SHRC: 0x3d,
  SRAC: 0x3e
});

const OPCODE_ALIASES = Object.freeze({
  SAR: 0x2e,
  SARC: 0x3e
});

const OPCODE_TO_NAME = Object.freeze(
  Object.fromEntries(Object.entries(BETA_OPCODES).map(([name, code]) => [code, name]))
);

const REG_ALIASES = Object.freeze({
  BP: 27,
  LP: 28,
  SP: 29,
  XP: 30,
  ZERO: 31
});

function formatHex(val, digits = 8) {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

function classifyFormat(opcode) {
  if (!(opcode in OPCODE_TO_NAME)) return 'ILLOP';
  if (opcode >= 0x20 && opcode <= 0x2e) return 'OP';
  if (opcode >= 0x30 && opcode <= 0x3e) return 'OPC';
  if (opcode === BETA_OPCODES.BEQ || opcode === BETA_OPCODES.BNE) return 'BR';
  if (opcode === BETA_OPCODES.JMP) return 'JMP';
  if (
    opcode === BETA_OPCODES.LD ||
    opcode === BETA_OPCODES.ST ||
    opcode === BETA_OPCODES.LDR
  ) {
    return 'MEM';
  }
  return 'ILLOP';
}

function resolveOpcodeNumber(op) {
  if (typeof op === 'number') {
    if (!Number.isInteger(op) || op < 0 || op > 0x3f) {
      throw new Error(`Invalid Beta opcode number: ${op}`);
    }
    return op;
  }
  const key = String(op || '').trim().toUpperCase();
  if (key in BETA_OPCODES) return BETA_OPCODES[key];
  if (key in OPCODE_ALIASES) return OPCODE_ALIASES[key];
  throw new Error(`Unknown Beta opcode "${op}"`);
}

/* ==========================================================================
 * L09: 32-bit Beta ISA Encode / Decode & Branch Target
 * ========================================================================== */

export function sext16(v) {
  const u = v & 0xffff;
  return u & 0x8000 ? u - 0x10000 : u;
}

export function encodeBeta({ op, rc = 0, ra = 0, rb = 0, literal = 0 }) {
  const opcode = resolveOpcodeNumber(op);
  const fmt = classifyFormat(opcode);
  const rc5 = (rc | 0) & 0x1f;
  const ra5 = (ra | 0) & 0x1f;

  if (fmt === 'OP') {
    const rb5 = (rb | 0) & 0x1f;
    return (((opcode & 0x3f) << 26) | (rc5 << 21) | (ra5 << 16) | (rb5 << 11)) >>> 0;
  }

  const imm16 = (literal | 0) & 0xffff;
  return (((opcode & 0x3f) << 26) | (rc5 << 21) | (ra5 << 16) | imm16) >>> 0;
}

export function decodeBeta(word32) {
  const word = word32 >>> 0;
  const opcode = (word >>> 26) & 0x3f;
  const rc = (word >>> 21) & 0x1f;
  const ra = (word >>> 16) & 0x1f;
  const rb = (word >>> 11) & 0x1f;
  const imm16 = word & 0xffff;
  const literalSigned = sext16(imm16);
  const format = classifyFormat(opcode);
  const opName = OPCODE_TO_NAME[opcode] || 'ILLOP';

  let asm;
  if (format === 'OP') {
    asm = `${opName}(R${ra}, R${rb}, R${rc})`;
  } else if (format === 'OPC') {
    asm = `${opName}(R${ra}, ${literalSigned}, R${rc})`;
  } else if (opcode === BETA_OPCODES.LD) {
    asm = `LD(R${ra}, ${literalSigned}, R${rc})`;
  } else if (opcode === BETA_OPCODES.ST) {
    asm = `ST(R${rc}, ${literalSigned}, R${ra})`;
  } else if (opcode === BETA_OPCODES.LDR) {
    asm = `LDR(${literalSigned}, R${rc})`;
  } else if (format === 'BR') {
    asm = `${opName}(R${ra}, ${literalSigned}, R${rc})`;
  } else if (format === 'JMP') {
    asm = `JMP(R${ra}, R${rc})`;
  } else {
    asm = `ILLOP(${formatHex(opcode, 2)})`;
  }

  return {
    word,
    opcode,
    opName,
    format,
    rc,
    ra,
    rb,
    imm16,
    literalSigned,
    asm
  };
}

export function computeBranchTarget(pc, imm16) {
  const pcU = pc >>> 0;
  const pcPlus4 = (pcU + 4) >>> 0;
  const signedLiteral = sext16(imm16);
  const offsetBytes = 4 * signedLiteral;
  const target = (pcPlus4 + offsetBytes) >>> 0;
  return {
    pcPlus4,
    offsetBytes,
    target,
    signedLiteral,
    aligned: (pcU & 3) === 0
  };
}

/* ==========================================================================
 * L10a: Two-Pass UASM-Style Beta Assembler
 * ========================================================================== */

function stripComment(raw) {
  let s = String(raw || '');
  if (/^\s*\|/.test(s)) return '';
  const sl = s.indexOf('//');
  const sc = s.indexOf(';');
  let cut = s.length;
  if (sl !== -1) cut = Math.min(cut, sl);
  if (sc !== -1) cut = Math.min(cut, sc);
  return s.slice(0, cut).trim();
}

export function stripBetaComment(line) {
  return stripComment(line);
}

export function extractAsmSymbols(lines) {
  const list = Array.isArray(lines)
    ? lines.map((l) => String(l))
    : String(lines || '').split(/\r?\n/);

  return list.map((raw, idx) => {
    let body = stripComment(raw);
    const labels = [];
    while (true) {
      const m = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
      if (!m) break;
      labels.push(m[1]);
      body = m[2].trim();
    }
    const defMatch = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
    const symdef = defMatch ? defMatch[1] : null;
    const referencedIds = body
      ? Array.from(new Set(body.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []))
      : [];
    return {
      lineNo: idx + 1,
      raw,
      labels,
      symdef,
      body,
      referencedIds
    };
  });
}

function lookupAsmSymbol(name, symbols, currentPc) {
  if (name === '.') return currentPc >>> 0;
  if (Object.prototype.hasOwnProperty.call(symbols, name)) {
    return symbols[name];
  }
  const upper = name.toUpperCase();
  if (/^R(\d+)$/.test(upper)) {
    const n = Number(upper.slice(1));
    if (n >= 0 && n <= 31) return n;
  }
  if (upper in REG_ALIASES) return REG_ALIASES[upper];
  throw new Error(`Undefined symbol "${name}"`);
}

function evalAsmExpr(exprStr, symbols, currentPc) {
  const src = String(exprStr || '').trim();
  if (!src) throw new Error('Empty expression');

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '<<' || two === '>>') {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/%&|^~()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (two.toLowerCase() === '0x') {
      const m = src.slice(i).match(/^0[xX][0-9a-fA-F]+/);
      if (!m) throw new Error(`Invalid hex literal near "${src.slice(i)}"`);
      tokens.push({ type: 'num', val: parseInt(m[0], 16) });
      i += m[0].length;
      continue;
    }
    if (two.toLowerCase() === '0b') {
      const m = src.slice(i).match(/^0[bB][01]+/);
      if (!m) throw new Error(`Invalid binary literal near "${src.slice(i)}"`);
      tokens.push({ type: 'num', val: parseInt(m[0].slice(2), 2) });
      i += m[0].length;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const m = src.slice(i).match(/^\d+/);
      tokens.push({ type: 'num', val: parseInt(m[0], 10) });
      i += m[0].length;
      continue;
    }
    if (ch === '.') {
      tokens.push({ type: 'id', val: '.' });
      i++;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      tokens.push({ type: 'id', val: m[0] });
      i += m[0].length;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression "${src}"`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseBitOr() {
    let left = parseBitXor();
    while (peek() && peek().type === 'op' && peek().val === '|') {
      consume();
      left = (left | parseBitXor()) | 0;
    }
    return left;
  }

  function parseBitXor() {
    let left = parseBitAnd();
    while (peek() && peek().type === 'op' && peek().val === '^') {
      consume();
      left = (left ^ parseBitAnd()) | 0;
    }
    return left;
  }

  function parseBitAnd() {
    let left = parseShift();
    while (peek() && peek().type === 'op' && peek().val === '&') {
      consume();
      left = (left & parseShift()) | 0;
    }
    return left;
  }

  function parseShift() {
    let left = parseAddSub();
    while (peek() && peek().type === 'op' && (peek().val === '<<' || peek().val === '>>')) {
      const op = consume().val;
      const right = parseAddSub();
      left = op === '<<' ? left << right : left >> right;
    }
    return left;
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = consume().val;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/' || peek().val === '%')) {
      const op = consume().val;
      const right = parseUnary();
      if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero');
      if (op === '*') left *= right;
      else if (op === '/') left = Math.trunc(left / right);
      else left %= right;
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && peek().val === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() && peek().type === 'op' && peek().val === '+') {
      consume();
      return parseUnary();
    }
    if (peek() && peek().type === 'op' && peek().val === '~') {
      consume();
      return ~parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') {
      consume();
      return tok.val;
    }
    if (tok.type === 'id') {
      consume();
      return lookupAsmSymbol(tok.val, symbols, currentPc);
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume();
      const val = parseBitOr();
      if (!peek() || peek().val !== ')') throw new Error('Missing closing ")"');
      consume();
      return val;
    }
    throw new Error(`Unexpected token "${tok.val}"`);
  }

  const out = parseBitOr();
  if (pos < tokens.length) throw new Error(`Unexpected trailing token "${tokens[pos].val}"`);
  return out;
}

function splitArgs(argStr) {
  const s = String(argStr || '').trim();
  if (!s) return [];
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      args.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(s.slice(start).trim());
  return args;
}

function parseStatement(stmt) {
  const s = stmt.trim();
  if (!s) return { kind: 'empty' };

  const pcMatch = s.match(/^\.\s*=\s*(.+)$/);
  if (pcMatch) return { kind: 'setpc', expr: pcMatch[1].trim() };

  const alignMatch = s.match(/^\.align(?:\s+(.+))?$/i);
  if (alignMatch) return { kind: 'align', expr: (alignMatch[1] || '4').trim() };

  const defMatch = s.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
  if (defMatch) return { kind: 'symdef', name: defMatch[1], expr: defMatch[2].trim() };

  const parenMatch = s.match(/^([.A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/);
  if (parenMatch) {
    const mnem = parenMatch[1].toUpperCase();
    const args = splitArgs(parenMatch[2]);
    if (mnem === 'WORD' || mnem === '.WORD') return { kind: 'word', args };
    if (mnem === 'LONG' || mnem === '.LONG') return { kind: 'long', args };
    return { kind: 'insn', mnem, args };
  }

  const spaceMatch = s.match(/^([.A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/);
  if (spaceMatch) {
    const mnem = spaceMatch[1].toUpperCase();
    const args = spaceMatch[2] ? splitArgs(spaceMatch[2]) : [];
    if (mnem === 'WORD' || mnem === '.WORD') return { kind: 'word', args };
    if (mnem === 'LONG' || mnem === '.LONG') return { kind: 'long', args };
    return { kind: 'insn', mnem, args };
  }

  return { kind: 'unknown', raw: s };
}

function evalRegArg(arg, symbols, pc) {
  const v = evalAsmExpr(arg, symbols, pc);
  if (!Number.isInteger(v) || v < 0 || v > 31) {
    throw new Error(`Register "${arg}" evaluated to ${v}, expected 0..31`);
  }
  return v;
}

function computeOffset(targetAddr, pc) {
  const pcPlus4 = (pc + 4) >>> 0;
  const diff = (targetAddr | 0) - (pcPlus4 | 0);
  if (diff % 4 !== 0) {
    throw new Error(`Unaligned branch target ${formatHex(targetAddr)} from PC+4=${formatHex(pcPlus4)}`);
  }
  const offset = diff / 4;
  if (offset < -32768 || offset > 32767) {
    throw new Error(
      `Branch offset ${offset} (${formatHex(targetAddr)}) out of 16-bit signed range [-32768, 32767]`
    );
  }
  return offset;
}

function checkImm16Range(val, label = 'literal') {
  if (!Number.isInteger(val) || val < -32768 || val > 65535) {
    throw new Error(`16-bit ${label} ${val} out of range [-32768, 65535]`);
  }
}

function assembleInsn(mnem, args, symbols, pc) {
  const canonical = mnem in OPCODE_ALIASES ? (mnem === 'SAR' ? 'SRA' : 'SRAC') : mnem;

  // Pseudo-instructions
  if (canonical === 'NOP') {
    if (args.length !== 0) throw new Error('NOP takes 0 arguments');
    const word = encodeBeta({ op: 'ADD', ra: 31, rb: 31, rc: 31 });
    return { word, asm: 'ADD(R31, R31, R31)', formula: 'NOP -> ADD(R31, R31, R31)' };
  }
  if (canonical === 'HALT') {
    if (args.length !== 0) throw new Error('HALT takes 0 arguments');
    return { word: 0, asm: 'HALT() [SVC(0)]', formula: 'HALT -> SVC(0) = 0x00000000' };
  }
  if (canonical === 'SVC') {
    if (args.length !== 1) throw new Error('SVC expects 1 argument: SVC(code)');
    const code = evalAsmExpr(args[0], symbols, pc);
    checkImm16Range(code, 'SVC code');
    const word = (code & 0xffff) >>> 0;
    return { word, asm: `SVC(${code})`, formula: `SVC(${code}) = ${formatHex(word)}` };
  }
  if (canonical === 'MOVE') {
    if (args.length !== 2) throw new Error('MOVE expects 2 arguments: MOVE(ra, rc)');
    const ra = evalRegArg(args[0], symbols, pc);
    const rc = evalRegArg(args[1], symbols, pc);
    const word = encodeBeta({ op: 'ADD', ra, rb: 31, rc });
    return { word, asm: `ADD(R${ra}, R31, R${rc})`, formula: `MOVE(R${ra}, R${rc}) -> ADD(R${ra}, R31, R${rc})` };
  }
  if (canonical === 'CMOVE') {
    if (args.length !== 2) throw new Error('CMOVE expects 2 arguments: CMOVE(c, rc)');
    const lit = evalAsmExpr(args[0], symbols, pc);
    checkImm16Range(lit);
    const rc = evalRegArg(args[1], symbols, pc);
    const word = encodeBeta({ op: 'ADDC', ra: 31, literal: lit, rc });
    return {
      word,
      asm: `ADDC(R31, ${sext16(lit)}, R${rc})`,
      formula: `CMOVE(${lit}, R${rc}) -> ADDC(R31, ${lit}, R${rc})`
    };
  }
  if (canonical === 'COM') {
    if (args.length !== 2) throw new Error('COM expects 2 arguments: COM(ra, rc)');
    const ra = evalRegArg(args[0], symbols, pc);
    const rc = evalRegArg(args[1], symbols, pc);
    const word = encodeBeta({ op: 'XORC', ra, literal: -1, rc });
    return { word, asm: `XORC(R${ra}, -1, R${rc})`, formula: `COM(R${ra}, R${rc}) -> XORC(R${ra}, -1, R${rc})` };
  }
  if (canonical === 'NEG') {
    if (args.length !== 2) throw new Error('NEG expects 2 arguments: NEG(rb, rc)');
    const rb = evalRegArg(args[0], symbols, pc);
    const rc = evalRegArg(args[1], symbols, pc);
    const word = encodeBeta({ op: 'SUB', ra: 31, rb, rc });
    return { word, asm: `SUB(R31, R${rb}, R${rc})`, formula: `NEG(R${rb}, R${rc}) -> SUB(R31, R${rb}, R${rc})` };
  }
  if (canonical === 'RTN') {
    if (args.length !== 0) throw new Error('RTN takes 0 arguments');
    const word = encodeBeta({ op: 'JMP', ra: 28, rc: 31 });
    return { word, asm: 'JMP(R28, R31)', formula: 'RTN -> JMP(LP, R31)' };
  }
  if (canonical === 'BR' || canonical === 'CALL') {
    if (canonical === 'CALL' && args.length !== 1) {
      throw new Error('CALL expects 1 argument: CALL(label)');
    }
    if (canonical === 'BR' && args.length !== 1 && args.length !== 2) {
      throw new Error('BR expects 1 or 2 arguments: BR(label[, rc])');
    }
    const targetAddr = evalAsmExpr(args[0], symbols, pc);
    const rc = canonical === 'CALL' ? 28 : args.length === 2 ? evalRegArg(args[1], symbols, pc) : 31;
    const offset = computeOffset(targetAddr, pc);
    const word = encodeBeta({ op: 'BEQ', ra: 31, literal: offset, rc });
    return {
      word,
      asm: `BEQ(R31, ${offset}, R${rc})`,
      formula: `offset = (${formatHex(targetAddr)} - (${formatHex(pc)} + 4)) / 4 = ${offset}`
    };
  }
  if (canonical === 'BF' || canonical === 'BT') {
    if (args.length !== 2 && args.length !== 3) {
      throw new Error(`${canonical} expects 2 or 3 arguments: ${canonical}(ra, label[, rc])`);
    }
    const ra = evalRegArg(args[0], symbols, pc);
    const targetAddr = evalAsmExpr(args[1], symbols, pc);
    const rc = args.length === 3 ? evalRegArg(args[2], symbols, pc) : 31;
    const offset = computeOffset(targetAddr, pc);
    const realOp = canonical === 'BF' ? 'BEQ' : 'BNE';
    const word = encodeBeta({ op: realOp, ra, literal: offset, rc });
    return {
      word,
      asm: `${realOp}(R${ra}, ${offset}, R${rc})`,
      formula: `offset = (${formatHex(targetAddr)} - (${formatHex(pc)} + 4)) / 4 = ${offset}`
    };
  }

  if (!(canonical in BETA_OPCODES)) {
    throw new Error(`Unknown instruction "${mnem}"`);
  }
  const opcode = BETA_OPCODES[canonical];
  const fmt = classifyFormat(opcode);

  if (fmt === 'OP') {
    if (args.length !== 3) throw new Error(`${canonical} expects 3 arguments: ${canonical}(ra, rb, rc)`);
    const ra = evalRegArg(args[0], symbols, pc);
    const rb = evalRegArg(args[1], symbols, pc);
    const rc = evalRegArg(args[2], symbols, pc);
    const word = encodeBeta({ op: opcode, ra, rb, rc });
    return {
      word,
      asm: `${canonical}(R${ra}, R${rb}, R${rc})`,
      formula: `(${formatHex(opcode, 2)} << 26) | (${rc} << 21) | (${ra} << 16) | (${rb} << 11)`
    };
  }

  if (fmt === 'OPC') {
    if (args.length !== 3) throw new Error(`${canonical} expects 3 arguments: ${canonical}(ra, const, rc)`);
    const ra = evalRegArg(args[0], symbols, pc);
    const lit = evalAsmExpr(args[1], symbols, pc);
    checkImm16Range(lit);
    const rc = evalRegArg(args[2], symbols, pc);
    const word = encodeBeta({ op: opcode, ra, literal: lit, rc });
    return {
      word,
      asm: `${canonical}(R${ra}, ${sext16(lit)}, R${rc})`,
      formula: `(${formatHex(opcode, 2)} << 26) | (${rc} << 21) | (${ra} << 16) | ${formatHex(lit & 0xffff, 4)}`
    };
  }

  if (canonical === 'LD') {
    if (args.length !== 2 && args.length !== 3) {
      throw new Error('LD expects 2 or 3 arguments: LD(ra, const, rc) or LD(const, rc)');
    }
    const ra = args.length === 3 ? evalRegArg(args[0], symbols, pc) : 31;
    const lit = evalAsmExpr(args.length === 3 ? args[1] : args[0], symbols, pc);
    checkImm16Range(lit);
    const rc = evalRegArg(args.length === 3 ? args[2] : args[1], symbols, pc);
    const word = encodeBeta({ op: opcode, ra, literal: lit, rc });
    return {
      word,
      asm: `LD(R${ra}, ${sext16(lit)}, R${rc})`,
      formula: `(${formatHex(opcode, 2)} << 26) | (${rc} << 21) | (${ra} << 16) | ${formatHex(lit & 0xffff, 4)}`
    };
  }

  if (canonical === 'ST') {
    if (args.length !== 2 && args.length !== 3) {
      throw new Error('ST expects 2 or 3 arguments: ST(rc, const, ra) or ST(rc, const)');
    }
    const rc = evalRegArg(args[0], symbols, pc);
    const lit = evalAsmExpr(args[1], symbols, pc);
    checkImm16Range(lit);
    const ra = args.length === 3 ? evalRegArg(args[2], symbols, pc) : 31;
    const word = encodeBeta({ op: opcode, ra, literal: lit, rc });
    return {
      word,
      asm: `ST(R${rc}, ${sext16(lit)}, R${ra})`,
      formula: `(${formatHex(opcode, 2)} << 26) | (${rc} << 21) | (${ra} << 16) | ${formatHex(lit & 0xffff, 4)}`
    };
  }

  if (canonical === 'LDR') {
    if (args.length !== 2 && args.length !== 3) {
      throw new Error('LDR expects 2 or 3 arguments: LDR(label, rc) or LDR(ra, label, rc)');
    }
    const ra = args.length === 3 ? evalRegArg(args[0], symbols, pc) : 31;
    const targetAddr = evalAsmExpr(args.length === 3 ? args[1] : args[0], symbols, pc);
    const rc = evalRegArg(args.length === 3 ? args[2] : args[1], symbols, pc);
    const offset = computeOffset(targetAddr, pc);
    const word = encodeBeta({ op: opcode, ra, literal: offset, rc });
    return {
      word,
      asm: `LDR(${offset}, R${rc})`,
      formula: `offset = (${formatHex(targetAddr)} - (${formatHex(pc)} + 4)) / 4 = ${offset}`
    };
  }

  if (fmt === 'BR') {
    if (args.length !== 2 && args.length !== 3) {
      throw new Error(`${canonical} expects 2 or 3 arguments: ${canonical}(ra, label[, rc])`);
    }
    const ra = evalRegArg(args[0], symbols, pc);
    const targetAddr = evalAsmExpr(args[1], symbols, pc);
    const rc = args.length === 3 ? evalRegArg(args[2], symbols, pc) : 31;
    const offset = computeOffset(targetAddr, pc);
    const word = encodeBeta({ op: opcode, ra, literal: offset, rc });
    return {
      word,
      asm: `${canonical}(R${ra}, ${offset}, R${rc})`,
      formula: `offset = (${formatHex(targetAddr)} - (${formatHex(pc)} + 4)) / 4 = ${offset}`
    };
  }

  if (canonical === 'JMP') {
    if (args.length !== 1 && args.length !== 2) {
      throw new Error('JMP expects 1 or 2 arguments: JMP(ra[, rc])');
    }
    const ra = evalRegArg(args[0], symbols, pc);
    const rc = args.length === 2 ? evalRegArg(args[1], symbols, pc) : 31;
    const word = encodeBeta({ op: opcode, ra, rc });
    return {
      word,
      asm: `JMP(R${ra}, R${rc})`,
      formula: `(${formatHex(opcode, 2)} << 26) | (${rc} << 21) | (${ra} << 16)`
    };
  }

  throw new Error(`Unsupported instruction "${mnem}"`);
}

export function assembleBetaTwoPass(sourceLines) {
  const lines = Array.isArray(sourceLines)
    ? sourceLines.map((l) => String(l))
    : String(sourceLines || '').split(/\r?\n/);

  const symbols = {};
  const pass1 = [];
  const pass1Errors = [];
  const parsedRows = [];
  let pc = 0;

  // Pass 1: assign label addresses, handle directives, compute PCs
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    let body = stripComment(raw);
    const labelsOnLine = [];
    const lineErrs = [];

    while (true) {
      const m = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
      if (!m) break;
      const lbl = m[1];
      labelsOnLine.push(lbl);
      if (Object.prototype.hasOwnProperty.call(symbols, lbl)) {
        const msg = `Line ${lineNo}: Duplicate label "${lbl}"`;
        lineErrs.push(msg);
        pass1Errors.push(msg);
      } else {
        symbols[lbl] = pc >>> 0;
      }
      body = m[2].trim();
    }

    const parsed = parseStatement(body);
    let linePc = pc >>> 0;
    let size = 0;
    const actions = [];

    if (labelsOnLine.length > 0) {
      actions.push(labelsOnLine.map((l) => `label ${l} = ${formatHex(linePc)}`).join(', '));
    }

    if (parsed.kind === 'empty') {
      if (actions.length === 0) actions.push('blank / comment');
    } else if (parsed.kind === 'setpc') {
      try {
        const nextPc = evalAsmExpr(parsed.expr, symbols, pc) >>> 0;
        pc = nextPc;
        linePc = nextPc;
        actions.push(`set PC = ${formatHex(nextPc)}`);
      } catch (e) {
        const msg = `Line ${lineNo}: ${e.message}`;
        lineErrs.push(msg);
        pass1Errors.push(msg);
        actions.push(`error: ${e.message}`);
      }
    } else if (parsed.kind === 'align') {
      try {
        const alignN = evalAsmExpr(parsed.expr, symbols, pc);
        if (alignN > 0 && pc % alignN !== 0) {
          pc = (pc + (alignN - (pc % alignN))) >>> 0;
        }
        linePc = pc >>> 0;
        actions.push(`align(${alignN}) -> PC = ${formatHex(pc)}`);
      } catch (e) {
        const msg = `Line ${lineNo}: ${e.message}`;
        lineErrs.push(msg);
        pass1Errors.push(msg);
      }
    } else if (parsed.kind === 'symdef') {
      if (Object.prototype.hasOwnProperty.call(symbols, parsed.name)) {
        const msg = `Line ${lineNo}: Duplicate symbol "${parsed.name}"`;
        lineErrs.push(msg);
        pass1Errors.push(msg);
        actions.push(`error: duplicate "${parsed.name}"`);
      } else {
        try {
          const val = evalAsmExpr(parsed.expr, symbols, pc);
          symbols[parsed.name] = val;
          actions.push(`define ${parsed.name} = ${val}`);
        } catch (e) {
          const msg = `Line ${lineNo}: ${e.message}`;
          lineErrs.push(msg);
          pass1Errors.push(msg);
          actions.push(`error: ${e.message}`);
        }
      }
    } else if (parsed.kind === 'word') {
      size = 2;
      actions.push(`reserve 2B (WORD)`);
      pc = (pc + 2) >>> 0;
    } else if (parsed.kind === 'long') {
      size = 4;
      actions.push(`reserve 4B (LONG)`);
      pc = (pc + 4) >>> 0;
    } else if (parsed.kind === 'insn') {
      if (pc % 4 !== 0) {
        pc = ((pc + 3) & ~3) >>> 0;
        linePc = pc >>> 0;
      }
      size = 4;
      actions.push(`reserve 4B (${parsed.mnem})`);
      pc = (pc + 4) >>> 0;
    } else {
      const msg = `Line ${lineNo}: Unrecognized syntax "${body}"`;
      lineErrs.push(msg);
      pass1Errors.push(msg);
      actions.push(`error: unrecognized syntax`);
    }

    const p1Entry = {
      lineNo,
      raw,
      pc: linePc,
      size,
      action: actions.join('; ')
    };
    if (labelsOnLine.length > 0) p1Entry.label = labelsOnLine[0];
    pass1.push(p1Entry);
    parsedRows.push({ lineNo, raw, pc: linePc, parsed, pass1Error: lineErrs[0] || null });
  });

  // Pass 2: encode instructions and resolve forward/backward references
  const pass2 = [];
  const errors = [...pass1Errors];

  parsedRows.forEach((row) => {
    const { lineNo, raw, pc: rowPc, parsed, pass1Error } = row;
    if (pass1Error) {
      pass2.push({
        lineNo,
        pc: rowPc,
        raw,
        word: null,
        hex: null,
        asm: '',
        formula: '',
        error: pass1Error
      });
      return;
    }

    if (
      parsed.kind === 'empty' ||
      parsed.kind === 'setpc' ||
      parsed.kind === 'align' ||
      parsed.kind === 'symdef'
    ) {
      pass2.push({
        lineNo,
        pc: rowPc,
        raw,
        word: null,
        hex: null,
        asm: '',
        formula: ''
      });
      return;
    }

    try {
      if (parsed.kind === 'word') {
        if (parsed.args.length !== 1) throw new Error('WORD expects 1 argument: WORD(val)');
        const val = evalAsmExpr(parsed.args[0], symbols, rowPc);
        const word = val & 0xffff;
        const hex = formatHex(word, 4);
        pass2.push({
          lineNo,
          pc: rowPc,
          raw,
          word,
          hex,
          asm: `WORD(${val})`,
          formula: `WORD(${parsed.args[0]}) = ${hex}`
        });
        return;
      }

      if (parsed.kind === 'long') {
        if (parsed.args.length !== 1) throw new Error('LONG expects 1 argument: LONG(val)');
        const val = evalAsmExpr(parsed.args[0], symbols, rowPc);
        const word = val >>> 0;
        const hex = formatHex(word, 8);
        pass2.push({
          lineNo,
          pc: rowPc,
          raw,
          word,
          hex,
          asm: `LONG(${formatHex(word, 8)})`,
          formula: `LONG(${parsed.args[0]}) = ${hex}`
        });
        return;
      }

      if (parsed.kind === 'insn') {
        const res = assembleInsn(parsed.mnem, parsed.args, symbols, rowPc);
        pass2.push({
          lineNo,
          pc: rowPc,
          raw,
          word: res.word >>> 0,
          hex: formatHex(res.word, 8),
          asm: res.asm,
          formula: res.formula
        });
        return;
      }
    } catch (e) {
      const msg = `Line ${lineNo}: ${e.message}`;
      errors.push(msg);
      pass2.push({
        lineNo,
        pc: rowPc,
        raw,
        word: null,
        hex: null,
        asm: '',
        formula: '',
        error: msg
      });
    }
  });

  return {
    pass1,
    symbols,
    pass1Errors,
    pass2,
    errors
  };
}

/* ==========================================================================
 * L10b: Turing Machine Stepper
 * ========================================================================== */

function cloneTape(tape) {
  if (Array.isArray(tape)) return [...tape];
  if (tape instanceof Map) return new Map(tape);
  return { ...(tape || {}) };
}

function isHaltState(state, haltStates) {
  const s = String(state || '');
  if (/^(halt|accept|reject)$/i.test(s)) return true;
  if (Array.isArray(haltStates) && haltStates.includes(state)) return true;
  return false;
}

export function stepTuringMachine(tmState, transitions) {
  const curState = tmState?.state ?? 'START';
  const head = Number(tmState?.head ?? 0);
  const blank = tmState?.blank !== undefined ? String(tmState.blank) : '_';
  const haltStates = tmState?.haltStates;
  const srcTape = tmState?.tape ?? {};
  const isArrayTape = Array.isArray(srcTape);
  let offset = Number(tmState?.offset ?? 0);

  let readSym = blank;
  if (isArrayTape) {
    const idx = head - offset;
    if (idx >= 0 && idx < srcTape.length && srcTape[idx] !== undefined && srcTape[idx] !== null) {
      readSym = String(srcTape[idx]);
    }
  } else if (srcTape instanceof Map) {
    if (srcTape.has(head) && srcTape.get(head) !== undefined && srcTape.get(head) !== null) {
      readSym = String(srcTape.get(head));
    }
  } else if (
    Object.prototype.hasOwnProperty.call(srcTape, head) &&
    srcTape[head] !== undefined &&
    srcTape[head] !== null
  ) {
    readSym = String(srcTape[head]);
  }

  if (tmState?.halted || isHaltState(curState, haltStates)) {
    const out = {
      state: curState,
      head,
      tape: cloneTape(srcTape),
      readSym,
      rule: null,
      halted: true,
      error: null
    };
    if (isArrayTape) out.offset = offset;
    return out;
  }

  const stateTable = transitions && transitions[curState];
  const rule = stateTable ? (stateTable[readSym] ?? stateTable['*'] ?? null) : null;

  if (!rule) {
    const out = {
      state: curState,
      head,
      tape: cloneTape(srcTape),
      readSym,
      rule: null,
      halted: true,
      error: `No transition defined for state "${curState}" on symbol "${readSym}"`
    };
    if (isArrayTape) out.offset = offset;
    return out;
  }

  const writeSym = rule.write !== undefined ? String(rule.write) : readSym;
  const move = String(rule.move || 'N').toUpperCase();
  if (move !== 'L' && move !== 'R' && move !== 'N') {
    const out = {
      state: curState,
      head,
      tape: cloneTape(srcTape),
      readSym,
      rule,
      halted: true,
      error: `Invalid head move "${rule.move}" (expected 'L', 'R', or 'N')`
    };
    if (isArrayTape) out.offset = offset;
    return out;
  }

  const nextTape = cloneTape(srcTape);
  if (isArrayTape) {
    let idx = head - offset;
    if (idx < 0) {
      const pad = new Array(-idx).fill(blank);
      nextTape.unshift(...pad);
      offset = head;
      idx = 0;
    } else if (idx >= nextTape.length) {
      while (nextTape.length <= idx) nextTape.push(blank);
    }
    nextTape[idx] = writeSym;
  } else if (nextTape instanceof Map) {
    nextTape.set(head, writeSym);
  } else {
    nextTape[head] = writeSym;
  }

  const nextHead = move === 'L' ? head - 1 : move === 'R' ? head + 1 : head;
  const nextState = rule.next ?? rule.nextState ?? curState;
  const halted = Boolean(rule.halt) || isHaltState(nextState, haltStates);

  const out = {
    state: nextState,
    head: nextHead,
    tape: nextTape,
    readSym,
    rule: { write: writeSym, move, next: nextState },
    halted,
    error: null
  };
  if (isArrayTape) out.offset = offset;
  return out;
}

/* ==========================================================================
 * L11: Expression AST Parser & Post-Order Beta Compiler
 * ========================================================================== */

export function parseExprAst(exprStr) {
  const src = String(exprStr ?? '').trim();
  if (!src) throw new Error('Expression cannot be empty');

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch, pos: i });
      i++;
      continue;
    }
    if (src.slice(i, i + 2).toLowerCase() === '0x') {
      const m = src.slice(i).match(/^0[xX][0-9a-fA-F]+/);
      if (!m) throw new Error(`Invalid hex literal at position ${i}`);
      tokens.push({ type: 'int', val: parseInt(m[0], 16), pos: i });
      i += m[0].length;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const m = src.slice(i).match(/^\d+/);
      tokens.push({ type: 'int', val: parseInt(m[0], 10), pos: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      tokens.push({ type: 'id', val: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" at position ${i}`);
  }

  let pos = 0;
  let nextId = 1;
  const freshId = () => `n${nextId++}`;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr() {
    let node = parseTerm();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = consume().val;
      const right = parseTerm();
      node = { nodeId: freshId(), op, left: node, right };
    }
    return node;
  }

  function parseTerm() {
    let node = parseUnary();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
      const op = consume().val;
      const right = parseUnary();
      node = { nodeId: freshId(), op, left: node, right };
    }
    return node;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && peek().val === '+') {
      consume();
      return parseUnary();
    }
    if (peek() && peek().type === 'op' && peek().val === '-') {
      consume();
      const operand = parseUnary();
      if (operand.op === undefined && typeof operand.value === 'number') {
        return { nodeId: operand.nodeId, value: -operand.value };
      }
      const zeroNode = { nodeId: freshId(), value: 0 };
      return { nodeId: freshId(), op: '-', left: zeroNode, right: operand };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'int') {
      consume();
      return { nodeId: freshId(), value: tok.val };
    }
    if (tok.type === 'id') {
      consume();
      return { nodeId: freshId(), value: tok.val };
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume();
      const inner = parseExpr();
      if (!peek() || peek().type !== 'op' || peek().val !== ')') {
        throw new Error('Missing closing ")"');
      }
      consume();
      return inner;
    }
    throw new Error(`Unexpected token "${tok.val}" at position ${tok.pos}`);
  }

  const ast = parseExpr();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token "${tokens[pos].val}" at position ${tokens[pos].pos}`);
  }
  return ast;
}

function sethiUllmanCount(node, varRegs) {
  if (!node) return 0;
  if (node.op === undefined) {
    if (typeof node.value === 'string' && Object.prototype.hasOwnProperty.call(varRegs, node.value)) {
      return 0;
    }
    return 1;
  }
  const l = sethiUllmanCount(node.left, varRegs);
  const r = sethiUllmanCount(node.right, varRegs);
  if (l === r) return Math.max(1, l + 1);
  return Math.max(1, Math.max(l, r));
}

function astLabel(node) {
  if (!node) return '';
  if (node.op === undefined) return String(node.value);
  return `(${astLabel(node.left)} ${node.op} ${astLabel(node.right)})`;
}

const AST_OP_TO_BETA = Object.freeze({
  '+': 'ADD',
  '-': 'SUB',
  '*': 'MUL',
  '/': 'DIV'
});

export function compileAstToBeta(astInput, opts = {}) {
  const ast = typeof astInput === 'string' ? parseExprAst(astInput) : astInput;
  if (!ast || typeof ast !== 'object') {
    throw new Error('compileAstToBeta requires a valid AST object or expression string');
  }

  const varRegs = opts.varRegs || {};
  const startReg = opts.startReg === undefined ? 1 : Number(opts.startReg);
  const allowClobber = Boolean(opts.allowClobber);

  if (!Number.isInteger(startReg) || startReg < 1 || startReg > 26) {
    throw new Error(`startReg must be an integer in 1..26 (got ${opts.startReg})`);
  }

  const reservedVarRegs = new Map();
  Object.entries(varRegs).forEach(([name, reg]) => {
    const r = Number(reg);
    if (Number.isInteger(r) && r >= 0 && r <= 31) {
      reservedVarRegs.set(r, name);
    }
  });

  // Count how many times each bound variable is read so we know if clobbering affects a live varReg
  const varRemainingReads = new Map();
  function countVarReads(n) {
    if (!n) return;
    if (n.op === undefined) {
      if (typeof n.value === 'string' && Object.prototype.hasOwnProperty.call(varRegs, n.value)) {
        varRemainingReads.set(n.value, (varRemainingReads.get(n.value) || 0) + 1);
      }
      return;
    }
    countVarReads(n.left);
    countVarReads(n.right);
  }
  countVarReads(ast);

  const scratchPool = [];
  if (allowClobber) {
    scratchPool.push(startReg);
  } else {
    for (let r = startReg; r <= 26; r++) {
      if (!reservedVarRegs.has(r)) scratchPool.push(r);
    }
    if (scratchPool.length === 0) {
      throw new Error('No scratch registers available in R1..R26');
    }
  }

  // liveTemps: regNum -> { nodeId, expr }
  const liveTemps = new Map();
  const usedTempRegs = new Set();
  const instructions = [];
  const clobbered = [];
  let maxRegsUsed = 0;

  function allocScratchReg(forNode, excludeRegSet = null) {
    if (allowClobber) {
      return scratchPool[0];
    }
    for (const r of scratchPool) {
      if (!liveTemps.has(r) && (!excludeRegSet || !excludeRegSet.has(r))) {
        return r;
      }
    }
    throw new Error('Out of temporary registers (R1..R26) without spilling');
  }

  function recordWriteClobber(rc, byNode, consumedRegs) {
    const events = [];
    if (liveTemps.has(rc)) {
      const prev = liveTemps.get(rc);
      // Overwriting an operand register consumed by THIS exact instruction is safe reuse, not clobbering
      if (!consumedRegs || !consumedRegs.has(rc)) {
        events.push({
          reg: rc,
          regName: `R${rc}`,
          kind: 'temp',
          overwrittenNodeId: prev.nodeId,
          overwrittenExpr: prev.expr,
          byNodeId: byNode.nodeId,
          byExpr: astLabel(byNode)
        });
      }
    }
    if (reservedVarRegs.has(rc)) {
      const vName = reservedVarRegs.get(rc);
      const rem = varRemainingReads.get(vName) || 0;
      if (rem > 0) {
        events.push({
          reg: rc,
          regName: `R${rc}`,
          kind: 'var',
          overwrittenNodeId: null,
          overwrittenExpr: vName,
          byNodeId: byNode.nodeId,
          byExpr: astLabel(byNode)
        });
      }
    }
    return events;
  }

  function emitInsn(insn, node, clobberEvents) {
    const stepIndex = instructions.length;
    liveTemps.set(insn.rc, { nodeId: node.nodeId, expr: astLabel(node) });
    usedTempRegs.add(insn.rc);
    const liveRegs = Array.from(liveTemps.keys()).sort((a, b) => a - b);
    maxRegsUsed = Math.max(maxRegsUsed, liveRegs.length);

    const entry = {
      index: stepIndex,
      nodeId: node.nodeId,
      op: insn.op,
      ra: insn.ra,
      rc: insn.rc,
      asm: insn.asm,
      comment: insn.comment,
      liveRegs,
      clobbered: clobberEvents.length > 0,
      clobbers: clobberEvents.map((e) => ({ ...e, stepIndex }))
    };
    if (insn.rb !== undefined) entry.rb = insn.rb;
    if (insn.literal !== undefined) entry.literal = insn.literal;
    if (insn.varName !== undefined) entry.varName = insn.varName;

    instructions.push(entry);
    clobberEvents.forEach((ev) => {
      clobbered.push({
        stepIndex,
        instruction: insn.asm,
        ...ev
      });
    });
  }

  function compileNode(node) {
    if (node.op === undefined) {
      if (typeof node.value === 'number') {
        const val = node.value | 0;
        const rc = allocScratchReg(node);
        const clobEv = recordWriteClobber(rc, node, null);
        if (val >= -32768 && val <= 32767) {
          emitInsn(
            {
              op: 'ADDC',
              ra: 31,
              literal: val,
              rc,
              asm: `ADDC(R31, ${val}, R${rc})`,
              comment: `load constant ${val} into R${rc}`
            },
            node,
            clobEv
          );
        } else {
          const sym = `const_${val < 0 ? 'neg_' + Math.abs(val) : val}`;
          emitInsn(
            {
              op: 'LD',
              ra: 31,
              literal: sym,
              rc,
              asm: `LD(R31, ${sym}, R${rc})`,
              comment: `load large constant ${val} into R${rc}`
            },
            node,
            clobEv
          );
        }
        return { reg: rc, isTemp: true, nodeId: node.nodeId };
      }

      const name = String(node.value);
      if (Object.prototype.hasOwnProperty.call(varRegs, name)) {
        const reg = Number(varRegs[name]);
        varRemainingReads.set(name, Math.max(0, (varRemainingReads.get(name) || 1) - 1));
        return { reg, isTemp: false, nodeId: node.nodeId, varName: name };
      }

      const rc = allocScratchReg(node);
      const clobEv = recordWriteClobber(rc, node, null);
      emitInsn(
        {
          op: 'LD',
          ra: 31,
          literal: name,
          varName: name,
          rc,
          asm: `LD(R31, ${name}, R${rc})`,
          comment: `load variable ${name} into R${rc}`
        },
        node,
        clobEv
      );
      return { reg: rc, isTemp: true, nodeId: node.nodeId };
    }

    const leftRes = compileNode(node.left);
    const rightRes = compileNode(node.right);
    const betaOp = AST_OP_TO_BETA[node.op];
    if (!betaOp) {
      throw new Error(`Unsupported AST operator "${node.op}"`);
    }

    let rc;
    const consumedRegs = new Set();
    if (leftRes.isTemp) consumedRegs.add(leftRes.reg);
    if (rightRes.isTemp) consumedRegs.add(rightRes.reg);

    if (allowClobber) {
      rc = scratchPool[0];
    } else if (leftRes.isTemp) {
      rc = leftRes.reg;
    } else if (rightRes.isTemp) {
      rc = rightRes.reg;
    } else {
      rc = allocScratchReg(node);
    }

    // Free consumed temp registers before updating rc (except rc itself will be set by emitInsn)
    if (leftRes.isTemp && liveTemps.get(leftRes.reg)?.nodeId === leftRes.nodeId) {
      liveTemps.delete(leftRes.reg);
    }
    if (rightRes.isTemp && liveTemps.get(rightRes.reg)?.nodeId === rightRes.nodeId) {
      liveTemps.delete(rightRes.reg);
    }

    const clobEv = recordWriteClobber(rc, node, consumedRegs);
    emitInsn(
      {
        op: betaOp,
        ra: leftRes.reg,
        rb: rightRes.reg,
        rc,
        asm: `${betaOp}(R${leftRes.reg}, R${rightRes.reg}, R${rc})`,
        comment: `${astLabel(node)} -> R${rc}`
      },
      node,
      clobEv
    );
    return { reg: rc, isTemp: true, nodeId: node.nodeId };
  }

  const rootRes = compileNode(ast);
  const sethiUllmanRegs = sethiUllmanCount(ast, varRegs);

  return {
    ast,
    instructions,
    resultReg: rootRes.reg,
    maxRegsUsed: Math.max(maxRegsUsed, usedTempRegs.size > 0 ? maxRegsUsed : 0),
    sethiUllmanRegs,
    clobbered
  };
}

/* ==========================================================================
 * L12: Activation Record Stack Frame Layout & Call Sequence Tracer
 * ========================================================================== */

function normalizeFrameItems(items, prefix) {
  if (typeof items === 'number') {
    const out = [];
    for (let i = 0; i < items; i++) out.push({ name: `${prefix}${i}`, value: undefined });
    return out;
  }
  return (items || []).map((item, idx) => {
    if (item && typeof item === 'object') {
      return {
        name: item.name ?? item.label ?? `${prefix}${idx}`,
        value: item.value
      };
    }
    return { name: String(item), value: undefined };
  });
}

function formatBpExpr(offset) {
  if (offset === 0) return 'BP + 0';
  return offset < 0 ? `BP - ${Math.abs(offset)}` : `BP + ${offset}`;
}

export function buildStackFrameLayout({
  args = [],
  savedRegs = [],
  locals = [],
  baseBp = 0x1000
} = {}) {
  const bp = Number(baseBp) >>> 0;
  const normArgs = normalizeFrameItems(args, 'arg');
  const normLocals = normalizeFrameItems(locals, 'local');
  const normSaved = normalizeFrameItems(savedRegs, 'R');
  const sp = (bp + 4 * (normLocals.length + normSaved.length)) >>> 0;

  const slots = [];

  // Caller pushed arguments in reverse order: arg_(n-1) at lowest address ... arg0 at BP - 12
  for (let i = normArgs.length - 1; i >= 0; i--) {
    const bpOffset = -12 - 4 * i;
    const address = (bp + bpOffset) >>> 0;
    const argLabel = `arg${i}`;
    slots.push({
      kind: 'arg',
      index: i,
      label: normArgs[i].name && normArgs[i].name !== argLabel ? `${argLabel} (${normArgs[i].name})` : argLabel,
      name: normArgs[i].name,
      value: normArgs[i].value,
      bpOffset,
      spOffset: address - sp,
      bpExpr: formatBpExpr(bpOffset),
      address,
      addressHex: formatHex(address)
    });
  }

  // Callee saved LP at BP - 8, saved BP at BP - 4
  const lpAddr = (bp - 8) >>> 0;
  slots.push({
    kind: 'saved_lp',
    index: 0,
    label: 'saved LP',
    name: 'LP',
    value: undefined,
    bpOffset: -8,
    spOffset: lpAddr - sp,
    bpExpr: 'BP - 8',
    address: lpAddr,
    addressHex: formatHex(lpAddr)
  });

  const oldBpAddr = (bp - 4) >>> 0;
  slots.push({
    kind: 'saved_bp',
    index: 0,
    label: 'saved BP',
    name: 'BP',
    value: undefined,
    bpOffset: -4,
    spOffset: oldBpAddr - sp,
    bpExpr: 'BP - 4',
    address: oldBpAddr,
    addressHex: formatHex(oldBpAddr)
  });

  // Locals starting at BP + 0
  normLocals.forEach((loc, idx) => {
    const bpOffset = 4 * idx;
    const address = (bp + bpOffset) >>> 0;
    const locLabel = `local${idx}`;
    slots.push({
      kind: 'local',
      index: idx,
      label: loc.name && loc.name !== locLabel ? `${locLabel} (${loc.name})` : locLabel,
      name: loc.name,
      value: loc.value,
      bpOffset,
      spOffset: address - sp,
      bpExpr: formatBpExpr(bpOffset),
      address,
      addressHex: formatHex(address)
    });
  });

  // Callee-saved registers above locals: BP + 4 * (locals.length + idx)
  normSaved.forEach((reg, idx) => {
    const bpOffset = 4 * (normLocals.length + idx);
    const address = (bp + bpOffset) >>> 0;
    const regName = /^R?\d+$/i.test(reg.name)
      ? `R${String(reg.name).replace(/^R/i, '')}`
      : reg.name;
    slots.push({
      kind: 'saved_reg',
      index: idx,
      label: `saved ${regName}`,
      name: regName,
      value: reg.value,
      bpOffset,
      spOffset: address - sp,
      bpExpr: formatBpExpr(bpOffset),
      address,
      addressHex: formatHex(address)
    });
  });

  return {
    baseBp: bp,
    baseBpHex: formatHex(bp),
    sp,
    spHex: formatHex(sp),
    frameWords: slots.length,
    frameSizeBytes: slots.length * 4,
    argBaseOffset: -12,
    savedLpOffset: -8,
    savedBpOffset: -4,
    localsBaseOffset: 0,
    savedRegsBaseOffset: 4 * normLocals.length,
    slots
  };
}

function normalizeRegKey(reg) {
  if (typeof reg === 'number') return `R${reg}`;
  const s = String(reg || '').trim().toUpperCase();
  if (/^\d+$/.test(s)) return `R${s}`;
  if (s === 'BP') return 'R27';
  if (s === 'LP') return 'R28';
  if (s === 'SP') return 'R29';
  if (s === 'XP') return 'R30';
  return s;
}

export function simulateCallSequence(eventsInput, initialState = {}) {
  let events = eventsInput;
  let init = { ...initialState };
  if (eventsInput && !Array.isArray(eventsInput) && Array.isArray(eventsInput.events)) {
    events = eventsInput.events;
    init = { ...eventsInput, ...initialState };
  }
  if (!Array.isArray(events)) {
    throw new Error('simulateCallSequence requires an array of call-sequence events');
  }

  let sp = (init.sp ?? init.initSp ?? 0x1000) >>> 0;
  let bp = (init.bp ?? init.initBp ?? 0x0ff0) >>> 0;
  let lp = (init.lp ?? init.initLp ?? 0x0040) >>> 0;
  let pc = (init.pc ?? init.initPc ?? 0x0080) >>> 0;
  let r0 = init.r0 ?? 0;

  const regs = {
    R1: 101,
    R2: 202,
    R3: 303,
    R4: 404,
    ...(init.regs || init.initRegs || {})
  };

  // Stack represented as array of word objects growing upward from base sp
  const stack = [];
  const activeFrames = [];
  const returnedFrames = [];
  const steps = [];
  const allFaults = [];
  let pendingArgs = null;

  function pushWord(label, kind, value, meta = {}) {
    const addr = sp >>> 0;
    stack.push({
      address: addr,
      addressHex: formatHex(addr),
      label,
      kind,
      value,
      ...meta
    });
    sp = (sp + 4) >>> 0;
  }

  function popWord() {
    if (stack.length === 0) {
      sp = (sp - 4) >>> 0;
      return null;
    }
    const top = stack.pop();
    sp = (sp - 4) >>> 0;
    return top;
  }

  function snapshotStack() {
    return stack.map((slot) => ({
      ...slot,
      bpOffset: (slot.address | 0) - (bp | 0)
    }));
  }

  function addFault(stepIndex, phase, code, message, stepFaults) {
    const f = { stepIndex, phase, code, message };
    stepFaults.push(f);
    allFaults.push(f);
  }

  events.forEach((rawEv, stepIndex) => {
    const ev = typeof rawEv === 'string' ? { type: rawEv } : { ...(rawEv || {}) };
    const type = String(ev.type || '').toUpperCase();
    const stepFaults = [];
    let description = '';

    if (type === 'PUSH_ARGS' || type === 'PUSH_ARG') {
      const argList =
        type === 'PUSH_ARG'
          ? [{ name: ev.name ?? 'arg0', value: ev.value }]
          : normalizeFrameItems(ev.args || [], 'arg');
      if (!pendingArgs) {
        pendingArgs = { spBeforeArgs: sp, count: 0 };
      }
      if (type === 'PUSH_ARGS') {
        for (let i = argList.length - 1; i >= 0; i--) {
          const val = argList[i].value !== undefined ? argList[i].value : argList[i].name;
          pushWord(`arg${i}`, 'arg', val, { argIndex: i, name: argList[i].name });
          pc = (pc + 8) >>> 0; // ADDC + ST
        }
        pendingArgs.count += argList.length;
        description = `Caller pushed ${argList.length} arg(s) in reverse order (SP -> ${formatHex(sp)})`;
      } else {
        const idx = pendingArgs.count;
        pushWord(`arg${idx}`, 'arg', argList[0].value ?? argList[0].name, { argIndex: idx });
        pendingArgs.count += 1;
        pc = (pc + 8) >>> 0;
        description = `Caller pushed arg${idx} (SP -> ${formatHex(sp)})`;
      }
    } else if (type === 'CALL') {
      const target = ev.target || 'callee';
      const returnAddr = ev.returnPc !== undefined ? ev.returnPc >>> 0 : (pc + 4) >>> 0;
      const callerSpBeforeArgs = pendingArgs ? pendingArgs.spBeforeArgs : sp;
      const argCount = pendingArgs ? pendingArgs.count : 0;
      pendingArgs = null;

      lp = returnAddr;
      pc = ev.entryPc !== undefined ? ev.entryPc >>> 0 : (pc + 0x100) >>> 0;

      activeFrames.push({
        target,
        expectedReturnAddr: returnAddr,
        callerBp: bp,
        callerSpAtCall: sp,
        callerSpBeforeArgs,
        argCount,
        locals: [],
        savedRegs: [],
        preCallRegs: { ...regs },
        modifiedRegs: new Set(),
        lpSaved: false,
        bpSaved: false,
        lpClobbered: false,
        bpOnFrame: null
      });
      description = `CALL(${target}): LP = ${formatHex(lp)}, PC -> ${formatHex(pc)}`;
    } else if (type === 'PROLOGUE') {
      const frame = activeFrames[activeFrames.length - 1];
      const normLocals = normalizeFrameItems(ev.locals || [], 'local');
      const normSaved = (ev.savedRegs || []).map(normalizeRegKey);

      if (!ev.skipSaveLp) {
        pushWord('saved LP', 'saved_lp', lp);
        if (frame) frame.lpSaved = true;
      } else if (frame) {
        addFault(
          stepIndex,
          'PROLOGUE',
          'SKIP_SAVE_LP',
          'Prologue skipped PUSH(LP); nested calls or body writes to LP will lose return address.',
          stepFaults
        );
      }

      if (!ev.skipSaveBp) {
        pushWord('saved BP', 'saved_bp', bp);
        if (frame) frame.bpSaved = true;
      } else if (frame) {
        addFault(
          stepIndex,
          'PROLOGUE',
          'SKIP_SAVE_BP',
          'Prologue skipped PUSH(BP); caller frame pointer cannot be restored.',
          stepFaults
        );
      }

      bp = sp >>> 0;
      if (frame) frame.bpOnFrame = bp;

      normLocals.forEach((loc, idx) => {
        pushWord(`local${idx}`, 'local', loc.value ?? 0, { name: loc.name });
      });

      normSaved.forEach((rKey) => {
        if (!(rKey in regs)) regs[rKey] = 0;
        pushWord(`saved ${rKey}`, 'saved_reg', regs[rKey], { reg: rKey });
      });

      if (frame) {
        frame.locals = normLocals;
        frame.savedRegs = normSaved;
      }
      pc = (pc + 16) >>> 0;
      description = `PROLOGUE: BP = ${formatHex(bp)}, allocated ${normLocals.length} local(s), saved [${normSaved.join(', ')}]`;
    } else if (type === 'BODY') {
      const frame = activeFrames[activeFrames.length - 1];
      if (ev.clobberLp || ev.newLp !== undefined) {
        lp = (ev.newLp !== undefined ? ev.newLp : lp + 0x24) >>> 0;
        if (frame) {
          frame.lpClobbered = true;
          if (!frame.lpSaved) {
            addFault(
              stepIndex,
              'BODY',
              'OVERWRITTEN_LP',
              `LP overwritten to ${formatHex(lp)} in body without saved LP on stack!`,
              stepFaults
            );
          }
        }
      }

      const clobberMap = Array.isArray(ev.clobberRegs)
        ? Object.fromEntries(ev.clobberRegs.map((r) => [normalizeRegKey(r), (regs[normalizeRegKey(r)] ?? 0) + 1]))
        : Object.fromEntries(Object.entries(ev.clobberRegs || {}).map(([k, v]) => [normalizeRegKey(k), v]));

      Object.entries(clobberMap).forEach(([rKey, newVal]) => {
        regs[rKey] = newVal;
        if (frame) {
          frame.modifiedRegs.add(rKey);
          if (rKey !== 'R0' && !frame.savedRegs.includes(rKey)) {
            addFault(
              stepIndex,
              'BODY',
              'UNSAVED_CALLEE_REG',
              `Body modified ${rKey} = ${newVal} without saving ${rKey} in prologue.`,
              stepFaults
            );
          }
        }
      });

      if (ev.returnValue !== undefined) {
        r0 = ev.returnValue;
      }
      pc = (pc + 12) >>> 0;
      description = `BODY: R0 = ${r0}${Object.keys(clobberMap).length ? `, modified ${Object.keys(clobberMap).join(', ')}` : ''}`;
    } else if (type === 'EPILOGUE') {
      const frame = activeFrames[activeFrames.length - 1];
      const savedRegs = frame ? frame.savedRegs : [];
      const skipList =
        ev.skipRestoreRegs === true
          ? new Set(savedRegs)
          : Array.isArray(ev.skipRestoreRegs)
          ? new Set(ev.skipRestoreRegs.map(normalizeRegKey))
          : new Set();

      // Reverse POP of saved registers
      for (let i = savedRegs.length - 1; i >= 0; i--) {
        const rKey = savedRegs[i];
        if (skipList.has(rKey)) {
          addFault(
            stepIndex,
            'EPILOGUE',
            'MISSING_CALLEE_SAVE_RESTORE',
            `Epilogue omitted POP(${rKey}); ${rKey} retains clobbered value ${regs[rKey]}.`,
            stepFaults
          );
        } else {
          const top = stack[stack.length - 1];
          if (top && top.kind === 'saved_reg' && top.reg === rKey) {
            const popped = popWord();
            regs[rKey] = popped.value;
          } else {
            addFault(
              stepIndex,
              'EPILOGUE',
              'STACK_ORDER_ERROR',
              `Expected saved ${rKey} at top of stack during EPILOGUE.`,
              stepFaults
            );
          }
        }
      }

      if (!ev.skipDeallocateLocals) {
        // MOVE(BP, SP): resets SP back to BP (dropping locals and any unpopped items above BP)
        while (stack.length > 0 && sp > bp) {
          popWord();
        }
        sp = bp >>> 0;
      } else if (frame && frame.locals.length > 0) {
        addFault(
          stepIndex,
          'EPILOGUE',
          'STACK_IMBALANCE',
          'Epilogue omitted MOVE(BP, SP); local variables left on stack.',
          stepFaults
        );
      }

      if (!ev.skipRestoreBp && (!frame || frame.bpSaved)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'saved_bp') {
          const popped = popWord();
          bp = popped.value >>> 0;
        }
      } else {
        addFault(
          stepIndex,
          'EPILOGUE',
          'MISSING_BP_RESTORE',
          'Epilogue failed to restore caller BP.',
          stepFaults
        );
      }

      if (!ev.skipRestoreLp && (!frame || frame.lpSaved)) {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'saved_lp') {
          const popped = popWord();
          lp = popped.value >>> 0;
        }
      } else {
        addFault(
          stepIndex,
          'EPILOGUE',
          'MISSING_LP_RESTORE',
          'Epilogue failed to restore LP; LP remains dangling/overwritten.',
          stepFaults
        );
      }

      pc = (pc + 12) >>> 0;
      description = `EPILOGUE: SP = ${formatHex(sp)}, BP = ${formatHex(bp)}, LP = ${formatHex(lp)}`;
    } else if (type === 'RTN') {
      const frame = activeFrames.pop();
      if (frame) {
        if (lp !== frame.expectedReturnAddr) {
          addFault(
            stepIndex,
            'RTN',
            'OVERWRITTEN_LP',
            `RTN jumped to ${formatHex(lp)} instead of expected return address ${formatHex(frame.expectedReturnAddr)}.`,
            stepFaults
          );
        }
        if (bp !== frame.callerBp) {
          addFault(
            stepIndex,
            'RTN',
            'CORRUPTED_BP',
            `Caller BP is ${formatHex(bp)} instead of ${formatHex(frame.callerBp)}.`,
            stepFaults
          );
        }
        const checkedRegs = new Set([...frame.savedRegs, ...frame.modifiedRegs]);
        checkedRegs.forEach((rKey) => {
          if (rKey !== 'R0' && regs[rKey] !== frame.preCallRegs[rKey]) {
            addFault(
              stepIndex,
              'RTN',
              'CLOBBERED_CALLEE_REG',
              `Callee-save violation on return: ${rKey} is ${regs[rKey]}, expected ${frame.preCallRegs[rKey]}.`,
              stepFaults
            );
          }
        });
        if (sp !== frame.callerSpAtCall) {
          addFault(
            stepIndex,
            'RTN',
            'STACK_IMBALANCE',
            `Stack imbalance on RTN: SP is ${formatHex(sp)}, expected ${formatHex(frame.callerSpAtCall)}.`,
            stepFaults
          );
        }
        returnedFrames.push(frame);
      }
      pc = lp >>> 0;
      if (ev.deallocateArgs && frame && frame.argCount > 0) {
        for (let i = 0; i < frame.argCount; i++) popWord();
        description = `RTN + DEALLOCATE(${frame.argCount}): PC -> ${formatHex(pc)}, SP -> ${formatHex(sp)}`;
      } else {
        description = `RTN (JMP(LP)): PC -> ${formatHex(pc)}`;
      }
    } else if (type === 'DEALLOCATE_ARGS' || type === 'DEALLOCATE') {
      const frame = returnedFrames.pop();
      const count = ev.count !== undefined ? Number(ev.count) : frame ? frame.argCount : 0;
      for (let i = 0; i < count; i++) popWord();
      pc = (pc + 4) >>> 0;
      description = `DEALLOCATE(${count}): caller removed args, SP -> ${formatHex(sp)}`;
    } else {
      throw new Error(`Unknown call-sequence event type "${ev.type}"`);
    }

    steps.push({
      stepIndex,
      type,
      description,
      sp,
      spHex: formatHex(sp),
      bp,
      bpHex: formatHex(bp),
      lp,
      lpHex: formatHex(lp),
      pc,
      pcHex: formatHex(pc),
      r0,
      regs: { ...regs },
      stack: snapshotStack(),
      faults: stepFaults
    });
  });

  const finalState =
    steps.length > 0
      ? {
          sp: steps[steps.length - 1].sp,
          spHex: steps[steps.length - 1].spHex,
          bp: steps[steps.length - 1].bp,
          bpHex: steps[steps.length - 1].bpHex,
          lp: steps[steps.length - 1].lp,
          lpHex: steps[steps.length - 1].lpHex,
          pc: steps[steps.length - 1].pc,
          pcHex: steps[steps.length - 1].pcHex,
          r0: steps[steps.length - 1].r0,
          regs: { ...steps[steps.length - 1].regs },
          stack: steps[steps.length - 1].stack
        }
      : {
          sp,
          spHex: formatHex(sp),
          bp,
          bpHex: formatHex(bp),
          lp,
          lpHex: formatHex(lp),
          pc,
          pcHex: formatHex(pc),
          r0,
          regs: { ...regs },
          stack: []
        };

  return {
    steps,
    finalState,
    faults: allFaults,
    ok: allFaults.length === 0
  };
}

/* ==========================================================================
 * L13: Beta Datapath & Control-ROM Truth Verifier
 * ========================================================================== */

export const BETA_VECTOR_ILLOP = 0x00000004;
export const BETA_VECTOR_XADR = 0x00000008;

export const BETA_CONTROL_TABLE = Object.freeze({
  OP: Object.freeze({
    PCSEL: 0,
    RA2SEL: 0,
    ASEL: 0,
    BSEL: 0,
    ALUFN: 'OP',
    WDSEL: 1,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  OPC: Object.freeze({
    PCSEL: 0,
    RA2SEL: '-',
    ASEL: 0,
    BSEL: 1,
    ALUFN: 'OP',
    WDSEL: 1,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  LD: Object.freeze({
    PCSEL: 0,
    RA2SEL: '-',
    ASEL: 0,
    BSEL: 1,
    ALUFN: 'ADD',
    WDSEL: 2,
    WERF: 1,
    WR: 0,
    MOE: 1,
    WASEL: 0
  }),
  ST: Object.freeze({
    PCSEL: 0,
    RA2SEL: 1,
    ASEL: 0,
    BSEL: 1,
    ALUFN: 'ADD',
    WDSEL: '-',
    WERF: 0,
    WR: 1,
    MOE: 0,
    WASEL: '-'
  }),
  JMP: Object.freeze({
    PCSEL: 2,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  BEQ_Z0: Object.freeze({
    PCSEL: 0,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  BEQ_Z1: Object.freeze({
    PCSEL: 1,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  BNE_Z0: Object.freeze({
    PCSEL: 1,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  BNE_Z1: Object.freeze({
    PCSEL: 0,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 0
  }),
  LDR: Object.freeze({
    PCSEL: 0,
    RA2SEL: '-',
    ASEL: 1,
    BSEL: '-',
    ALUFN: 'A',
    WDSEL: 2,
    WERF: 1,
    WR: 0,
    MOE: 1,
    WASEL: 0
  }),
  ILLOP: Object.freeze({
    PCSEL: 3,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 1
  }),
  IRQ: Object.freeze({
    PCSEL: 4,
    RA2SEL: '-',
    ASEL: '-',
    BSEL: '-',
    ALUFN: '-',
    WDSEL: 0,
    WERF: 1,
    WR: 0,
    MOE: '-',
    WASEL: 1
  })
});

const CONTROL_SIGNAL_ORDER = Object.freeze([
  'PCSEL',
  'RA2SEL',
  'ASEL',
  'BSEL',
  'ALUFN',
  'WDSEL',
  'WERF',
  'WR',
  'MOE',
  'WASEL'
]);

const VALID_ALU_FNS = new Set([
  'ADD',
  'SUB',
  'MUL',
  'DIV',
  'CMPEQ',
  'CMPLT',
  'CMPLE',
  'AND',
  'OR',
  'XOR',
  'XNOR',
  'SHL',
  'SHR',
  'SRA',
  'A',
  'B',
  'OP'
]);

function resolveControlRowKey(instrClass, state) {
  const raw = String(instrClass || '').trim().toUpperCase().replace(/\s+/g, '');
  if (raw in BETA_CONTROL_TABLE) return { rowKey: raw, specificOp: null };

  if (raw === 'BEQ') {
    const zVal = state?.z !== undefined ? Number(state.z) : (state?.ra ?? 0) === 0 ? 1 : 0;
    return { rowKey: zVal ? 'BEQ_Z1' : 'BEQ_Z0', specificOp: null };
  }
  if (raw === 'BNE') {
    const zVal = state?.z !== undefined ? Number(state.z) : (state?.ra ?? 0) === 0 ? 1 : 0;
    return { rowKey: zVal ? 'BNE_Z1' : 'BNE_Z0', specificOp: null };
  }
  if (raw.startsWith('BEQ') && raw.includes('Z=0')) return { rowKey: 'BEQ_Z0', specificOp: null };
  if (raw.startsWith('BEQ') && raw.includes('Z=1')) return { rowKey: 'BEQ_Z1', specificOp: null };
  if (raw.startsWith('BNE') && raw.includes('Z=0')) return { rowKey: 'BNE_Z0', specificOp: null };
  if (raw.startsWith('BNE') && raw.includes('Z=1')) return { rowKey: 'BNE_Z1', specificOp: null };
  if (raw === 'XADR' || raw === 'INT' || raw === 'INTERRUPT') return { rowKey: 'IRQ', specificOp: null };

  if (raw in BETA_OPCODES) {
    const fmt = classifyFormat(BETA_OPCODES[raw]);
    if (fmt === 'OP') return { rowKey: 'OP', specificOp: raw };
    if (fmt === 'OPC') return { rowKey: 'OPC', specificOp: raw.slice(0, -1) };
  }
  throw new Error(`Unknown Beta control-ROM instruction class "${instrClass}"`);
}

function normalizeUserSig(val, key) {
  if (val === undefined || val === null || val === '') return '-';
  if (val === '-' || String(val).toUpperCase() === 'X') return '-';
  if (key === 'ALUFN') return String(val).trim().toUpperCase();
  const n = Number(val);
  return Number.isNaN(n) ? String(val).trim().toUpperCase() : n;
}

function evalBetaAlu(a, b, alufn) {
  const fn = String(alufn || 'ADD').toUpperCase();
  const sa = a | 0;
  const sb = b | 0;
  switch (fn) {
    case 'ADD':
    case 'OP':
    case '-':
      return (sa + sb) | 0;
    case 'SUB':
      return (sa - sb) | 0;
    case 'MUL':
      return Math.imul(sa, sb);
    case 'DIV':
      return sb === 0 ? 0 : Math.trunc(sa / sb) | 0;
    case 'CMPEQ':
      return sa === sb ? 1 : 0;
    case 'CMPLT':
      return sa < sb ? 1 : 0;
    case 'CMPLE':
      return sa <= sb ? 1 : 0;
    case 'AND':
      return (sa & sb) | 0;
    case 'OR':
      return (sa | sb) | 0;
    case 'XOR':
      return (sa ^ sb) | 0;
    case 'XNOR':
      return (~(sa ^ sb)) | 0;
    case 'SHL':
      return (sa << (sb & 0x1f)) | 0;
    case 'SHR':
      return (sa >>> (sb & 0x1f)) | 0;
    case 'SRA':
      return (sa >> (sb & 0x1f)) | 0;
    case 'A':
      return sa;
    case 'B':
      return sb;
    default:
      return (sa + sb) | 0;
  }
}

export function evalBetaControlSignals(
  instrClass,
  userSignals = {},
  state = { pc: 0x100, ra: 10, rb: 3, rc: 0, imm16: 4, z: 1, memData: 42 }
) {
  const st = {
    pc: 0x100,
    ra: 10,
    rb: 3,
    rc: 0,
    imm16: 4,
    z: 1,
    memData: 42,
    ...(state || {})
  };

  const { rowKey, specificOp } = resolveControlRowKey(instrClass, st);
  const baseExpected = BETA_CONTROL_TABLE[rowKey];
  const resolvedOp = st.op ? String(st.op).toUpperCase() : specificOp;
  const expected = {
    ...baseExpected,
    ALUFN: baseExpected.ALUFN === 'OP' && resolvedOp ? resolvedOp : baseExpected.ALUFN
  };

  const normalizedUser = {};
  CONTROL_SIGNAL_ORDER.forEach((sig) => {
    const raw =
      sig === 'WR' && userSignals.WR === undefined && userSignals.MWR !== undefined
        ? userSignals.MWR
        : sig === 'ALUFN' && userSignals.ALUFN === undefined && userSignals.ALUOP !== undefined
        ? userSignals.ALUOP
        : userSignals[sig];
    normalizedUser[sig] = normalizeUserSig(raw, sig);
  });

  const mismatches = [];
  CONTROL_SIGNAL_ORDER.forEach((sig) => {
    const exp = expected[sig];
    const act = normalizedUser[sig];
    if (exp === '-') return;
    if (sig === 'ALUFN' && exp === 'OP') {
      if (!VALID_ALU_FNS.has(act) || act === 'A' || act === 'B') {
        mismatches.push({
          signal: sig,
          expected: exp,
          actual: act,
          message: `ALUFN should be a valid ALU operation (got "${act}")`
        });
      }
      return;
    }
    if (act !== exp) {
      mismatches.push({
        signal: sig,
        expected: exp,
        actual: act,
        message: `${sig}: expected ${exp}, got ${act}`
      });
    }
  });

  // Concrete datapath execution using userSignals (hardware treats '-' as 0)
  const sigNum = (sig) => (normalizedUser[sig] === '-' ? 0 : Number(normalizedUser[sig]) || 0);

  const pcU = st.pc >>> 0;
  const pcPlus4 = (pcU + 4) >>> 0;
  const sextImm = sext16(st.imm16);
  const branchTarget = (pcPlus4 + 4 * sextImm) >>> 0;
  const raVal = st.ra | 0;
  const rbVal = st.rb | 0;
  const rcVal = st.rcVal !== undefined ? st.rcVal | 0 : st.rc | 0;
  const rcIdx = st.rcReg !== undefined ? st.rcReg & 0x1f : st.rc & 0x1f;

  const pcsel = sigNum('PCSEL');
  const ra2sel = sigNum('RA2SEL');
  const asel = sigNum('ASEL');
  const bsel = sigNum('BSEL');
  const alufn = normalizedUser.ALUFN === '-' ? 'ADD' : normalizedUser.ALUFN;
  const wdsel = sigNum('WDSEL');
  const werf = sigNum('WERF');
  const wr = sigNum('WR');
  const moe = sigNum('MOE');
  const wasel = sigNum('WASEL');

  let nextPc = pcPlus4;
  if (pcsel === 1) nextPc = branchTarget;
  else if (pcsel === 2) nextPc = raVal >>> 0;
  else if (pcsel === 3) nextPc = BETA_VECTOR_ILLOP;
  else if (pcsel === 4) nextPc = BETA_VECTOR_XADR;

  const rd2 = ra2sel === 1 ? rcVal : rbVal;
  const aluA = asel === 1 ? (branchTarget | 0) : raVal;
  const aluB = bsel === 1 ? sextImm : rd2;
  const aluOut = evalBetaAlu(aluA, aluB, alufn);

  const memAddr = aluOut >>> 0;
  const memRead = moe === 1 ? st.memData : null;
  const memWrite = wr === 1 ? { addr: memAddr, addrHex: formatHex(memAddr), data: rd2 } : null;

  let wdData;
  if (wdsel === 0) wdData = pcPlus4;
  else if (wdsel === 1) wdData = aluOut;
  else wdData = moe === 1 ? st.memData : 0;

  const writeReg = wasel === 1 ? 30 : rcIdx;
  const regWrite =
    werf === 1
      ? {
          reg: writeReg,
          regName: writeReg === 30 ? 'XP (R30)' : `R${writeReg}`,
          data: wdData
        }
      : null;

  // Compute expected nextPc for hazard diagnostics
  let expNextPc = pcPlus4;
  if (expected.PCSEL === 1) expNextPc = branchTarget;
  else if (expected.PCSEL === 2) expNextPc = raVal >>> 0;
  else if (expected.PCSEL === 3) expNextPc = BETA_VECTOR_ILLOP;
  else if (expected.PCSEL === 4) expNextPc = BETA_VECTOR_XADR;

  const hazards = [];
  if (nextPc !== expNextPc) {
    hazards.push(
      `Wrong PCSEL=${pcsel}: next PC is ${formatHex(nextPc)} instead of ${formatHex(expNextPc)}`
    );
  }
  if (expected.WR === 0 && wr === 1) {
    hazards.push(
      `Unintended memory write (WR=1): wrote ${rd2} to ${formatHex(memAddr)}`
    );
  }
  if (expected.WR === 1 && wr === 0) {
    hazards.push('Missing memory write (WR=0): ST failed to store to memory');
  }
  if (expected.WASEL === 0 && wasel === 1 && werf === 1) {
    hazards.push('WASEL=1 diverted write-back into XP (R30) instead of Rc');
  }
  if (expected.WASEL === 1 && wasel === 0 && werf === 1) {
    hazards.push('WASEL=0 failed to save PC+4 into XP (R30) during exception/interrupt');
  }
  if (expected.WDSEL !== '-' && wdsel !== expected.WDSEL && werf === 1) {
    hazards.push(`Wrong WDSEL=${wdsel}: wrote ${wdData} instead of expected source (WDSEL=${expected.WDSEL})`);
  }
  if (expected.BSEL !== '-' && bsel !== expected.BSEL) {
    hazards.push(`Wrong BSEL=${bsel}: ALU B operand is ${aluB} instead of ${expected.BSEL === 1 ? sextImm : rd2}`);
  }
  if (expected.ASEL !== '-' && asel !== expected.ASEL) {
    hazards.push(`Wrong ASEL=${asel}: ALU A operand is ${aluA} instead of ${expected.ASEL === 1 ? (branchTarget | 0) : raVal}`);
  }
  if (expected.RA2SEL !== '-' && ra2sel !== expected.RA2SEL) {
    hazards.push(`Wrong RA2SEL=${ra2sel}: read port 2 got ${rd2} instead of ${expected.RA2SEL === 1 ? rcVal : rbVal}`);
  }
  if (expected.MOE === 1 && moe !== 1) {
    hazards.push('MOE=0 disabled memory output during load');
  }
  if (expected.WERF === 1 && werf === 0) {
    hazards.push('WERF=0 suppressed register write-back');
  }
  if (expected.WERF === 0 && werf === 1) {
    hazards.push(`WERF=1 caused unintended write-back to ${regWrite.regName}`);
  }

  return {
    ok: mismatches.length === 0,
    instrClass: rowKey,
    mismatches,
    expected,
    actualEffect: {
      pcPlus4,
      branchTarget,
      nextPc,
      nextPcHex: formatHex(nextPc),
      rd2,
      aluA,
      aluB,
      aluOut,
      memAddr,
      memAddrHex: formatHex(memAddr),
      memRead,
      memWrite,
      wdData,
      writeReg,
      regWrite,
      hazards
    }
  };
}

/* ==========================================================================
 * L11: Statement Templates, Peephole Optimization & Multi-Pass CFG Optimizer
 * ========================================================================== */

export function compileStatementTemplate(kind) {
  const k = String(kind || '').trim().toLowerCase();

  if (k === 'array') {
    return {
      kind: 'array',
      title: 'Array Element Access (x = a[i])',
      cCode: 'int a[10];\nx = a[i];',
      betaAsm: [
        'LD(R31, i, R1)',
        'MULC(R1, 4, R1)',
        'LD(R1, a, R2)',
        'ST(R2, x, R31)'
      ],
      branchesPerIter: 0,
      insnCount: 4,
      ok: true,
      phase: 'CODEGEN',
      error: null,
      explanation:
        'Scale index i by element byte size (bsize = 4 for 32-bit int), then add base address "a" in LD(R1, a, R2) to load a[i].'
    };
  }

  if (k === 'if-else') {
    return {
      kind: 'if-else',
      title: 'Conditional Statement (if / else)',
      cCode: 'if (expr)\n  stmt1;\nelse\n  stmt2;',
      betaAsm: [
        '// compile_expr(expr) -> R1',
        'BF(R1, Lelse)',
        '// compile_statement(stmt1)',
        'BR(Lend)',
        'Lelse:',
        '// compile_statement(stmt2)',
        'Lend:'
      ],
      branchesPerIter: 1,
      insnCount: 4,
      ok: true,
      phase: 'CODEGEN',
      error: null,
      explanation:
        'Evaluates test expression into R1, branches over the THEN block with BF(R1, Lelse), and skips the ELSE block with BR(Lend).'
    };
  }

  if (k === 'while-2br') {
    return {
      kind: 'while-2br',
      title: 'While Loop (Standard 2-Branch Template)',
      cCode: 'while (expr)\n  stmt;',
      betaAsm: [
        'Lloop:',
        '// compile_expr(expr) -> R1',
        'BF(R1, Lend)',
        '// compile_statement(stmt)',
        'BR(Lloop)',
        'Lend:'
      ],
      branchesPerIter: 2,
      insnCount: 4,
      ok: true,
      phase: 'CODEGEN',
      error: null,
      explanation:
        'Top-tested while loop executes two branches per iteration: conditional exit BF(R1, Lend) and backward jump BR(Lloop).'
    };
  }

  if (k === 'while-1br') {
    return {
      kind: 'while-1br',
      title: 'While Loop (Optimized 1-Branch Template)',
      cCode: 'while (expr)\n  stmt;',
      betaAsm: [
        'BR(Ltest)',
        'Lloop:',
        '// compile_statement(stmt)',
        'Ltest:',
        '// compile_expr(expr) -> R1',
        'BT(R1, Lloop)'
      ],
      branchesPerIter: 1,
      insnCount: 4,
      ok: true,
      phase: 'CODEGEN',
      error: null,
      explanation:
        'Initial BR(Ltest) enters the test once; each loop iteration executes only one branch instruction (BT(R1, Lloop)) at the bottom.'
    };
  }

  if (k === 'peephole') {
    return {
      kind: 'peephole',
      title: 'Peephole Optimization (CMOVE + OP -> OPC)',
      cCode: 'y = x - 3;',
      unoptimizedAsm: [
        'LD(R31, x, R1)',
        'CMOVE(3, R2)',
        'SUB(R1, R2, R1)',
        'ST(R1, y, R31)'
      ],
      betaAsm: [
        'LD(R31, x, R1)',
        'SUBC(R1, 3, R1)',
        'ST(R1, y, R31)'
      ],
      branchesPerIter: 0,
      insnCount: 3,
      savedInstructions: 1,
      ok: true,
      phase: 'PEEPHOLE',
      error: null,
      explanation:
        'Peephole pass merges CMOVE(3, R2) + SUB(R1, R2, R1) into a single immediate instruction SUBC(R1, 3, R1), saving 1 instruction and 1 register.'
    };
  }

  if (k === 'type-error') {
    return {
      kind: 'type-error',
      title: 'Semantic Type Error (Break It)',
      cCode: 'int x;\nx = "bananas";',
      betaAsm: [],
      branchesPerIter: 0,
      insnCount: 0,
      ok: false,
      phase: 'SEMANTIC_TYPE_CHECK',
      error: 'Type mismatch: cannot assign string literal "bananas" to int variable x.',
      explanation:
        'Syntactically valid assignment AST (var = literal), but the compiler frontend semantic checker rejects incompatible types (int vs string).'
    };
  }

  throw new Error(`Unknown statement template kind "${kind}"`);
}

const CFG_PASS_ORDER = Object.freeze(['DCE', 'CONST_PROP', 'CONST_FOLD', 'BRANCH_PRUNE']);

export function createInitialCfgState() {
  return {
    round: 1,
    passIndex: 0,
    lastPass: null,
    nextPass: CFG_PASS_ORDER[0],
    changed: false,
    noChangeStreak: 0,
    done: false,
    changes: [],
    entry: 'B0',
    liveOut: ['Z'],
    blocks: [
      {
        id: 'B0',
        label: 'Entry',
        stmts: [
          { lhs: 'Z', expr: '0' },
          { lhs: 'X', expr: '3' },
          { lhs: '_t1', expr: 'X > 2' }
        ],
        branch: { cond: '_t1', trueTarget: 'B1', falseTarget: 'B2' },
        next: null
      },
      {
        id: 'B1',
        label: 'Then',
        stmts: [
          { lhs: 'Y', expr: 'X + 4' },
          { lhs: 'Z', expr: 'Y * 2' }
        ],
        branch: null,
        next: 'B3'
      },
      {
        id: 'B2',
        label: 'Else',
        stmts: [
          { lhs: 'W', expr: 'X + 10' },
          { lhs: 'Z', expr: 'W' }
        ],
        branch: null,
        next: 'B3'
      },
      {
        id: 'B3',
        label: 'Return Z',
        stmts: [],
        branch: null,
        next: null
      }
    ]
  };
}

function cloneCfgBlocks(blocks) {
  return (blocks || []).map((b) => ({
    id: b.id,
    label: b.label || b.id,
    stmts: (b.stmts || []).map((s) => ({ lhs: s.lhs, expr: String(s.expr) })),
    branch: b.branch ? { ...b.branch } : null,
    next: b.next ?? null
  }));
}

function extractCfgVars(expr) {
  return String(expr || '').match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g) || [];
}

function evalConstCfgExpr(expr) {
  const src = String(expr || '').trim();
  if (!src) return null;
  if (/[A-Za-z_]/.test(src)) return null;

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/><()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const m = src.slice(i).match(/^\d+/);
      tokens.push({ type: 'num', val: parseInt(m[0], 10) });
      i += m[0].length;
      continue;
    }
    return null;
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseLogicOr() {
    let left = parseLogicAnd();
    while (peek() && peek().type === 'op' && peek().val === '||') {
      consume();
      const right = parseLogicAnd();
      left = left || right ? 1 : 0;
    }
    return left;
  }

  function parseLogicAnd() {
    let left = parseEq();
    while (peek() && peek().type === 'op' && peek().val === '&&') {
      consume();
      const right = parseEq();
      left = left && right ? 1 : 0;
    }
    return left;
  }

  function parseEq() {
    let left = parseRel();
    while (peek() && peek().type === 'op' && (peek().val === '==' || peek().val === '!=')) {
      const op = consume().val;
      const right = parseRel();
      left = op === '==' ? (left === right ? 1 : 0) : (left !== right ? 1 : 0);
    }
    return left;
  }

  function parseRel() {
    let left = parseAdd();
    while (peek() && peek().type === 'op' && ['>', '<', '>=', '<='].includes(peek().val)) {
      const op = consume().val;
      const right = parseAdd();
      if (op === '>') left = left > right ? 1 : 0;
      else if (op === '<') left = left < right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else left = left <= right ? 1 : 0;
    }
    return left;
  }

  function parseAdd() {
    let left = parseMul();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = consume().val;
      const right = parseMul();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
      const op = consume().val;
      const right = parseUnary();
      if (op === '/' && right === 0) return null;
      left = op === '*' ? left * right : Math.trunc(left / right);
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && peek().val === '-') {
      consume();
      const v = parseUnary();
      return v === null ? null : -v;
    }
    if (peek() && peek().type === 'op' && peek().val === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === 'num') {
      consume();
      return tok.val;
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume();
      const v = parseLogicOr();
      if (!peek() || peek().val !== ')') return null;
      consume();
      return v;
    }
    return null;
  }

  try {
    const res = parseLogicOr();
    if (res === null || pos < tokens.length || !Number.isFinite(res)) return null;
    return res;
  } catch (e) {
    return null;
  }
}

function reachableBlockIds(blocks, entryId) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const visited = new Set();
  const queue = byId.has(entryId) ? [entryId] : [];
  if (queue.length > 0) visited.add(entryId);
  while (queue.length > 0) {
    const id = queue.shift();
    const b = byId.get(id);
    if (!b) continue;
    const succs = b.branch ? [b.branch.trueTarget, b.branch.falseTarget] : b.next ? [b.next] : [];
    for (const s of succs) {
      if (s && byId.has(s) && !visited.has(s)) {
        visited.add(s);
        queue.push(s);
      }
    }
  }
  return visited;
}

export function stepCfgOptimization(cfgState) {
  const base = cfgState && Array.isArray(cfgState.blocks) ? cfgState : createInitialCfgState();
  const blocks = cloneCfgBlocks(base.blocks);
  const entry = base.entry || (blocks[0] ? blocks[0].id : 'B0');
  const liveOut = Array.isArray(base.liveOut) ? [...base.liveOut] : ['Z'];

  if (base.done) {
    return {
      ...base,
      blocks,
      changed: false,
      changes: []
    };
  }

  const passIdx = Number.isInteger(base.passIndex) ? base.passIndex % CFG_PASS_ORDER.length : 0;
  const passName = base.nextPass && CFG_PASS_ORDER.includes(base.nextPass)
    ? base.nextPass
    : CFG_PASS_ORDER[passIdx];
  const round = Number.isInteger(base.round) ? base.round : 1;
  const changes = [];
  let nextBlocks = blocks;

  if (passName === 'DCE') {
    const reach = reachableBlockIds(blocks, entry);
    const removedBlocks = blocks.filter((b) => !reach.has(b.id)).map((b) => b.id);
    if (removedBlocks.length > 0) {
      changes.push(`Removed unreachable block(s): ${removedBlocks.join(', ')}`);
      nextBlocks = blocks.filter((b) => reach.has(b.id));
    }

    const byId = new Map(nextBlocks.map((b) => [b.id, b]));
    const liveInMap = new Map(nextBlocks.map((b) => [b.id, new Set()]));
    const liveOutMap = new Map(nextBlocks.map((b) => [b.id, new Set()]));

    let dfChanged = true;
    while (dfChanged) {
      dfChanged = false;
      for (let i = nextBlocks.length - 1; i >= 0; i--) {
        const b = nextBlocks[i];
        const succs = b.branch ? [b.branch.trueTarget, b.branch.falseTarget] : b.next ? [b.next] : [];
        const newOut = new Set();
        if (succs.length === 0) {
          liveOut.forEach((v) => newOut.add(v));
        } else {
          succs.forEach((s) => {
            const sIn = liveInMap.get(s);
            if (sIn) sIn.forEach((v) => newOut.add(v));
          });
        }
        const live = new Set(newOut);
        if (b.branch && b.branch.cond) {
          extractCfgVars(b.branch.cond).forEach((v) => live.add(v));
        }
        for (let k = b.stmts.length - 1; k >= 0; k--) {
          const st = b.stmts[k];
          live.delete(st.lhs);
          extractCfgVars(st.expr).forEach((v) => live.add(v));
        }
        const prevIn = liveInMap.get(b.id);
        if (
          live.size !== prevIn.size ||
          Array.from(live).some((v) => !prevIn.has(v))
        ) {
          liveInMap.set(b.id, live);
          liveOutMap.set(b.id, newOut);
          dfChanged = true;
        } else {
          liveOutMap.set(b.id, newOut);
        }
      }
    }

    nextBlocks.forEach((b) => {
      const live = new Set(liveOutMap.get(b.id));
      if (b.branch && b.branch.cond) {
        extractCfgVars(b.branch.cond).forEach((v) => live.add(v));
      }
      const kept = [];
      for (let k = b.stmts.length - 1; k >= 0; k--) {
        const st = b.stmts[k];
        if (!live.has(st.lhs)) {
          changes.push(`${b.id}: eliminated dead assignment "${st.lhs} = ${st.expr}"`);
        } else {
          kept.unshift(st);
          live.delete(st.lhs);
          extractCfgVars(st.expr).forEach((v) => live.add(v));
        }
      }
      b.stmts = kept;
    });
  } else if (passName === 'CONST_PROP') {
    const predsMap = new Map(nextBlocks.map((b) => [b.id, []]));
    nextBlocks.forEach((b) => {
      const succs = b.branch ? [b.branch.trueTarget, b.branch.falseTarget] : b.next ? [b.next] : [];
      succs.forEach((s) => {
        if (predsMap.has(s)) predsMap.get(s).push(b.id);
      });
    });

    const outEnv = new Map(nextBlocks.map((b) => [b.id, new Map()]));
    const inEnv = new Map(nextBlocks.map((b) => [b.id, new Map()]));
    const NAC = Symbol('NAC');

    let cpChanged = true;
    while (cpChanged) {
      cpChanged = false;
      for (const b of nextBlocks) {
        const preds = predsMap.get(b.id) || [];
        const merged = new Map();
        if (preds.length > 0) {
          const allKeys = new Set();
          preds.forEach((p) => {
            const pMap = outEnv.get(p);
            if (pMap) pMap.forEach((_, k) => allKeys.add(k));
          });
          allKeys.forEach((k) => {
            let val = undefined;
            for (const p of preds) {
              const pMap = outEnv.get(p);
              const pv = pMap ? pMap.get(k) : undefined;
              if (pv === undefined) continue;
              if (pv === NAC) {
                val = NAC;
                break;
              }
              if (val === undefined) val = pv;
              else if (val !== pv) {
                val = NAC;
                break;
              }
            }
            if (val !== undefined) merged.set(k, val);
          });
        }
        inEnv.set(b.id, merged);

        const cur = new Map(merged);
        b.stmts.forEach((st) => {
          const trimmed = st.expr.trim();
          if (/^-?\d+$/.test(trimmed)) {
            cur.set(st.lhs, Number(trimmed));
          } else {
            let subExpr = st.expr;
            cur.forEach((v, k) => {
              if (typeof v === 'number') {
                subExpr = subExpr.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
              }
            });
            if (/^-?\d+$/.test(subExpr.trim())) {
              cur.set(st.lhs, Number(subExpr.trim()));
            } else {
              cur.set(st.lhs, NAC);
            }
          }
        });

        const prevOut = outEnv.get(b.id);
        if (
          cur.size !== prevOut.size ||
          Array.from(cur.entries()).some(([k, v]) => prevOut.get(k) !== v)
        ) {
          outEnv.set(b.id, cur);
          cpChanged = true;
        }
      }
    }

    nextBlocks.forEach((b) => {
      const cur = new Map(inEnv.get(b.id));
      b.stmts.forEach((st) => {
        const before = st.expr;
        let after = before;
        cur.forEach((v, k) => {
          if (typeof v === 'number') {
            after = after.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
          }
        });
        if (after !== before) {
          st.expr = after;
          changes.push(`${b.id}: propagated constant in "${st.lhs} = ${before}" -> "${st.lhs} = ${after}"`);
        }
        if (/^-?\d+$/.test(after.trim())) {
          cur.set(st.lhs, Number(after.trim()));
        } else {
          cur.set(st.lhs, NAC);
        }
      });
      if (b.branch && b.branch.cond) {
        const beforeCond = b.branch.cond;
        let afterCond = beforeCond;
        cur.forEach((v, k) => {
          if (typeof v === 'number') {
            afterCond = afterCond.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
          }
        });
        if (afterCond !== beforeCond) {
          b.branch.cond = afterCond;
          changes.push(`${b.id}: propagated constant branch condition "${beforeCond}" -> "${afterCond}"`);
        }
      }
    });
  } else if (passName === 'CONST_FOLD') {
    nextBlocks.forEach((b) => {
      b.stmts.forEach((st) => {
        if (/^-?\d+$/.test(st.expr.trim())) return;
        const val = evalConstCfgExpr(st.expr);
        if (val !== null) {
          const prev = st.expr;
          st.expr = String(val);
          changes.push(`${b.id}: folded "${st.lhs} = ${prev}" -> "${st.lhs} = ${st.expr}"`);
        }
      });
      if (b.branch && b.branch.cond && !/^-?\d+$/.test(b.branch.cond.trim())) {
        const cVal = evalConstCfgExpr(b.branch.cond);
        if (cVal !== null) {
          const prev = b.branch.cond;
          b.branch.cond = String(cVal);
          changes.push(`${b.id}: folded branch condition "${prev}" -> "${cVal}"`);
        }
      }
    });
  } else if (passName === 'BRANCH_PRUNE') {
    nextBlocks.forEach((b) => {
      if (b.branch && /^-?\d+$/.test(String(b.branch.cond).trim())) {
        const condVal = Number(b.branch.cond);
        const taken = condVal !== 0;
        const chosen = taken ? b.branch.trueTarget : b.branch.falseTarget;
        const pruned = taken ? b.branch.falseTarget : b.branch.trueTarget;
        b.branch = null;
        b.next = chosen;
        changes.push(`${b.id}: pruned constant branch (${condVal}) -> always goto ${chosen} (dropped edge to ${pruned})`);
      }
    });
    const reach = reachableBlockIds(nextBlocks, entry);
    const dead = nextBlocks.filter((b) => !reach.has(b.id)).map((b) => b.id);
    if (dead.length > 0) {
      nextBlocks = nextBlocks.filter((b) => reach.has(b.id));
      changes.push(`Removed unreachable block(s): ${dead.join(', ')}`);
    }
  }

  const changed = changes.length > 0;
  const noChangeStreak = changed ? 0 : (base.noChangeStreak || 0) + 1;
  const nextPassIndex = (passIdx + 1) % CFG_PASS_ORDER.length;
  const nextRound = nextPassIndex === 0 ? round + 1 : round;
  const done = noChangeStreak >= CFG_PASS_ORDER.length;

  return {
    round: nextRound,
    passIndex: nextPassIndex,
    lastPass: passName,
    nextPass: CFG_PASS_ORDER[nextPassIndex],
    changed,
    noChangeStreak,
    done,
    changes,
    entry,
    liveOut,
    blocks: nextBlocks
  };
}
