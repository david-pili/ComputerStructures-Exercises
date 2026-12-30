/* Reusable cycle-by-cycle timeline grid (L15 pipeline, L17 OS, L18 RTOS, L19 sync) */
import { el } from '../core/dom.js';

const VALID_KINDS = new Set([
  'if',
  'rf',
  'alu',
  'mem',
  'wb',
  'stall',
  'flush',
  'bypass',
  'user',
  'kernel',
  'isr',
  'wait',
  'active',
  'err'
]);

export function createCycleGrid({
  rows = [],
  numCycles,
  activeCycle = null,
  cyclePrefix = 'C',
  onCellClick
}) {
  let maxSeen = 0;
  let hasZero = false;
  rows.forEach((r) => {
    (r.cells || []).forEach((c) => {
      if (c && typeof c.cycle === 'number') {
        if (c.cycle === 0) hasZero = true;
        if (c.cycle > maxSeen) maxSeen = c.cycle;
      }
    });
  });

  const startCycle = hasZero ? 0 : 1;
  const totalCycles =
    numCycles !== undefined && numCycles !== null
      ? Math.max(0, Math.trunc(Number(numCycles)))
      : hasZero
        ? maxSeen + 1
        : maxSeen;

  const cycles = [];
  for (let i = 0; i < totalCycles; i++) {
    cycles.push(startCycle + i);
  }

  const wrap = el('div', { className: 'cycle-grid-wrap' });
  const table = el('table', { className: 'cycle-grid' });

  const headerRow = el('tr', null, [
    el('th', { className: 'cycle-grid-corner', textContent: 'Instruction / Task' }),
    ...cycles.map((c) =>
      el('th', {
        className: 'cycle-grid-col-hdr mono' + (c === activeCycle ? ' cycle-col-active' : ''),
        textContent: `${cyclePrefix}${c}`
      })
    )
  ]);
  table.append(el('thead', null, [headerRow]));

  const tbody = el('tbody');
  rows.forEach((row, rowIdx) => {
    const byCycle = new Map();
    (row.cells || []).forEach((cell) => {
      if (cell && typeof cell.cycle === 'number') {
        byCycle.set(cell.cycle, cell);
      }
    });

    const labelChildren = [el('span', { className: 'cycle-row-label mono', textContent: row.label || '' })];
    if (row.sublabel) {
      labelChildren.push(el('span', { className: 'cycle-row-sublabel mono', textContent: row.sublabel }));
    }

    const tr = el('tr', { className: row.isSquashed ? 'cycle-row-squashed' : '' }, [
      el('th', { className: 'cycle-grid-row-hdr' }, labelChildren),
      ...cycles.map((c) => {
        const cell = byCycle.get(c);
        const tdClasses = ['cycle-grid-td'];
        if (c === activeCycle) tdClasses.push('cycle-col-active');

        if (!cell) {
          if (onCellClick) {
            return el('td', { className: tdClasses.join(' ') }, [
              el('button', {
                type: 'button',
                className: 'cycle-cell cycle-cell-btn cycle-cell-empty',
                'aria-label': `${row.label || `Row ${rowIdx + 1}`}, ${cyclePrefix}${c}: empty`,
                textContent: '',
                onClick: () => onCellClick(rowIdx, c)
              })
            ]);
          }
          return el('td', { className: tdClasses.join(' ') }, [
            el('span', { className: 'cycle-cell cycle-cell-empty', textContent: '' })
          ]);
        }

        const kind = cell.kind && VALID_KINDS.has(cell.kind) ? cell.kind : 'active';
        const cellClasses = ['cycle-cell', 'mono', `cycle-cell-${kind}`];
        if (onCellClick) cellClasses.push('cycle-cell-btn');

        const attrs = {
          className: cellClasses.join(' '),
          textContent: cell.text !== undefined && cell.text !== null ? String(cell.text) : '',
          title: cell.title || null
        };

        if (onCellClick) {
          attrs.type = 'button';
          attrs.onClick = () => onCellClick(rowIdx, c);
          return el('td', { className: tdClasses.join(' ') }, [el('button', attrs)]);
        }

        return el('td', { className: tdClasses.join(' ') }, [el('span', attrs)]);
      })
    ]);

    tbody.append(tr);
  });

  table.append(tbody);
  wrap.append(table);
  return wrap;
}
