/* Exercise 2: PC-Relative Branch Target Calculator (c9s1v8 - c9s1v9) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { sext16, computeBranchTarget, encodeBeta } from '../../core/beta.js';
import { toHex, evalExpr, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const BRANCH_PRESETS = [
  { id: 'loop', label: 'Backward Loop (BNE, C=-3)', insn: 'BNE', pc: 0x10, c: -3, raVal: 0x104, zeroExt: false, noScale: false },
  { id: 'self', label: 'Self-Loop (BEQ, C=-1)', insn: 'BEQ', pc: 0x100, c: -1, raVal: 0x104, zeroExt: false, noScale: false },
  { id: 'fwd', label: 'Forward Skip (BEQ, C=+4)', insn: 'BEQ', pc: 0x200, c: 4, raVal: 0x104, zeroExt: false, noScale: false },
  { id: 'ldr', label: 'PC-Rel Load (LDR, C=+6)', insn: 'LDR', pc: 0x40, c: 6, raVal: 0x104, zeroExt: false, noScale: false },
  { id: 'jmp', label: 'Return Jump (JMP)', insn: 'JMP', pc: 0x150, c: 0, raVal: 0x104, zeroExt: false, noScale: false },
  { id: 'bug_zext', label: 'Break It: No sext16', insn: 'BNE', pc: 0x10, c: -3, raVal: 0x104, zeroExt: true, noScale: false },
  { id: 'bug_scale', label: 'Break It: No x4 / Unaligned', insn: 'BNE', pc: 0x12, c: -3, raVal: 0x104, zeroExt: false, noScale: true }
];

const INSN_OPTIONS = [
  { value: 'BEQ', label: 'BEQ(R1, C, R31)' },
  { value: 'BNE', label: 'BNE(R1, C, R31)' },
  { value: 'LDR', label: 'LDR(C, R1)' },
  { value: 'JMP', label: 'JMP(RA, R31)' }
];

const TARGET_PROBLEMS = [
  { insn: 'BNE', pc: 0x10, imm16: 0xfffd },
  { insn: 'BEQ', pc: 0x100, imm16: 0xffff },
  { insn: 'BEQ', pc: 0x240, imm16: 0x0005 },
  { insn: 'BNE', pc: 0x80, imm16: 0xfff8 },
  { insn: 'LDR', pc: 0x300, imm16: 0x000a },
  { insn: 'BEQ', pc: 0x1048, imm16: 0xfffb }
];

const OFFSET_PROBLEMS = [
  { insn: 'BNE', pc: 0x10, target: 0x08 },
  { insn: 'BEQ', pc: 0x200, target: 0x218 },
  { insn: 'BNE', pc: 0x120, target: 0x10c },
  { insn: 'BEQ', pc: 0x400, target: 0x400 },
  { insn: 'BEQ', pc: 0x84, target: 0x98 },
  { insn: 'BNE', pc: 0x1020, target: 0x1000 }
];

function classifyPattern(insn, signedC) {
  if (insn === 'JMP') return 'Indirect Register Jump';
  if (insn === 'LDR') return 'PC-Relative Memory Load';
  if (signedC === -1) return 'Self-Loop (C = -1)';
  if (signedC === 0) return 'Fall-Through (C = 0)';
  if (signedC < 0) return 'Backward Loop (C < 0)';
  return 'Forward Skip (C > 0)';
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  const state = {
    insn: 'BNE',
    pc: 0x10,
    imm16: 0xfffd, // -3
    raVal: 0x104,
    breakZeroExt: false,
    breakNoScale: false
  };

  const presetBar = createToggleBar(
    BRANCH_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: 'loop',
      onSelect: (id) => {
        const p = BRANCH_PRESETS.find((item) => item.id === id);
        if (!p) return;
        state.insn = p.insn;
        state.pc = p.pc >>> 0;
        state.imm16 = p.c & 0xffff;
        state.raVal = p.raVal >>> 0;
        state.breakZeroExt = p.zeroExt;
        state.breakNoScale = p.noScale;
        syncInputsFromState();
        render();
      }
    }
  );

  const insnBar = createToggleBar(INSN_OPTIONS, {
    initialValue: state.insn,
    onSelect: (val) => {
      state.insn = val;
      presetBar.setActive(null);
      syncInputsFromState();
      render();
    }
  });

  // Persistent inputs mounted once outside dynamic containers
  const pcInput = el('input', {
    type: 'text',
    className: 'input-sm',
    value: toHex(state.pc, 32),
    placeholder: '0x10 or 16',
    'aria-label': 'Program Counter PC'
  });

  const cInput = el('input', {
    type: 'text',
    className: 'input-sm',
    value: String(sext16(state.imm16)),
    placeholder: '-32768..32767 or 0x...',
    'aria-label': '16-bit offset C'
  });

  const raInput = el('input', {
    type: 'text',
    className: 'input-sm',
    value: toHex(state.raVal, 32),
    placeholder: '0x104',
    'aria-label': 'Register RA value for JMP'
  });

  const bugZeroExtChk = el('input', { type: 'checkbox' });
  const bugNoScaleChk = el('input', { type: 'checkbox' });

  pcInput.addEventListener('input', () => {
    try {
      const parsed = evalExpr(pcInput.value);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffffffff) {
        state.pc = parsed >>> 0;
        presetBar.setActive(null);
        render();
      }
    } catch (e) {
      // Wait for valid number while typing
    }
  });

  cInput.addEventListener('input', () => {
    try {
      const parsed = evalExpr(cInput.value);
      if (Number.isInteger(parsed) && parsed >= -32768 && parsed <= 65535) {
        state.imm16 = parsed & 0xffff;
        presetBar.setActive(null);
        render();
      }
    } catch (e) {
      // Wait for valid literal while typing
    }
  });

  raInput.addEventListener('input', () => {
    try {
      const parsed = evalExpr(raInput.value);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffffffff) {
        state.raVal = parsed >>> 0;
        presetBar.setActive(null);
        render();
      }
    } catch (e) {
      // Wait for valid address while typing
    }
  });

  bugZeroExtChk.addEventListener('change', () => {
    state.breakZeroExt = bugZeroExtChk.checked;
    presetBar.setActive(null);
    render();
  });

  bugNoScaleChk.addEventListener('change', () => {
    state.breakNoScale = bugNoScaleChk.checked;
    presetBar.setActive(null);
    render();
  });

  function syncInputsFromState() {
    insnBar.setActive(state.insn);
    pcInput.value = toHex(state.pc, 32);
    cInput.value = String(sext16(state.imm16));
    raInput.value = toHex(state.raVal, 32);
    bugZeroExtChk.checked = state.breakZeroExt;
    bugNoScaleChk.checked = state.breakNoScale;
    const isJmp = state.insn === 'JMP';
    cInput.disabled = isJmp;
    raInput.disabled = !isJmp;
    bugZeroExtChk.disabled = isJmp;
    bugNoScaleChk.disabled = isJmp;
  }

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Instruction, PC, Offset & Break-It Bug Toggles' }),
    insnBar.el,
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['PC:', pcInput]),
      btn('PC - 4', () => {
        state.pc = (state.pc - 4) >>> 0;
        presetBar.setActive(null);
        pcInput.value = toHex(state.pc, 32);
        render();
      }),
      btn('PC + 4', () => {
        state.pc = (state.pc + 4) >>> 0;
        presetBar.setActive(null);
        pcInput.value = toHex(state.pc, 32);
        render();
      }),
      btn('Toggle Unaligned (+2)', () => {
        state.pc = ((state.pc & 3) === 0 ? state.pc + 2 : state.pc & ~3) >>> 0;
        presetBar.setActive(null);
        pcInput.value = toHex(state.pc, 32);
        render();
      })
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Offset C:', cInput]),
      btn('C - 1', () => {
        if (state.insn === 'JMP') return;
        const nextC = sext16(state.imm16) - 1;
        state.imm16 = nextC & 0xffff;
        presetBar.setActive(null);
        cInput.value = String(sext16(state.imm16));
        render();
      }),
      btn('C + 1', () => {
        if (state.insn === 'JMP') return;
        const nextC = sext16(state.imm16) + 1;
        state.imm16 = nextC & 0xffff;
        presetBar.setActive(null);
        cInput.value = String(sext16(state.imm16));
        render();
      }),
      el('label', { className: 'inline-label' }, ['Reg[RA] (JMP):', raInput])
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, [
        bugZeroExtChk,
        'Break It (a): Unsigned zero-extend C (ignore sext16)'
      ]),
      el('label', { className: 'inline-label' }, [
        bugNoScaleChk,
        'Break It (b): Missing x4 word-offset scaling'
      ])
    ])
  ]);

  const stripWrap = el('div', { className: 'svg-wrap' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function renderMemoryStrip(info) {
    const svg = svgEl('svg', { viewBox: '0 0 740 176', width: '100%', height: '176', class: 'centered-svg' });

    const baseWordPc = (state.pc & ~3) >>> 0;
    const minSlotIdx = -4;
    const maxSlotIdx = 4;
    const slotW = 72;
    const slotGap = 6;
    const totalW = 9 * slotW + 8 * slotGap;
    const startX = (740 - totalW) / 2;
    const boxY = 64;
    const boxH = 66;

    const targetDeltaBytes = (info.effTarget - baseWordPc) | 0;
    const targetAligned = (info.effTarget & 3) === 0;
    const targetSlotIdx = targetDeltaBytes / 4;
    const targetInWindow =
      targetAligned && Number.isInteger(targetSlotIdx) && targetSlotIdx >= minSlotIdx && targetSlotIdx <= maxSlotIdx;

    const anyBug = info.hasBug || !info.pcAligned || !targetAligned;
    const arrowColor = anyBug ? THEME.red : THEME.green;

    // Draw 9 word-aligned memory slots centered at baseWordPc
    for (let idx = minSlotIdx; idx <= maxSlotIdx; idx++) {
      const slotAddr = (baseWordPc + idx * 4) >>> 0;
      const x = startX + (idx - minSlotIdx) * (slotW + slotGap);
      const isPc = idx === 0;
      const isPcPlus4 = idx === 1;
      const isTarget = targetInWindow && idx === targetSlotIdx;

      let fill = THEME.white;
      let stroke = THEME.slateLight;
      let strokeWidth = 1.5;
      let roleText = idx < 0 ? `PC${idx * 4}` : idx === 0 ? 'PC' : `PC+${idx * 4}`;

      if (isPc) {
        fill = info.pcAligned ? THEME.amberPale : THEME.redSoft;
        stroke = info.pcAligned ? THEME.amber : THEME.red;
        strokeWidth = 2.2;
      }
      if (isPcPlus4) {
        fill = THEME.blueSoft;
        stroke = THEME.blue;
        strokeWidth = 1.8;
      }
      if (isTarget) {
        fill = anyBug ? THEME.redSoft : THEME.greenSoft;
        stroke = arrowColor;
        strokeWidth = 2.4;
      }

      svg.appendChild(
        svgEl('rect', {
          x,
          y: boxY,
          width: slotW,
          height: boxH,
          rx: 6,
          fill,
          stroke,
          'stroke-width': strokeWidth
        })
      );

      svg.appendChild(
        svgEl(
          'text',
          {
            x: x + slotW / 2,
            y: boxY + 18,
            'text-anchor': 'middle',
            'font-size': '10',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: isTarget ? arrowColor : isPc ? THEME.amberDark : isPcPlus4 ? THEME.blue : THEME.muted
          },
          roleText
        )
      );

      svg.appendChild(
        svgEl(
          'text',
          {
            x: x + slotW / 2,
            y: boxY + 37,
            'text-anchor': 'middle',
            'font-size': '9.5',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: THEME.ink
          },
          toHex(slotAddr, 16)
        )
      );

      const tag = isTarget
        ? isPc
          ? 'PC & TGT'
          : isPcPlus4
            ? 'PC+4 & TGT'
            : state.insn === 'LDR'
              ? 'DATA TGT'
              : 'TARGET'
        : isPc
          ? state.insn
          : isPcPlus4
            ? 'NEXT'
            : 'word';

      svg.appendChild(
        svgEl(
          'text',
          {
            x: x + slotW / 2,
            y: boxY + 55,
            'text-anchor': 'middle',
            'font-size': '9',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: isTarget ? arrowColor : THEME.muted
          },
          tag
        )
      );
    }

    // Arc / Arrow showing transfer from PC+4 (or PC for JMP) to Target
    const srcSlot = state.insn === 'JMP' ? 0 : 1;
    const srcX = startX + (srcSlot - minSlotIdx) * (slotW + slotGap) + slotW / 2;

    if (targetInWindow) {
      const dstX = startX + (targetSlotIdx - minSlotIdx) * (slotW + slotGap) + slotW / 2;
      if (srcX === dstX) {
        svg.appendChild(
          svgEl('path', {
            d: `M ${srcX - 10} ${boxY} C ${srcX - 18} 26, ${srcX + 18} 26, ${srcX + 10} ${boxY - 2}`,
            fill: 'none',
            stroke: arrowColor,
            'stroke-width': 2.4
          })
        );
        svg.appendChild(
          svgEl('polygon', {
            points: `${srcX + 10},${boxY} ${srcX + 5},${boxY - 8} ${srcX + 15},${boxY - 8}`,
            fill: arrowColor
          })
        );
      } else {
        const midX = (srcX + dstX) / 2;
        const arcH = Math.max(18, 52 - Math.abs(targetSlotIdx - srcSlot) * 4);
        svg.appendChild(
          svgEl('path', {
            d: `M ${srcX} ${boxY} Q ${midX} ${arcH}, ${dstX} ${boxY - 3}`,
            fill: 'none',
            stroke: arrowColor,
            'stroke-width': 2.4,
            'stroke-dasharray': anyBug ? '5,3' : null
          })
        );
        svg.appendChild(
          svgEl('polygon', {
            points: `${dstX},${boxY} ${dstX - 5},${boxY - 9} ${dstX + 5},${boxY - 9}`,
            fill: arrowColor
          })
        );
      }

      svg.appendChild(
        svgEl(
          'text',
          {
            x: (srcX + dstX) / 2,
            y: 20,
            'text-anchor': 'middle',
            'font-size': '11',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: arrowColor
          },
          info.bannerText
        )
      );
    } else {
      // Off-window or unaligned target indicator
      const goRight = state.insn === 'JMP' ? info.effTarget >= state.pc : info.effBytes >= 0;
      const endX = goRight ? 718 : 22;
      svg.appendChild(
        svgEl('path', {
          d: `M ${srcX} ${boxY} Q ${(srcX + endX) / 2} 22, ${endX} 44`,
          fill: 'none',
          stroke: arrowColor,
          'stroke-width': 2.4,
          'stroke-dasharray': '5,3'
        })
      );
      svg.appendChild(
        svgEl('polygon', {
          points: goRight ? '722,45 712,39 714,49' : '18,45 28,39 26,49',
          fill: arrowColor
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: 370,
            y: 20,
            'text-anchor': 'middle',
            'font-size': '11',
            'font-weight': '700',
            'font-family': 'monospace',
            fill: arrowColor
          },
          info.bannerText
        )
      );
    }

    // Bottom status banner inside SVG
    svg.appendChild(
      svgEl('rect', {
        x: startX,
        y: 140,
        width: totalW,
        height: 26,
        rx: 6,
        fill: anyBug ? THEME.redSoft : THEME.greenSoft,
        stroke: anyBug ? THEME.red : THEME.green,
        'stroke-width': 1.5
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: 370,
          y: 157,
          'text-anchor': 'middle',
          'font-size': '10.5',
          'font-weight': '700',
          'font-family': 'monospace',
          fill: anyBug ? THEME.redDark : THEME.greenDark
        },
        info.footerText
      )
    );

    stripWrap.innerHTML = '';
    stripWrap.append(svg);
  }

  function render() {
    const imm16 = state.imm16 & 0xffff;
    const trueCalc = computeBranchTarget(state.pc, imm16);
    const immHex = toHex(imm16, 16);
    const pcHex = toHex(state.pc, 32);
    const pcPlus4Hex = toHex(trueCalc.pcPlus4, 32);

    const isJmp = state.insn === 'JMP';
    const effLit = state.breakZeroExt ? imm16 : trueCalc.signedLiteral;
    const effBytes = state.breakNoScale ? effLit : 4 * effLit;
    const effTarget = isJmp ? state.raVal >>> 0 : (trueCalc.pcPlus4 + effBytes) >>> 0;
    const effTargetHex = toHex(effTarget, 32);
    const targetAligned = (effTarget & 3) === 0;
    const hasBug = !isJmp && (state.breakZeroExt || state.breakNoScale);

    const lines = [];
    if (isJmp) {
      lines.push(`$\\text{Target} = \\text{Reg}[R_A] = ${effTargetHex}$`);
      lines.push(`$\\text{Link } R_C \\leftarrow \\text{PC} + 4 = ${pcHex} + 4 = ${pcPlus4Hex}$`);
    } else {
      lines.push(`$\\text{PC} + 4 = ${pcHex} + 4 = ${pcPlus4Hex}$`);
      if (state.breakZeroExt && trueCalc.signedLiteral < 0) {
        lines.push(
          `BUG (a) No $\\text{sext}_{16}$: $\\text{zext}_{16}(\\text{${immHex}}) = +${effLit}$ instead of $${trueCalc.signedLiteral}$`
        );
      } else if (state.breakZeroExt) {
        lines.push(
          `$\\text{zext}_{16}(\\text{${immHex}}) = ${effLit}$ (Note: bug only alters negative literals with bit $15 = 1$)`
        );
      }

      if (state.breakNoScale) {
        lines.push(
          `BUG (b) Missing $\\times 4$: $\\text{Offset} = ${effLit}\\text{ bytes}$ (true byte offset $= 4 \\cdot (${effLit}) = ${4 * effLit}$)`
        );
      } else {
        lines.push(
          `$\\text{Offset} = 4 \\cdot ${state.breakZeroExt ? '\\text{zext}_{16}' : '\\text{sext}_{16}'}(\\text{${immHex}}) = 4 \\cdot (${effLit}) = ${effBytes}\\text{ bytes}$`
        );
      }

      lines.push(
        `$\\text{Target} = (\\text{PC} + 4) + \\text{Offset} = ${pcPlus4Hex} + (${effBytes}) = ${effTargetHex}$`
      );
    }

    formulaBox.update(lines);

    const insnWord =
      state.insn === 'JMP'
        ? encodeBeta({ op: 'JMP', ra: 28, rc: 31 })
        : state.insn === 'LDR'
          ? encodeBeta({ op: 'LDR', ra: 31, literal: trueCalc.signedLiteral, rc: 1 })
          : encodeBeta({ op: state.insn, ra: 1, literal: trueCalc.signedLiteral, rc: 31 });

    let alignStatus = '4-Byte Aligned (Valid)';
    if (!trueCalc.aligned && !targetAligned) alignStatus = 'UNALIGNED PC & Target';
    else if (!trueCalc.aligned) alignStatus = `UNALIGNED PC (mod 4 = ${state.pc & 3})`;
    else if (!targetAligned) alignStatus = `UNALIGNED Target (mod 4 = ${effTarget & 3})`;

    let linkRule = 'RC <- PC+4; Fall-through if not taken';
    if (state.insn === 'LDR') linkRule = 'Loads 32-bit word at Target into R1';
    else if (state.insn === 'JMP') linkRule = 'Unconditional; saves PC+4 into RC';

    stats.update([
      { label: 'Control Pattern', value: classifyPattern(state.insn, trueCalc.signedLiteral) },
      { label: 'Encoded Word', value: toHex(insnWord, 32) },
      { label: 'Alignment Check', value: alignStatus },
      { label: 'Semantics', value: linkRule }
    ]);

    let bannerText = isJmp
      ? `JMP -> ${effTargetHex}`
      : `${effBytes >= 0 ? '+' : ''}${effBytes} B (${effLit} words) -> ${effTargetHex}`;
    if (state.breakNoScale && !isJmp) {
      bannerText = `BUG (no x4): ${effBytes >= 0 ? '+' : ''}${effBytes} B -> ${effTargetHex}`;
    } else if (state.breakZeroExt && trueCalc.signedLiteral < 0 && !isJmp) {
      bannerText = `BUG (no sext16): +${effBytes} B -> ${effTargetHex}`;
    }

    let footerText = `Valid 4-byte aligned target ${effTargetHex} (PC+4 = ${pcPlus4Hex})`;
    if (!trueCalc.aligned) {
      footerText = `FAULT: PC ${pcHex} is not a multiple of 4!`;
    } else if (!targetAligned) {
      footerText = `FAULT: Unaligned landing address ${effTargetHex} (not a multiple of 4)!`;
    } else if (hasBug && state.breakZeroExt && trueCalc.signedLiteral < 0) {
      footerText = `BUG: Backward branch C=${trueCalc.signedLiteral} jumped forward +${effLit} words to ${effTargetHex}!`;
    } else if (hasBug && state.breakNoScale) {
      footerText = `BUG: Unscaled offset landed at ${effTargetHex} instead of ${toHex(trueCalc.target, 32)}!`;
    }

    renderMemoryStrip({
      effTarget,
      effBytes,
      pcAligned: trueCalc.aligned,
      hasBug,
      bannerText,
      footerText
    });
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['target_addr', 'offset_lit'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex2')
  });

  function pickChallenges() {
    const p1 = pickRandom(TARGET_PROBLEMS);
    const calc1 = computeBranchTarget(p1.pc, p1.imm16);

    const p2 = pickRandom(OFFSET_PROBLEMS);
    const expectedC = ((p2.target - (p2.pc + 4)) / 4) | 0;

    const tgtInp = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: 'e.g. 0x08'
    });
    const offInp = el('input', {
      type: 'text',
      className: 'input-sm',
      placeholder: 'e.g. -2 or 0xFFFE'
    });

    challenges.setItems([
      {
        key: 'target_addr',
        prompt: `1) An instruction ${p1.insn} sits at PC = ${toHex(p1.pc, 32)} with 16-bit constant field ${toHex(p1.imm16, 16)} (signed C = ${calc1.signedLiteral}). What is the resulting target byte address (enter in hex, e.g. 0x...)?`,
        controls: [tgtInp],
        buttonText: 'Check Target',
        check: () => {
          let got;
          try {
            got = evalExpr(tgtInp.value);
          } catch (e) {
            return { ok: false, msg: 'Enter a valid hex or integer address (e.g. 0x100).' };
          }
          if ((got >>> 0) === calc1.target) {
            return {
              ok: true,
              msg: `Correct! (${toHex(p1.pc)} + 4) + 4*(${calc1.signedLiteral}) = ${toHex(calc1.pcPlus4)} + (${calc1.offsetBytes}) = ${toHex(calc1.target)}.`
            };
          }
          return {
            ok: false,
            msg: `Use Target = (PC + 4) + 4 * sext16(C). Remember PC + 4 = ${toHex(calc1.pcPlus4)} and C = ${calc1.signedLiteral}.`
          };
        }
      },
      {
        key: 'offset_lit',
        prompt: `2) Assembler Offset: A ${p2.insn} instruction at PC = ${toHex(p2.pc, 32)} must jump to label L at ${toHex(p2.target, 32)}. What 16-bit signed word offset C should be encoded in the instruction?`,
        controls: [offInp],
        buttonText: 'Check Offset C',
        check: () => {
          let got;
          try {
            got = evalExpr(offInp.value);
          } catch (e) {
            return { ok: false, msg: 'Enter a signed decimal integer (e.g. -2) or 16-bit hex (e.g. 0xFFFE).' };
          }
          if (!Number.isInteger(got) || got < -32768 || got > 65535) {
            return { ok: false, msg: 'Offset C must fit in 16 bits (-32768..32767 or 0x0000..0xFFFF).' };
          }
          if (sext16(got) === expectedC) {
            return {
              ok: true,
              msg: `Correct! C = (${toHex(p2.target)} - ${toHex(p2.pc + 4)}) / 4 = ${expectedC} (${toHex(expectedC & 0xffff, 16)}).`
            };
          }
          return {
            ok: false,
            msg: `Remember the offset is relative to PC + 4 = ${toHex(p2.pc + 4)}, in 4-byte words: (Target - (PC + 4)) / 4.`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, stripWrap, formulaBox.el, stats.el, challenges.el);
  syncInputsFromState();
  render();
  pickChallenges();
}
