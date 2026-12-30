/* Exercise 2: FSM Truth-Table Synthesizer (c6s1v5) */
import { el, btn, svgEl, setFeedback, THEME } from '../../core/dom.js';
import { checkNumeric, pickRandom, toBin } from '../../core/math.js';
import { fsmBitsNeeded, analyzeFsm } from '../../core/timing.js';
import {
  createFormulaBox,
  createStatCards,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

let synthArrowSeq = 0;

const STATE_POS_2BIT = [
  { id: '00', x: 110, y: 78, loopAngle: 180 },
  { id: '01', x: 320, y: 78, loopAngle: 0 },
  { id: '10', x: 110, y: 198, loopAngle: 180 },
  { id: '11', x: 320, y: 198, loopAngle: 0 }
];

const FSM_SPECS = {
  counter: {
    id: 'counter',
    label: 'Binary Counter',
    shortName: '2-Bit Counter',
    initial: '00',
    stateNames: { '00': 'C0', '01': 'C1', '10': 'C2', '11': 'C3' },
    desc: 'X=0 holds count; X=1 increments mod 4. Output Y=1 in state 11 (terminal count).',
    rows: [
      { s1: 0, s0: 0, x: 0, ns1: 0, ns0: 0, y: 0 },
      { s1: 0, s0: 0, x: 1, ns1: 0, ns0: 1, y: 0 },
      { s1: 0, s0: 1, x: 0, ns1: 0, ns0: 1, y: 0 },
      { s1: 0, s0: 1, x: 1, ns1: 1, ns0: 0, y: 0 },
      { s1: 1, s0: 0, x: 0, ns1: 1, ns0: 0, y: 0 },
      { s1: 1, s0: 0, x: 1, ns1: 1, ns0: 1, y: 0 },
      { s1: 1, s0: 1, x: 0, ns1: 1, ns0: 1, y: 1 },
      { s1: 1, s0: 1, x: 1, ns1: 0, ns0: 0, y: 1 }
    ]
  },
  det11: {
    id: 'det11',
    label: '11 Detector',
    shortName: '11 Detector',
    initial: '00',
    stateNames: { '00': 'INIT', '01': 'GOT1', '10': 'GOT11', '11': 'UNUSED' },
    desc: 'Detects consecutive 11 (Y=1 in state 10). Unused state 11 safely recovers to 00.',
    rows: [
      { s1: 0, s0: 0, x: 0, ns1: 0, ns0: 0, y: 0 },
      { s1: 0, s0: 0, x: 1, ns1: 0, ns0: 1, y: 0 },
      { s1: 0, s0: 1, x: 0, ns1: 0, ns0: 0, y: 0 },
      { s1: 0, s0: 1, x: 1, ns1: 1, ns0: 0, y: 0 },
      { s1: 1, s0: 0, x: 0, ns1: 0, ns0: 0, y: 1 },
      { s1: 1, s0: 0, x: 1, ns1: 1, ns0: 0, y: 1 },
      { s1: 1, s0: 1, x: 0, ns1: 0, ns0: 0, y: 0 },
      { s1: 1, s0: 1, x: 1, ns1: 0, ns0: 0, y: 0 }
    ]
  },
  lock: {
    id: 'lock',
    label: 'Lock FSM (0-1-1)',
    shortName: '0-1-1 Lock',
    initial: '00',
    stateNames: { '00': 'SX', '01': 'S0', '10': 'S01', '11': 'S011' },
    desc: 'Asserts UNLOCK (Y=1) in state 11 after receiving 0-1-1; overlapping prefixes recover.',
    rows: [
      { s1: 0, s0: 0, x: 0, ns1: 0, ns0: 1, y: 0 },
      { s1: 0, s0: 0, x: 1, ns1: 0, ns0: 0, y: 0 },
      { s1: 0, s0: 1, x: 0, ns1: 0, ns0: 1, y: 0 },
      { s1: 0, s0: 1, x: 1, ns1: 1, ns0: 0, y: 0 },
      { s1: 1, s0: 0, x: 0, ns1: 0, ns0: 1, y: 0 },
      { s1: 1, s0: 0, x: 1, ns1: 1, ns0: 1, y: 0 },
      { s1: 1, s0: 1, x: 0, ns1: 0, ns0: 1, y: 1 },
      { s1: 1, s0: 1, x: 1, ns1: 0, ns0: 0, y: 1 }
    ]
  }
};

const SYNTH_CHALLENGES = ['counter', 'det11', 'lock'];

const ROM_SIZING_CHALLENGES = [
  { states: 5, inputs: 1, outputs: 1 },
  { states: 6, inputs: 2, outputs: 3 },
  { states: 3, inputs: 2, outputs: 2 },
  { states: 9, inputs: 1, outputs: 2 },
  { states: 7, inputs: 1, outputs: 4 }
];

function cloneSpecRows(spec) {
  return spec.rows.map((r) => ({ ...r }));
}

function emptyRowsFromSpec(spec) {
  return spec.rows.map((r) => ({ s1: r.s1, s0: r.s0, x: r.x, ns1: 0, ns0: 0, y: 0 }));
}

function solveMinimalSop3(bits) {
  // bits: length-8 array indexed by (S1<<2 | S0<<1 | X)
  let targetMask = 0;
  const ones = [];
  for (let m = 0; m < 8; m++) {
    if (bits[m] === 1) {
      targetMask |= 1 << m;
      ones.push(m);
    }
  }
  if (targetMask === 0) {
    return { latex: '0', minterms: [], literals: 0 };
  }
  if (targetMask === 255) {
    return { latex: '1', minterms: ones, literals: 0 };
  }

  // Generate all 27 subcubes (d0, d1, d2 in {0,1,2} for S1, S0, X)
  const subcubes = [];
  for (let c = 0; c < 27; c++) {
    const d2 = c % 3; // X
    const d1 = Math.floor(c / 3) % 3; // S0
    const d0 = Math.floor(c / 9); // S1
    const digits = [d0, d1, d2];
    let hasZero = false;
    let mask = 0;
    let size = 0;
    for (let m = 0; m < 8; m++) {
      const b0 = (m >> 2) & 1;
      const b1 = (m >> 1) & 1;
      const b2 = m & 1;
      const match =
        (d0 === 2 || d0 === b0) &&
        (d1 === 2 || d1 === b1) &&
        (d2 === 2 || d2 === b2);
      if (match) {
        if (bits[m] === 0) {
          hasZero = true;
          break;
        }
        mask |= 1 << m;
        size += 1;
      }
    }
    if (!hasZero && mask !== 0) {
      subcubes.push({ digits, mask, size });
    }
  }

  // Keep prime implicants only
  const primes = subcubes.filter(
    (p, i) => !subcubes.some((q, j) => j !== i && q.size > p.size && (p.mask & q.mask) === p.mask)
  );

  // Exact minimum cover (fewest terms, tie-break fewest literals)
  let bestCover = null;
  let bestLit = Infinity;

  function litCount(cube) {
    return cube.digits.filter((d) => d !== 2).length;
  }

  function search(covered, chosen, curLit) {
    if (bestCover && (chosen.length > bestCover.length || (chosen.length === bestCover.length && curLit >= bestLit))) {
      return;
    }
    if (covered === targetMask) {
      bestCover = chosen.slice();
      bestLit = curLit;
      return;
    }
    const uncovered = targetMask & ~covered;
    let firstBit = 0;
    while (((uncovered >> firstBit) & 1) === 0) firstBit += 1;
    const bitMask = 1 << firstBit;
    const cands = primes.filter((p) => (p.mask & bitMask) !== 0);
    cands.sort((a, b) => b.size - a.size);
    for (let i = 0; i < cands.length; i++) {
      chosen.push(cands[i]);
      search(covered | cands[i].mask, chosen, curLit + litCount(cands[i]));
      chosen.pop();
    }
  }

  search(0, [], 0);

  const varLatex = ['S_1', 'S_0', 'X'];
  const termLatex = (bestCover || []).map((cube) => {
    const parts = [];
    cube.digits.forEach((d, idx) => {
      if (d === 1) parts.push(varLatex[idx]);
      else if (d === 0) parts.push(`\\bar{${varLatex[idx]}}`);
    });
    return parts.length === 0 ? '1' : parts.join('');
  });

  return {
    latex: termLatex.join(' + '),
    minterms: ones,
    literals: bestLit
  };
}

function buildTransitionsFromRows(rows) {
  return rows.map((r) => ({
    from: `${r.s1}${r.s0}`,
    input: String(r.x),
    to: `${r.ns1}${r.ns0}`,
    output: String(r.y)
  }));
}

function renderSynthesizedDiagramSvg({ spec, rows, unreachableSet, highlightState }) {
  const svgW = 430;
  const svgH = 276;
  const R = 28;
  const uid = ++synthArrowSeq;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${svgW} ${svgH}`,
    width: '100%',
    height: String(svgH),
    class: 'centered-svg'
  });

  const defs = svgEl('defs');
  [
    { id: `syn-arr-ok-${uid}`, fill: THEME.slate },
    { id: `syn-arr-err-${uid}`, fill: THEME.red }
  ].forEach(({ id, fill }) => {
    const marker = svgEl('marker', {
      id,
      markerWidth: '8',
      markerHeight: '8',
      refX: '7',
      refY: '4',
      orient: 'auto'
    });
    marker.appendChild(svgEl('path', { d: 'M0,1 L7,4 L0,7 z', fill }));
    defs.appendChild(marker);
  });
  svg.appendChild(defs);

  const posMap = new Map(STATE_POS_2BIT.map((p) => [p.id, p]));
  const transitions = buildTransitionsFromRows(rows);

  // Check per-state Moore vs Mealy outputs
  const stateOutputs = new Map();
  STATE_POS_2BIT.forEach((st) => {
    const out0 = rows.find((r) => `${r.s1}${r.s0}` === st.id && r.x === 0)?.y ?? 0;
    const out1 = rows.find((r) => `${r.s1}${r.s0}` === st.id && r.x === 1)?.y ?? 0;
    stateOutputs.set(st.id, out0 === out1 ? { moore: true, label: String(out0) } : { moore: false, label: `${out0}/${out1}` });
  });

  // Group parallel edges with identical (from, to)
  const grouped = new Map();
  transitions.forEach((tr) => {
    const key = `${tr.from}->${tr.to}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(tr);
  });

  grouped.forEach((edges) => {
    const first = edges[0];
    const u = posMap.get(first.from);
    const v = posMap.get(first.to);
    if (!u || !v) return;

    const isTrappedLoop = unreachableSet.has(first.from) && first.from === first.to;
    const isDeadEdge = unreachableSet.has(first.from) || unreachableSet.has(first.to);
    const strokeCol = isTrappedLoop ? THEME.red : isDeadEdge ? THEME.amberEdge : THEME.slate;
    const markerId = isTrappedLoop ? `syn-arr-err-${uid}` : `syn-arr-ok-${uid}`;

    const labelText = edges
      .map((e) => {
        const stOut = stateOutputs.get(first.from);
        return stOut && !stOut.moore ? `${e.input}/${e.output}` : e.input;
      })
      .join(',');

    let lx = 0;
    let ly = 0;

    if (first.from === first.to) {
      const ang = (u.loopAngle * Math.PI) / 180;
      const spread = 0.45;
      const sx = u.x + R * Math.cos(ang - spread);
      const sy = u.y + R * Math.sin(ang - spread);
      const ex = u.x + (R + 3) * Math.cos(ang + spread);
      const ey = u.y + (R + 3) * Math.sin(ang + spread);
      const ctrlR = R + 44;
      const c1x = u.x + ctrlR * Math.cos(ang - spread * 0.9);
      const c1y = u.y + ctrlR * Math.sin(ang - spread * 0.9);
      const c2x = u.x + ctrlR * Math.cos(ang + spread * 0.9);
      const c2y = u.y + ctrlR * Math.sin(ang + spread * 0.9);

      svg.appendChild(
        svgEl('path', {
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': isTrappedLoop ? '2.6' : '1.8',
          'marker-end': `url(#${markerId})`
        })
      );
      const lblR = R + 42;
      lx = u.x + lblR * Math.cos(ang);
      ly = u.y + lblR * Math.sin(ang);
    } else {
      const hasReverse = grouped.has(`${first.to}->${first.from}`);
      const dx = v.x - u.x;
      const dy = v.y - u.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const isDiag = Math.abs(dx) > 100 && Math.abs(dy) > 80;
      const curve = hasReverse ? 24 : isDiag ? (dy > 0 ? -24 : 24) : 10;

      const cx = (u.x + v.x) / 2 + curve * nx;
      const cy = (u.y + v.y) / 2 + curve * ny;

      const sdx = cx - u.x;
      const sdy = cy - u.y;
      const sLen = Math.hypot(sdx, sdy) || 1;
      const sx = u.x + (sdx / sLen) * R;
      const sy = u.y + (sdy / sLen) * R;

      const edx = cx - v.x;
      const edy = cy - v.y;
      const eLen = Math.hypot(edx, edy) || 1;
      const ex = v.x + (edx / eLen) * (R + 3);
      const ey = v.y + (edy / eLen) * (R + 3);

      svg.appendChild(
        svgEl('path', {
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': '1.8',
          'stroke-dasharray': isDeadEdge ? '5,3' : null,
          'marker-end': `url(#${markerId})`
        })
      );

      lx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
      ly = 0.25 * sy + 0.5 * cy + 0.25 * ey;
    }

    const pillW = Math.max(22, labelText.length * 7.5 + 10);
    svg.appendChild(
      svgEl('rect', {
        x: (lx - pillW / 2).toFixed(1),
        y: (ly - 9).toFixed(1),
        width: String(pillW),
        height: '18',
        rx: '5',
        fill: isTrappedLoop ? THEME.redSoft : THEME.white,
        stroke: isTrappedLoop ? THEME.red : THEME.slateLight,
        'stroke-width': '1.1'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: lx.toFixed(1),
          y: (ly + 4).toFixed(1),
          'text-anchor': 'middle',
          'font-size': '10.5',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isTrappedLoop ? THEME.redDark : THEME.ink
        },
        labelText
      )
    );
  });

  // Draw state circles
  STATE_POS_2BIT.forEach((st) => {
    const isUnreach = unreachableSet.has(st.id);
    const isInit = st.id === spec.initial;
    const isHi = st.id === highlightState;
    const stOut = stateOutputs.get(st.id);

    const fillCol = isHi
      ? THEME.amberPale
      : isUnreach
        ? THEME.redSoft
        : THEME.white;
    const strokeCol = isHi
      ? THEME.amberEdge
      : isUnreach
        ? THEME.redBorder
        : THEME.slate;

    svg.appendChild(
      svgEl('circle', {
        cx: st.x,
        cy: st.y,
        r: R,
        fill: fillCol,
        stroke: strokeCol,
        'stroke-width': isInit || isHi ? '3' : '1.8',
        'stroke-dasharray': isUnreach ? '4,3' : null
      })
    );

    if (isInit) {
      svg.appendChild(
        svgEl('circle', {
          cx: st.x,
          cy: st.y,
          r: R - 4,
          fill: 'none',
          stroke: strokeCol,
          'stroke-width': '1.2'
        })
      );
    }

    svg.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y - 4,
          'text-anchor': 'middle',
          'font-size': '12',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isUnreach ? THEME.redDark : THEME.ink
        },
        st.id
      )
    );

    svg.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y + 11,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: THEME.muted
        },
        stOut.moore ? `Y=${stOut.label}` : 'Mealy'
      )
    );

    svg.appendChild(
      svgEl(
        'text',
        {
          x: st.x,
          y: st.y + R + 14,
          'text-anchor': 'middle',
          'font-size': '10',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: isUnreach ? THEME.redDark : THEME.blue
        },
        spec.stateNames[st.id] || st.id
      )
    );
  });

  return svg;
}

