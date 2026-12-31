/* Exercise 2: Statement Codegen, Peephole & Multi-Pass CFG Optimizer (c11s1v2 - c11s1v5) */
import { el, btn, svgEl, setFeedback, THEME } from '../../core/dom.js';
import { pickRandom } from '../../core/math.js';
import {
  compileStatementTemplate,
  createInitialCfgState,
  stepCfgOptimization
} from '../../core/beta.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const TEMPLATE_MODES = [
  { value: 'array', label: 'Array a[i]' },
  { value: 'if-else', label: 'IF / ELSE' },
  { value: 'while-2br', label: 'WHILE (2-br)' },
  { value: 'while-1br', label: 'WHILE (1-br)' },
  { value: 'peephole', label: 'Peephole (OPC)' },
  { value: 'type-error', label: 'Break It: Type Error' }
];

const CFG_PASS_ORDER = ['DCE', 'CONST_PROP', 'CONST_FOLD', 'BRANCH_PRUNE'];

const CFG_PASS_META = Object.freeze({
  DCE: {
    short: 'DCE',
    title: 'Dead Code Elimination',
    desc: 'Deletes assignments whose LHS is never read before being overwritten or returned, plus unreachable basic blocks.'
  },
  CONST_PROP: {
    short: 'CONST_PROP',
    title: 'Constant Propagation',
    desc: 'Substitutes known constant variable values into expressions and branch conditions.'
  },
  CONST_FOLD: {
    short: 'CONST_FOLD',
    title: 'Constant Folding',
    desc: 'Evaluates expressions and comparisons whose operands are all compile-time constants.'
  },
  BRANCH_PRUNE: {
    short: 'BRANCH_PRUNE',
    title: 'Branch Pruning',
    desc: 'Replaces constant conditional branches with unconditional jumps and drops unreachable target blocks.'
  }
});

const CFG_LAYOUT = Object.freeze({
  B0: { x: 215, y: 12, w: 190, h: 66, cx: 310, topY: 12, botY: 78 },
  B1: { x: 35, y: 112, w: 220, h: 68, cx: 145, topY: 112, botY: 180 },
  B2: { x: 365, y: 112, w: 220, h: 68, cx: 475, topY: 112, botY: 180 },
  B3: { x: 215, y: 208, w: 190, h: 46, cx: 310, topY: 208, botY: 254 }
});

const STMT_CHALLENGES = [
  {
    id: 'ch_array',
    prompt:
      '1) An array int a[16] holds 32-bit integers (bsize = 4 bytes) with index i already in R1. What constant factor k is needed in MULC(R1, k, R1) to compute the byte offset, and which Beta instruction then loads a[i] into R2?',
    numLabel: 'Byte multiplier k:',
    numPlaceholder: 'k',
    expectedNum: 4,
    selLabel: 'Load instruction:',
    options: [
      'LD(R1, a, R2)',
      'LDR(a, R2)',
      'ST(R2, a, R1)',
      'ADDC(R1, a, R2)'
    ],
    expectedOpt: 'LD(R1, a, R2)',
    hint: 'Each 32-bit int occupies bsize = 4 bytes, so MULC(R1, 4, R1) produces the byte offset and LD(R1, a, R2) adds base address a.'
  },
  {
    id: 'ch_while_1br',
    prompt:
      '1) Compare the standard 2-branch WHILE template (BF + BR) with the optimized 1-branch WHILE template (c11s1v3). How many branch instructions execute per loop body iteration in the optimized template, and which branch closes the bottom of the loop?',
    numLabel: 'Branches / iter:',
    numPlaceholder: 'branches',
    expectedNum: 1,
    selLabel: 'Loop-back branch:',
    options: [
      'BT(R1, Lloop)',
      'BF(R1, Lend)',
      'BR(Lloop)',
      'JMP(R1, Lloop)'
    ],
    expectedOpt: 'BT(R1, Lloop)',
    hint: 'Optimized WHILE uses an initial BR(Ltest) before the loop, then executes only 1 branch per iteration: BT(R1, Lloop).'
  },
  {
    id: 'ch_peep_add',
    prompt:
      '1) A compiler emits CMOVE(7, R2) immediately followed by ADD(R1, R2, R1). After Beta peephole optimization (c11s1v2), how many instructions are saved, and what single instruction replaces the pair?',
    numLabel: 'Instructions saved:',
    numPlaceholder: 'saved',
    expectedNum: 1,
    selLabel: 'Peephole insn:',
    options: [
      'ADDC(R1, 7, R1)',
      'ADD(R1, 7, R2)',
      'CMOVE(7, R1)',
      'SUBC(R1, 7, R1)'
    ],
    expectedOpt: 'ADDC(R1, 7, R1)',
    hint: 'Peephole optimization folds CMOVE(c, R2) + OP(R1, R2, R1) into OPC(R1, c, R1), saving 1 instruction and R2.'
  },
  {
    id: 'ch_peep_sub',
    prompt:
      '1) Compiling y = x - 3 initially produces LD(R31, x, R1); CMOVE(3, R2); SUB(R1, R2, R1); ST(R1, y, R31). How many temporary registers are freed by peephole merging, and what replacement instruction substitutes for CMOVE + SUB?',
    numLabel: 'Regs freed:',
    numPlaceholder: 'regs',
    expectedNum: 1,
    selLabel: 'Replacement insn:',
    options: [
      'SUBC(R1, 3, R1)',
      'SUBC(R2, 3, R1)',
      'ADDC(R1, 3, R1)',
      'CMOVE(3, R1)'
    ],
    expectedOpt: 'SUBC(R1, 3, R1)',
    hint: 'Merging CMOVE(3, R2) + SUB(R1, R2, R1) into SUBC(R1, 3, R1) eliminates R2 (1 register freed).'
  }
];

