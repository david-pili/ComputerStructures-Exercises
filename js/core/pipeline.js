/* Pure L15 5-stage Beta pipeline parser, hazard detector, and cycle schedule generator */

const REG_ALIASES = Object.freeze({
  BP: 27,
  LP: 28,
  SP: 29,
  XP: 30,
  ZERO: 31
});

const LOAD_OPS = new Set(['LD', 'LDR']);
const STORE_OPS = new Set(['ST']);
const BRANCH_OPS = new Set(['BEQ', 'BNE', 'BR', 'BF', 'BT']);
const JUMP_OPS = new Set(['JMP', 'CALL', 'RTN']);
const THREE_REG_OPS = new Set([
  'ADD', 'SUB', 'MUL', 'DIV', 'CMPEQ', 'CMPLT', 'CMPLE',
  'AND', 'OR', 'XOR', 'XNOR', 'SHL', 'SHR', 'SRA', 'SAR'
]);
const TWO_REG_IMM_OPS = new Set([
  'ADDC', 'SUBC', 'MULC', 'DIVC', 'CMPEQC', 'CMPLTC', 'CMPLEC',
  'ANDC', 'ORC', 'XORC', 'XNORC', 'SHLC', 'SHRC', 'SRAC', 'SARC'
]);

function parseRegToken(tok) {
  if (tok === null || tok === undefined) return null;
  if (typeof tok === 'number') {
    return Number.isInteger(tok) && tok >= 0 && tok <= 31 ? tok : null;
  }
  const s = String(tok).trim().toUpperCase();
  if (!s) return null;
  if (/^R(\d+)$/.test(s)) {
    const n = Number(s.slice(1));
    return n >= 0 && n <= 31 ? n : null;
  }
  if (s in REG_ALIASES) return REG_ALIASES[s];
  return null;
}

function uniqueValidRegs(regs) {
  const out = [];
  regs.forEach((r) => {
    if (Number.isInteger(r) && r >= 0 && r < 31 && !out.includes(r)) {
      out.push(r);
    }
  });
  return out;
}

function formatReg(r) {
  return r === null || r === undefined ? '' : `R${r}`;
}

/**
 * Parse a Beta assembly instruction string or structured instruction object
 * into a normalized pipeline instruction descriptor.
 */
