/* Exercise 6: Interactive Huffman Tree Builder (c1s3v1 & c1s3v2) */
import { el, btn, setFeedback, THEME } from '../../core/dom.js';
import { fmt, expectedLength, decomposeExpectedLength, decomposeEntropySum, randInt } from '../../core/math.js';
import { collectTreeCodes, isMinimalMergePair } from '../../core/coding.js';
import { createFormulaBox, createStatCards, createDataTable } from '../../components/ui.js';
import { renderBinaryTreeSvg } from '../../components/binary-tree.js';

const PRESETS = {
  lecture: [
    { label: 'A', p: 1 / 3, pLabel: '1/3' },
    { label: 'B', p: 1 / 2, pLabel: '1/2' },
    { label: 'C', p: 1 / 12, pLabel: '1/12' },
    { label: 'D', p: 1 / 12, pLabel: '1/12' }
  ],
  ties: [
    { label: 'A', p: 1 / 6, pLabel: '1/6' },
    { label: 'B', p: 1 / 6, pLabel: '1/6' },
    { label: 'C', p: 2 / 6, pLabel: '2/6' },
    { label: 'D', p: 2 / 6, pLabel: '2/6' }
  ],
  die: [1, 2, 3, 4, 5, 6].map((n) => ({ label: String(n), p: 1 / 6, pLabel: '1/6' }))
};

