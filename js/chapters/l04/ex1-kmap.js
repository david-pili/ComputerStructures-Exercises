/* Exercise 1: Sum-of-Products & Interactive Karnaugh Map (c4s1v1, c4s1v4, c4s1v5) */
import { el, btn, setFeedback } from '../../core/dom.js';
import { pickRandom } from '../../core/math.js';
import {
  evalBoolExpr,
  generateTruthTable,
  validateKmapGroup,
  analyzeKmapCover
} from '../../core/logic.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createInteractiveTruthTable, createKmapGrid } from '../../components/truth-table.js';

const ALL_VARS = ['A', 'B', 'C', 'D'];

const PRESETS = [
  {
    id: 'hazard',
    label: "Break It: Static-1 Hazard (AB' + BC)",
    nVars: 3,
    values: [0, 0, 0, 1, 1, 1, 0, 1],
    groups: [[4, 5], [3, 7]]
  },
  {
    id: 'lecture',
    label: "Lecture SOP (AC' + BC)",
    nVars: 3,
    values: [0, 0, 0, 1, 1, 0, 1, 1],
    groups: []
  },
  {
    id: 'wrap4',
    label: "4-Var Wrap-Around (B'D' + BC)",
    nVars: 4,
    values: [1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 1],
    groups: []
  },
  {
    id: 'dontcare',
    label: "4-Var Don't-Cares (X)",
    nVars: 4,
    values: [1, 0, 1, 0, 0, 1, 0, 1, 'X', 0, 'X', 0, 0, 'X', 0, 'X'],
    groups: []
  }
];

const KMAP_TARGETS = [
  {
    label: '3-Var Cylinder Wrap',
    nVars: 3,
    values: [1, 0, 1, 0, 1, 1, 1, 1]
  },
  {
    label: '4-Var Torus Corners',
    nVars: 4,
    values: [1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 1]
  }
];

const HAZARD_DRILLS = [
  {
    given: "A'B + AC",
    consensus: 'BC',
    transition: 'm3 (011) \u2194 m7 (111) as A toggles'
  },
  {
    given: "AB' + BC",
    consensus: 'AC',
    transition: 'm5 (101) \u2194 m7 (111) as B toggles'
  },
  {
    given: "B'C' + AB",
    consensus: "AC'",
    transition: 'm4 (100) \u2194 m6 (110) as B toggles'
  },
  {
    given: "A'C' + BC",
    consensus: "A'B",
    transition: 'm2 (010) \u2194 m3 (011) as C toggles'
  }
];

const QUOTE_RE = new RegExp("([A-Z])'", 'g');

function termToLatex(term) {
  if (!term || term === '1') return '1';
  return term.replace(QUOTE_RE, '\\bar{$1}');
}

function mintermToLatex(m, varNames) {
  const n = varNames.length;
  return varNames
    .map((v, k) => ((m >> (n - 1 - k)) & 1 ? v : `\\bar{${v}}`))
    .join('');
}

function diffVarName(a, b, varNames) {
  const diff = a ^ b;
  const n = varNames.length;
  for (let k = 0; k < n; k++) {
    if (diff === 1 << (n - 1 - k)) return varNames[k];
  }
  return '?';
}

