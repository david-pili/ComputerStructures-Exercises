/* Reusable interactive truth-table and Gray-code Karnaugh map components */
import { el, THEME } from '../core/dom.js';
import { kmapSpec, validateKmapGroup } from '../core/logic.js';

function readRowValue(values, m) {
  if (!values) return 0;
  const entry = values[m];
  if (entry && typeof entry === 'object') return entry.out ?? entry.output ?? 0;
  return entry;
}

export function createInteractiveTruthTable({
  varNames,
  rows,
  editable = false,
  onToggleRow,
  outputLabel = 'Y',
  showIndex = false
}) {
  const tbl = el('table', { className: 'data-table tt-table' });

  const headers = [];
  if (showIndex) headers.push(el('th', { className: 'text-center', textContent: 'm' }));
  varNames.forEach((v) => headers.push(el('th', { className: 'text-center mono', textContent: v })));
  headers.push(el('th', { className: 'text-center', textContent: outputLabel }));
  tbl.append(el('thead', null, [el('tr', null, headers)]));

  const tbody = el('tbody');
  (rows || []).forEach((row, idx) => {
    const mIndex = row.index ?? idx;
    const val = row.out ?? row.output ?? 0;
    const status = row.status ?? (val === 'SHORT' || val === 'FLOAT' ? val : null);
    const isErr = status === 'SHORT' || status === 'FLOAT';

    const cells = [];
    if (showIndex) {
      cells.push(el('td', { className: 'mono text-muted text-center', textContent: `m${mIndex}` }));
    }
    varNames.forEach((v) => {
      const bit = row.inputs ? row.inputs[v] : 0;
      cells.push(el('td', { className: 'mono text-center', textContent: String(bit) }));
    });

    let outNode;
    if (isErr) {
      outNode = el('span', { className: 'badge-err', textContent: status });
    } else if (editable) {
      const cls =
        val === 1 || val === '1' ? 'is-one' : val === 'X' ? 'is-dontcare' : 'is-zero';
      outNode = el('button', {
        type: 'button',
        className: `tt-output-btn ${cls}`,
        textContent: String(val),
        onClick: () => onToggleRow && onToggleRow(mIndex, row)
      });
    } else if (status === '1' || status === '0') {
      outNode = el('span', { className: 'badge-ok mono', textContent: String(val) });
    } else {
      const isOne = val === 1 || val === '1';
      outNode = el('span', {
        className: `mono ${isOne ? 'fw-bold' : 'text-muted'}`,
        textContent: String(val)
      });
    }

    cells.push(el('td', { className: 'text-center' }, [outNode]));
    tbody.append(el('tr', { className: isErr ? 'tt-row-err' : '' }, cells));
  });

  tbl.append(tbody);
  return el('div', { className: 'table-wrap' }, [tbl]);
}

export function createKmapGrid({
  varNames,
  values,
  groups = [],
  selected = new Set(),
  onCellClick
}) {
  const { rowVars, colVars, rowCodes, colCodes, grid } = kmapSpec(varNames);
  const selectedSet = selected instanceof Set ? selected : new Set(selected);

  const normGroups = (groups || []).map((g, idx) => {
    const minterms = Array.isArray(g) ? g : g.minterms || [];
    const term =
      !Array.isArray(g) && g.term !== undefined
        ? g.term
        : validateKmapGroup(minterms, varNames, values).term;
    return {
      idx,
      minterms,
      set: new Set(minterms),
      color: THEME.series[idx % THEME.series.length],
      term
    };
  });

  const wrap = el('div', { className: 'kmap-wrap' });
  const tbl = el('table', { className: 'kmap-table' });

  const headerCells = [
    el('th', {
      className: 'kmap-axis kmap-corner mono',
      textContent: `${rowVars.join('')} \\ ${colVars.join('')}`
    }),
    ...colCodes.map((cc) => el('th', { className: 'kmap-axis kmap-col-axis mono', textContent: cc }))
  ];
  tbl.append(el('thead', null, [el('tr', null, headerCells)]));

  const tbody = el('tbody');
  grid.forEach((rowMinterms, rIdx) => {
    const rowCells = [
      el('th', { className: 'kmap-axis kmap-row-axis mono', textContent: rowCodes[rIdx] })
    ];

    rowMinterms.forEach((m) => {
      const rawVal = readRowValue(values, m);
      const disp =
        rawVal === 'X' || rawVal === null || rawVal === undefined
          ? 'X'
          : rawVal === 1 || rawVal === '1' || rawVal === true
            ? '1'
            : '0';

      const isSelected = selectedSet.has(m);
      const memberGroups = normGroups.filter((g) => g.set.has(m));

      const classes = ['kmap-cell'];
      if (disp === '1') classes.push('kmap-one');
      else if (disp === '0') classes.push('kmap-zero');
      else classes.push('kmap-dontcare');
      if (isSelected) classes.push('kmap-selected');
      if (memberGroups.length > 0) classes.push('kmap-grouped');

      const btnChildren = [
        el('span', { className: 'kmap-minterm mono', textContent: `m${m}` }),
        el('span', { className: 'kmap-val mono', textContent: disp })
      ];

      if (memberGroups.length > 0) {
        const badges = el(
          'span',
          { className: 'kmap-badges' },
          memberGroups.map((g) => {
            const b = el('span', { className: 'kmap-group-badge', textContent: `G${g.idx + 1}` });
            b.style.backgroundColor = g.color;
            return b;
          })
        );
        btnChildren.push(badges);
      }

      const cellBtn = el(
        'button',
        {
          type: 'button',
          className: classes.join(' '),
          'aria-label': `m${m} value ${disp}`,
          onClick: () => onCellClick && onCellClick(m, rawVal)
        },
        btnChildren
      );

      if (memberGroups.length > 0 && !isSelected) {
        cellBtn.style.borderColor = memberGroups[0].color;
      }

      rowCells.push(el('td', { className: 'kmap-td' }, [cellBtn]));
    });

    tbody.append(el('tr', null, rowCells));
  });

  tbl.append(tbody);

  const legend = el('div', { className: 'kmap-legend' }, [
    el('div', {
      className: 'text-sm text-muted',
      textContent: `Rows: ${rowVars.join('')} (${rowCodes.join(', ')}) | Cols: ${colVars.join('')} (${colCodes.join(', ')})`
    })
  ]);

  if (normGroups.length > 0) {
    const groupLegend = el(
      'div',
      { className: 'kmap-group-legend' },
      normGroups.map((g) => {
        const sw = el('span', { className: 'kmap-swatch' });
        sw.style.backgroundColor = g.color;
        return el('span', { className: 'kmap-legend-chip' }, [
          sw,
          el('span', {
            className: 'mono',
            textContent: `G${g.idx + 1}${g.term ? ': ' + g.term : ''}`
          })
        ]);
      })
    );
    legend.append(groupLegend);
  }

  wrap.append(tbl, legend);
  return wrap;
}