const CFG_CHALLENGES = [
  {
    id: 'cfg_converge',
    mode: 'two_nums',
    prompt:
      '2) Step the Part B lecture CFG optimizer through all rounds to its fixed point. How many reachable basic blocks remain (including Entry B0 and Return B3), and what final constant value is assigned to Z?',
    label1: 'Remaining blocks:',
    placeholder1: 'blocks',
    expected1: 3,
    label2: 'Final Z value:',
    placeholder2: 'Z',
    expected2: 14,
    hint: 'Round 2 BRANCH_PRUNE drops B2 (Else), leaving 3 blocks (B0, B1, B3), and B1 computes Y = 3 + 4 = 7 then Z = 7 * 2 = 14.'
  },
  {
    id: 'cfg_prune_pass',
    mode: 'num_sel',
    prompt:
      '2) In the initial lecture CFG (before any passes run), how many total assignment statements exist across all 4 basic blocks, and which optimization pass eliminates the unreachable Else block B2 once B0 branches on constant 1?',
    label1: 'Initial stmts:',
    placeholder1: 'stmts',
    expected1: 7,
    selLabel: 'Pass removing B2:',
    options: ['DCE', 'CONST_PROP', 'CONST_FOLD', 'BRANCH_PRUNE'],
    expectedSel: 'BRANCH_PRUNE',
    hint: 'Initially B0 has 3 stmts, B1 has 2, B2 has 2 (7 total). Once CONST_PROP replaces _t1 with 1 in B0\'s branch, BRANCH_PRUNE redirects B0 -> B1 and deletes B2.'
  },
  {
    id: 'cfg_fixed_stmts',
    mode: 'num_sel',
    prompt:
      '2) After Round 3 DCE removes dead temporaries X, _t1, and Y, how many total assignment statements remain across the entire converged CFG, and which basic block holds the sole surviving assignment?',
    label1: 'Remaining stmts:',
    placeholder1: 'stmts',
    expected1: 1,
    selLabel: 'Surviving block:',
    options: ['B0 (Entry)', 'B1 (Then)', 'B2 (Else)', 'B3 (Return Z)'],
    expectedSel: 'B1 (Then)',
    hint: 'Only Z is live-out at B3, and B2 was pruned, so DCE removes X = 3, _t1 = 1, and Y = 7, leaving only Z = 14 (1 stmt) in B1 (Then).'
  }
];

function nextItem(arr, current) {
  const others = arr.filter((x) => x.id !== current.id);
  return others.length > 0 ? pickRandom(others) : arr[0];
}

function countCfgStatements(cfg) {
  return (cfg?.blocks || []).reduce((acc, b) => acc + (b.stmts ? b.stmts.length : 0), 0);
}

function getPredecessors(blocks) {
  const preds = new Map((blocks || []).map((b) => [b.id, []]));
  (blocks || []).forEach((b) => {
    const succs = b.branch ? [b.branch.trueTarget, b.branch.falseTarget] : b.next ? [b.next] : [];
    succs.forEach((s) => {
      if (preds.has(s)) preds.get(s).push(b.id);
    });
  });
  return preds;
}

