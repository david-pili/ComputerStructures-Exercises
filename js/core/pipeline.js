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
    const faultStage = line.faultStage ? String(line.faultStage).trim().toUpperCase() : null;
    const irqCycle =
      line.irqCycle !== undefined && line.irqCycle !== null && Number.isInteger(Number(line.irqCycle))
        ? Number(line.irqCycle)
        : null;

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
      branchTaken,
      faultStage,
      irqCycle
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
  const faultMatch = commentText.match(/\bfault\s*:\s*(IF|RF|ALU|MEM)\b/i);
  const faultStage = faultMatch ? faultMatch[1].toUpperCase() : null;
  const irqMatch = commentText.match(/\birq\s*:\s*C(\d+)\b/i);
  const irqCycle = irqMatch ? Number(irqMatch[1]) : null;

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

  if (op === 'NOP' || op === 'HALT' || op === 'ILLOP') {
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
      isNop: op === 'NOP' || op === 'HALT',
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken,
      faultStage,
      irqCycle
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
      branchTaken,
      faultStage,
      irqCycle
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
      branchTaken,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
      branchTaken: false,
      faultStage,
      irqCycle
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
  {
    bypass = true,
    branchTakenPenalty = 1,
    branchPolicy = 'speculate',
    loadUseStall = true,
    irqCycles = []
  } = {}
) {
  const rawList = Array.isArray(program)
    ? program
    : String(program || '').split(/\r?\n/);

  const irqCyclesSet = new Set(
    (Array.isArray(irqCycles) ? irqCycles : [])
      .map((c) => Math.trunc(Number(c)))
      .filter((c) => Number.isInteger(c) && c >= 1)
  );

  rawList.forEach((item) => {
    if (typeof item === 'string') {
      const m = item.match(/(?:\/\/|;).*\birq\s*:\s*C(\d+)\b/i);
      if (m) irqCyclesSet.add(Number(m[1]));
    }
  });

  const instructions = rawList
    .map((item) => parsePipeInstr(item))
    .filter((item) => item !== null);

  instructions.forEach((instr) => {
    if (Number.isInteger(instr.irqCycle) && instr.irqCycle >= 1) {
      irqCyclesSet.add(instr.irqCycle);
    }
  });

  if (instructions.length === 0) {
    return {
      rows: [],
      numCycles: 0,
      executedCount: 0,
      stallCycles: 0,
      flushCycles: 0,
      corruptCycles: 0,
      cpi: 0,
      hazards: [],
      exceptions: []
    };
  }

  const effBranchPolicy = ['speculate', 'always-stall', 'delay-slot'].includes(String(branchPolicy))
    ? String(branchPolicy)
    : 'speculate';

  const penalty =
    effBranchPolicy === 'delay-slot'
      ? 0
      : effBranchPolicy === 'always-stall'
        ? 1
        : Math.max(0, Math.trunc(Number(branchTakenPenalty) || 0));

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
  let haltedByTrap = false;
  let pendingHandler = null;
  let cycle = 0;
  let stallCycles = 0;
  let flushCycles = 0;
  let corruptCycles = 0;
  const hazards = [];
  const exceptions = [];

  const maxCycles = instructions.length * 6 + penalty * instructions.length + 25;

  while (cycle < maxCycles) {
    const hasMoreReal = !haltedByTrap && nextInstrIdx < instructions.length;
    const anyInFlight = Boolean(stages.IF || stages.RF || stages.ALU || stages.MEM || stages.WB);
    if (!hasMoreReal && !anyInFlight && flushPending === 0 && !pendingHandler) {
      break;
    }

    cycle++;

    // Fill IF if empty
    let ifJustEntered = false;
    if (!stages.IF) {
      const rfBranchPending =
        !haltedByTrap &&
        stages.RF &&
        !stages.RF.isFlush &&
        !stages.RF.isMagicBne &&
        !stages.RF.isHandler &&
        stages.RF.instr.isBranch &&
        penalty > 0 &&
        !stages.RF.flushSpawned &&
        (effBranchPolicy === 'always-stall' || stages.RF.instr.branchTaken);

      if (pendingHandler) {
        const h = pendingHandler;
        pendingHandler = null;
        const hRowIdx = addRow(h.label, h.sublabel, false);
        stages.IF = {
          rowIdx: hRowIdx,
          instrIdx: null,
          instr: { asm: h.label, reads: [], writes: null, isLoad: false, isStore: false, isBranch: false, isNop: false },
          isFlush: false,
          isMagicBne: false,
          isHandler: true,
          flushSpawned: false
        };
        ifJustEntered = true;
      } else if (rfBranchPending) {
        stages.RF.flushSpawned = true;
        if (penalty > 1) flushPending += penalty - 1;
        const fRowIdx = addRow('[squashed]', 'PC+4', true);
        stages.IF = {
          rowIdx: fRowIdx,
          instrIdx: null,
          isFlush: true,
          isMagicBne: false,
          isHandler: false,
          branchSourceIdx: stages.RF.instrIdx
        };
        ifJustEntered = true;
      } else if (flushPending > 0 && !haltedByTrap) {
        flushPending--;
        const fRowIdx = addRow('[squashed]', 'wrong-path', true);
        stages.IF = {
          rowIdx: fRowIdx,
          instrIdx: null,
          isFlush: true,
          isMagicBne: false,
          isHandler: false,
          branchSourceIdx: null
        };
        ifJustEntered = true;
      } else if (!haltedByTrap && nextInstrIdx < instructions.length) {
        const iIdx = nextInstrIdx++;
        const instr = instructions[iIdx];
        const rIdx = addRow(instr.asm, `I${iIdx + 1}`, false);
        instrToRowIdx.set(iIdx, rIdx);
        stages.IF = {
          rowIdx: rIdx,
          instrIdx: iIdx,
          instr,
          isFlush: false,
          isMagicBne: false,
          isHandler: false,
          flushSpawned: false
        };
        ifJustEntered = true;
      }
    }

    // Evaluate RF hazards
    let rfStalled = false;
    const rfBypassNotes = [];
    const rfCorruptNotes = [];
    if (stages.RF && !stages.RF.isFlush && !stages.RF.isMagicBne && !stages.RF.isHandler) {
      const consumer = stages.RF;
      const producers = [
        { stageName: 'ALU', entry: stages.ALU },
        { stageName: 'MEM', entry: stages.MEM },
        { stageName: 'WB', entry: stages.WB }
      ];

      consumer.instr.reads.forEach((reg) => {
        for (let p = 0; p < producers.length; p++) {
          const { stageName, entry } = producers[p];
          if (!entry || entry.isFlush || entry.isMagicBne || entry.isHandler || entry.instr.writes === null) continue;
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
          } else if ((stageName === 'ALU' || stageName === 'MEM') && entry.instr.isLoad) {
            if (loadUseStall) {
              rfStalled = true;
              hazards.push({
                type: 'LOAD_USE',
                consumerIndex: consumer.instrIdx,
                producerIndex: entry.instrIdx,
                reg,
                producerStage: stageName,
                resolvedBy: 'STALL',
                cycle
              });
            } else {
              rfCorruptNotes.push({ reg, from: stageName });
              hazards.push({
                type: 'LOAD_USE_HAZARD_CORRUPT',
                consumerIndex: consumer.instrIdx,
                producerIndex: entry.instrIdx,
                reg,
                producerStage: stageName,
                resolvedBy: 'STALE_LOAD_DATA',
                cycle
              });
            }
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

      const branchCausesFlush =
        !rfStalled &&
        consumer.instr.isBranch &&
        penalty > 0 &&
        (effBranchPolicy === 'always-stall' || consumer.instr.branchTaken);

      if (branchCausesFlush) {
        hazards.push({
          type: 'CONTROL',
          consumerIndex: consumer.instrIdx,
          producerIndex: consumer.instrIdx,
          reg: consumer.instr.ra,
          producerStage: 'RF',
          resolvedBy: 'FLUSH',
          flushCycles: penalty,
          branchPolicy: effBranchPolicy,
          cycle
        });
      }
    }

    // Evaluate exceptions/interrupts in downstream-wins order: MEM > ALU > RF > IF
    const STAGE_CHECK_ORDER = ['MEM', 'ALU', 'RF', 'IF'];
    const matchingFaults = [];
    for (const sName of STAGE_CHECK_ORDER) {
      const entry = stages[sName];
      if (!entry || entry.isFlush || entry.isMagicBne || entry.isHandler) continue;
      const isStageFault = entry.instr.faultStage === sName;
      const isIrq = sName === 'IF' && irqCyclesSet.has(cycle);
      if (isStageFault || isIrq) {
        matchingFaults.push({ stage: sName, entry, isIrq: isIrq && !isStageFault });
      }
    }

    let winner = null;
    if (matchingFaults.length > 0) {
      winner = matchingFaults[0];
      const overridden = matchingFaults.slice(1).map((f) => ({
        stage: f.stage,
        instrIndex: f.entry.instrIdx,
        kind: f.isIrq ? 'IRQ' : 'FAULT'
      }));
      const winPos = ['IF', 'RF', 'ALU', 'MEM'].indexOf(winner.stage);
      ['IF', 'RF', 'ALU', 'MEM'].forEach((sName, idx) => {
        if (idx < winPos && stages[sName] && stages[sName].isMagicBne) {
          overridden.push({
            stage: sName,
            instrIndex: stages[sName].instrIdx,
            kind: 'PRIOR_TRAP_BNE'
          });
        }
      });

      exceptions.push({
        cycle,
        stage: winner.stage,
        instrIndex: winner.entry.instrIdx,
        kind: winner.isIrq ? 'IRQ' : 'FAULT',
        overridden,
        magicBne: true,
        xpWrite: true
      });
      hazards.push({
        type: winner.isIrq ? 'INTERRUPT' : 'EXCEPTION',
        consumerIndex: winner.entry.instrIdx,
        producerIndex: winner.entry.instrIdx,
        stage: winner.stage,
        resolvedBy: 'TRAP_BNE_FLUSH',
        overridden,
        cycle
      });
      haltedByTrap = true;
      flushPending = 0;
      pendingHandler = {
        label: winner.isIrq ? '[IRQ handler]' : '[trap handler]',
        sublabel: winner.isIrq ? '0x80000008' : '0x80000004'
      };
    }

    // Record cells for this cycle
    if (stages.WB) {
      if (stages.WB.isFlush) {
        flushCycles++;
        rows[stages.WB.rowIdx].cells.push({
          cycle,
          text: 'FLUSH',
          kind: 'flush',
          title: 'Annulled instruction (NOP)'
        });
      } else if (stages.WB.isMagicBne) {
        rows[stages.WB.rowIdx].cells.push({
          cycle,
          text: 'BNE→XP',
          kind: 'kernel',
          title: `${stages.WB.instr.asm} — Magic BNE commits XP <- PC+4`
        });
      } else if (stages.WB.isHandler) {
        rows[stages.WB.rowIdx].cells.push({
          cycle,
          text: 'WB',
          kind: 'kernel',
          title: `${stages.WB.instr.asm} — Handler Write Back`
        });
      } else {
        rows[stages.WB.rowIdx].cells.push({
          cycle,
          text: 'WB',
          kind: 'wb',
          title: `${stages.WB.instr.asm} — Write Back`
        });
      }
    }
    if (stages.MEM) {
      if (winner && winner.stage === 'MEM') {
        rows[stages.MEM.rowIdx].cells.push({
          cycle,
          text: 'MEM!',
          kind: 'err',
          title: `${stages.MEM.instr.asm} — Exception in MEM (rewritten to magic BNE: XP <- PC+4)`
        });
      } else if (stages.MEM.isFlush) {
        flushCycles++;
        rows[stages.MEM.rowIdx].cells.push({
          cycle,
          text: 'FLUSH',
          kind: 'flush',
          title: 'Annulled instruction (NOP)'
        });
      } else if (stages.MEM.isMagicBne) {
        rows[stages.MEM.rowIdx].cells.push({
          cycle,
          text: 'BNE',
          kind: 'kernel',
          title: `${stages.MEM.instr.asm} — Magic BNE (XP <- PC+4)`
        });
      } else if (stages.MEM.isHandler) {
        rows[stages.MEM.rowIdx].cells.push({
          cycle,
          text: 'MEM',
          kind: 'kernel',
          title: `${stages.MEM.instr.asm} — Handler Memory`
        });
      } else {
        rows[stages.MEM.rowIdx].cells.push({
          cycle,
          text: 'MEM',
          kind: 'mem',
          title: `${stages.MEM.instr.asm} — Memory`
        });
      }
    }
    if (stages.ALU) {
      if (winner && winner.stage === 'ALU') {
        rows[stages.ALU.rowIdx].cells.push({
          cycle,
          text: 'ALU!',
          kind: 'err',
          title: `${stages.ALU.instr.asm} — Exception in ALU (rewritten to magic BNE: XP <- PC+4)`
        });
      } else if (stages.ALU.isFlush) {
        flushCycles++;
        rows[stages.ALU.rowIdx].cells.push({
          cycle,
          text: 'FLUSH',
          kind: 'flush',
          title: 'Annulled instruction (NOP)'
        });
      } else if (stages.ALU.isMagicBne) {
        rows[stages.ALU.rowIdx].cells.push({
          cycle,
          text: 'BNE',
          kind: 'kernel',
          title: `${stages.ALU.instr.asm} — Magic BNE (XP <- PC+4)`
        });
      } else if (stages.ALU.isHandler) {
        rows[stages.ALU.rowIdx].cells.push({
          cycle,
          text: 'ALU',
          kind: 'kernel',
          title: `${stages.ALU.instr.asm} — Handler ALU`
        });
      } else {
        rows[stages.ALU.rowIdx].cells.push({
          cycle,
          text: 'ALU',
          kind: 'alu',
          title: `${stages.ALU.instr.asm} — Execute / ALU`
        });
      }
    }
    if (stages.RF) {
      if (winner && winner.stage === 'RF') {
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'RF!',
          kind: 'err',
          title: `${stages.RF.instr.asm} — Exception in RF (rewritten to magic BNE: XP <- PC+4)`
        });
      } else if (stages.RF.isFlush) {
        flushCycles++;
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'FLUSH',
          kind: 'flush',
          title: 'Annulled wrong-path instruction (NOP)'
        });
      } else if (stages.RF.isMagicBne) {
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'BNE',
          kind: 'kernel',
          title: `${stages.RF.instr.asm} — Magic BNE (XP <- PC+4)`
        });
      } else if (stages.RF.isHandler) {
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'RF',
          kind: 'kernel',
          title: `${stages.RF.instr.asm} — Handler Register Fetch`
        });
      } else if (rfStalled) {
        stallCycles++;
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'STALL',
          kind: 'stall',
          title: `${stages.RF.instr.asm} — Stalled in RF (RAW hazard)`
        });
      } else if (rfCorruptNotes.length > 0) {
        corruptCycles++;
        const corruptText = rfCorruptNotes.map((c) => `R${c.reg} in ${c.from}`).join(', ');
        rows[stages.RF.rowIdx].cells.push({
          cycle,
          text: 'STALE',
          kind: 'err',
          title: `${stages.RF.instr.asm} — STALE_LOAD_DATA (${corruptText}; LD data not ready until WB)`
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
      if (winner && winner.stage === 'IF') {
        rows[stages.IF.rowIdx].cells.push({
          cycle,
          text: winner.isIrq ? 'IRQ!' : 'IF!',
          kind: 'err',
          title: `${stages.IF.instr.asm} — ${winner.isIrq ? 'External IRQ' : 'Fetch fault'} in IF (rewritten to magic BNE: XP <- PC+4)`
        });
      } else if (stages.IF.isHandler) {
        rows[stages.IF.rowIdx].cells.push({
          cycle,
          text: 'IF',
          kind: 'kernel',
          title: `${stages.IF.instr.asm} — Fetch Trap Handler`
        });
      } else if (ifJustEntered) {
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
    if (winner) {
      const winPos = ['IF', 'RF', 'ALU', 'MEM'].indexOf(winner.stage);
      const advanceOrNull = (entry) => (entry && !entry.isFlush ? entry : null);
      const annul = (entry) => {
        if (!entry || entry.isFlush) return null;
        rows[entry.rowIdx].isSquashed = true;
        return { ...entry, isFlush: true, isMagicBne: false, isHandler: false };
      };
      const makeMagicBne = (entry) => ({
        ...entry,
        isFlush: false,
        isMagicBne: true,
        isHandler: false
      });

      stages.WB = winPos === 3 ? makeMagicBne(stages.MEM) : advanceOrNull(stages.MEM);
      stages.MEM =
        winPos === 2
          ? makeMagicBne(stages.ALU)
          : winPos > 2
            ? annul(stages.ALU)
            : advanceOrNull(stages.ALU);
      stages.ALU =
        winPos === 1
          ? makeMagicBne(stages.RF)
          : winPos > 1
            ? annul(stages.RF)
            : rfStalled
              ? null
              : advanceOrNull(stages.RF);
      stages.RF =
        winPos === 0
          ? makeMagicBne(stages.IF)
          : annul(stages.IF);
      stages.IF = null;
    } else {
      stages.WB = stages.MEM && !stages.MEM.isFlush ? stages.MEM : null;
      stages.MEM = stages.ALU && !stages.ALU.isFlush ? stages.ALU : null;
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
  }

  const executedCount = instructions.length;
  const cpi = executedCount > 0 ? (executedCount + stallCycles + flushCycles) / executedCount : 0;

  return {
    rows,
    numCycles: cycle,
    executedCount,
    stallCycles,
    flushCycles,
    corruptCycles,
    cpi,
    hazards,
    exceptions
  };
}
