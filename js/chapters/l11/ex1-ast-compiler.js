/* Exercise 1: Expression AST to Beta Assembly Stepper (c11s1v1 - c11s1v5) */
import { el, btn, setFeedback, THEME } from '../../core/dom.js';
import { pickRandom } from '../../core/math.js';
import { parseExprAst, compileAstToBeta } from '../../core/beta.js';
import {
  createFormulaBox,
  createStatCards,
  createStepperControls,
  createChallengeGroup
} from '../../components/ui.js';
import { renderBinaryTreeSvg } from '../../components/binary-tree.js';

const PRESET_EXPRS = [
  {
    id: 'balanced',
    label: '(a + b) * (c - d)',
    expr: '(a + b) * (c - d)',
    desc: 'Balanced tree: left and right subtrees each need 2 temps, so the root requires 2 + 1 = 3 temp registers (R1..R3).'
  },
  {
    id: 'asymmetric',
    label: 'x * (y + 3) - z',
    expr: 'x * (y + 3) - z',
    desc: 'Asymmetric tree: Sethi-Ullman optimal order needs only 2 regs (heavier right subtree y + 3 first), whereas fixed left-first post-order peeks at 3 regs.'
  },
  {
    id: 'deep',
    label: '((a + 1) * (b + 2)) + ((c + 3) * (d + 4))',
    expr: '((a + 1) * (b + 2)) + ((c + 3) * (d + 4))',
    desc: '4-level balanced tree: each pair needs 2 regs, each product needs 3 regs, and the root sum requires 3 + 1 = 4 temp registers (R1..R4).'
  }
];

const REG_CHALLENGES = [
  {
    id: 'reg_bal',
    expr: '(a + b) * (c - d)',
    hint: 'Both (a + b) and (c - d) need SU = 2; when L = R = 2, SU(root) = 2 + 1 = 3. Total nodes = 4 leaves + 3 ops = 7.'
  },
  {
    id: 'reg_deep',
    expr: '((a + 1) * (b + 2)) + ((c + 3) * (d + 4))',
    hint: 'Each half needs SU = 3, so equal subtrees at root need 3 + 1 = 4. Total nodes = 8 leaves + 7 ops = 15.'
  },
  {
    id: 'reg_small',
    expr: '(p - q) + r',
    hint: 'Left child (p - q) has SU = 2 and right leaf r has SU = 1, so max(2, 1) = 2. Total nodes = 3 leaves + 2 ops = 5.'
  },
  {
    id: 'reg_asym',
    expr: '((x * y) + (z - 1)) * 2',
    hint: 'Left subtree ((x * y) + (z - 1)) has SU = 3 and right leaf 2 has SU = 1, so max(3, 1) = 3. Total nodes = 5 leaves + 4 ops = 9.'
  }
];

const CLOBBER_CHALLENGES = [
  {
    id: 'clob_bal',
    expr: '(a + b) * (c - d)',
    options: ['MUL(R1, R2, R1)', 'ADD(R1, R2, R1)', 'SUB(R2, R3, R2)', 'MUL(R1, R1, R1)'],
    hint: 'In R1-only mode, b clobbers a, c clobbers (a+b), and d clobbers c (3 clobbers). In safe mode, root emits MUL(R1, R2, R1).'
  },
  {
    id: 'clob_asym',
    expr: 'x * (y + 3) - z',
    options: ['SUB(R1, R2, R1)', 'MUL(R1, R2, R1)', 'ADD(R2, R3, R2)', 'SUB(R1, R1, R1)'],
    hint: 'In R1-only mode, y clobbers x, 3 clobbers y, and z clobbers x*(y+3) (3 clobbers). In safe mode, root emits SUB(R1, R2, R1).'
  },
  {
    id: 'clob_pair',
    expr: '(a + 1) * b',
    options: ['MUL(R1, R2, R1)', 'ADD(R1, R2, R1)', 'ADDC(R31, 1, R2)', 'MUL(R1, R1, R1)'],
    hint: 'In R1-only mode, 1 clobbers a, and b clobbers (a+1) (2 clobbers). In safe mode, root emits MUL(R1, R2, R1).'
  },
  {
    id: 'clob_div',
    expr: '(u - v) / (w + 4)',
    options: ['DIV(R1, R2, R1)', 'SUB(R1, R2, R1)', 'ADD(R2, R3, R2)', 'DIV(R1, R1, R1)'],
    hint: 'In R1-only mode, v clobbers u, w clobbers (u-v), and 4 clobbers w (3 clobbers). In safe mode, root emits DIV(R1, R2, R1).'
  }
];