export function initEx2(ctxOrRoot, maybeMarkDone) {
  const isDomRoot = ctxOrRoot instanceof HTMLElement;
  const root = isDomRoot ? ctxOrRoot : document.getElementById('ex2-root');
  const markDone = isDomRoot ? maybeMarkDone : ctxOrRoot?.markDone;
  if (!root) return;

  /* ========================================================================
   * Part A State: Statement Templates, Peephole & Semantic Type Check
   * ======================================================================== */
  let activeTemplateKind = 'array';
  const partAPanel = el('div', { className: 'compiler-grid' });

  const templateBar = createToggleBar(TEMPLATE_MODES, {
    initialValue: activeTemplateKind,
    onSelect: (val) => {
      activeTemplateKind = val;
      renderPartA();
    }
  });

  function buildAsmRows(lines, highlightFn) {
    return lines.map((line, idx) => {
      const isComment = line.trim().startsWith('//');
      const isLabel = line.trim().endsWith(':');
      const isHighlight = highlightFn ? highlightFn(line, idx) : false;
      const role = isComment
        ? 'recursive call'
        : isLabel
        ? 'branch target'
        : line.startsWith('BF(') || line.startsWith('BT(') || line.startsWith('BR(')
        ? 'control flow'
        : line.startsWith('LD(') || line.startsWith('ST(')
        ? 'memory access'
        : line.includes('C(')
        ? 'immediate op'
        : 'ALU / move';

      return el('tr', { className: isHighlight ? 'asm-row-active' : '' }, [
        el('td', { className: 'mono text-muted', textContent: isComment || isLabel ? '—' : String(idx + 1) }),
        el('td', { className: 'mono fw-bold', textContent: line }),
        el('td', { className: 'text-sm text-muted', textContent: role })
      ]);
    });
  }

  function renderPartA() {
    partAPanel.innerHTML = '';
    const tpl = compileStatementTemplate(activeTemplateKind);

    const statusBadge = el('span', {
      className: tpl.ok ? 'badge-ok' : 'badge-err',
      textContent: tpl.phase
    });

    const sourceChildren = [
      el('div', { className: 'panel-title' }, [tpl.title, ' ', statusBadge]),
      el('pre', { className: 'mono-block', textContent: tpl.cCode }),
      el('p', { className: 'text-sm text-muted mt-xs', textContent: tpl.explanation }),
      el('div', { className: 'symbol-table mt-xs' }, [
        el('span', {
          className: 'reg-pill',
          textContent: `Insns: ${tpl.insnCount}`
        }),
        el('span', {
          className: 'reg-pill',
          textContent: `Loop branches/iter: ${tpl.branchesPerIter}`
        }),
        tpl.savedInstructions
          ? el('span', {
              className: 'reg-pill reg-pill-live',
              textContent: `Saved: ${tpl.savedInstructions} insn, 1 reg`
            })
          : null
      ])
    ];

    if (!tpl.ok && tpl.error) {
      const errBox = el('div', { className: 'feedback' });
      setFeedback(errBox, false, `Frontend Type Error (${tpl.phase}): ${tpl.error}`);
      sourceChildren.push(errBox);
    }

    const leftCard = el('div', { className: 'panel' }, sourceChildren);
    const rightChildren = [];

    if (tpl.unoptimizedAsm) {
      rightChildren.push(
        el('div', { className: 'panel-title', textContent: 'Before Peephole (CMOVE + OP)' })
      );
      const beforeTbl = el('table', { className: 'data-table' }, [
        el('thead', null, [
          el('tr', null, [
            el('th', { textContent: '#' }),
            el('th', { textContent: 'Beta Assembly' }),
            el('th', { textContent: 'Role' })
          ])
        ]),
        el('tbody', null, buildAsmRows(tpl.unoptimizedAsm, (l) => l.startsWith('CMOVE(') || l.startsWith('SUB(')))
      ]);
      rightChildren.push(el('div', { className: 'table-wrap mb-sm' }, [beforeTbl]));

      rightChildren.push(
        el('div', { className: 'panel-title', textContent: 'After Peephole (Merged OPC)' })
      );
      const afterTbl = el('table', { className: 'data-table' }, [
        el('thead', null, [
          el('tr', null, [
            el('th', { textContent: '#' }),
            el('th', { textContent: 'Beta Assembly' }),
            el('th', { textContent: 'Role' })
          ])
        ]),
        el('tbody', null, buildAsmRows(tpl.betaAsm, (l) => l.startsWith('SUBC(')))
      ]);
      rightChildren.push(el('div', { className: 'table-wrap' }, [afterTbl]));
    } else if (tpl.betaAsm.length === 0) {
      rightChildren.push(
        el('div', { className: 'panel-title', textContent: 'Generated Beta Assembly' }),
        el('div', {
          className: 'mono-block clobber-row',
          textContent: 'Code generation aborted: semantic type check failed before IR lowering.'
        })
      );
    } else {
      rightChildren.push(
        el('div', { className: 'panel-title', textContent: 'Generated Beta Assembly Template' })
      );
      const tbl = el('table', { className: 'data-table' }, [
        el('thead', null, [
          el('tr', null, [
            el('th', { textContent: '#' }),
            el('th', { textContent: 'Beta Assembly' }),
            el('th', { textContent: 'Role' })
          ])
        ]),
        el(
          'tbody',
          null,
          buildAsmRows(
            tpl.betaAsm,
            (l) =>
              l.startsWith('MULC(') ||
              l.startsWith('BT(') ||
              l.startsWith('BF(') ||
              l.startsWith('BR(')
          )
        )
      ]);
      rightChildren.push(el('div', { className: 'table-wrap' }, [tbl]));
    }

    const rightCard = el('div', { className: 'panel' }, rightChildren);
    partAPanel.append(leftCard, rightCard);
  }

  /* ========================================================================
   * Part B State: Multi-Pass CFG Optimizer Stepper (c11s1v5)
   * ======================================================================== */
  const cfgHistory = [createInitialCfgState()];
  let cfgCursor = 0;
  let selectedBlockId = 'B0';

  const cfgFormulaBox = createFormulaBox();
  const cfgStats = createStatCards();
  const cfgDiag = el('div', { className: 'feedback' });
  const cfgGraphWrap = el('div', { className: 'svg-wrap' });
  const cfgBlocksWrap = el('div');

  function currentCfg() {
    return cfgHistory[cfgCursor];
  }

  function advanceOnePass() {
    const cur = currentCfg();
    if (cur.done) return false;
    if (cfgCursor + 1 < cfgHistory.length) {
      cfgCursor++;
      return true;
    }
    const nxt = stepCfgOptimization(cur);
    cfgHistory.push(nxt);
    cfgCursor = cfgHistory.length - 1;
    return true;
  }

  const cfgStepper = createStepperControls({
    intervalMs: 750,
    showBack: true,
    onStep: () => {
      if (advanceOnePass()) {
        if (currentCfg().done) cfgStepper.stop();
        renderPartB();
      } else {
        cfgStepper.stop();
        syncCfgControls();
      }
    },
    onBack: () => {
      cfgStepper.stop();
      if (cfgCursor > 0) {
        cfgCursor--;
        renderPartB();
      }
    },
    onReset: (opts) => {
      if (!opts || !opts.restartForPlay) cfgStepper.stop();
      cfgCursor = 0;
      selectedBlockId = 'B0';
      renderPartB();
    }
  });

  const runAllBtn = btn('Run to Fixed Point', () => {
    cfgStepper.stop();
    let guard = 0;
    while (!currentCfg().done && guard < 24) {
      advanceOnePass();
      guard++;
    }
    renderPartB();
  });

  const cfgToolbar = el('div', { className: 'toolbar' }, [cfgStepper.el, runAllBtn]);

  const cfgWorkbench = el('div', { className: 'compiler-grid' }, [
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'Control Flow Graph (Click a Block to Inspect)' }),
      cfgGraphWrap,
      el('div', { className: 'text-sm text-muted mt-xs' }, [
        el('strong', { textContent: 'Legend: ' }),
        'Green = entry/active, Amber = modified in last pass, Red dashed = pruned/unreachable.'
      ])
    ]),
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'Basic Block IR & Predecessor Analysis' }),
      cfgBlocksWrap
    ])
  ]);

  function syncCfgControls() {
    const cfg = currentCfg();
    const stepLabel = cfg.done
      ? 'Converged'
      : cfgCursor === 0
      ? `Start (${cfg.nextPass})`
      : `Step ${cfg.nextPass}`;

    cfgStepper.sync({
      stepLabel,
      stepDisabled: cfg.done,
      backDisabled: cfgCursor <= 0,
      playDisabled: cfg.done,
      atEnd: cfg.done
    });
    runAllBtn.disabled = cfg.done;
  }

  function renderCfgFormulaAndStats(cfg) {
    const passStripNodes = [];
    CFG_PASS_ORDER.forEach((p, idx) => {
      if (idx > 0) passStripNodes.push(document.createTextNode(' \u2192 '));
      const isLast = !cfg.done && p === cfg.lastPass;
      const isNext = !cfg.done && p === cfg.nextPass;
      const cls = isLast
        ? 'reg-pill reg-pill-live'
        : isNext
        ? 'gate-pill active'
        : 'reg-pill';
      passStripNodes.push(el('span', { className: cls, textContent: CFG_PASS_META[p].short }));
    });

    const activeMeta = cfg.done
      ? null
      : CFG_PASS_META[cfg.lastPass || cfg.nextPass];
    const cycleLine = el('div', { className: 'symbol-table' }, [
      el('strong', { textContent: cfg.done ? 'Fixed-point cycle:' : 'Pass cycle:' }),
      ...passStripNodes,
      activeMeta
        ? el('span', {
            className: 'text-sm text-muted',
            textContent: `— ${activeMeta.title}: ${activeMeta.desc}`
          })
        : el('span', {
            className: 'text-sm text-ok',
            textContent: '— Full round with 0 changes (fixed point).'
          })
    ]);

    const lines = [cycleLine];
    if (cfgCursor === 0) {
      lines.push(
        'Initial lecture IR: $B_0$ sets $Z=0,\\,X=3,\\,\\text{\\_t1} = (X>2)$; $B_1$ computes $Y=X+4,\\,Z=Y\\cdot 2$; $B_2$ computes $W=X+10,\\,Z=W$; live-out $= \\{Z\\}$.'
      );
      cfgDiag.className = 'feedback';
      cfgDiag.textContent = '';
    } else if (cfg.changes.length > 0) {
      cfg.changes.forEach((ch) => {
        lines.push(`${cfg.lastPass}: ${ch}`);
      });
      setFeedback(
        cfgDiag,
        cfg.done ? true : null,
        `${cfg.lastPass} applied ${cfg.changes.length} transformation(s).`
      );
    } else if (cfg.done) {
      lines.push('Converged! Reachable blocks B0, B1, B3 remain with single surviving assignment $Z = 14$.');
      setFeedback(
        cfgDiag,
        true,
        'CFG optimization converged to fixed point: unreachable block B2 pruned and Z folded to 14.'
      );
    } else {
      lines.push(`${cfg.lastPass}: no applicable transformations in this pass (no-change streak ${cfg.noChangeStreak}/4).`);
      setFeedback(cfgDiag, null, `${cfg.lastPass} found 0 changes; advancing to ${cfg.nextPass}.`);
    }

    cfgFormulaBox.update(lines);

    cfgStats.update([
      { label: 'Pass Step', value: `#${cfgCursor} (Rd ${cfg.round})` },
      { label: 'Next Pass', value: cfg.done ? 'Fixed Point' : cfg.nextPass },
      { label: 'Basic Blocks', value: `${cfg.blocks.length} / 4` },
      { label: 'IR Stmts', value: `${countCfgStatements(cfg)} / 7` }
    ]);
  }

  function renderCfgSvg(cfg) {
    cfgGraphWrap.innerHTML = '';
    const blockMap = new Map(cfg.blocks.map((b) => [b.id, b]));
    const changedBlockIds = new Set();
    (cfg.changes || []).forEach((ch) => {
      const m = ch.match(/^(B\d):/);
      if (m) changedBlockIds.add(m[1]);
    });

    const svg = svgEl('svg', {
      viewBox: '0 0 620 264',
      width: '100%',
      role: 'img',
      'aria-label': 'Control Flow Graph of basic blocks B0, B1, B2, B3'
    });

    const defs = svgEl('defs', null, [
      svgEl(
        'marker',
        {
          id: 'l11-cfg-arrow',
          markerWidth: '8',
          markerHeight: '8',
          refX: '7',
          refY: '3.5',
          orient: 'auto'
        },
        [svgEl('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: THEME.slate })]
      ),
      svgEl(
        'marker',
        {
          id: 'l11-cfg-arrow-ok',
          markerWidth: '8',
          markerHeight: '8',
          refX: '7',
          refY: '3.5',
          orient: 'auto'
        },
        [svgEl('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: THEME.greenDark })]
      ),
      svgEl(
        'marker',
        {
          id: 'l11-cfg-arrow-dead',
          markerWidth: '8',
          markerHeight: '8',
          refX: '7',
          refY: '3.5',
          orient: 'auto'
        },
        [svgEl('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: THEME.edgeGray })]
      )
    ]);
    svg.append(defs);

    const b0 = blockMap.get('B0');
    const b1 = blockMap.get('B1');
    const b2 = blockMap.get('B2');

    const edges = [
      {
        from: 'B0',
        to: 'B1',
        x1: 268,
        y1: 78,
        x2: 165,
        y2: 112,
        lx: 198,
        ly: 94,
        label: b0 && b0.branch ? `T (${b0.branch.cond})` : 'goto B1',
        active: Boolean(b0 && b1 && (b0.next === 'B1' || b0.branch?.trueTarget === 'B1')),
        highlight: Boolean(b0 && b0.next === 'B1')
      },
      {
        from: 'B0',
        to: 'B2',
        x1: 352,
        y1: 78,
        x2: 455,
        y2: 112,
        lx: 422,
        ly: 94,
        label: b0 && b0.branch ? 'F' : 'pruned',
        active: Boolean(b0 && b2 && b0.branch?.falseTarget === 'B2'),
        highlight: false
      },
      {
        from: 'B1',
        to: 'B3',
        x1: 165,
        y1: 180,
        x2: 268,
        y2: 208,
        lx: 196,
        ly: 200,
        label: 'goto B3',
        active: Boolean(b1),
        highlight: false
      },
      {
        from: 'B2',
        to: 'B3',
        x1: 455,
        y1: 180,
        x2: 352,
        y2: 208,
        lx: 424,
        ly: 200,
        label: b2 ? 'goto B3' : 'pruned',
        active: Boolean(b2),
        highlight: false
      }
    ];

    edges.forEach((e) => {
      const stroke = !e.active ? THEME.edgeGray : e.highlight ? THEME.greenDark : THEME.slate;
      const marker = !e.active
        ? 'url(#l11-cfg-arrow-dead)'
        : e.highlight
        ? 'url(#l11-cfg-arrow-ok)'
        : 'url(#l11-cfg-arrow)';
      svg.append(
        svgEl('line', {
          x1: e.x1,
          y1: e.y1,
          x2: e.x2,
          y2: e.y2,
          stroke,
          'stroke-width': e.highlight ? '2.8' : '2',
          'stroke-dasharray': e.active ? null : '5 4',
          'marker-end': marker
        }),
        svgEl('text', {
          x: e.lx,
          y: e.ly,
          'text-anchor': 'middle',
          'font-size': '11',
          'font-weight': '700',
          fill: !e.active ? THEME.muted : e.highlight ? THEME.greenDark : THEME.ink,
          textContent: e.label
        })
      );
    });

    ['B0', 'B1', 'B2', 'B3'].forEach((id) => {
      const box = CFG_LAYOUT[id];
      const blk = blockMap.get(id);
      const isSelected = id === selectedBlockId;
      const isChanged = changedBlockIds.has(id);

      let fill = THEME.white;
      let stroke = THEME.slate;
      let dash = null;
      if (!blk) {
        fill = THEME.redSoft;
        stroke = THEME.redBorder;
        dash = '5 4';
      } else if (isChanged) {
        fill = THEME.amberPale;
        stroke = THEME.amber;
      } else if (id === 'B0' || cfg.done) {
        fill = THEME.greenSoft;
        stroke = THEME.greenDark;
      }

      const g = svgEl('g', {
        role: 'button',
        tabindex: '0',
        'aria-label': `Inspect basic block ${id}`
      });
      g.addEventListener('click', () => {
        selectedBlockId = id;
        renderPartB();
      });
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectedBlockId = id;
          renderPartB();
        }
      });

      g.append(
        svgEl('rect', {
          x: box.x,
          y: box.y,
          width: box.w,
          height: box.h,
          rx: 8,
          fill,
          stroke: isSelected ? THEME.blue : stroke,
          'stroke-width': isSelected ? '3' : '2',
          'stroke-dasharray': dash
        })
      );

      const header = blk ? `${blk.id}: ${blk.label}` : `${id}: PRUNED`;
      g.append(
        svgEl('text', {
          x: box.cx,
          y: box.y + 17,
          'text-anchor': 'middle',
          'font-size': '12',
          'font-weight': '700',
          fill: !blk ? THEME.redDark : THEME.ink,
          textContent: header
        })
      );

      if (!blk) {
        g.append(
          svgEl('text', {
            x: box.cx,
            y: box.y + 38,
            'text-anchor': 'middle',
            'font-size': '11',
            fill: THEME.redDark,
            textContent: '(unreachable — eliminated)'
          })
        );
      } else if (blk.stmts.length === 0) {
        g.append(
          svgEl('text', {
            x: box.cx,
            y: box.y + 34,
            'text-anchor': 'middle',
            'font-size': '11',
            fill: THEME.muted,
            textContent: id === 'B3' ? 'return Z' : '(no assignments)'
          })
        );
      } else {
        blk.stmts.slice(0, 3).forEach((s, idx) => {
          g.append(
            svgEl('text', {
              x: box.cx,
              y: box.y + 33 + idx * 14,
              'text-anchor': 'middle',
              'font-size': '11',
              'font-family': 'monospace',
              fill: THEME.text,
              textContent: `${s.lhs} = ${s.expr}`
            })
          );
        });
      }

      svg.append(g);
    });

    cfgGraphWrap.append(svg);
  }

  function renderCfgBlocksList(cfg) {
    cfgBlocksWrap.innerHTML = '';
    const predsMap = getPredecessors(cfg.blocks);
    const blockMap = new Map(cfg.blocks.map((b) => [b.id, b]));
    const changedBlockIds = new Set();
    (cfg.changes || []).forEach((ch) => {
      const m = ch.match(/^(B\d):/);
      if (m) changedBlockIds.add(m[1]);
    });

    const tbl = el('table', { className: 'data-table' }, [
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: 'Block' }),
          el('th', { textContent: 'Preds' }),
          el('th', { textContent: 'IR Statements & Exit' })
        ])
      ])
    ]);

    const tbody = el('tbody');
    ['B0', 'B1', 'B2', 'B3'].forEach((id) => {
      const blk = blockMap.get(id);
      const isSelected = id === selectedBlockId;
      const isChanged = changedBlockIds.has(id);

      if (!blk) {
        tbody.append(
          el('tr', { className: 'clobber-row' }, [
            el('td', { className: 'mono fw-bold', textContent: `${id} (Else)` }),
            el('td', { className: 'mono text-sm', textContent: 'none' }),
            el('td', { className: 'text-sm', textContent: 'Pruned by BRANCH_PRUNE (unreachable)' })
          ])
        );
        return;
      }

      const preds = predsMap.get(id) || [];
      const predNote =
        id === 'B0'
          ? 'entry'
          : preds.length === 1
          ? `${preds[0]} (single)`
          : `${preds.join(', ')} (join)`;

      const stmtSummary =
        blk.stmts.length > 0
          ? blk.stmts.map((s) => `${s.lhs} = ${s.expr}`).join('; ')
          : id === 'B3'
          ? 'return Z'
          : '(empty)';
      const exitSummary = blk.branch
        ? `if (${blk.branch.cond}) -> ${blk.branch.trueTarget} else ${blk.branch.falseTarget}`
        : blk.next
        ? `goto ${blk.next}`
        : 'exit';

      const rowCls = isChanged || isSelected ? 'asm-row-active' : '';
      tbody.append(
        el('tr', { className: rowCls }, [
          el('td', { className: 'mono fw-bold', textContent: `${blk.id} (${blk.label})` }),
          el('td', { className: 'mono text-sm', textContent: predNote }),
          el('td', { className: 'mono text-sm', textContent: `${stmtSummary} | ${exitSummary}` })
        ])
      );
    });

    tbl.append(tbody);
    cfgBlocksWrap.append(el('div', { className: 'table-wrap' }, [tbl]));

    const selBlk = blockMap.get(selectedBlockId);
    const selPreds = selBlk ? predsMap.get(selBlk.id) || [] : [];
    const inspectorMsg = !selBlk
      ? `${selectedBlockId} was pruned because constant branch evaluation proved it unreachable.`
      : selPreds.length > 1
      ? `${selBlk.id} has multiple predecessors (${selPreds.join(', ')}), so only facts true across ALL predecessors propagate into ${selBlk.id} (c11s1v5).`
      : selPreds.length === 1
      ? `${selBlk.id} has a single predecessor (${selPreds[0]}), so constants and register values from ${selPreds[0]} carry directly into ${selBlk.id}.`
      : `${selBlk.id} is the CFG entry block; live-out variable at exit is {${cfg.liveOut.join(', ')}}.`;

    cfgBlocksWrap.append(el('div', { className: 'text-sm text-muted mt-xs', textContent: inspectorMsg }));
  }

  function renderPartB() {
    const cfg = currentCfg();
    syncCfgControls();
    renderCfgFormulaAndStats(cfg);
    renderCfgSvg(cfg);
    renderCfgBlocksList(cfg);
  }

  /* ========================================================================
   * Graded Challenges (2 Challenges covering c11s1v2/v3 & c11s1v5)
   * ======================================================================== */
  let curStmtChallenge = STMT_CHALLENGES[0];
  let curCfgChallenge = CFG_CHALLENGES[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['stmt_codegen', 'cfg_opt'],
    onNewProblems: () => {
      curStmtChallenge = nextItem(STMT_CHALLENGES, curStmtChallenge);
      curCfgChallenge = nextItem(CFG_CHALLENGES, curCfgChallenge);
      renderChallenges();
    },
    onAllPassed: () => {
      if (typeof markDone === 'function') markDone('ex2');
    }
  });

  function renderChallenges() {
    const stmtNumInput = el('input', {
      type: 'number',
      min: '0',
      max: '64',
      placeholder: curStmtChallenge.numPlaceholder,
      className: 'input-sm'
    });
    const stmtSelect = el('select', { 'aria-label': curStmtChallenge.selLabel }, [
      el('option', { value: '', textContent: '-- Select instruction --' }),
      ...curStmtChallenge.options.map((opt) => el('option', { value: opt, textContent: opt }))
    ]);

    const cfgControls = [];
    let cfgCheck;

    if (curCfgChallenge.mode === 'two_nums') {
      const in1 = el('input', {
        type: 'number',
        min: '0',
        max: '64',
        placeholder: curCfgChallenge.placeholder1,
        className: 'input-sm'
      });
      const in2 = el('input', {
        type: 'number',
        min: '0',
        max: '128',
        placeholder: curCfgChallenge.placeholder2,
        className: 'input-sm'
      });
      cfgControls.push(
        el('label', { className: 'inline-label' }, [curCfgChallenge.label1, in1]),
        el('label', { className: 'inline-label' }, [curCfgChallenge.label2, in2])
      );
      cfgCheck = () => {
        const v1 = Number(in1.value);
        const v2 = Number(in2.value);
        if (!Number.isInteger(v1) || !Number.isInteger(v2) || in1.value.trim() === '' || in2.value.trim() === '') {
          return { ok: false, msg: 'Enter integer values for both fields.' };
        }
        if (v1 === curCfgChallenge.expected1 && v2 === curCfgChallenge.expected2) {
          return {
            ok: true,
            msg: `Correct! Converged CFG has ${curCfgChallenge.expected1} reachable blocks and assigns Z = ${curCfgChallenge.expected2}.`
          };
        }
        return {
          ok: false,
          msg: `Not quite (got ${v1}, ${v2}). Hint: ${curCfgChallenge.hint}`
        };
      };
    } else {
      const in1 = el('input', {
        type: 'number',
        min: '0',
        max: '64',
        placeholder: curCfgChallenge.placeholder1,
        className: 'input-sm'
      });
      const sel = el('select', { 'aria-label': curCfgChallenge.selLabel }, [
        el('option', { value: '', textContent: '-- Select --' }),
        ...curCfgChallenge.options.map((opt) => el('option', { value: opt, textContent: opt }))
      ]);
      cfgControls.push(
        el('label', { className: 'inline-label' }, [curCfgChallenge.label1, in1]),
        el('label', { className: 'inline-label' }, [curCfgChallenge.selLabel, sel])
      );
      cfgCheck = () => {
        const v1 = Number(in1.value);
        const gotSel = sel.value;
        if (!Number.isInteger(v1) || in1.value.trim() === '' || !gotSel) {
          return { ok: false, msg: 'Enter an integer count and choose an option from the menu.' };
        }
        if (v1 === curCfgChallenge.expected1 && gotSel === curCfgChallenge.expectedSel) {
          return {
            ok: true,
            msg: `Correct! ${curCfgChallenge.label1} ${curCfgChallenge.expected1}, and ${curCfgChallenge.expectedSel}.`
          };
        }
        return {
          ok: false,
          msg: `Check again (got ${v1}, ${gotSel}). Hint: ${curCfgChallenge.hint}`
        };
      };
    }

    challenges.setItems([
      {
        key: 'stmt_codegen',
        prompt: curStmtChallenge.prompt,
        controls: [
          el('label', { className: 'inline-label' }, [curStmtChallenge.numLabel, stmtNumInput]),
          el('label', { className: 'inline-label' }, [curStmtChallenge.selLabel, stmtSelect])
        ],
        check: () => {
          const gotNum = Number(stmtNumInput.value);
          const gotOpt = stmtSelect.value;
          if (!Number.isInteger(gotNum) || stmtNumInput.value.trim() === '' || !gotOpt) {
            return { ok: false, msg: 'Enter an integer and select a Beta instruction.' };
          }
          if (gotNum === curStmtChallenge.expectedNum && gotOpt === curStmtChallenge.expectedOpt) {
            return {
              ok: true,
              msg: `Correct! ${curStmtChallenge.numLabel} ${curStmtChallenge.expectedNum} and ${curStmtChallenge.expectedOpt}.`
            };
          }
          return {
            ok: false,
            msg: `Not quite (got ${gotNum}, ${gotOpt}). Hint: ${curStmtChallenge.hint}`
          };
        }
      },
      {
        key: 'cfg_opt',
        prompt: curCfgChallenge.prompt,
        controls: cfgControls,
        check: cfgCheck
      }
    ]);
  }

  root.append(
    el('div', { className: 'panel-title', textContent: 'Part A: Statement Templates, Array Indexing, Peephole & Type Checking' }),
    templateBar.el,
    partAPanel,
    el('div', { className: 'panel-title mt-md', textContent: 'Part B: Multi-Pass CFG Optimization Stepper (c11s1v5)' }),
    cfgToolbar,
    cfgFormulaBox.el,
    cfgStats.el,
    cfgDiag,
    cfgWorkbench,
    challenges.el
  );

  renderPartA();
  renderPartB();
  renderChallenges();
}
