/* Exercise 1: Two-Pass Assembler & Symbol Table Stepper (c10s1v1 - c10s1v4) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { checkNumeric, pickRandom } from '../../core/math.js';
import { assembleBetaTwoPass } from '../../core/beta.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createChallengeGroup
} from '../../components/ui.js';

const PRESET_PROGRAMS = [
  {
    id: 'factorial',
    label: 'Lecture Factorial (c10s1v2)',
    desc: 'Classic factorial loop with symbol N = 12 and backward branch BNE(R1, loop, R31) of offset -3 words.',
    source: [
      '// Factorial in Beta UASM (c10s1v2)',
      'N = 12',
      'ADDC(R31, N, R1)',
      'ADDC(R31, 1, R0)',
      'loop: MUL(R0, R1, R0)',
      'SUBC(R1, 1, R1)',
      'BNE(R1, loop, R31)',
      'HALT()'
    ].join('\n')
  },
  {
    id: 'forward_macros',
    label: 'Forward Refs, . = 0x100 & Macros (c10s1v3)',
    desc: 'Origin directive . = 0x100, forward branches (BF, BR), data references (LD, ST), MOVE/CMOVE macros, and LONG(0xDEADBEEF).',
    source: [
      '// Forward references, . = 0x100, macros & LONG',
      '. = 0x100',
      'LD(val, R1)',
      'CMOVE(5, R2)',
      'CMPLT(R1, R2, R0)',
      'BF(R0, skip)',
      'MOVE(R2, R1)',
      'skip: ST(R1, result)',
      'BR(done)',
      'val: LONG(0xDEADBEEF)',
      'result: LONG(0)',
      'done: HALT()'
    ].join('\n')
  },
  {
    id: 'dot_expr',
    label: 'Dot Expressions & Alignment (c10s1v4)',
    desc: 'Uses "." to reserve an 8-byte buffer, computes k = . - arr at assembly time, and aligns WORD -> LONG with .align 4.',
    source: [
      '// Dot arithmetic, WORD, .align 4 & LDR',
      'start: BR(init)',
      'arr:',
      '. = . + 8',
      'k = . - arr',
      'init: CMOVE(k, R1)',
      'LDR(msg, R2)',
      'HALT()',
      'msg: WORD(0xBEEF)',
      '.align 4',
      'end_tag: LONG(0x12345678)'
    ].join('\n')
  },
  {
    id: 'break_undef',
    label: 'Break It: Undefined Forward Symbol',
    desc: 'Pass 1 reserves 4 bytes for BNE without checking operand symbols; Pass 2 fails when target_missing is absent from the Symbol Table.',
    variant: 'ghost',
    source: [
      '// Break It: Undefined forward-reference symbol',
      '. = 0x100',
      'CMOVE(4, R1)',
      'BNE(R1, target_missing, R31)',
      'HALT()'
    ].join('\n')
  },
  {
    id: 'break_range',
    label: 'Break It: Out-of-Range Branch Offset',
    desc: 'Jumping from 0x00000000 to 0x00020008 requires offset +32769 words, exceeding the 16-bit signed limit [-32768, 32767].',
    variant: 'ghost',
    source: [
      '// Break It: 16-bit signed branch offset overflow',
      'start: BR(far_label)',
      'NOP()',
      '. = 0x20008',
      'far_label: HALT()'
    ].join('\n')
  }
];

const OFFSET_CHALLENGES = [
  {
    id: 'ch_back',
    prompt: 'Assemble the backward-loop snippet below (. = 0x100). Find the address of label "loop" (hex or decimal) and the signed branch word offset encoded in BNE(R1, loop, R31).',
    targetLabel: 'loop',
    expectedAddr: 0x104,
    expectedOffset: -3,
    code: [
      '. = 0x100',
      'CMOVE(8, R1)',
      'loop: ADD(R0, R1, R0)',
      'SUBC(R1, 1, R1)',
      'BNE(R1, loop, R31)',
      'HALT()'
    ].join('\n')
  },
  {
    id: 'ch_fwd',
    prompt: 'Assemble the forward-branch snippet below (. = 0x200). Find the address of label "skip" (hex or decimal) and the signed branch word offset encoded in BF(R0, skip).',
    targetLabel: 'skip',
    expectedAddr: 0x214,
    expectedOffset: 3,
    code: [
      '. = 0x200',
      'CMPLT(R1, R2, R0)',
      'BF(R0, skip)',
      'ADDC(R1, 1, R1)',
      'MUL(R1, R2, R1)',
      'NOP()',
      'skip: ST(R1, 0x40, R31)'
    ].join('\n')
  },
  {
    id: 'ch_data',
    prompt: 'Assemble the snippet below (. = 0x40, with two LONG words before main). Find the address of label "main" (hex or decimal) and the signed branch word offset encoded in BR(main).',
    targetLabel: 'main',
    expectedAddr: 0x4c,
    expectedOffset: 2,
    code: [
      '. = 0x40',
      'BR(main)',
      'val: LONG(0xCAFEBABE)',
      'cnt: LONG(4)',
      'main: LD(val, R1)',
      'HALT()'
    ].join('\n')
  },
  {
    id: 'ch_spin',
    prompt: 'Assemble the tight loop snippet below (. = 0x80). Find the address of label "spin" (hex or decimal) and the signed branch word offset encoded in BR(spin).',
    targetLabel: 'spin',
    expectedAddr: 0x84,
    expectedOffset: -2,
    code: [
      '. = 0x80',
      'CMOVE(1, R3)',
      'spin: ADDC(R3, 1, R3)',
      'BR(spin)'
    ].join('\n')
  }
];

const DIAG_OPTIONS = [
  { value: 'pass1_dup', label: 'Pass 1 \u2014 Duplicate label definition' },
  { value: 'pass2_undef', label: 'Pass 2 \u2014 Undefined symbol reference' },
  { value: 'pass2_range', label: 'Pass 2 \u2014 16-bit branch offset out of [-32768, 32767]' },
  { value: 'ok', label: 'No error \u2014 Assembles cleanly' }
];

const DIAG_CHALLENGES = [
  {
    id: 'diag_undef',
    prompt: 'A program at . = 0x100 places BNE(R1, done_typo, R31) at PC = 0x104, and "done_typo" is never defined. Which pass detects this error, and what base address (PC + 4, in hex or decimal) would a branch at PC = 0x104 count from?',
    expectedPass: 'pass2_undef',
    numLabel: 'PC + 4:',
    numPlaceholder: 'e.g. 0x108',
    expectedNum: 0x108,
    hint: 'Pass 1 skips operand resolution to allow forward references; Pass 2 resolves symbols from PC + 4.'
  },
  {
    id: 'diag_range',
    prompt: 'A BR(far) instruction at PC = 0x00000000 targets "far" at 0x00020008. Which pass catches the failure, and what signed word offset does (target - (PC + 4)) / 4 compute?',
    expectedPass: 'pass2_range',
    numLabel: 'Word offset:',
    numPlaceholder: 'e.g. 32769',
    expectedNum: 32769,
    hint: 'Pass 2 computes (0x20008 - 4) / 4 = 32769 words, which exceeds +32767.'
  },
  {
    id: 'diag_dup',
    prompt: 'A source file defines "loop:" at PC = 0x10 and defines "loop:" again at PC = 0x24. Which pass catches the collision, and how many bytes does each Beta instruction advance "."?',
    expectedPass: 'pass1_dup',
    numLabel: 'Bytes / insn:',
    numPlaceholder: 'bytes',
    expectedNum: 4,
    hint: 'Pass 1 detects duplicate labels as soon as it inserts them into the Symbol Table.'
  },
  {
    id: 'diag_max_fwd',
    prompt: 'Starting at PC = 0x100, a forward branch uses the maximum positive 16-bit signed word offset (+32767) without overflowing. If a branch exceeds this limit, which pass catches it, and what is the maximum reachable forward target byte address from PC = 0x100 (hex or decimal)?',
    expectedPass: 'pass2_range',
    numLabel: 'Max target addr:',
    numPlaceholder: 'e.g. 0x20100',
    expectedNum: 0x20100,
    hint: 'Max target = PC + 4 + 4 * 32767 = 0x104 + 0x1FFFC = 0x20100.'
  }
];

function fmtHex(val, digits = 8) {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

function stripLineComment(raw) {
  const s = String(raw || '');
  if (/^\s*\|/.test(s)) return '';
  const sl = s.indexOf('//');
  const sc = s.indexOf(';');
  let cut = s.length;
  if (sl !== -1) cut = Math.min(cut, sl);
  if (sc !== -1) cut = Math.min(cut, sc);
  return s.slice(0, cut).trim();
}

function extractLineLabels(raw) {
  let body = stripLineComment(raw);
  const labels = [];
  while (true) {
    const m = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
    if (!m) break;
    labels.push(m[1]);
    body = m[2].trim();
  }
  const defMatch = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
  const symdef = defMatch ? defMatch[1] : null;
  return { labels, symdef, body };
}

function extractReferencedIds(raw) {
  const { body } = extractLineLabels(raw);
  if (!body) return new Set();
  const ids = body.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
  return new Set(ids);
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let activePresetId = PRESET_PROGRAMS[0].id;
  let asmResult = null;
  let activeLineIndices = [];
  let stepIndex = 0; // 0 = init, 1..K = Pass 1, K+1 = Transition, K+2..2K+1 = Pass 2

  let curOffsetChallenge = OFFSET_CHALLENGES[0];
  let curDiagChallenge = DIAG_CHALLENGES[0];

  /* ------------------------------------------------------------------------
   * Persistent Program Selector & Editable Source Textarea
   * ------------------------------------------------------------------------ */
  const presetSelect = el(
    'select',
    { id: 'l10a-preset-select', 'aria-label': 'Select UASM program preset' },
    [
      ...PRESET_PROGRAMS.map((p) => el('option', { value: p.id, textContent: p.label })),
      el('option', { value: '', textContent: 'Custom / Edited Source', disabled: 'disabled' })
    ]
  );

  const presetBtnMap = new Map();
  const presetToolbar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label', for: 'l10a-preset-select' }, [
      el('strong', { textContent: 'Program:' }),
      presetSelect
    ]),
    ...PRESET_PROGRAMS.map((p) => {
      const b = btn(
        p.id.startsWith('break') ? p.label : p.label.split(' (')[0],
        () => loadPreset(p.id),
        { variant: p.variant || undefined, active: p.id === activePresetId }
      );
      presetBtnMap.set(p.id, b);
      return b;
    })
  ]);

  const sourceArea = el('textarea', {
    id: 'l10a-asm-editor',
    className: 'asm-editor',
    spellcheck: 'false',
    'aria-label': 'Beta UASM assembly source editor'
  });
  sourceArea.value = PRESET_PROGRAMS[0].source;

  const presetDesc = el('div', { className: 'text-sm text-muted mt-xs' });
  const editorCard = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Beta UASM Source (Editable)' }),
    sourceArea,
    el('div', {
      className: 'text-sm text-muted mt-xs',
      textContent: 'Syntax: // comments, SYM = expr, label:, . = expr, .align 4, WORD(...), LONG(...), Beta opcodes & macros (MOVE, CMOVE, BR, BF, BT, CALL, RTN, NOP, HALT).'
    }),
    presetDesc
  ]);

  /* ------------------------------------------------------------------------
   * Dynamic Output Containers
   * ------------------------------------------------------------------------ */
  const formulaBox = createFormulaBox();
  const stats = createStatCards();
  const diagBanner = el('div', { className: 'feedback' });
  const symbolPanelBody = el('div');
  const asmTableWrap = el('div');

  const stepper = createStepperControls({
    intervalMs: 650,
    showBack: true,
    onStep: () => {
      const maxStep = getMaxStep();
      if (stepIndex < maxStep) {
        stepIndex++;
        if (stepIndex >= maxStep) stepper.stop();
        renderStepperView();
      } else {
        stepper.stop();
        syncStepperControls();
      }
    },
    onBack: () => {
      stepper.stop();
      if (stepIndex > 0) {
        stepIndex--;
        renderStepperView();
      }
    },
    onReset: () => {
      stepper.stop();
      stepIndex = 0;
      renderStepperView();
    }
  });

  const runAllBtn = btn('Assemble All', () => {
    stepper.stop();
    stepIndex = getMaxStep();
    renderStepperView();
  });

  const stepControlsRow = el('div', { className: 'toolbar' }, [
    stepper.el,
    runAllBtn
  ]);

  const symbolCard = el('div', { className: 'panel mt-sm' }, [
    el('div', { className: 'panel-title', textContent: 'Symbol Table' }),
    symbolPanelBody
  ]);

  const leftCol = el('div', null, [editorCard, symbolCard]);
  const rightCol = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Two-Pass Assembly Trace & Machine Code' }),
    asmTableWrap
  ]);
  const asmLayout = el('div', { className: 'asm-layout' }, [leftCol, rightCol]);

  /* ------------------------------------------------------------------------
   * Assembly & Stepper Logic
   * ------------------------------------------------------------------------ */
  function getMaxStep() {
    const k = activeLineIndices.length;
    return k === 0 ? 0 : 2 * k + 1;
  }

  function reassembleSource() {
    stepper.stop();
    asmResult = assembleBetaTwoPass(sourceArea.value);
    activeLineIndices = [];
    asmResult.pass1.forEach((row, idx) => {
      const { labels, symdef, body } = extractLineLabels(row.raw);
      if (labels.length > 0 || symdef || body.length > 0) {
        activeLineIndices.push(idx);
      }
    });
    stepIndex = 0;
    const preset = PRESET_PROGRAMS.find((p) => p.id === activePresetId);
    presetDesc.textContent = preset
      ? preset.desc
      : 'Custom source edited in browser — step through Pass 1 and Pass 2 to inspect symbol resolution.';
    renderStepperView();
  }

  function loadPreset(presetId) {
    const preset = PRESET_PROGRAMS.find((p) => p.id === presetId);
    if (!preset) return;
    activePresetId = preset.id;
    presetSelect.value = preset.id;
    presetBtnMap.forEach((b, id) => b.classList.toggle('btn-active', id === activePresetId));
    sourceArea.value = preset.source;
    reassembleSource();
  }

  presetSelect.addEventListener('change', () => {
    if (presetSelect.value) loadPreset(presetSelect.value);
  });
  sourceArea.addEventListener('input', () => {
    activePresetId = null;
    presetSelect.value = '';
    presetBtnMap.forEach((b) => b.classList.remove('btn-active'));
    reassembleSource();
  });

  function getPhaseInfo() {
    const k = activeLineIndices.length;
    if (k === 0) {
      return { phase: 'empty', k, p1RevealedCount: 0, p2RevealedCount: 0, activeLineIdx: -1 };
    }
    if (stepIndex === 0) {
      return { phase: 'init', k, p1RevealedCount: 0, p2RevealedCount: 0, activeLineIdx: -1 };
    }
    if (stepIndex <= k) {
      return {
        phase: 'pass1',
        k,
        p1RevealedCount: stepIndex,
        p2RevealedCount: 0,
        activeLineIdx: activeLineIndices[stepIndex - 1],
        stepInPhase: stepIndex
      };
    }
    if (stepIndex === k + 1) {
      return {
        phase: 'transition',
        k,
        p1RevealedCount: k,
        p2RevealedCount: 0,
        activeLineIdx: -1
      };
    }
    const p2Count = stepIndex - (k + 1);
    return {
      phase: p2Count >= k ? 'done' : 'pass2',
      k,
      p1RevealedCount: k,
      p2RevealedCount: p2Count,
      activeLineIdx: activeLineIndices[p2Count - 1],
      stepInPhase: p2Count
    };
  }

  function buildSymbolEntries(p1RevealedCount) {
    const entries = [];
    const seen = new Set();
    for (let i = 0; i < p1RevealedCount; i++) {
      const lineIdx = activeLineIndices[i];
      const p1 = asmResult.pass1[lineIdx];
      const p2 = asmResult.pass2[lineIdx];
      const { labels, symdef } = extractLineLabels(p1.raw);
      labels.forEach((lbl) => {
        if (!seen.has(lbl) && Object.prototype.hasOwnProperty.call(asmResult.symbols, lbl)) {
          seen.add(lbl);
          entries.push({
            name: lbl,
            value: asmResult.symbols[lbl],
            kind: 'label',
            lineNo: p1.lineNo
          });
        }
      });
      if (symdef && !seen.has(symdef) && Object.prototype.hasOwnProperty.call(asmResult.symbols, symdef) && !p2.error) {
        seen.add(symdef);
        entries.push({
          name: symdef,
          value: asmResult.symbols[symdef],
          kind: 'const',
          lineNo: p1.lineNo
        });
      }
    }
    return entries;
  }

  function syncStepperControls() {
    const maxStep = getMaxStep();
    const { phase, k } = getPhaseInfo();
    let stepLabel = 'Step';
    if (maxStep === 0) stepLabel = 'Step';
    else if (phase === 'init') stepLabel = 'Start Pass 1';
    else if (phase === 'pass1' && stepIndex < k) stepLabel = `Pass 1 (${stepIndex + 1}/${k})`;
    else if (phase === 'pass1' && stepIndex === k) stepLabel = 'Pass 1 \u2192 Pass 2';
    else if (phase === 'transition') stepLabel = 'Start Pass 2';
    else if (phase === 'pass2') stepLabel = `Pass 2 (${stepIndex - k}/${k})`;
    else stepLabel = 'Complete';

    stepper.sync({
      stepLabel,
      stepDisabled: maxStep === 0 || stepIndex >= maxStep,
      backDisabled: stepIndex <= 0,
      playDisabled: maxStep === 0,
      atEnd: maxStep > 0 && stepIndex >= maxStep
    });
    runAllBtn.disabled = maxStep === 0 || stepIndex >= maxStep;
  }

  function renderFormulaAndDiag(info, symEntries) {
    const { phase, k, activeLineIdx, p1RevealedCount, p2RevealedCount } = info;
    if (phase === 'empty') {
      setFeedback(diagBanner, null, 'Source editor is empty. Enter Beta UASM instructions or select a preset.');
      formulaBox.update(['No statements to assemble.']);
      return;
    }

    if (phase === 'init') {
      diagBanner.className = 'feedback';
      diagBanner.textContent = '';
      formulaBox.update([
        'Initial state: $. = \\text{0x00000000}$, user symbols $= \\emptyset$ (registers $R_0\\text{--}R_{31}$ preloaded).',
        'Press Step to begin Pass 1 address assignment and Symbol Table construction.'
      ]);
      return;
    }

    if (phase === 'pass1') {
      const p1 = asmResult.pass1[activeLineIdx];
      const p2 = asmResult.pass2[activeLineIdx];
      const nextPc = (p1.pc + p1.size) >>> 0;
      const errMsg = p2 && p2.error && asmResult.pass1Errors.includes(p2.error) ? p2.error : null;

      if (errMsg) {
        setFeedback(diagBanner, false, `Pass 1 Error on Line ${p1.lineNo}: ${errMsg}`);
        formulaBox.update([
          el('div', null, [
            `Pass 1 (Line ${p1.lineNo}): `,
            el('span', { className: 'badge-err', textContent: errMsg })
          ]),
          `Location counter remains $. = \\text{${fmtHex(nextPc)}}$.`
        ]);
      } else {
        setFeedback(
          diagBanner,
          null,
          `Pass 1 (${p1RevealedCount}/${k}) \u2014 Line ${p1.lineNo}: ${p1.action}.`
        );
        const pcExpr =
          p1.size > 0
            ? `$._{\\text{line}} = \\text{${fmtHex(p1.pc)}},\\quad ._{\\text{next}} = \\text{${fmtHex(p1.pc)}} + ${p1.size} = \\text{${fmtHex(nextPc)}}$`
            : `$. = \\text{${fmtHex(nextPc)}}$`;
        formulaBox.update([
          el('div', null, [
            `Pass 1 (Line ${p1.lineNo}): `,
            el('code', { textContent: p1.action })
          ]),
          pcExpr
        ]);
      }
      return;
    }

    if (phase === 'transition') {
      if (asmResult.pass1Errors.length > 0) {
        setFeedback(
          diagBanner,
          false,
          `Pass 1 complete with ${asmResult.pass1Errors.length} error(s): ${asmResult.pass1Errors[0]}. Resetting "." to 0x00000000 for Pass 2.`
        );
      } else {
        setFeedback(
          diagBanner,
          true,
          `Pass 1 complete! ${symEntries.length} user symbol(s) locked into the Symbol Table. Resetting "." to 0x00000000 for Pass 2.`
        );
      }
      formulaBox.update([
        'Pass 1 $\\to$ Pass 2 Transition: Symbol Table finalized; all forward-reference addresses are now known.',
        'Reset location counter $. = \\text{0x00000000}$ and step Pass 2 to resolve symbols and emit 32-bit machine words.'
      ]);
      return;
    }

    // Pass 2 or Done
    const p1 = asmResult.pass1[activeLineIdx];
    const p2 = asmResult.pass2[activeLineIdx];
    const errorsSeen = activeLineIndices
      .slice(0, p2RevealedCount)
      .map((idx) => asmResult.pass2[idx].error)
      .filter(Boolean);

    if (p2.error) {
      setFeedback(diagBanner, false, `Pass 2 Error \u2014 ${p2.error}`);
      const rangeMatch = p2.error.match(/Branch offset (-?\d+) \((0x[0-9A-F]+)\)/i);
      if (rangeMatch) {
        const off = rangeMatch[1];
        const tgt = rangeMatch[2];
        const pcPlus4 = fmtHex((p2.pc + 4) >>> 0);
        formulaBox.update([
          `Pass 2 (Line ${p2.lineNo}, $\\text{PC} = \\text{${fmtHex(p2.pc)}}$): $\\text{offset} = \\dfrac{\\text{${tgt}} - (\\text{${fmtHex(p2.pc)}} + 4)}{4} = \\dfrac{\\text{${tgt}} - \\text{${pcPlus4}}}{4} = ${off}$`,
          `Error: $|${off}|$ lies outside 16-bit signed range $[-32768,\\; 32767]$.`
        ]);
      } else {
        formulaBox.update([
          `Pass 2 (Line ${p2.lineNo}, $\\text{PC} = \\text{${fmtHex(p2.pc)}}$): symbol resolution failed.`,
          el('div', null, [
            'Error: ',
            el('span', { className: 'badge-err', textContent: p2.error })
          ])
        ]);
      }
      return;
    }

    if (phase === 'done') {
      if (errorsSeen.length > 0) {
        setFeedback(
          diagBanner,
          false,
          `Assembly finished with ${errorsSeen.length} error(s): ${errorsSeen[0]}`
        );
      } else {
        const emittedCount = asmResult.pass2.filter((r) => r.word !== null).length;
        setFeedback(
          diagBanner,
          true,
          `Assembly complete! ${emittedCount} word(s) emitted with 0 errors.`
        );
      }
    } else {
      setFeedback(
        diagBanner,
        null,
        `Pass 2 (${p2RevealedCount}/${k}) \u2014 Line ${p2.lineNo}: ${p2.asm || p1.action}.`
      );
    }

    if (p2.word === null) {
      formulaBox.update([
        el('div', null, [
          `Pass 2 (Line ${p2.lineNo}): directive/definition (`,
          el('code', { textContent: p1.action }),
          ') \u2014 no machine word emitted.'
        ]),
        `Current address $. = \\text{${fmtHex((p1.pc + p1.size) >>> 0)}}$.`
      ]);
      return;
    }

    const offsetMatch = p2.formula.match(/^offset = \((0x[0-9A-F]+) - \((0x[0-9A-F]+) \+ 4\)\) \/ 4 = (-?\d+)$/);
    if (offsetMatch) {
      const tgt = offsetMatch[1];
      const pcStr = offsetMatch[2];
      const off = Number(offsetMatch[3]);
      const pcPlus4 = fmtHex((p2.pc + 4) >>> 0);
      const imm16Hex = fmtHex(off & 0xffff, 4);
      formulaBox.update([
        `Pass 2 Branch/LDR (Line ${p2.lineNo}, $\\text{PC} = \\text{${pcStr}}$): $\\text{offset} = \\dfrac{\\text{${tgt}} - (\\text{${pcStr}} + 4)}{4} = \\dfrac{\\text{${tgt}} - \\text{${pcPlus4}}}{4} = ${off}$`,
        el('div', null, [
          `16-bit signed literal $= \\text{${imm16Hex}}$ (`,
          el('code', { textContent: p2.asm }),
          `) $\\implies \\text{word} = \\text{${p2.hex}}$`
        ])
      ]);
    } else {
      formulaBox.update([
        el('div', null, [
          `Pass 2 Encode (Line ${p2.lineNo}, $\\text{PC} = \\text{${fmtHex(p2.pc)}}$): `,
          el('code', { textContent: p2.asm })
        ]),
        el('div', null, [
          el('code', { textContent: p2.formula }),
          ` $\\implies \\text{word} = \\text{${p2.hex}}$`
        ])
      ]);
    }
  }

  function renderStats(info, symEntries) {
    const { phase, k, p1RevealedCount, p2RevealedCount } = info;
    let phaseLabel = 'Idle';
    if (phase === 'init') phaseLabel = 'Ready (0/' + k + ')';
    else if (phase === 'pass1') phaseLabel = `Pass 1 (${p1RevealedCount}/${k})`;
    else if (phase === 'transition') phaseLabel = 'Pass 1 \u2192 2';
    else if (phase === 'pass2') phaseLabel = `Pass 2 (${p2RevealedCount}/${k})`;
    else if (phase === 'done') phaseLabel = 'Complete';

    let totalWords = 0;
    let emittedWords = 0;
    let visibleErrors = 0;
    activeLineIndices.forEach((lineIdx, idx) => {
      const p2 = asmResult.pass2[lineIdx];
      const p1 = asmResult.pass1[lineIdx];
      if (p1.size > 0) totalWords++;
      if (idx < p2RevealedCount && p2.word !== null) emittedWords++;
      const isP1Err = idx < p1RevealedCount && p2.error && asmResult.pass1Errors.includes(p2.error);
      const isP2Err = idx < p2RevealedCount && p2.error;
      if (isP1Err || isP2Err) visibleErrors++;
    });

    stats.update([
      { label: 'Phase', value: phaseLabel },
      { label: 'User Symbols', value: String(symEntries.length) },
      { label: 'Words Emitted', value: `${emittedWords} / ${totalWords}` },
      { label: 'Errors Detected', value: String(visibleErrors) }
    ]);
  }

  function renderSymbolTable(info, symEntries) {
    symbolPanelBody.innerHTML = '';
    const { phase, activeLineIdx } = info;

    let newestLineNo = -1;
    let referencedNames = new Set();
    if (phase === 'pass1' && activeLineIdx >= 0) {
      newestLineNo = asmResult.pass1[activeLineIdx].lineNo;
    } else if ((phase === 'pass2' || phase === 'done') && activeLineIdx >= 0) {
      referencedNames = extractReferencedIds(asmResult.pass1[activeLineIdx].raw);
    }

    if (symEntries.length === 0) {
      symbolPanelBody.append(
        el('div', {
          className: 'text-sm text-muted',
          textContent: 'No user symbols defined yet. Step Pass 1 to populate labels and constants.'
        })
      );
    } else {
      const wrap = el('div', { className: 'symbol-table' });
      symEntries.forEach((sym) => {
        const isHighlighted =
          (phase === 'pass1' && sym.lineNo === newestLineNo) ||
          ((phase === 'pass2' || phase === 'done') && referencedNames.has(sym.name));
        const valText =
          sym.kind === 'label'
            ? `${fmtHex(sym.value)} (${sym.value})`
            : `${sym.value} (${fmtHex(sym.value, 4)})`;
        wrap.append(
          el('span', { className: isHighlighted ? 'gate-pill active' : 'symbol-badge' }, [
            el('span', { textContent: sym.name }),
            el('span', { className: 'text-muted', textContent: `= ${valText}` })
          ])
        );
      });
      symbolPanelBody.append(wrap);
    }

    symbolPanelBody.append(
      el('div', {
        className: 'text-sm text-muted mt-xs',
        textContent: 'Preloaded register symbols: R0\u2013R31 (0\u201331), BP=27, LP=28, SP=29, XP=30, ZERO=31.'
      })
    );
  }

  function renderAsmTable(info) {
    asmTableWrap.innerHTML = '';
    const { p1RevealedCount, p2RevealedCount, activeLineIdx } = info;
    const p1DoneSet = new Set(activeLineIndices.slice(0, p1RevealedCount));
    const p2DoneSet = new Set(activeLineIndices.slice(0, p2RevealedCount));

    const tbl = el('table', { className: 'data-table asm-table' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: '#' }),
          el('th', { textContent: 'PC (.)' }),
          el('th', { textContent: 'Source' }),
          el('th', { textContent: 'Pass 1 Action' }),
          el('th', { textContent: 'Pass 2 Expansion / Status' }),
          el('th', { textContent: '32-Bit Hex' })
        ])
      ])
    );

    const tbody = el('tbody');
    asmResult.pass1.forEach((p1, idx) => {
      const p2 = asmResult.pass2[idx];
      const p1Done = p1DoneSet.has(idx);
      const p2Done = p2DoneSet.has(idx);
      const isActive = idx === activeLineIdx;
      const isP1Err = p1Done && p2.error && asmResult.pass1Errors.includes(p2.error);
      const isP2Err = p2Done && Boolean(p2.error);

      let rowClass = '';
      if (isP1Err || isP2Err) rowClass = 'asm-row-err';
      else if (isActive) rowClass = 'asm-row-active';

      const pcCell = !p1Done
        ? '\u2014'
        : p1.action === 'blank / comment'
        ? ''
        : fmtHex(p1.pc);

      const p1Cell = !p1Done
        ? '\u2014'
        : p1.action === 'blank / comment'
        ? 'comment'
        : p1.action;

      let p2CellNode;
      let hexCell = '\u2014';
      if (!p2Done) {
        p2CellNode = el('span', { className: 'text-muted', textContent: '\u2014' });
      } else if (p2.error) {
        p2CellNode = el('span', { className: 'badge-err', textContent: p2.error });
        hexCell = 'ERR';
      } else if (p2.word !== null) {
        p2CellNode = el('span', { className: 'mono text-sm', textContent: p2.asm });
        hexCell = p2.hex;
      } else {
        p2CellNode = el('span', { className: 'text-muted text-sm', textContent: p1.action === 'blank / comment' ? '' : 'no output' });
        hexCell = '';
      }

      const tr = el('tr', rowClass ? { className: rowClass } : null, [
        el('td', { className: 'mono text-muted text-sm', textContent: String(p1.lineNo) }),
        el('td', { className: 'asm-pc text-sm', textContent: pcCell }),
        el('td', { className: 'mono text-sm', textContent: p1.raw }),
        el('td', { className: 'asm-formula', textContent: p1Cell }),
        el('td', null, [p2CellNode]),
        el('td', { className: isP2Err ? 'asm-hex badge-err' : 'asm-hex text-sm', textContent: hexCell })
      ]);
      tbody.append(tr);
    });
    tbl.append(tbody);
    asmTableWrap.append(tbl);
  }

  function renderStepperView() {
    const info = getPhaseInfo();
    const symEntries = buildSymbolEntries(info.p1RevealedCount);
    syncStepperControls();
    renderFormulaAndDiag(info, symEntries);
    renderStats(info, symEntries);
    renderSymbolTable(info, symEntries);
    renderAsmTable(info);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 items aligned 1-to-1 with .concepts-box)
   * ------------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges',
    requiredKeys: ['branch', 'diag'],
    onNewProblems: () => {
      const otherOff = OFFSET_CHALLENGES.filter((c) => c.id !== curOffsetChallenge.id);
      curOffsetChallenge = pickRandom(otherOff);
      const otherDiag = DIAG_CHALLENGES.filter((d) => d.id !== curDiagChallenge.id);
      curDiagChallenge = pickRandom(otherDiag);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const ch1 = curOffsetChallenge;
    const ch2 = curDiagChallenge;

    const addrInput = el('input', {
      type: 'text',
      placeholder: 'e.g. 0x104',
      className: 'input-sm',
      'aria-label': 'Label address'
    });
    const offInput = el('input', {
      type: 'text',
      placeholder: 'words',
      className: 'input-xs',
      'aria-label': 'Signed branch word offset'
    });

    const diagSelect = el(
      'select',
      { 'aria-label': 'Pass and error type' },
      [
        el('option', { value: '', textContent: '-- Select pass & cause --' }),
        ...DIAG_OPTIONS.map((o) => el('option', { value: o.value, textContent: o.label }))
      ]
    );
    const diagNumInput = el('input', {
      type: 'text',
      placeholder: ch2.numPlaceholder,
      className: 'input-sm',
      'aria-label': ch2.numLabel
    });

    const ch1Prompt = el('div', null, [
      el('div', { textContent: ch1.prompt }),
      el('pre', { className: 'mono-block mt-xs', textContent: ch1.code })
    ]);

    challenges.setItems([
      {
        key: 'branch',
        prompt: ch1Prompt,
        controls: [
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: `${ch1.targetLabel} addr:` }),
            addrInput
          ]),
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'offset (words):' }),
            offInput
          ])
        ],
        extraButtons: [
          btn('Load into Assembler', () => {
            activePresetId = null;
            presetSelect.value = '';
            presetBtnMap.forEach((b) => b.classList.remove('btn-active'));
            sourceArea.value = ch1.code;
            reassembleSource();
          })
        ],
        check: () => {
          const addrRes = checkNumeric(addrInput.value, ch1.expectedAddr, 0);
          if (!addrRes.ok) {
            return {
              ok: false,
              msg: addrRes.error || `Check "${ch1.targetLabel}" address: remember each instruction or LONG advances "." by 4 bytes.`
            };
          }
          const offRes = checkNumeric(offInput.value, ch1.expectedOffset, 0);
          if (!offRes.ok) {
            return {
              ok: false,
              msg: offRes.error || 'Check signed branch offset = (target - (PC + 4)) / 4 words.'
            };
          }
          return {
            ok: true,
            msg: `Correct! ${ch1.targetLabel} = ${fmtHex(ch1.expectedAddr)} (${ch1.expectedAddr}) and branch offset = ${ch1.expectedOffset} words.`
          };
        }
      },
      {
        key: 'diag',
        prompt: ch2.prompt,
        controls: [
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: 'Detection:' }),
            diagSelect
          ]),
          el('label', { className: 'inline-label' }, [
            el('span', { textContent: ch2.numLabel }),
            diagNumInput
          ])
        ],
        check: () => {
          if (!diagSelect.value) {
            return { ok: false, msg: 'Choose which assembler pass and error applies.' };
          }
          if (diagSelect.value !== ch2.expectedPass) {
            return { ok: false, msg: `Not quite: ${ch2.hint}` };
          }
          const numRes = checkNumeric(diagNumInput.value, ch2.expectedNum, 0);
          if (!numRes.ok) {
            return { ok: false, msg: numRes.error || `Check the numeric value: ${ch2.hint}` };
          }
          return {
            ok: true,
            msg: `Correct! ${ch2.hint}`
          };
        }
      }
    ]);
  }

  reassembleSource();
  renderChallenges();

  root.append(
    presetToolbar,
    stepControlsRow,
    diagBanner,
    formulaBox.el,
    stats.el,
    asmLayout,
    challenges.el
  );
}
