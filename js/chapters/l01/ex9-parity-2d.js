/* Exercise 9: Interactive 2D Parity Matrix (c1s4v1 & c1s4v2) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { randInt } from '../../core/math.js';
import { analyze2DParity, make2DParityGrid, extract2DDataRows } from '../../core/coding.js';
import { createFormulaBox, createToggleBar } from '../../components/ui.js';

const LECTURE_DRILLS = [
  { label: 'Lecture Transmission 1', grid: [[1, 1, 0, 0], [0, 0, 0, 0], [0, 1, 0, 1], [1, 0, 0, null]], cleanRolls: ['110', '000', '010'] },
  { label: 'Lecture Transmission 2', grid: [[1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 1], [0, 1, 1, null]], cleanRolls: ['001', '011', '001'] },
  { label: 'Lecture Transmission 3', grid: [[0, 1, 1, 1], [1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, null]], cleanRolls: ['011', '100', '011'] }
];

export function initEx9({ markDone }) {
  const root = document.getElementById('ex9-root');
  if (!root) return;

  let mode = 'correct';
  let grid = [];
  let cleanRolls = [];
  let encodeOk = false;
  let correctOk = false;

  const modeBar = createToggleBar(
    [
      { value: 'correct', label: 'Mode 1: Correct 1-Bit Error' },
      { value: 'encode', label: 'Mode 2: Encode Parity Bits' },
      { value: 'break', label: 'Mode 3: Break It (Multi-Bit)' }
    ],
    {
      initialValue: 'correct',
      onSelect: (m) => {
        if (m === 'correct') loadCorrectDrill(0);
        else if (m === 'encode') loadRandomEncode();
        else loadBreakSandbox();
      }
    }
  );

  const subBar = el('div', { className: 'toolbar' });
  const instrEl = el('p', { className: 'text-muted text-sm mb-sm' });
  const pGridWrap = el('div');
  const paritySumsBox = createFormulaBox();
  const matrixPanel = el('div', { className: 'panel' }, [subBar, instrEl, pGridWrap, paritySumsBox.el]);
  const diagFeedback = el('div', { className: 'feedback' });

  const cloneGrid = (g) => g.map((r) => r.slice());
  const randomData3x3 = () => [0, 1, 2].map(() => [randInt(0, 1), randInt(0, 1), randInt(0, 1)]);

  function loadRandomEncode() {
    mode = 'encode';
    grid = randomData3x3().map((r) => [...r, 0]);
    grid.push([0, 0, 0, null]);
    cleanRolls = extract2DDataRows(grid);
    renderMatrix();
  }

  function loadCorrectDrill(useIdx) {
    mode = 'correct';
    if (typeof useIdx === 'number') {
      grid = cloneGrid(LECTURE_DRILLS[useIdx].grid);
      cleanRolls = LECTURE_DRILLS[useIdx].cleanRolls.slice();
    } else {
      const g = make2DParityGrid(randomData3x3());
      cleanRolls = extract2DDataRows(g);
      g[randInt(0, 2)][randInt(0, 2)] ^= 1;
      grid = g;
    }
    renderMatrix();
  }

  function loadBreakSandbox() {
    mode = 'break';
    grid = [[1, 0, 1, 0], [0, 1, 0, 1], [1, 1, 0, 0], [0, 0, 1, null]];
    cleanRolls = ['101', '010', '110'];
    renderMatrix();
  }

  function makeParityLine(label, bits) {
    const s = bits[0] + bits[1] + bits[2] + bits[3];
    const rem = s % 2;
    return el('div', {
      className: rem !== 0 ? 'formula-sum-odd' : '',
      textContent: `${label}: $${bits.join(' + ')} = ${s} \\equiv ${rem} \\pmod 2$ (${rem === 0 ? 'even' : 'ODD'})`
    });
  }

  function renderMatrix() {
    subBar.innerHTML = '';
    if (mode === 'correct') {
      LECTURE_DRILLS.forEach((d, idx) => subBar.append(btn(d.label, () => loadCorrectDrill(idx))));
      subBar.append(btn('Random 1-Bit Error', () => loadCorrectDrill()));
    } else if (mode === 'encode') {
      subBar.append(btn('New 3x3 Data', loadRandomEncode));
    } else {
      subBar.append(btn('Reset Clean 3x3', loadBreakSandbox));
    }

    instrEl.textContent =
      mode === 'correct'
        ? 'Click the corrupted bit (highlighted at the red row/col intersection) to repair the transmission.'
        : mode === 'encode'
        ? 'Click the shaded parity bits (right column & bottom row) so every row and column has even parity.'
        : 'Click any bits to inject 2-bit errors (detected, ambiguous) or 4-bit rectangle errors (silently undetected!).';

    const { badRows, badCols } = analyze2DParity(grid);
    const pGrid = el('div', { className: 'parity-grid' });

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (r === 3 && c === 3) {
          pGrid.append(el('div', { className: 'parity-corner', textContent: 'P' }));
          continue;
        }
        const isParity = r === 3 || c === 3;
        const locked = mode === 'encode' && !isParity;
        const isCross = badRows.includes(r) && badCols.includes(c);
        pGrid.append(
          el('button', {
            type: 'button',
            className: 'pbit' + (isParity ? ' parity-cell' : '') + (locked ? ' locked' : '') + (isCross ? ' error-crosshair' : ''),
            textContent: String(grid[r][c]),
            onClick: () => {
              if (locked) return;
              grid[r][c] ^= 1;
              renderMatrix();
            }
          })
        );
      }
      if (r < 3) {
        const ok = !badRows.includes(r);
        pGrid.append(el('div', { className: 'pstatus ' + (ok ? 'ok' : 'bad'), textContent: ok ? 'Row Even' : 'Row ODD!' }));
      } else {
        pGrid.append(el('div'));
      }
    }

    for (let c = 0; c < 3; c++) {
      const ok = !badCols.includes(c);
      pGrid.append(el('div', { className: 'pstatus ' + (ok ? 'ok' : 'bad'), textContent: ok ? 'Even' : 'ODD!' }));
    }
    pGrid.append(el('div'), el('div'));

    pGridWrap.innerHTML = '';
    pGridWrap.append(pGrid);

    paritySumsBox.update([
      el('div', { className: 'formula-sum-grid' }, [
        ...[0, 1, 2].map((r) => makeParityLine(`Row ${r + 1}`, grid[r])),
        ...[0, 1, 2].map((c) => makeParityLine(`Col ${c + 1}`, [grid[0][c], grid[1][c], grid[2][c], grid[3][c]]))
      ])
    ]);

    if (badRows.length === 0 && badCols.length === 0) {
      const curRolls = extract2DDataRows(grid);
      if (mode === 'encode') {
        encodeOk = true;
        setFeedback(diagFeedback, true, 'All row and column parities are even! Encoding verified.');
        if (encodeOk && correctOk) markDone('ex9');
      } else if (mode === 'correct') {
        if (curRolls.join(',') === cleanRolls.join(',')) {
          correctOk = true;
          setFeedback(diagFeedback, true, `Repaired! Clean data rolls: ${cleanRolls.join(', ')}.`);
          if (encodeOk && correctOk) markDone('ex9');
        } else {
          setFeedback(diagFeedback, true, 'All parities are now even!');
        }
      } else if (curRolls.join(',') === cleanRolls.join(',')) {
        setFeedback(diagFeedback, true, 'Clean matrix (0 errors). Try flipping 2 bits or 4 bits in a rectangle!');
      } else {
        setFeedback(diagFeedback, false, 'Silently undetected error! Even though data changed, every row and column still has even parity.');
      }
    } else if (badRows.length === 1 && badCols.length === 1) {
      setFeedback(diagFeedback, null, `Single-bit error pinpointed at Row ${badRows[0] + 1}, Column ${badCols[0] + 1}.`);
    } else {
      setFeedback(diagFeedback, false, `Parity error detected (${badRows.length} odd row(s), ${badCols.length} odd col(s)).`);
    }
  }

  root.append(modeBar.el, matrixPanel, diagFeedback);
  loadCorrectDrill(1);
}
