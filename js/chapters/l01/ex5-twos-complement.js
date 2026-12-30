/* Exercise 5: Two's Complement Negation & Adder Workbench (c1s2v3) */
import { el, btn } from '../../core/dom.js';
import {
  evalExpr,
  toBin,
  toTwos,
  randInt,
  decomposeTwosSum,
  decomposeUnsignedSum,
  decomposeSignedMagSum
} from '../../core/math.js';
import { createFormulaBox, createBitBank, createToggleBar, createChallengeGroup } from '../../components/ui.js';

export function initEx5({ markDone }) {
  const root = document.getElementById('ex5-root');
  if (!root) return;

  let bitWidth = 8;
  let rawVal = 0b11111011; // -5 in 8-bit

  const modeBar = createToggleBar(
    [
      { value: 5, label: '5-Bit Mode (-16 .. +15)' },
      { value: 8, label: '8-Bit Mode (-128 .. +127)' }
    ],
    {
      initialValue: 8,
      size: '',
      onSelect: (w) => {
        bitWidth = w;
        if (w === 5) rawVal = rawVal & 0x1f;
        renderSwitches();
      }
    }
  );

  const switchTitle = el('div', { className: 'panel-title' });
  const bankHolder = el('div');
  const sumBox = createFormulaBox();
  const switchPanel = el('div', { className: 'panel' }, [switchTitle, bankHolder, sumBox.el]);

  function renderSwitches() {
    switchTitle.textContent = `${bitWidth}-Bit Representation Comparator (MSB highlighted in red)`;
    const uVal = rawVal & ((1 << bitWidth) - 1);
    bankHolder.innerHTML = '';
    bankHolder.append(
      createBitBank({
        width: bitWidth,
        value: uVal,
        msbNegative: true,
        onToggle: (pos) => {
          rawVal ^= 1 << pos;
          renderSwitches();
        }
      })
    );
    sumBox.update([
      decomposeTwosSum(uVal, bitWidth),
      decomposeUnsignedSum(uVal, bitWidth, 'Unsigned'),
      decomposeSignedMagSum(uVal, bitWidth)
    ]);
  }

  // Persistent ~A + 1 Stepper
  let stepA = 25;
  let negStage = 0;
  const aInput = el('input', { type: 'number', min: '-128', max: '127', value: String(stepA), className: 'input-sm' });
  const stepBtn = btn('Next Step', () => {
    negStage = negStage < 2 ? negStage + 1 : 0;
    renderStepper();
  }, { variant: 'primary' });
  const stepperOut = el('div', { className: 'mt-xs' });
  const stepperPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Interactive ~A + 1 Negation Stepper (8-bit)' }),
    el('div', { className: 'challenge-row' }, [el('label', { textContent: 'Integer A (-128..127):' }), aInput, stepBtn]),
    stepperOut
  ]);

  aInput.addEventListener('change', () => {
    const v = parseInt(aInput.value, 10);
    if (Number.isFinite(v)) {
      stepA = Math.max(-128, Math.min(127, v));
      negStage = 0;
      renderStepper();
    }
  });

  function renderStepper() {
    stepBtn.textContent = negStage < 2 ? 'Next Step' : 'Restart';
    const aU = stepA & 0xff;
    const invA = (~aU) & 0xff;
    const negA = (invA + 1) & 0xff;
    stepperOut.innerHTML = '';
    stepperOut.append(el('div', { className: 'mono', textContent: `1) Original A (${toTwos(aU, 8)}):   ${toBin(aU, 8)}` }));
    if (negStage >= 1) stepperOut.append(el('div', { className: 'mono', textContent: `2) Bitwise ~A:          ${toBin(invA, 8)}` }));
    if (negStage >= 2) {
      stepperOut.append(el('div', { className: 'mono text-ok', textContent: `3) ~A + 1 = -A (${toTwos(negA, 8)}): ${toBin(negA, 8)}` }));
      stepperOut.append(el('div', { className: 'mono text-muted text-sm', textContent: `Check: A + (-A) mod 256 = ${toBin((aU + negA) & 0xff, 8)} (0)` }));
    }
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 5 done)',
    requiredKeys: ['neg', 'sub'],
    onNewProblems: newChallenge,
    onAllPassed: () => markDone('ex5')
  });

  function newChallenge() {
    const targetNeg = -randInt(1, 14);
    const subB = randInt(10, 49);
    const subA = randInt(20, 79);
    const subInp = el('input', { type: 'text', placeholder: 'e.g. -17 or 0b11101111', className: 'mono' });
    const ovfSel = el('select', null, [
      el('option', { value: 'no', textContent: 'No signed overflow' }),
      el('option', { value: 'yes', textContent: 'Signed overflow' })
    ]);

    challenges.setItems([
      {
        key: 'neg',
        prompt: `1) Using the interactive switches above (in either 5-bit or 8-bit mode), form ${targetNeg} in two's complement.`,
        buttonText: 'Check Switches',
        check: () => {
          const cur = toTwos(rawVal, bitWidth);
          return cur === targetNeg
            ? { ok: true, msg: `Correct! ${toBin(rawVal, bitWidth)} represents ${targetNeg} in ${bitWidth}-bit two's complement.` }
            : { ok: false, msg: `Switches currently represent ${cur} in ${bitWidth}-bit two's complement.` };
        }
      },
      {
        key: 'sub',
        prompt: `2) In 8-bit two's complement, compute B - A = ${subB} - ${subA} (using B + (~A + 1)):`,
        controls: [subInp, ovfSel],
        buttonText: 'Check Subtraction',
        check: () => {
          const expectedDiff = subB - subA;
          const expectedOvf = expectedDiff < -128 || expectedDiff > 127 ? 'yes' : 'no';
          let gotVal = NaN;
          try {
            gotVal = toTwos(evalExpr(subInp.value), 8);
          } catch (e) {
            return { ok: false, msg: `Error: ${e.message}` };
          }
          return gotVal === toTwos(expectedDiff, 8) && ovfSel.value === expectedOvf
            ? { ok: true, msg: `Correct! ${subB} - ${subA} = ${expectedDiff} (0b${toBin(expectedDiff, 8)}).` }
            : { ok: false, msg: 'Check both the 8-bit result and overflow selection.' };
        }
      }
    ]);
  }

  root.append(modeBar.el, switchPanel, stepperPanel, challenges.el);
  renderSwitches();
  renderStepper();
  newChallenge();
}