function collectAstInfo(node, nodeMap = new Map(), labelMap = new Map(), suMap = new Map()) {
  if (!node) return { nodes: 0, leaves: 0, ops: 0, su: 0, nodeMap, labelMap, suMap };
  nodeMap.set(node.nodeId, node);
  if (node.op === undefined) {
    const lbl = String(node.value);
    labelMap.set(node.nodeId, lbl);
    suMap.set(node.nodeId, 1);
    return { nodes: 1, leaves: 1, ops: 0, su: 1, nodeMap, labelMap, suMap };
  }
  const lInfo = collectAstInfo(node.left, nodeMap, labelMap, suMap);
  const rInfo = collectAstInfo(node.right, nodeMap, labelMap, suMap);
  const lbl = `${labelMap.get(node.left.nodeId)} ${node.op} ${labelMap.get(node.right.nodeId)}`;
  labelMap.set(node.nodeId, node.left.op !== undefined || node.right.op !== undefined ? `(${lbl})` : lbl);
  const su = lInfo.su === rInfo.su ? lInfo.su + 1 : Math.max(lInfo.su, rInfo.su);
  suMap.set(node.nodeId, su);
  return {
    nodes: 1 + lInfo.nodes + rInfo.nodes,
    leaves: lInfo.leaves + rInfo.leaves,
    ops: 1 + lInfo.ops + rInfo.ops,
    su,
    nodeMap,
    labelMap,
    suMap
  };
}

function compactExprLabel(text) {
  const s = String(text || '');
  return s.length > 22 ? s.slice(0, 19) + '...' : s;
}