export function initEx6({ markDone }) {
  const root = document.getElementById('ex6-root');
  if (!root) return;

  let forest = [];
  let selectedIds = [];
  let nextNodeId = 1;
  let currentKey = 'lecture';

  const forestPanel = el('div', { className: 'panel' });
  const mergeFeedback = el('div', { className: 'feedback' });
  const treeWrap = el('div', { className: 'svg-wrap' });
  const summaryPanel = el('div', { className: 'panel mt-md' });

  function loadPreset(key, customItems) {
    currentKey = key;
    nextNodeId = 1;
    selectedIds = [];
    const src = customItems || PRESETS[key];
    forest = src.map((it) => ({
      id: nextNodeId++,
      label: it.label,
      p: it.p,
      pLabel: it.pLabel || fmt(it.p, 3),
      left: null,
      right: null,
      leftBit: '0',
      rightBit: '1'
    }));
    mergeFeedback.className = 'feedback';
    renderAll();
  }

  function loadRandom5() {
    const raw = Array.from({ length: 5 }, () => randInt(1, 9));
    const sum = raw.reduce((a, b) => a + b, 0);
    const syms = ['A', 'B', 'C', 'D', 'E'];
    loadPreset('random', syms.map((s, i) => ({ label: s, p: raw[i] / sum, pLabel: `${raw[i]}/${sum}` })));
  }

  function tryMerge(idA, idB) {
    if (forest.length < 2) return;
    const a = forest.find((n) => n.id === idA);
    const b = forest.find((n) => n.id === idB);
    if (!a || !b || a === b) return;

    const { ok, smallest } = isMinimalMergePair(forest, idA, idB);
    if (!ok) {
      setFeedback(
        mergeFeedback,
        false,
        `Not minimal! Pick the two smallest weights (${smallest[0].label}:${fmt(smallest[0].p, 3)} and ${smallest[1].label}:${fmt(smallest[1].p, 3)}).`
      );
      selectedIds = [];
      renderForest();
      return;
    }

    const merged = {
      id: nextNodeId++,
      label: `(${a.label}+${b.label})`,
      p: a.p + b.p,
      pLabel: fmt(a.p + b.p, 3),
      left: a,
      right: b,
      leftBit: '0',
      rightBit: '1'
    };
    forest = forest.filter((n) => n.id !== idA && n.id !== idB);
    forest.push(merged);
    selectedIds = [];
    setFeedback(mergeFeedback, true, `Merged ${a.label} and ${b.label} (weight ${fmt(merged.p, 3)}).`);
    if (forest.length === 1) markDone('ex6');
    renderAll();
  }

  function renderForest() {
    forestPanel.innerHTML = '';
    if (forest.length > 1) {
      const cards = el('div', { className: 'forest-cards' });
      [...forest]
        .sort((a, b) => a.p - b.p)
        .forEach((node) => {
          cards.append(
            el(
              'button',
              {
                type: 'button',
                className: 'forest-card' + (selectedIds.includes(node.id) ? ' selected' : ''),
                onClick: () => {
                  selectedIds = selectedIds.includes(node.id)
                    ? selectedIds.filter((x) => x !== node.id)
                    : [...selectedIds, node.id];
                  if (selectedIds.length === 2) tryMerge(selectedIds[0], selectedIds[1]);
                  else renderForest();
                }
              },
              [
                el('div', { className: 'fw-bold', textContent: node.label }),
                el('div', { className: 'mono text-muted text-sm', textContent: `p = ${node.pLabel}` })
              ]
            )
          );
        });
      forestPanel.append(
        el('div', {
          className: 'panel-title',
          textContent: `Active Roots (${forest.length} remaining) \u2014 click 2 lowest-probability nodes to merge:`
        }),
        cards
      );
    } else {
      forestPanel.append(
        el('div', {
          className: 'panel-title text-ok',
          textContent: 'Tree Complete! Click any internal node in the SVG below to swap its 0 / 1 branch labels.'
        })
      );
    }
  }

  function renderTreeAndSummary() {
    const rootsToShow = [...forest].sort((a, b) => a.p - b.p);
    const svg = renderBinaryTreeSvg({
      roots: rootsToShow,
      getChildren: (node) =>
        node.left && node.right
          ? [
              { node: node.left, side: 'left', bit: node.leftBit },
              { node: node.right, side: 'right', bit: node.rightBit }
            ]
          : [],
      getEdgeStyle: () => ({ stroke: THEME.edgeGray, width: '2', labelFill: THEME.amberEdge }),
      getNodeStyle: (node) => {
        const isLeaf = !node.left && !node.right;
        return isLeaf
          ? { r: 16, fill: THEME.greenSoft, stroke: THEME.greenDark, clickable: false }
          : { r: 14, fill: THEME.amberPale, stroke: THEME.amber, clickable: true };
      },
      getNodeLabel: (node) => {
        const isLeaf = !node.left && !node.right;
        return { text: isLeaf ? node.label : fmt(node.p, 2), fontSize: isLeaf ? '12' : '10', dy: 4, fill: THEME.ink };
      },
      onNodeClick: (node) => {
        const tmp = node.leftBit;
        node.leftBit = node.rightBit;
        node.rightBit = tmp;
        renderTreeAndSummary();
      }
    });

    treeWrap.innerHTML = '';
    treeWrap.append(svg);

    summaryPanel.innerHTML = '';
    if (forest.length === 1) {
      const codes = collectTreeCodes(forest[0]);
      const expLen = expectedLength(codes);
      const { H, expr: entExpr } = decomposeEntropySum(codes);
      const { expr: expExpr } = decomposeExpectedLength(codes);
      const maxLen = Math.max(...codes.map((c) => c.code.length));
      const fixedLen = Math.ceil(Math.log2(codes.length));

      const stats = createStatCards([
        { label: 'Overhead (E[L] - H)', value: `${fmt(expLen - H, 4)} bits` },
        { label: 'Fixed-Length Width', value: `${fixedLen} bits` },
        { label: 'Max Codeword Length', value: `${maxLen} bits` }
      ]);

      const formulaBox = createFormulaBox([
        `Expected length: $E[L] = ${expExpr} = ${fmt(expLen, 4)}$ bits`,
        `Entropy: $H(X) = ${entExpr} = ${fmt(H, 4)}$ bits`
      ]);

      const tbl = createDataTable({
        headers: ['Symbol', 'Probability', 'Codeword', 'Length'],
        rows: codes.map((c) => [
          c.label,
          { className: 'mono', text: c.pLabel },
          { className: 'mono', text: c.code },
          { className: 'mono', text: String(c.code.length) }
        ])
      });

      summaryPanel.append(stats.el, formulaBox.el, tbl);
    }
  }

  function renderAll() {
    renderForest();
    renderTreeAndSummary();
  }

  const presetBar = el('div', { className: 'toolbar' }, [
    btn('Lecture (A,B,C,D)', () => loadPreset('lecture')),
    btn('Tie-Breaking (1/6,1/6,2/6,2/6)', () => loadPreset('ties')),
    btn('Fair 6-Sided Die', () => loadPreset('die')),
    btn('Random 5 Symbols', loadRandom5),
    btn('Reset Tree', () => (currentKey === 'random' ? loadRandom5() : loadPreset(currentKey)), { variant: 'ghost' })
  ]);

  root.append(presetBar, forestPanel, mergeFeedback, treeWrap, summaryPanel);
  loadPreset('lecture');
}