export function parsePipeInstr(line) {
  if (line && typeof line === 'object') {
    const op = String(line.op || 'NOP').trim().toUpperCase();
    const ra = parseRegToken(line.ra);
    const rb = parseRegToken(line.rb);
    const rc = parseRegToken(line.rc);
    const isLoad = line.isLoad !== undefined ? Boolean(line.isLoad) : LOAD_OPS.has(op);
    const isStore = line.isStore !== undefined ? Boolean(line.isStore) : STORE_OPS.has(op);
    const isJump = line.isJump !== undefined ? Boolean(line.isJump) : JUMP_OPS.has(op);
    const isBranch =
      line.isBranch !== undefined
        ? Boolean(line.isBranch)
        : BRANCH_OPS.has(op) || isJump;
    const isNop = line.isNop !== undefined ? Boolean(line.isNop) : op === 'NOP';
    const branchTaken = Boolean(line.branchTaken);

    let reads;
    if (Array.isArray(line.reads)) {
      reads = uniqueValidRegs(line.reads.map(parseRegToken));
    } else if (isStore) {
      reads = uniqueValidRegs([rc, ra]);
    } else if (isLoad || isBranch || TWO_REG_IMM_OPS.has(op)) {
      reads = uniqueValidRegs([ra]);
    } else if (isNop) {
      reads = [];
    } else {
      reads = uniqueValidRegs([ra, rb]);
    }

    let writes;
    if (line.writes !== undefined) {
      const w = parseRegToken(line.writes);
      writes = w !== null && w !== 31 ? w : null;
    } else if (isStore || isNop) {
      writes = null;
    } else {
      writes = rc !== null && rc !== 31 ? rc : null;
    }

    let asm = line.asm;
    if (!asm) {
      if (isNop) asm = 'NOP';
      else if (isStore) asm = `${op}(${formatReg(rc ?? 31)}, 0, ${formatReg(ra ?? 31)})`;
      else if (isLoad) asm = `${op}(${formatReg(ra ?? 31)}, 0, ${formatReg(rc ?? 31)})`;
      else if (isBranch) asm = `${op}(${formatReg(ra ?? 31)}, target, ${formatReg(rc ?? 31)})`;
      else if (rb !== null) asm = `${op}(${formatReg(ra ?? 31)}, ${formatReg(rb)}, ${formatReg(rc ?? 31)})`;
      else asm = `${op}(${formatReg(ra ?? 31)}, 0, ${formatReg(rc ?? 31)})`;
    }

    return {
      asm: String(asm).trim(),
      op,
      ra,
      rb,
      rc,
      reads,
      writes,
      isLoad,
      isStore,
      isBranch,
      isJump,
      isNop,
      branchTaken
    };
  }

  const raw = String(line || '').trim();
  if (!raw) return null;

  let branchTaken = false;
  const commentMatch = raw.match(/(?:\/\/|;)(.*)$/);
  const commentText = commentMatch ? commentMatch[1] : '';
  if (/\btaken\b/i.test(commentText) && !/\bnot\s+taken\b/i.test(commentText)) {
    branchTaken = true;
  }

  let body = raw.replace(/(?:\/\/|;).*$/, '').trim();
  if (!body || body.startsWith('|')) return null;

  if (/\[taken\]/i.test(body)) {
    branchTaken = true;
    body = body.replace(/\[taken\]/gi, '').trim();
  }

  // Strip optional leading label: "loop: ADD(...)"
  const lblMatch = body.match(/^[A-Za-z_][A-Za-z0-9_]*\s*:\s*(.*)$/);
  if (lblMatch) {
    body = lblMatch[1].trim();
    if (!body) return null;
  }

  const parenMatch = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/);
  let op;
  let args = [];
  if (parenMatch) {
    op = parenMatch[1].toUpperCase();
    args = parenMatch[2]
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
  } else {
    const parts = body.split(/[\s,]+/).filter(Boolean);
    op = (parts[0] || '').toUpperCase();
    args = parts.slice(1);
  }

  if (op === 'NOP' || op === 'HALT') {
    return {
      asm: body,
      op,
      ra: null,
      rb: null,
      rc: null,
      reads: [],
      writes: null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: true,
      branchTaken: false
    };
  }

  if (op === 'LD') {
    const ra = args.length >= 3 ? parseRegToken(args[0]) : 31;
    const rc = args.length >= 3 ? parseRegToken(args[2]) : parseRegToken(args[1]);
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: true,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (op === 'LDR') {
    const ra = args.length >= 3 ? parseRegToken(args[0]) : 31;
    const rc = args.length >= 3 ? parseRegToken(args[2]) : parseRegToken(args[1]);
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: true,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (op === 'ST') {
    // MIT 6.004 Beta syntax: ST(Rc, const, Ra) -> reads Rc and Ra, writes NO register
    const rc = parseRegToken(args[0]);
    const ra = args.length >= 3 ? parseRegToken(args[2]) : 31;
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([rc, ra]),
      writes: null,
      isLoad: false,
      isStore: true,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (op === 'BR' || op === 'CALL') {
    const rc = op === 'CALL' ? 28 : args.length >= 2 ? parseRegToken(args[1]) : 31;
    return {
      asm: body,
      op,
      ra: 31,
      rb: null,
      rc,
      reads: [],
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: true,
      isJump: op === 'CALL',
      isNop: false,
      branchTaken
    };
  }

  if (op === 'BEQ' || op === 'BNE' || op === 'BF' || op === 'BT') {
    const ra = parseRegToken(args[0]);
    const rc = args.length >= 3 ? parseRegToken(args[2]) : 31;
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: true,
      isJump: false,
      isNop: false,
      branchTaken
    };
  }

  if (op === 'JMP' || op === 'RTN') {
    const ra = op === 'RTN' ? 28 : parseRegToken(args[0]);
    const rc = op === 'RTN' ? 31 : args.length >= 2 ? parseRegToken(args[1]) : 31;
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: true,
      isJump: true,
      isNop: false,
      branchTaken
    };
  }

  if (op === 'MOVE' || op === 'COM') {
    const ra = parseRegToken(args[0]);
    const rc = parseRegToken(args[1]);
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (op === 'NEG') {
    const rb = parseRegToken(args[0]);
    const rc = parseRegToken(args[1]);
    return {
      asm: body,
      op,
      ra: 31,
      rb,
      rc,
      reads: uniqueValidRegs([rb]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (op === 'CMOVE') {
    const rc = parseRegToken(args[1]);
    return {
      asm: body,
      op,
      ra: 31,
      rb: null,
      rc,
      reads: [],
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (TWO_REG_IMM_OPS.has(op) || op.endsWith('C')) {
    const ra = parseRegToken(args[0]);
    const rc = parseRegToken(args[2]);
    return {
      asm: body,
      op,
      ra,
      rb: null,
      rc,
      reads: uniqueValidRegs([ra]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  if (THREE_REG_OPS.has(op) || args.length >= 3) {
    const ra = parseRegToken(args[0]);
    const rb = parseRegToken(args[1]);
    const rc = parseRegToken(args[2]);
    return {
      asm: body,
      op,
      ra,
      rb,
      rc,
      reads: uniqueValidRegs([ra, rb]),
      writes: rc !== null && rc !== 31 ? rc : null,
      isLoad: false,
      isStore: false,
      isBranch: false,
      isJump: false,
      isNop: false,
      branchTaken: false
    };
  }

  throw new Error(`Unrecognized pipeline instruction: "${raw}"`);
}

/**
 * Simulate a 5-stage (IF, RF, ALU, MEM, WB) pipelined Beta schedule
 * with configurable bypassing, load-use stall, and branch-taken penalty.
 */
export function analyzePipelineHazards(
  program,
  { bypass = true, branchTakenPenalty = 1, loadUseStall = true } = {}
) {
  const rawList = Array.isArray(program)
    ? program
    : String(program || '').split(/\r?\n/);

  const instructions = rawList
    .map((item) => parsePipeInstr(item))
    .filter((item) => item !== null);

  if (instructions.length === 0) {
    return {
      rows: [],
      numCycles: 0,
      executedCount: 0,
      stallCycles: 0,
      flushCycles: 0,
      cpi: 0,
      hazards: []
    };
  }

  const penalty = Math.max(0, Math.trunc(Number(branchTakenPenalty) || 0));
  const rows = [];
  const instrToRowIdx = new Map();

  function addRow(label, sublabel, isSquashed = false) {
    const idx = rows.length;
    rows.push({ label, sublabel, isSquashed, cells: [] });
    return idx;
  }

  const stages = { IF: null, RF: null, ALU: null, MEM: null, WB: null };
  let nextInstrIdx = 0;
  let flushPending = 0;
  let cycle = 0;
  let stallCycles = 0;
  let flushCycles = 0;
  const hazards = [];

  const maxCycles = instructions.length * 6 + penalty * instructions.length + 20;

  while (cycle < maxCycles) {
    const hasMoreReal = nextInstrIdx < instructions.length;
    const anyInFlight = Boolean(stages.IF || stages.RF || stages.ALU || stages.MEM || stages.WB);
    if (!hasMoreReal && !anyInFlight && flushPending === 0) {
      break;
    }

    cycle++;

    // Fill IF if empty
    let ifJustEntered = false;
    if (!stages.IF) {
      const rfBranchPending =
        stages.RF &&
        !stages.RF.isFlush &&
        stages.RF.instr.isBranch &&
        stages.RF.instr.branchTaken &&
        penalty > 0 &&
        !stages.RF.flushSpawned;

      if (rfBranchPending) {
        stages.RF.flushSpawned = true;
        if (penalty > 1) flushPending += penalty - 1;
        const fRowIdx = addRow('[squashed]', 'PC+4', true);
        stages.IF = {
          rowIdx: fRowIdx,
          instrIdx: null,
          isFlush: true,
          branchSourceIdx: stages.RF.instrIdx
        };
        ifJustEntered = true;
      } else if (flushPending > 0) {
        flushPending--;
        const fRowIdx = addRow('[squashed]', 'wrong-path', true);
        stages.IF = {
          rowIdx: fRowIdx,
          instrIdx: null,
          isFlush: true,
          branchSourceIdx: null
        };
        ifJustEntered = true;
      } else if (nextInstrIdx < instructions.length) {
        const iIdx = nextInstrIdx++;
        const instr = instructions[iIdx];
        const rIdx = addRow(instr.asm, `I${iIdx + 1}`, false);
        instrToRowIdx.set(iIdx, rIdx);
        stages.IF = {
          rowIdx: rIdx,
          instrIdx: iIdx,
          instr,
          isFlush: false,
          flushSpawned: false
        };
        ifJustEntered = true;
      }
    }

    // Evaluate RF hazards
    let rfStalled = false;
    const rfBypassNotes = [];
    if (stages.RF && !stages.RF.isFlush) {
      const consumer = stages.RF;
      const producers = [
        { stageName: 'ALU', entry: stages.ALU },
        { stageName: 'MEM', entry: stages.MEM },
        { stageName: 'WB', entry: stages.WB }
      ];

      consumer.instr.reads.forEach((reg) => {
        for (let p = 0; p < producers.length; p++) {
          const { stageName, entry } = producers[p];
          if (!entry || entry.isFlush || entry.instr.writes === null) continue;
          if (entry.instr.writes !== reg) continue;

          if (!bypass) {
            rfStalled = true;
            hazards.push({
              type: entry.instr.isLoad ? 'LOAD_USE' : 'RAW',
              consumerIndex: consumer.instrIdx,
              producerIndex: entry.instrIdx,
              reg,
              producerStage: stageName,
              resolvedBy: 'STALL',
              cycle
            });
          } else if (stageName === 'ALU' && entry.instr.isLoad && loadUseStall) {
            rfStalled = true;
            hazards.push({
              type: 'LOAD_USE',
              consumerIndex: consumer.instrIdx,
              producerIndex: entry.instrIdx,
              reg,
              producerStage: 'ALU',
              resolvedBy: 'STALL',
              cycle
            });
          } else {
            const bypassKind = `BYPASS_${stageName}`;
            rfBypassNotes.push({ reg, from: stageName });
            hazards.push({
              type: 'RAW',
              consumerIndex: consumer.instrIdx,
              producerIndex: entry.instrIdx,
              reg,
              producerStage: stageName,
              resolvedBy: bypassKind,
              cycle
            });
          }
          break; // Most recent producer only for this source register
        }
      });

      if (!rfStalled && consumer.instr.isBranch && consumer.instr.branchTaken && penalty > 0) {
        hazards.push({
          type: 'CONTROL',
          consumerIndex: consumer.instrIdx,
          producerIndex: consumer.instrIdx,
          reg: consumer.instr.ra,
          producerStage: 'RF',
          resolvedBy: 'FLUSH',
          flushCycles: penalty,
          cycle
        });
      }
    }

    // Record cells for this cycle
    if (stages.WB) {
      rows[stages.WB.rowIdx].cells.push({
        cycle,
        text: 'WB',
        kind: 'wb',
        title: `${stages.WB.instr.asm} — Write Back`
      });
    }
    if (stages.MEM) {
      rows[stages.MEM.rowIdx].cells.push({
        cycle,
        text: 'MEM',
        kind: 'mem',
        title: `${stages.MEM.instr.asm} — Memory`
      });
    }
    if (stages.ALU) {
      rows[stages.ALU.rowIdx].cells.push({
        cycle,
        text: 'ALU',
        kind: 'alu',
        title: `${stages.ALU.instr.asm} — Execute / ALU`
      });
    }
    if (stages.RF) {
      if (stages.RF.isFlush) {
        flushCycles++;
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'FLUSH',
          kind: 'flush',
          title: 'Annulled wrong-path instruction (NOP)'
        });
      } else if (rfStalled) {
        stallCycles++;
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'STALL',
          kind: 'stall',
          title: `${stages.RF.instr.asm} — Stalled in RF (RAW hazard)`
        });
      } else if (rfBypassNotes.length > 0) {
        const noteText = rfBypassNotes.map((b) => `R${b.reg} from ${b.from}`).join(', ');
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'RF',
          kind: 'bypass',
          bypassFrom: rfBypassNotes.map((b) => b.from),
          title: `${stages.RF.instr.asm} — RF with bypass (${noteText})`
        });
      } else {
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'RF',
          kind: 'rf',
          title: `${stages.RF.instr.asm} — Register Fetch`
        });
      }
    }
    if (stages.IF) {
      if (ifJustEntered) {
        rows[stages.IF.rowIdx].cells.push({
          cycle,
          text: 'IF',
          kind: 'if',
          title: stages.IF.isFlush
            ? 'Speculative wrong-path fetch'
            : `${stages.IF.instr.asm} — Instruction Fetch`
        });
      } else {
        rows[stages.IF.rowIdx].cells.push({
          cycle,
          text: 'STALL',
          kind: 'stall',
          title: 'Stalled in IF behind RF hazard'
        });
      }
    }

    // Advance pipeline registers at clock edge
    stages.WB = stages.MEM;
    stages.MEM = stages.ALU;
    if (rfStalled) {
      stages.ALU = null; // Inject NOP bubble into ALU
    } else if (stages.RF && stages.RF.isFlush) {
      stages.ALU = null;
      stages.RF = stages.IF;
      stages.IF = null;
    } else {
      stages.ALU = stages.RF;
      stages.RF = stages.IF;
      stages.IF = null;
    }
  }

  const executedCount = instructions.length;
  const cpi = executedCount > 0 ? (executedCount + stallCycles + flushCycles) / executedCount : 0;

  return {
    rows,
    numCycles: cycle,
    executedCount,
    stallCycles,
    flushCycles,
    cpi,
    hazards
  };
}
