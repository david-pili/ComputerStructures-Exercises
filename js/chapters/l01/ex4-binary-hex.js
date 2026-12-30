/* Exercise 4: Bit-Weight & Hex Nibble Converter (c1s2v2) */
import { el, btn } from '../../core/dom.js';
import { toBin, toHex, groupBinFromLsb, decomposeUnsignedSum, checkNumeric, randInt } from '../../core/math.js';
import { createFormulaBox, createStatCards, createBitBank, createToggleBar, createChallengeGroup } from '../../components/ui.js';

const RA_SYMS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function initEx4({ markDone }) {
  const root = document.getElementById('ex4-root');
  if (!root) return;

  let bitWidth = 12;
  let rawVal = 2000; // 0x7D0

  const maxVal = () => (1 << bitWidth) - 1;
  const getDec = () => rawVal & maxVal();

  const widthInput = el('input', { type: 'number', min: '1', max: '16', value: String(bitWidth), className: 'input-xs' });
  const widthBar = createToggleBar(
    [4, 8, 12, 16].map((w) => ({ value: w, label: `${w}-bit` })),
    {
      initialValue: 12,
      trailing: [
        el('label', { className: 'inline-label' }, ['Bits (1\u201316):', widthInput]),
        btn('All 1s (Max)', () => {
          rawVal = maxVal();
          renderBank();
        }),
        btn('Clear (0)', () => {
          rawVal = 0;
          renderBank();
        }, { variant: 'ghost' })
      ],
      onSelect: (w) => setBitWidth(w)
    }
  );

  widthInput.addEventListener('change', () => {
    const parsed = parseInt(widthInput.value, 10);
    if (Number.isFinite(parsed)) setBitWidth(parsed);
  });

  const bankTitle = el('div', { className: 'panel-title' });
  const bankHolder = el('div');
  const sumBox = createFormulaBox();
  const bankWrap = el('div', { className: 'panel' }, [bankTitle, bankHolder, sumBox.el]);
  const stats = createStatCards();

  let targetDec = 2000;
  let hexTarget = 0x5a3;
  let raProblem = null;

  function newRA() {
    const arr = Array.from({ length: 6 }, () => randInt(0, 7));
    const k = randInt(2, 5);
    raProblem = { bits: arr.map((x) => toBin(x, 3)).join(''), k, ans: RA_SYMS[arr[k - 1]] };
  }
  newRA();

  function setBitWidth(w) {
    bitWidth = Math.max(1, Math.min(16, Math.round(w)));
    widthBar.setActive(bitWidth);
    widthInput.value = String(bitWidth);
    rawVal = rawVal & maxVal();
    if (targetDec > maxVal()) targetDec = randInt(1, maxVal());
    const hexMax = (1 << Math.max(4, bitWidth)) - 1;
    if (hexTarget > hexMax) hexTarget = randInt(1, hexMax);
    renderBank();
    renderChallenges();
  }

  function renderBank() {
    bankTitle.textContent = `${bitWidth}-Bit Interactive Switches (grouped into 4-bit hex nibbles from LSB)`;
    const dec = getDec();
    bankHolder.innerHTML = '';
    bankHolder.append(
      createBitBank({
        width: bitWidth,
        value: dec,
        nibbleGroup: true,
        onToggle: (pos) => {
          rawVal ^= 1 << pos;
          renderBank();
        }
      })
    );

    sumBox.update(decomposeUnsignedSum(dec, bitWidth));
    stats.update([
      { label: 'Binary (grouped by 4)', value: groupBinFromLsb(dec, bitWidth) },
      { label: 'Hexadecimal', value: toHex(dec, bitWidth) },
      { label: 'Unsigned Decimal', value: String(dec) },
      { label: 'Max Range (2^N - 1)', value: `0 .. ${maxVal()}` }
    ]);
  }

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete all 3 to mark Exercise 4 done)',
    requiredKeys: ['sw', 'hex', 'ra'],
    onNewProblems: () => {
      targetDec = randInt(1, maxVal());
      hexTarget = randInt(1, (1 << Math.max(4, bitWidth)) - 1);
      newRA();
      renderChallenges();
    },
    onAllPassed: () => markDone('ex4')
  });

  function renderChallenges() {
    const hexBits = Math.max(4, bitWidth);
    const hexInp = el('input', { type: 'text', placeholder: 'e.g. 0x5A3', className: 'mono' });
    const raInp = el('input', { type: 'text', placeholder: 'Symbol A-H', className: 'mono' });

    challenges.setItems([
      {
        key: 'sw',
        prompt: `1) Toggle the ${bitWidth}-bit switches above to represent decimal ${targetDec} (range 0..${maxVal()}).`,
        buttonText: 'Check Switches',
        check: () => {
          const cur = getDec();
          return cur === targetDec
            ? { ok: true, msg: `Correct! ${targetDec} = ${toHex(targetDec)}.` }
            : { ok: false, msg: `Switches currently equal ${cur}, target is ${targetDec}.` };
        }
      },
      {
        key: 'hex',
        prompt: `2) Convert the ${hexBits}-bit binary string "${groupBinFromLsb(hexTarget, hexBits)}" to hexadecimal:`,
        controls: [hexInp],
        buttonText: 'Check Hex',
        check: () => {
          const res = checkNumeric(hexInp.value, hexTarget, 0);
          return res.ok
            ? { ok: true, msg: `Correct! ${toHex(hexTarget)}.` }
            : { ok: false, msg: 'Group bits into 4s from the right and enter as 0x...' };
        }
      },
      {
        key: 'ra',
        prompt: `3) Random Access: A 3-bit fixed-length code maps A=000, B=001, C=010, D=011, E=100, F=101, G=110, H=111. In the bitstream "${raProblem.bits}", what is symbol #${raProblem.k} (1-indexed)?`,
        controls: [raInp],
        buttonText: 'Check Symbol',
        check: () =>
          raInp.value.trim().toUpperCase() === raProblem.ans
            ? { ok: true, msg: `Correct! Skipping ${(raProblem.k - 1) * 3} bits leads straight to ${raProblem.ans}.` }
            : { ok: false, msg: `Skip (${raProblem.k}-1)*3 = ${(raProblem.k - 1) * 3} bits from the left.` }
      }
    ]);
  }

  root.append(widthBar.el, bankWrap, stats.el, challenges.el);
  renderBank();
  renderChallenges();
}