function cycleOutputVal(val) {
  if (val === 0 || val === '0') return 1;
  if (val === 1 || val === '1') return 'X';
  return 0;
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  let nVars = 3;
  let values = PRESETS[0].values.slice();
  let groups = PRESETS[0].groups.map((g) => g.slice());
  let selected = new Set();

  const varBar = createToggleBar(
    [
      { value: 2, label: '2 Variables (4 rows)' },
      { value: 3, label: '3 Variables (8 rows)' },
      { value: 4, label: '4 Variables (16 rows)' }
    ],
    {
      initialValue: 3,
      onSelect: (n) => {
        nVars = n;
        values = Array.from({ length: 1 << nVars }, () => 0);
        groups = [];
        selected = new Set();
        setFeedback(selectFeedback, null, 'Toggled variable width. Click truth-table outputs or load a preset.');
        renderWorkbench();
      }
    }
  );

  const presetBar = el('div', { className: 'toolbar' }, [
    ...PRESETS.map((p) =>
      btn(p.label, () => {
        nVars = p.nVars;
        varBar.setActive(nVars);
        values = p.values.slice();
        groups = p.groups.map((g) => g.slice());
        selected = new Set();
        setFeedback(
          selectFeedback,
          p.id === 'hazard' ? false : null,
          p.id === 'hazard'
            ? "Loaded F = AB' + BC with minimal cover {m4,m5} and {m3,m7}. Notice the static-1 hazard at m5 \u2194 m7! Select m5 & m7 and add the consensus group AC."
            : `Loaded preset: ${p.label}.`
        );
        renderWorkbench();
      })
    ),
    btn(
      'All 0s',
      () => {
        values = Array.from({ length: 1 << nVars }, () => 0);
        groups = [];
        selected = new Set();
        renderWorkbench();
      },
      { variant: 'ghost' }
    )
  ]);

  const ttWrap = el('div', { className: 'panel' });
  const kmapWrap = el('div', { className: 'panel' });
  const selectFeedback = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function addSelectedGroup() {
    const varNames = ALL_VARS.slice(0, nVars);
    const cells = Array.from(selected).sort((a, b) => a - b);
    if (cells.length === 0) {
      setFeedback(selectFeedback, false, 'Click one or more K-map cells first to form an implicant rectangle.');
      return;
    }
    const res = validateKmapGroup(cells, varNames, values);
    if (!res.valid) {
      if (res.hasZero) {
        setFeedback(selectFeedback, false, 'Invalid group: an implicant cannot cover any cell with output 0.');
      } else {
        setFeedback(
          selectFeedback,
          false,
          `Invalid shape (${cells.length} cell(s)): implicants must be a power-of-2 wrap-around rectangle (1, 2, 4, 8, or 16 cells) on the Gray-code grid.`
        );
      }
      return;
    }
    const sig = cells.join(',');
    const cellList = cells.map((m) => 'm' + m).join(', ');
    if (groups.some((g) => g.slice().sort((a, b) => a - b).join(',') === sig)) {
      setFeedback(selectFeedback, false, `Group {${cellList}} is already added.`);
      return;
    }
    groups.push(cells);
    selected = new Set();
    setFeedback(selectFeedback, true, `Added implicant ${res.term} covering {${cellList}}.`);
    renderWorkbench();
  }

  function renderWorkbench() {
    const varNames = ALL_VARS.slice(0, nVars);
    const rows = generateTruthTable(varNames, (_, idx) => values[idx]);
    const analysis = analyzeKmapCover(groups, values, varNames);

    // Truth table panel
    ttWrap.innerHTML = '';
    ttWrap.append(
      el('div', { className: 'panel-title', textContent: 'Truth Table (click F to cycle 0 \u2192 1 \u2192 X)' }),
      createInteractiveTruthTable({
        varNames,
        rows,
        editable: true,
        showIndex: true,
        outputLabel: 'F',
        onToggleRow: (m) => {
          values[m] = cycleOutputVal(values[m]);
          renderWorkbench();
        }
      })
    );

    // K-map panel
    kmapWrap.innerHTML = '';
    const kmapEl = createKmapGrid({
      varNames,
      values,
      groups,
      selected,
      onCellClick: (m) => {
        if (selected.has(m)) selected.delete(m);
        else selected.add(m);
        renderWorkbench();
      }
    });

    const actionBar = el('div', { className: 'toolbar mt-sm' }, [
      btn('Add Implicant Group', addSelectedGroup, { variant: 'primary' }),
      btn(
        'Clear Selection',
        () => {
          selected = new Set();
          renderWorkbench();
        },
        { variant: 'ghost', disabled: selected.size === 0 }
      ),
      btn(
        'Clear Groups',
        () => {
          groups = [];
          renderWorkbench();
        },
        { variant: 'ghost', disabled: groups.length === 0 }
      )
    ]);

    const groupChips = el('div', { className: 'toolbar' });
    groups.forEach((g, idx) => {
      const r = analysis.groupResults[idx];
      const mList = g.map((m) => 'm' + m).join(',');
      const lbl = `G${idx + 1}: ${r.term || '?'} {${mList}}${r.hasZero ? ' [ERR: covers 0]' : ''}`;
      groupChips.append(
        btn(
          `${lbl} \u00d7`,
          () => {
            groups.splice(idx, 1);
            renderWorkbench();
          },
          { size: 'sm' }
        )
      );
    });

    kmapWrap.append(
      el('div', { className: 'panel-title', textContent: 'Gray-Code Karnaugh Map (click cells to select)' }),
      kmapEl,
      actionBar,
      groups.length > 0 ? groupChips : el('div', { className: 'text-sm text-muted', textContent: 'No implicant groups added yet.' })
    );

    // Formula decomposition
    const oneMinterms = [];
    const dcMinterms = [];
    values.forEach((v, m) => {
      if (v === 1 || v === '1') oneMinterms.push(m);
      else if (v === 'X') dcMinterms.push(m);
    });

    let sopLine;
    if (oneMinterms.length === 0) {
      sopLine = 'Canonical SOP: $F = 0$ (no 1-minterms)';
    } else {
      const mList = `\\sum m(${oneMinterms.join(', ')})` + (dcMinterms.length > 0 ? ` + \\sum d(${dcMinterms.join(', ')})` : '');
      const expanded = oneMinterms.map((m) => mintermToLatex(m, varNames)).join(' + ');
      sopLine = `Canonical SOP: $F = ${mList} = ${expanded}$`;
    }

    const coverTerms = analysis.groupResults
      .map((r, i) => (r.valid ? termToLatex(r.term) : '\\text{invalid}(G_{' + (i + 1) + '})'))
      .join(' + ');
    const coverLine =
      groups.length === 0
        ? 'Grouped Cover: $(none)$'
        : `Grouped Cover: $F_{\\text{cover}} = ${coverTerms}$`;

    const diagParts = [];
    if (analysis.hasZeroError) {
      diagParts.push('Error: at least one group covers a 0 cell.');
    }
    if (!analysis.coveredAllOnes) {
      const uncovList = analysis.uncoveredOnes.map((m) => 'm' + m).join(', ');
      diagParts.push(`Uncovered 1-minterms: ${uncovList}`);
    } else if (analysis.hazardPairs.length > 0) {
      const pairMsgs = analysis.hazardPairs.map(([a, b]) => {
        const vName = diffVarName(a, b, varNames);
        const cons = validateKmapGroup([a, b], varNames, values).term;
        return `$m_{${a}} \\leftrightarrow m_{${b}}$ ($${vName}$ toggles, add $${termToLatex(cons)}$)`;
      });
      diagParts.push(`Static-1 Hazard Gap(s): ${pairMsgs.join('; ')}`);
    } else if (oneMinterms.length > 0 && !analysis.hasZeroError) {
      diagParts.push('All adjacent 1-minterms bridged (lenient / glitch-free cover).');
    } else {
      diagParts.push('Toggle truth-table cells to 1 and group prime implicants on the K-map.');
    }

    formulaBox.update([sopLine, coverLine, ...diagParts]);

    const minimalityText = !analysis.coveredAllOnes || analysis.hasZeroError || !analysis.allGroupsValid
      ? 'Incomplete'
      : analysis.isMinimal
        ? 'Minimal SOP'
        : 'Non-minimal';

    stats.update([
      { label: 'Variables', value: `${nVars} (${1 << nVars} rows)` },
      { label: 'Implicant Groups', value: String(groups.length) },
      { label: 'Minimality', value: minimalityText },
      {
        label: 'Lenient Cover',
        value: analysis.coveredAllOnes && !analysis.hasZeroError
          ? (analysis.hazardPairs.length === 0 ? 'Yes (Hazard-Free)' : 'Static-1 Hazard')
          : '\u2014'
      }
    ]);
  }

  let curTargetIdx = 0;
  let curHazard = HAZARD_DRILLS[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['kmap', 'hazard'],
    onNewProblems: () => {
      curTargetIdx = (curTargetIdx + 1) % KMAP_TARGETS.length;
      curHazard = pickRandom(HAZARD_DRILLS);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const tgt = KMAP_TARGETS[curTargetIdx];
    const inpCons = el('input', { type: 'text', placeholder: "e.g. BC or AC'", className: 'input-sm' });

    challenges.setItems([
      {
        key: 'kmap',
        prompt: `1) Minimal Wrap-Around Cover: Load "${tgt.label}" onto the K-map and build a minimal cover (fewest prime implicants, covering all 1s and zero 0s).`,
        extraButtons: [
          btn('Load Target to K-Map', () => {
            nVars = tgt.nVars;
            varBar.setActive(nVars);
            values = tgt.values.slice();
            groups = [];
            selected = new Set();
            setFeedback(selectFeedback, null, `Loaded "${tgt.label}" onto the workbench. Select prime implicants and click Add Implicant Group.`);
            renderWorkbench();
          })
        ],
        buttonText: 'Check K-Map Cover',
        check: () => {
          if (nVars !== tgt.nVars || tgt.values.some((v, i) => values[i] !== v)) {
            return { ok: false, msg: `Click "Load Target to K-Map" first so the truth table matches "${tgt.label}".` };
          }
          const varNames = ALL_VARS.slice(0, nVars);
          const res = analyzeKmapCover(groups, values, varNames);
          if (res.hasZeroError || !res.allGroupsValid) {
            return { ok: false, msg: 'Remove any invalid group or group covering a 0 cell.' };
          }
          if (!res.coveredAllOnes) {
            const uncovList = res.uncoveredOnes.map((m) => 'm' + m).join(', ');
            return { ok: false, msg: `Still uncovered: ${uncovList}.` };
          }
          if (!res.isMinimal) {
            return { ok: false, msg: 'All 1s are covered, but the cover is not minimal (use largest wrap-around prime implicants and remove redundant groups).' };
          }
          return { ok: true, msg: `Minimal cover verified for "${tgt.label}" using ${groups.length} prime implicant(s)!` };
        }
      },
      {
        key: 'hazard',
        prompt: `2) Static-1 Hazard Elimination: Given F(A, B, C) = ${curHazard.given}, transition ${curHazard.transition} causes a static-1 glitch. Enter the missing consensus product term:`,
        controls: [inpCons],
        check: () => {
          const raw = inpCons.value.trim();
          if (!raw) return { ok: false, msg: 'Enter a single product term such as BC or AC\'.' };
          if (/[+|]/.test(raw)) {
            return { ok: false, msg: 'Enter only the single bridging consensus product term (no + or |).' };
          }
          try {
            const ttUser = generateTruthTable(['A', 'B', 'C'], raw);
            const ttExp = generateTruthTable(['A', 'B', 'C'], curHazard.consensus);
            const match = ttUser.every((r, idx) => r.out === ttExp[idx].out);
            return match
              ? { ok: true, msg: `Correct! Adding consensus term ${curHazard.consensus} bridges the gap and makes F lenient.` }
              : { ok: false, msg: `Not quite — find the two literals that stay constant across ${curHazard.transition}.` };
          } catch (e) {
            return { ok: false, msg: `Could not parse Boolean term: ${e.message}` };
          }
        }
      }
    ]);
  }

  root.append(
    varBar.el,
    presetBar,
    el('div', { className: 'cmos-grid' }, [ttWrap, kmapWrap]),
    selectFeedback,
    formulaBox.el,
    stats.el,
    challenges.el
  );

  renderWorkbench();
  renderChallenges();
}
