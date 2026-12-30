/* Exercise 8: Hamming Distance & 3-Bit Hypercube Explorer (c1s4v1 & c1s4v2) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { hammingDist, checkNumeric, pickRandom } from '../../core/math.js';
import { codebookStats } from '../../core/coding.js';
import { createStatCards, createDataTable, createChallengeGroup } from '../../components/ui.js';

const VERTS = [
  { word: '000', x: 110, y: 210 },
  { word: '001', x: 260, y: 210 },
  { word: '010', x: 110, y: 90 },
  { word: '011', x: 260, y: 90 },
  { word: '100', x: 185, y: 165 },
  { word: '101', x: 335, y: 165 },
  { word: '110', x: 185, y: 45 },
  { word: '111', x: 335, y: 45 }
];

const CODEBOOKS = [
  ['0000', '0011', '1100', '1111'],
  ['00000', '00111', '11001', '11110'],
  ['00000', '11111'],
  ['0001', '0110', '1011', '1100']
];

export function initEx8({ markDone }) {
  const root = document.getElementById('ex8-root');
  if (!root) return;

  let selected = new Set(['000', '011', '101', '110']);

  const cubeWrap = el('div', { className: 'svg-wrap' });
  const stats = createStatCards();
  const matrixWrap = el('div', { className: 'panel' });

  function renderCubeAndMatrix() {
    const words = Array.from(selected).sort();
    const st = codebookStats(words);

    const sphereCount = {};
    VERTS.forEach((v) => {
      sphereCount[v.word] = 0;
    });
    words.forEach((w) => {
      VERTS.forEach((v) => {
        if (hammingDist(w, v.word) <= 1) sphereCount[v.word]++;
      });
    });

    const svg = svgEl('svg', { viewBox: '0 0 445 255', width: '100%', height: '255', class: 'centered-svg' });

    for (let i = 0; i < VERTS.length; i++) {
      for (let j = i + 1; j < VERTS.length; j++) {
        if (hammingDist(VERTS[i].word, VERTS[j].word) === 1) {
          const bothSel = selected.has(VERTS[i].word) && selected.has(VERTS[j].word);
          svg.appendChild(
            svgEl('line', {
              x1: VERTS[i].x,
              y1: VERTS[i].y,
              x2: VERTS[j].x,
              y2: VERTS[j].y,
              stroke: bothSel ? THEME.red : THEME.slateLight,
              'stroke-width': bothSel ? '3' : '2'
            })
          );
        }
      }
    }

    VERTS.forEach((v) => {
      const isSel = selected.has(v.word);
      const overlaps = sphereCount[v.word] > 1;
      const inSphere = sphereCount[v.word] === 1 && !isSel;
      const g = svgEl('g', { style: 'cursor:pointer;' });
      g.addEventListener('click', () => {
        if (selected.has(v.word)) selected.delete(v.word);
        else selected.add(v.word);
        renderCubeAndMatrix();
      });

      if (overlaps && words.length >= 2) {
        g.appendChild(svgEl('circle', { cx: v.x, cy: v.y, r: 25, fill: 'none', stroke: THEME.redBorder, 'stroke-width': '2', 'stroke-dasharray': '4,3' }));
      } else if (inSphere && st.dmin >= 3) {
        g.appendChild(svgEl('circle', { cx: v.x, cy: v.y, r: 25, fill: 'none', stroke: THEME.green, 'stroke-width': '2', 'stroke-dasharray': '4,3' }));
      }

      g.appendChild(
        svgEl('circle', {
          cx: v.x,
          cy: v.y,
          r: 19,
          fill: isSel ? THEME.amber : THEME.white,
          stroke: isSel ? THEME.amberDark : THEME.slate,
          'stroke-width': '2.5'
        })
      );
      g.appendChild(
        svgEl(
          'text',
          { x: v.x, y: v.y + 4, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: isSel ? THEME.white : THEME.text },
          v.word
        )
      );
      svg.appendChild(g);
    });

    cubeWrap.innerHTML = '';
    cubeWrap.append(svg);

    stats.update([
      { label: 'Valid Codewords', value: String(words.length) },
      { label: 'Min Distance d_min', value: st.dmin === null ? '\u2014' : String(st.dmin) },
      { label: 'Max Detectable (d-1)', value: st.dmin === null ? '\u2014' : `${st.detect} bit(s)` },
      { label: 'Max Correctable', value: st.dmin === null ? '\u2014' : `${st.correct} bit(s)` }
    ]);

    matrixWrap.innerHTML = '';
    if (words.length >= 2) {
      const tbl = createDataTable({
        headers: ['HD', ...words.map((w) => ({ text: w, className: 'mono' }))],
        rows: words.map((w1) => [
          { header: true, className: 'mono', text: w1 },
          ...words.map((w2) => {
            const d = hammingDist(w1, w2);
            return { className: 'mono' + (d === st.dmin ? ' cell-highlight' : ''), text: String(d) };
          })
        ])
      });
      matrixWrap.append(el('div', { className: 'panel-title', textContent: 'Pairwise Hamming Distance Matrix' }), tbl);
    } else {
      matrixWrap.append(el('div', { textContent: 'Click at least 2 vertices on the cube to compute pairwise Hamming distances.' }));
    }
  }

  const setCube = (words) => {
    selected = new Set(words);
    renderCubeAndMatrix();
  };

  const presetBar = el('div', { className: 'toolbar' }, [
    btn('Even Parity (4 words, d=2)', () => setCube(['000', '011', '101', '110'])),
    btn('Repetition (000, 111, d=3)', () => setCube(['000', '111'])),
    btn('All 8 (d=1)', () => setCube(VERTS.map((v) => v.word))),
    btn('Clear', () => setCube([]), { variant: 'ghost' })
  ]);

  let curCb = CODEBOOKS[1];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete all 3 to mark Exercise 8 done)',
    newButtonLabel: 'New Codebook',
    requiredKeys: ['c4', 'c2', 'an'],
    onNewProblems: () => {
      curCb = pickRandom(CODEBOOKS);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex8')
  });

  function renderChallenges() {
    const inpD = el('input', { type: 'text', placeholder: 'd_min', className: 'input-xs' });
    const inpDet = el('input', { type: 'text', placeholder: 'Detect E', className: 'input-sm' });
    const inpCor = el('input', { type: 'text', placeholder: 'Correct E', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'c4',
        prompt: '1) Cube Builder A: Select 4 valid 3-bit codewords on the cube with d_min >= 2.',
        buttonText: 'Verify 4 Codewords (d_min >= 2)',
        check: () => {
          const words = Array.from(selected);
          const st = codebookStats(words);
          return words.length === 4 && st.dmin >= 2
            ? { ok: true, msg: `Valid 1-bit error-detecting code! d_min = ${st.dmin}.` }
            : { ok: false, msg: `Need exactly 4 codewords with d_min >= 2 (currently ${words.length} words, d_min = ${st.dmin}).` };
        }
      },
      {
        key: 'c2',
        prompt: '2) Cube Builder B: Select 2 valid 3-bit codewords with d_min = 3 (1-bit error correction).',
        buttonText: 'Verify 2 Codewords (d_min = 3)',
        check: () => {
          const words = Array.from(selected);
          const st = codebookStats(words);
          return words.length === 2 && st.dmin === 3
            ? { ok: true, msg: `Valid 1-bit error-correcting code! Disjoint spheres around ${words.join(' and ')}.` }
            : { ok: false, msg: `Need exactly 2 opposite corners with d_min = 3 (currently ${words.length} words, d_min = ${st.dmin}).` };
        }
      },
      {
        key: 'an',
        prompt: `3) Codebook Analyzer: For { ${curCb.join(', ')} }, enter d_min, max detectable errors, and max correctable errors:`,
        controls: [inpD, inpDet, inpCor],
        check: () => {
          const st = codebookStats(curCb);
          const r1 = checkNumeric(inpD.value, st.dmin, 0);
          const r2 = checkNumeric(inpDet.value, st.detect, 0);
          const r3 = checkNumeric(inpCor.value, st.correct, 0);
          return r1.ok && r2.ok && r3.ok
            ? { ok: true, msg: `Correct! d_min = ${st.dmin}, detects ${st.detect} bit(s), corrects ${st.correct} bit(s).` }
            : { ok: false, msg: 'Check d_min = min pairwise distance, detect = d_min - 1, correct = floor((d_min - 1)/2).' };
        }
      }
    ]);
  }

  root.append(presetBar, cubeWrap, stats.el, matrixWrap, challenges.el);
  renderCubeAndMatrix();
  renderChallenges();
}