export function initEx2({ markDone }) {
  const root = document.getElementById('ex2-root');
  if (!root) return;

  let specId = 'counter';
  let rows = cloneSpecRows(FSM_SPECS.counter);
  let highlightState = null;

  const specBar = createToggleBar(
    Object.values(FSM_SPECS).map((s) => ({ value: s.id, label: s.label })),
    {
      initialValue: specId,
      trailing: [
        btn('Auto-Fill Solution', () => {
          rows = cloneSpecRows(FSM_SPECS[specId]);
          highlightState = null;
          render();
        }),
        btn('Clear Table (0s)', () => {
          rows = emptyRowsFromSpec(FSM_SPECS[specId]);
          highlightState = null;
          render();
        }, { variant: 'ghost' }),
        btn('Break It: Trap Unused 11', () => {
          specId = 'det11';
          specBar.setActive('det11');
          rows = cloneSpecRows(FSM_SPECS.det11);
          rows[6].ns1 = 1;
          rows[6].ns0 = 1;
          rows[7].ns1 = 1;
          rows[7].ns0 = 1;
          highlightState = '11';
          render();
        }, { variant: 'ghost' })
      ],
      onSelect: (id) => {
        specId = id;
        rows = cloneSpecRows(FSM_SPECS[id]);
        highlightState = null;
        render();
      }
    }
  );

  const specDescBar = el('div', { className: 'text-sm text-muted mb-sm' });
  const ttPanel = el('div', { className: 'panel' });
  const diagramPanel = el('div', { className: 'panel' });
  const verifyFeedback = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function buildInteractiveFsmTable(spec) {
    const tbl = el('table', { className: 'data-table tt-table' });
    tbl.append(
      el('thead', null, [
        el('tr', null, [
          el('th', { className: 'text-center', textContent: 'm' }),
          el('th', { className: 'text-center mono', textContent: 'S1' }),
          el('th', { className: 'text-center mono', textContent: 'S0' }),
          el('th', { className: 'text-center mono', textContent: 'X' }),
          el('th', { className: 'text-center mono', textContent: "S1'" }),
          el('th', { className: 'text-center mono', textContent: "S0'" }),
          el('th', { className: 'text-center mono', textContent: 'Y' }),
          el('th', { className: 'text-center', textContent: 'Check' })
        ])
      ])
    );

    const tbody = el('tbody');
    rows.forEach((row, idx) => {
      const target = spec.rows[idx];
      const isOk = row.ns1 === target.ns1 && row.ns0 === target.ns0 && row.y === target.y;

      const makeToggleBtn = (field) =>
        el('button', {
          type: 'button',
          className: `tt-output-btn ${row[field] ? 'is-one' : 'is-zero'}`,
          textContent: String(row[field]),
          onClick: () => {
            row[field] ^= 1;
            highlightState = null;
            render();
          }
        });

      tbody.append(
        el('tr', { className: isOk ? '' : 'tt-row-err' }, [
          el('td', { className: 'mono text-muted text-center', textContent: `m${idx}` }),
          el('td', { className: 'mono text-center', textContent: String(row.s1) }),
          el('td', { className: 'mono text-center', textContent: String(row.s0) }),
          el('td', { className: 'mono text-center', textContent: String(row.x) }),
          el('td', { className: 'text-center' }, [makeToggleBtn('ns1')]),
          el('td', { className: 'text-center' }, [makeToggleBtn('ns0')]),
          el('td', { className: 'text-center' }, [makeToggleBtn('y')]),
          el('td', { className: 'text-center' }, [
            el('span', {
              className: isOk ? 'badge-ok' : 'badge-err',
              textContent: isOk ? 'OK' : `${target.ns1}${target.ns0}/${target.y}`
            })
          ])
        ])
      );
    });
    tbl.append(tbody);
    return tbl;
  }

  function render() {
    const spec = FSM_SPECS[specId];
    specDescBar.textContent = `${spec.label}: ${spec.desc}`;

    const transitions = buildTransitionsFromRows(rows);
    const analysis = analyzeFsm(
      STATE_POS_2BIT.map((s) => s.id),
      transitions,
      spec.initial
    );
    const unreachableSet = new Set(analysis.unreachable);

    const mismatches = [];
    rows.forEach((r, idx) => {
      const t = spec.rows[idx];
      if (r.ns1 !== t.ns1 || r.ns0 !== t.ns0 || r.y !== t.y) {
        mismatches.push(idx);
      }
    });

    ttPanel.innerHTML = '';
    ttPanel.append(
      el('div', { className: 'panel-title', textContent: "FSM Transition Truth Table (click S1', S0', Y to toggle 0/1)" }),
      buildInteractiveFsmTable(spec)
    );

    const row11_0 = rows[6];
    const row11_1 = rows[7];
    const trapped11 =
      unreachableSet.has('11') &&
      row11_0.ns1 === 1 && row11_0.ns0 === 1 &&
      row11_1.ns1 === 1 && row11_1.ns0 === 1;

    diagramPanel.innerHTML = '';
    diagramPanel.append(
      el('div', { className: 'panel-title', textContent: 'Synthesized State Diagram (derived live from your table)' }),
      el('div', { className: 'svg-wrap' }, [
        renderSynthesizedDiagramSvg({ spec, rows, unreachableSet, highlightState })
      ]),
      el('div', { className: 'toolbar mt-sm' }, [
        btn('Simulate Glitch -> State 11', () => {
          highlightState = '11';
          render();
        }),
        btn('Clear Highlight', () => {
          highlightState = null;
          render();
        }, { variant: 'ghost', disabled: highlightState === null })
      ])
    );

    if (trapped11) {
      setFeedback(
        verifyFeedback,
        false,
        'BREAK IT TRIGGERED: Unused state 11 is unreachable from 00 and self-loops on both X=0 and X=1! Any power-on or async glitch into 11 traps the FSM permanently. Fix rows m6 and m7 to 00.'
      );
    } else if (mismatches.length === 0) {
      setFeedback(
        verifyFeedback,
        true,
        `Verified! All 8 truth-table rows match the "${spec.label}" state transition diagram.`
      );
    } else {
      setFeedback(
        verifyFeedback,
        false,
        `Mismatch on ${mismatches.length} row(s): ${mismatches.map((m) => `m${m}`).join(', ')}. Toggle S1', S0', or Y to match the target state diagram.`
      );
    }

    // Live SOP synthesis for S1', S0', Y
    const sopS1 = solveMinimalSop3(rows.map((r) => r.ns1));
    const sopS0 = solveMinimalSop3(rows.map((r) => r.ns0));
    const sopY = solveMinimalSop3(rows.map((r) => r.y));

    const fmtSopLine = (name, sop) => {
      const mStr = sop.minterms.length > 0 ? `\\;\\left(\\sum m(${sop.minterms.join(', ')})\\right)` : '';
      return `$${name}(S_1, S_0, X) = ${sop.latex}${mStr}$`;
    };

    const kBits = fsmBitsNeeded(4);
    const mInputs = 1;
    const nOutputs = 1;
    const romLocs = 1 << (kBits + mInputs);
    const romBits = romLocs * (kBits + nOutputs);

    formulaBox.update([
      fmtSopLine("S'_1", sopS1),
      fmtSopLine("S'_0", sopS0),
      fmtSopLine('Y', sopY),
      `ROM Equivalent: $2^{k+m} = 2^{${kBits}+${mInputs}} = ${romLocs}$ locations $\\times (${kBits}+${nOutputs}) = ${romBits}$ total ROM bits`
    ]);

    const state11Status =
      specId !== 'det11' && !unreachableSet.has('11')
        ? 'Active (4 states)'
        : trapped11
          ? 'TRAPPED (11 -> 11)'
          : !unreachableSet.has('11')
            ? 'Reachable'
            : 'Safe Recovery -> 00';

    stats.update([
      { label: 'Rows Matched', value: `${8 - mismatches.length} / 8` },
      { label: 'SOP Literals', value: `${sopS1.literals + sopS0.literals + sopY.literals} total` },
      { label: 'State 11 Status', value: state11Status },
      { label: 'Target Machine', value: spec.shortName }
    ]);
  }

  let curSynthId = SYNTH_CHALLENGES[1];
  let curRom = ROM_SIZING_CHALLENGES[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 2 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['synth', 'rom'],
    onNewProblems: () => {
      curSynthId = pickRandom(SYNTH_CHALLENGES);
      curRom = pickRandom(ROM_SIZING_CHALLENGES);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex2')
  });

  function renderChallenges() {
    const tgtSpec = FSM_SPECS[curSynthId];
    const inpLocs = el('input', { type: 'text', placeholder: 'Locations', className: 'input-sm' });
    const inpBits = el('input', { type: 'text', placeholder: 'Total bits', className: 'input-sm' });

    challenges.setItems([
      {
        key: 'synth',
        prompt: `1) Truth-Table Synthesis: Synthesize "${tgtSpec.label}" (${tgtSpec.desc}) by filling S1', S0', and Y across all 8 rows in the workbench table.`,
        extraButtons: [
          btn('Load Target & Clear Table', () => {
            specId = curSynthId;
            specBar.setActive(curSynthId);
            rows = emptyRowsFromSpec(tgtSpec);
            highlightState = null;
            render();
          })
        ],
        buttonText: 'Check Truth Table',
        check: () => {
          if (specId !== curSynthId) {
            return { ok: false, msg: `Click "Load Target & Clear Table" first to select "${tgtSpec.label}".` };
          }
          const bad = [];
          tgtSpec.rows.forEach((t, idx) => {
            const r = rows[idx];
            if (r.ns1 !== t.ns1 || r.ns0 !== t.ns0 || r.y !== t.y) bad.push(`m${idx}`);
          });
          return bad.length === 0
            ? { ok: true, msg: `Excellent! All 8 rows accurately implement "${tgtSpec.label}" with clean SOP logic.` }
            : { ok: false, msg: `Incorrect row(s): ${bad.join(', ')}. Remember unused state 11 in 11 Detector must recover to 00.` };
        }
      },
      {
        key: 'rom',
        prompt: `2) FSM ROM Sizing: An FSM has S = ${curRom.states} states, m = ${curRom.inputs} input bit(s), and n = ${curRom.outputs} output bit(s). Enter total ROM locations 2^(k+m) and total ROM bits 2^(k+m)*(k+n):`,
        controls: [inpLocs, inpBits],
        check: () => {
          const k = fsmBitsNeeded(curRom.states);
          const locs = 1 << (k + curRom.inputs);
          const bits = locs * (k + curRom.outputs);
          const r1 = checkNumeric(inpLocs.value, locs, 0);
          const r2 = checkNumeric(inpBits.value, bits, 0);
          return r1.ok && r2.ok
            ? { ok: true, msg: `Correct! S=${curRom.states} -> k=${k} state bits, so 2^(${k}+${curRom.inputs}) = ${locs} locations of (${k}+${curRom.outputs}) bits = ${bits} ROM bits.` }
            : { ok: false, msg: `First find k = ceil(log2(${curRom.states})), then locations = 2^(k + ${curRom.inputs}) and total bits = locations * (k + ${curRom.outputs}).` };
        }
      }
    ]);
  }

  root.append(
    specBar.el,
    specDescBar,
    el('div', { className: 'cmos-grid' }, [ttPanel, diagramPanel]),
    verifyFeedback,
    formulaBox.el,
    stats.el,
    challenges.el
  );

  render();
  renderChallenges();
}