function nextItem(arr, current) {
  const others = arr.filter((x) => x.id !== current.id);
  return others.length > 0 ? pickRandom(others) : arr[0];
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let activePresetId = PRESET_EXPRS[0].id;
  let allowClobber = false;
  let parseError = null;
  let astInfo = null;
  let compileRes = null;
  let stepIndex = 0;

  let curRegChallenge = REG_CHALLENGES[0];
  let curClobChallenge = CLOBBER_CHALLENGES[0];

  /* ------------------------------------------------------------------------
   * Persistent Expression Input, Preset Buttons & Break-It Toggle
   * ------------------------------------------------------------------------ */
  const exprInput = el('input', {
    id: 'l11-expr-input',
    type: 'text',
    className: 'input-flex-wide',
    value: PRESET_EXPRS[0].expr,
    'aria-label': 'Arithmetic expression to compile'
  });

  const presetBtnMap = new Map();
  const clobberToggleBtn = btn('Break It: Single-Reg Clobber (OFF)', () => {
    allowClobber = !allowClobber;
    syncModeButton();
    recompileExpression();
  });

  const controlsBar = el('div', { className: 'toolbar' }, [
    el('label', { className: 'inline-label', for: 'l11-expr-input' }, [
      el('strong', { textContent: 'Expr:' }),
      exprInput
    ]),
    clobberToggleBtn
  ]);

  const presetBar = el('div', { className: 'toolbar' }, [
    el('span', { className: 'text-sm fw-bold', textContent: 'Presets:' }),
    ...PRESET_EXPRS.map((p) => {
      const b = btn(p.label, () => loadPreset(p.id), { active: p.id === activePresetId });
      presetBtnMap.set(p.id, b);
      return b;
    })
  ]);

  const presetDesc = el('div', { className: 'text-sm text-muted mb-sm' });

  /* ------------------------------------------------------------------------
   * Stepper Controls & Dynamic Workbench Containers
   * ------------------------------------------------------------------------ */
  const formulaBox = createFormulaBox();
  const stats = createStatCards();
  const diagBanner = el('div', { className: 'feedback' });
  const treeWrap = el('div', { className: 'ast-tree-wrap' });
  const regStrip = el('div', { className: 'symbol-table' });
  const asmTableWrap = el('div');

  const stepper = createStepperControls({
    intervalMs: 650,
    showBack: true,
    onStep: () => {
      const total = getTotalSteps();
      if (stepIndex < total) {
        stepIndex++;
        if (stepIndex >= total) stepper.stop();
        renderWorkbench();
      } else {
        stepper.stop();
        syncStepperControls();
      }
    },
    onBack: () => {
      stepper.stop();
      if (stepIndex > 0) {
        stepIndex--;
        renderWorkbench();
      }
    },
    onReset: (opts) => {
      if (!opts || !opts.restartForPlay) stepper.stop();
      stepIndex = 0;
      renderWorkbench();
    }
  });

  const compileAllBtn = btn('Compile All', () => {
    stepper.stop();
    stepIndex = getTotalSteps();
    renderWorkbench();
  });

  const stepBar = el('div', { className: 'toolbar' }, [stepper.el, compileAllBtn]);

  const leftPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Expression AST (Post-Order Traversal)' }),
    treeWrap,
    el('div', { className: 'text-sm text-muted mt-xs' }, [
      el('strong', { textContent: 'Node colors: ' }),
      'Amber = compiling now, Green = compiled, Red = clobbered/corrupted, White = pending.'
    ])
  ]);

  const rightPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Live Temporary Registers (R1..Rk)' }),
    regStrip,
    el('div', { className: 'panel-title mt-sm', textContent: 'Generated Beta Assembly (Post-Order)' }),
    asmTableWrap
  ]);

  const workbenchGrid = el('div', { className: 'compiler-grid' }, [leftPanel, rightPanel]);

  /* ------------------------------------------------------------------------
   * Compilation & Step-by-Step Register Simulation
   * ------------------------------------------------------------------------ */
  function getTotalSteps() {
    return compileRes ? compileRes.instructions.length : 0;
  }

  function syncModeButton() {
    clobberToggleBtn.textContent = allowClobber
      ? 'Break It: Single-Reg Clobber (ON)'
      : 'Break It: Single-Reg Clobber (OFF)';
    clobberToggleBtn.classList.toggle('btn-active', allowClobber);
  }

  function recompileExpression() {
    stepper.stop();
    stepIndex = 0;
    try {
      const ast = parseExprAst(exprInput.value);
      astInfo = collectAstInfo(ast);
      compileRes = compileAstToBeta(ast, { startReg: 1, allowClobber });
      parseError = null;
    } catch (err) {
      parseError = err.message || 'Invalid expression';
      astInfo = null;
      compileRes = null;
    }
    const preset = PRESET_EXPRS.find((p) => p.id === activePresetId);
    presetDesc.textContent = preset
      ? preset.desc
      : 'Custom expression — step post-order through the AST to inspect register allocation and Beta instructions.';
    renderWorkbench();
  }

  function loadPreset(id) {
    const preset = PRESET_EXPRS.find((p) => p.id === id);
    if (!preset) return;
    activePresetId = preset.id;
    exprInput.value = preset.expr;
    presetBtnMap.forEach((b, key) => b.classList.toggle('btn-active', key === activePresetId));
    recompileExpression();
  }

  exprInput.addEventListener('input', () => {
    activePresetId = null;
    presetBtnMap.forEach((b) => b.classList.remove('btn-active'));
    recompileExpression();
  });

  function simulateUntilStep(limit) {
    const regCount = allowClobber ? 1 : Math.max(1, compileRes.maxRegsUsed);
    const slots = new Map();
    for (let r = 1; r <= regCount; r++) {
      slots.set(r, { status: 'free', label: '', nodeId: null, detail: '' });
    }
    const compiledNodes = new Set();
    const overwrittenNodes = new Set();
    const taintedNodes = new Set();
    const stepSummaries = [];

    for (let idx = 0; idx < limit; idx++) {
      const insn = compileRes.instructions[idx];
      const node = astInfo.nodeMap.get(insn.nodeId);
      const nodeLbl = compactExprLabel(astInfo.labelMap.get(insn.nodeId));
      compiledNodes.add(insn.nodeId);

      let corruptedInput = false;
      if (node && node.op !== undefined) {
        const leftId = node.left.nodeId;
        const rightId = node.right.nodeId;
        const raSlot = slots.get(insn.ra);
        const rbSlot = slots.get(insn.rb);
        const leftMissing = !raSlot || raSlot.nodeId !== leftId || taintedNodes.has(leftId) || overwrittenNodes.has(leftId);
        const rightMissing = !rbSlot || rbSlot.nodeId !== rightId || taintedNodes.has(rightId) || overwrittenNodes.has(rightId);
        if (leftMissing || rightMissing || insn.ra === insn.rb) {
          corruptedInput = true;
        }
        if (raSlot && raSlot.status !== 'free') {
          slots.set(insn.ra, { status: 'free', label: '', nodeId: null, detail: '' });
        }
        if (rbSlot && rbSlot.status !== 'free') {
          slots.set(insn.rb, { status: 'free', label: '', nodeId: null, detail: '' });
        }
      }

      if (insn.clobbered) {
        insn.clobbers.forEach((ev) => {
          if (ev.overwrittenNodeId) {
            overwrittenNodes.add(ev.overwrittenNodeId);
            taintedNodes.add(ev.overwrittenNodeId);
          }
        });
        const prevExpr = compactExprLabel(insn.clobbers[0]?.overwrittenExpr || 'temp');
        slots.set(insn.rc, {
          status: 'clobbered',
          label: nodeLbl,
          nodeId: insn.nodeId,
          detail: `clobbered ${prevExpr}`
        });
        stepSummaries.push({ ok: false, note: `CLOBBER (${prevExpr})` });
      } else if (corruptedInput) {
        taintedNodes.add(insn.nodeId);
        slots.set(insn.rc, {
          status: 'clobbered',
          label: nodeLbl,
          nodeId: insn.nodeId,
          detail: 'corrupted input'
        });
        stepSummaries.push({ ok: false, note: 'CORRUPTED INPUT' });
      } else {
        slots.set(insn.rc, {
          status: 'live',
          label: nodeLbl,
          nodeId: insn.nodeId,
          detail: ''
        });
        stepSummaries.push({ ok: true, note: 'OK' });
      }
    }

    return { regCount, slots, compiledNodes, overwrittenNodes, taintedNodes, stepSummaries };
  }

  function syncStepperControls() {
    const total = getTotalSteps();
    let stepLabel = 'Step';
    if (total === 0) stepLabel = 'Step';
    else if (stepIndex === 0) stepLabel = 'Start Post-Order';
    else if (stepIndex < total) stepLabel = `Step (${stepIndex}/${total})`;
    else stepLabel = 'Complete';

    stepper.sync({
      stepLabel,
      stepDisabled: total === 0 || stepIndex >= total,
      backDisabled: stepIndex <= 0,
      playDisabled: total === 0,
      atEnd: total > 0 && stepIndex >= total
    });
    compileAllBtn.disabled = total === 0 || stepIndex >= total;
  }

  function renderFormulaAndDiag(sim) {
    if (parseError) {
      setFeedback(diagBanner, false, `Syntax error: ${parseError}`);
      formulaBox.update(['Enter a valid arithmetic expression (identifiers, integers, +, -, *, /, parentheses).']);
      return;
    }

    const total = getTotalSteps();
    const ast = compileRes.ast;
    const suRoot = compileRes.sethiUllmanRegs;

    let suLine;
    if (ast.op === undefined) {
      suLine = `Sethi-Ullman demand: $SU(\\text{leaf}) = 1$ temp register.`;
    } else {
      const suL = astInfo.suMap.get(ast.left.nodeId);
      const suR = astInfo.suMap.get(ast.right.nodeId);
      const suExpr =
        suL === suR
          ? `SU(\\text{left}) = SU(\\text{right}) = ${suL} \\implies SU(\\text{root}) = ${suL} + 1 = ${suRoot}`
          : `SU(\\text{root}) = \\max(${suL}, ${suR}) = ${suRoot}`;
      if (allowClobber) {
        suLine = `Sethi-Ullman demand: $${suExpr}$ temp reg(s), but Single-Reg mode forces all writes into $R_{1}$ ($1 < ${suRoot}$).`;
      } else if (compileRes.maxRegsUsed > suRoot) {
        suLine = `Sethi-Ullman demand: $${suExpr}$ optimal reg(s); left-first post-order peaks at $${compileRes.maxRegsUsed}$ regs because right subtree needs more temps.`;
      } else {
        suLine = `Sethi-Ullman demand: $${suExpr}$ temp reg(s) (matches left-first post-order peak $= ${compileRes.maxRegsUsed}$).`;
      }
    }

    if (stepIndex === 0) {
      diagBanner.className = 'feedback';
      diagBanner.textContent = '';
      formulaBox.update([
        suLine,
        'Ready to walk AST post-order (left $\\to$ right $\\to$ operator). Press Step to emit the first leaf load.'
      ]);
      return;
    }

    const curInsn = compileRes.instructions[stepIndex - 1];
    const curSummary = sim.stepSummaries[stepIndex - 1];
    const curExpr = astInfo.labelMap.get(curInsn.nodeId);

    let rwLine;
    if (curInsn.op === 'ADDC') {
      rwLine = `Leaf load: <code>${curInsn.asm}</code> — reads $R_{31} + ${curInsn.literal}$, writes $R_{${curInsn.rc}} \\leftarrow ${curInsn.literal}$.`;
    } else if (curInsn.op === 'LD') {
      rwLine = `Leaf load: <code>${curInsn.asm}</code> — reads <code>mem[${curInsn.literal}]</code>, writes $R_{${curInsn.rc}} \\leftarrow$ <code>${curInsn.literal}</code>.`;
    } else {
      rwLine = `Binary op: <code>${curInsn.asm}</code> — reads $R_{${curInsn.ra}}, R_{${curInsn.rb}}$, frees consumed temp(s), writes $R_{${curInsn.rc}}$.`;
    }

    const rwNode = el('div');
    const parts = rwLine.split(/<code>([^<]+)<\/code>/g);
    parts.forEach((p, idx) => {
      if (idx % 2 === 1) rwNode.append(el('code', { textContent: p }));
      else if (p) rwNode.append(document.createTextNode(p));
    });

    if (curInsn.clobbered) {
      const ev = curInsn.clobbers[0];
      setFeedback(
        diagBanner,
        false,
        `Clobber at step ${stepIndex}! ${curInsn.asm} overwrote live "${ev.overwrittenExpr}" in R${curInsn.rc} before its parent consumed it.`
      );
      formulaBox.update([
        suLine,
        rwNode,
        el('div', null, [
          el('span', { className: 'badge-err', textContent: 'CLOBBER' }),
          ` $R_{${curInsn.rc}}$ still held live value "${ev.overwrittenExpr}" when "${curExpr}" wrote $R_{${curInsn.rc}}$.`
        ])
      ]);
    } else if (!curSummary.ok) {
      setFeedback(
        diagBanner,
        false,
        `Corrupted result at step ${stepIndex}! ${curInsn.asm} read a clobbered register instead of distinct left/right operands.`
      );
      formulaBox.update([suLine, rwNode]);
    } else if (stepIndex === total) {
      const clobCount = compileRes.clobbered.length;
      if (clobCount > 0) {
        setFeedback(
          diagBanner,
          false,
          `Compilation finished in R1-only mode with ${clobCount} register clobber(s)! Result in R${compileRes.resultReg} is corrupted.`
        );
      } else {
        setFeedback(
          diagBanner,
          true,
          `Post-order compilation complete! ${total} instructions emitted with 0 clobbers; final value resides in R${compileRes.resultReg}.`
        );
      }
      formulaBox.update([suLine, rwNode]);
    } else {
      setFeedback(diagBanner, null, `Step ${stepIndex}/${total}: ${curInsn.asm} (${curInsn.comment}).`);
      formulaBox.update([suLine, rwNode]);
    }
  }

  function renderTree(sim) {
    treeWrap.innerHTML = '';
    if (parseError || !compileRes) {
      treeWrap.append(
        el('div', { className: 'text-sm text-muted', textContent: 'Fix expression syntax above to view AST.' })
      );
      return;
    }

    const activeInsn = stepIndex > 0 ? compileRes.instructions[stepIndex - 1] : null;
    const activeNodeId = activeInsn ? activeInsn.nodeId : null;

    const svg = renderBinaryTreeSvg({
      roots: compileRes.ast,
      minWidth: 580,
      levelHeight: 56,
      getChildren: (node) => {
        if (!node || node.op === undefined) return [];
        return [
          { node: node.left, side: 'left', bit: 'L' },
          { node: node.right, side: 'right', bit: 'R' }
        ];
      },
      getEdgeLabel: () => null,
      getEdgeStyle: (parent, child) => {
        if (parent.nodeId === activeNodeId) {
          return { stroke: activeInsn.clobbered ? THEME.red : THEME.amber, width: '3' };
        }
        if (sim.compiledNodes.has(child.nodeId) && sim.compiledNodes.has(parent.nodeId)) {
          return {
            stroke: sim.taintedNodes.has(child.nodeId) ? THEME.redBorder : THEME.green,
            width: '2.5'
          };
        }
        if (sim.compiledNodes.has(child.nodeId)) {
          return { stroke: THEME.blue, width: '2.5' };
        }
        return { stroke: THEME.edgeGray, width: '2' };
      },
      getNodeStyle: (node) => {
        const isActive = node.nodeId === activeNodeId;
        const isOverwritten = sim.overwrittenNodes.has(node.nodeId);
        const isTainted = sim.taintedNodes.has(node.nodeId);
        const isCompiled = sim.compiledNodes.has(node.nodeId);

        if (isActive) {
          const bad = activeInsn.clobbered || sim.stepSummaries[stepIndex - 1]?.ok === false;
          return bad
            ? { r: 17, fill: THEME.redSoft, stroke: THEME.redDark, strokeWidth: '3.5', haloStroke: THEME.red }
            : { r: 17, fill: THEME.amberSoft, stroke: THEME.amber, strokeWidth: '3.5', haloStroke: THEME.amber };
        }
        if (isOverwritten || isTainted) {
          return { r: 17, fill: THEME.redSoft, stroke: THEME.redBorder, strokeWidth: '2.5' };
        }
        if (isCompiled) {
          return { r: 17, fill: THEME.greenSoft, stroke: THEME.greenDark, strokeWidth: '2' };
        }
        return { r: 17, fill: THEME.white, stroke: THEME.muted, strokeWidth: '2' };
      },
      getNodeLabel: (node) => {
        const text = node.op !== undefined ? node.op : String(node.value);
        const isOverwritten = sim.overwrittenNodes.has(node.nodeId) || sim.taintedNodes.has(node.nodeId);
        return {
          text,
          fontSize: text.length > 3 ? '10' : '13',
          dy: 4,
          fill: isOverwritten ? THEME.redDark : THEME.ink
        };
      }
    });

    treeWrap.append(svg);
  }

  function renderRegistersAndTable(sim) {
    regStrip.innerHTML = '';
    asmTableWrap.innerHTML = '';

    if (parseError || !compileRes) {
      regStrip.append(el('span', { className: 'text-sm text-muted', textContent: 'No registers allocated.' }));
      return;
    }

    for (let r = 1; r <= sim.regCount; r++) {
      const slot = sim.slots.get(r);
      let cls = 'reg-pill';
      let valText = 'free';
      if (slot.status === 'live') {
        cls += ' reg-pill-live';
        valText = slot.label;
      } else if (slot.status === 'clobbered') {
        cls += ' reg-pill-clobbered';
        valText = slot.detail ? `${slot.label} (${slot.detail})` : slot.label;
      }
      regStrip.append(
        el('span', { className: cls }, [
          el('strong', { textContent: `R${r}:` }),
          el('span', { textContent: valText })
        ])
      );
    }

    if (allowClobber && compileRes.sethiUllmanRegs > 1) {
      regStrip.append(
        el('span', {
          className: 'text-sm text-muted',
          textContent: `(R2..R${compileRes.sethiUllmanRegs} disabled in Break-It mode)`
        })
      );
    }

    const tbl = el('table', { className: 'data-table' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { textContent: '#' }),
          el('th', { textContent: 'AST Node' }),
          el('th', { textContent: 'Beta Instruction' }),
          el('th', { textContent: 'Live Regs' }),
          el('th', { textContent: 'Status' })
        ])
      ])
    );

    const tbody = el('tbody');
    if (stepIndex === 0) {
      const emptyRow = el('tr', null, [
        el('td', { colspan: '5', className: 'text-muted text-sm', textContent: 'Press Step to emit instructions post-order.' })
      ]);
      tbody.append(emptyRow);
    } else {
      for (let idx = 0; idx < stepIndex; idx++) {
        const insn = compileRes.instructions[idx];
        const sum = sim.stepSummaries[idx];
        const isActive = idx === stepIndex - 1;
        const rowCls = !sum.ok ? 'clobber-row' : isActive ? 'asm-row-active' : '';
        const nodeLbl = compactExprLabel(astInfo.labelMap.get(insn.nodeId));
        const liveStr = insn.liveRegs.map((r) => `R${r}`).join(', ');
        const statusBadge = sum.ok
          ? el('span', { className: 'badge-ok', textContent: 'OK' })
          : el('span', { className: 'badge-err', textContent: sum.note });

        tbody.append(
          el('tr', { className: rowCls }, [
            el('td', { className: 'mono', textContent: String(idx + 1) }),
            el('td', { className: 'mono text-sm', textContent: nodeLbl }),
            el('td', { className: 'mono fw-bold', textContent: insn.asm }),
            el('td', { className: 'mono text-sm', textContent: liveStr }),
            el('td', null, statusBadge)
          ])
        );
      }
    }
    tbl.append(tbody);
    asmTableWrap.append(el('div', { className: 'table-wrap' }, [tbl]));
  }

  function renderStats(sim) {
    if (parseError || !compileRes) {
      stats.update([
        { label: 'Mode', value: allowClobber ? 'Break It (R1 Only)' : 'Safe Multi-Reg' },
        { label: 'AST Nodes', value: '—' },
        { label: 'Instructions', value: '0 / 0' },
        { label: 'Clobber Check', value: 'Syntax Error' }
      ]);
      return;
    }

    const total = getTotalSteps();
    const visibleClobbers = sim.stepSummaries.filter((s) => !s.ok).length;
    stats.update([
      { label: 'Mode', value: allowClobber ? 'Break It (R1 Only)' : 'Safe Multi-Reg' },
      { label: 'AST Nodes', value: `${astInfo.nodes} (${astInfo.leaves}L + ${astInfo.ops} op)` },
      { label: 'Instructions', value: `${stepIndex} / ${total}` },
      {
        label: 'Clobber Check',
        value: visibleClobbers === 0 ? 'Clean (0)' : `${visibleClobbers} issue(s)`
      }
    ]);
  }

  function renderWorkbench() {
    const sim = compileRes ? simulateUntilStep(stepIndex) : null;
    syncStepperControls();
    renderFormulaAndDiag(sim);
    renderStats(sim);
    renderTree(sim);
    renderRegistersAndTable(sim);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 Challenges, Top-Level Static Datasets)
   * ------------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['reg_demand', 'clobber_hunt'],
    onNewProblems: () => {
      curRegChallenge = nextItem(REG_CHALLENGES, curRegChallenge);
      curClobChallenge = nextItem(CLOBBER_CHALLENGES, curClobChallenge);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const suInput = el('input', {
      type: 'number',
      min: '1',
      max: '16',
      placeholder: 'SU regs',
      className: 'input-sm'
    });
    const insnInput = el('input', {
      type: 'number',
      min: '1',
      max: '64',
      placeholder: 'insns',
      className: 'input-sm'
    });

    const clobCountInput = el('input', {
      type: 'number',
      min: '0',
      max: '32',
      placeholder: 'clobbers',
      className: 'input-sm'
    });
    const rootAsmSelect = el(
      'select',
      { 'aria-label': 'Final Beta instruction emitted at root' },
      [
        el('option', { value: '', textContent: '-- Select root instruction --' }),
        ...curClobChallenge.options.map((asm) => el('option', { value: asm, textContent: asm }))
      ]
    );

    const regPrompt = el('div', null, [
      '1) Consider expression ',
      el('code', { textContent: curRegChallenge.expr }),
      '. What is its Sethi-Ullman minimum temporary register demand SU, and how many Beta instructions are emitted by unoptimized post-order compilation?'
    ]);

    const clobPrompt = el('div', null, [
      '2) Compile ',
      el('code', { textContent: curClobChallenge.expr }),
      '. Under "Break It: Single-Reg Clobber (R1 only)", how many register clobber events occur, and under Safe Multi-Reg mode, what final Beta instruction is emitted at the AST root?'
    ]);

    challenges.setItems([
      {
        key: 'reg_demand',
        prompt: regPrompt,
        controls: [
          el('label', { className: 'inline-label' }, ['SU regs:', suInput]),
          el('label', { className: 'inline-label' }, ['Instructions:', insnInput])
        ],
        check: () => {
          const expected = compileAstToBeta(curRegChallenge.expr, { allowClobber: false });
          const gotSu = Number(suInput.value);
          const gotInsns = Number(insnInput.value);
          if (!Number.isInteger(gotSu) || !Number.isInteger(gotInsns) || suInput.value.trim() === '' || insnInput.value.trim() === '') {
            return { ok: false, msg: 'Enter integer values for both SU regs and total instructions.' };
          }
          if (gotSu === expected.sethiUllmanRegs && gotInsns === expected.instructions.length) {
            return {
              ok: true,
              msg: `Correct! ${curRegChallenge.expr} needs SU = ${expected.sethiUllmanRegs} temp register(s) and emits ${expected.instructions.length} post-order instructions.`
            };
          }
          return {
            ok: false,
            msg: `Not quite (got SU = ${gotSu}, instructions = ${gotInsns}). Hint: ${curRegChallenge.hint}`
          };
        }
      },
      {
        key: 'clobber_hunt',
        prompt: clobPrompt,
        controls: [
          el('label', { className: 'inline-label' }, ['R1 clobbers:', clobCountInput]),
          el('label', { className: 'inline-label' }, ['Root insn:', rootAsmSelect])
        ],
        check: () => {
          const clobRes = compileAstToBeta(curClobChallenge.expr, { allowClobber: true });
          const safeRes = compileAstToBeta(curClobChallenge.expr, { allowClobber: false });
          const expClob = clobRes.clobbered.length;
          const expRootAsm = safeRes.instructions[safeRes.instructions.length - 1].asm;

          const gotClob = Number(clobCountInput.value);
          const gotAsm = rootAsmSelect.value;
          if (!Number.isInteger(gotClob) || clobCountInput.value.trim() === '' || !gotAsm) {
            return { ok: false, msg: 'Enter the clobber count and select the final root instruction.' };
          }
          if (gotClob === expClob && gotAsm === expRootAsm) {
            return {
              ok: true,
              msg: `Correct! Single-reg mode causes ${expClob} clobber(s), while safe multi-reg compilation ends with ${expRootAsm}.`
            };
          }
          return {
            ok: false,
            msg: `Check again (got ${gotClob} clobbers, ${gotAsm}). Hint: ${curClobChallenge.hint}`
          };
        }
      }
    ]);
  }

  root.append(
    controlsBar,
    presetBar,
    presetDesc,
    stepBar,
    formulaBox.el,
    stats.el,
    diagBanner,
    workbenchGrid,
    challenges.el
  );

  syncModeButton();
  recompileExpression();
  renderChallenges();
}
