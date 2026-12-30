/* Reusable MSB..LSB bit-field slicer/comparator widget (L09, L13, L14, L16) */
import { el, THEME } from '../core/dom.js';

function extractFieldValue(value, hi, lo) {
  const span = hi - lo + 1;
  const shifted = (value >>> 0) >>> lo;
  const mask = span >= 32 ? 0xffffffff : ((1 << span) - 1) >>> 0;
  return (shifted & mask) >>> 0;
}

function normalizeFields(width, fields) {
  const maxBit = Math.max(0, width - 1);
  if (!Array.isArray(fields) || fields.length === 0) {
    const groups = [];
    let hi = maxBit;
    while (hi >= 0) {
      const lo = Math.max(0, hi - (hi % 4 === 3 ? 3 : hi % 4));
      groups.push({
        name: `[${hi}:${lo}]`,
        hi,
        lo,
        color: THEME.series[groups.length % THEME.series.length]
      });
      hi = lo - 1;
    }
    return groups;
  }

  const sorted = fields
    .map((f, idx) => ({
      name: f.name || `F${idx}`,
      hi: Math.min(maxBit, Math.max(0, Number(f.hi))),
      lo: Math.min(maxBit, Math.max(0, Number(f.lo))),
      color: f.color || THEME.series[idx % THEME.series.length],
      valueText: f.valueText,
      isGap: Boolean(f.isGap)
    }))
    .filter((f) => f.hi >= f.lo)
    .sort((a, b) => b.hi - a.hi);

  const filled = [];
  let cursor = maxBit;
  for (let i = 0; i < sorted.length; i++) {
    const f = sorted[i];
    if (f.hi < cursor) {
      filled.push({
        name: 'UNUSED',
        hi: cursor,
        lo: f.hi + 1,
        color: THEME.slate,
        isGap: true
      });
    }
    const clampedHi = Math.min(f.hi, cursor);
    if (clampedHi >= f.lo) {
      filled.push({ ...f, hi: clampedHi });
      cursor = f.lo - 1;
    }
  }
  if (cursor >= 0) {
    filled.push({
      name: 'UNUSED',
      hi: cursor,
      lo: 0,
      color: THEME.slate,
      isGap: true
    });
  }
  return filled;
}

export function createBitfieldView({
  width = 32,
  value = 0,
  fields = [],
  interactive = false,
  onToggleBit
}) {
  const safeWidth = Math.max(1, Math.min(32, Number(width) || 32));
  const uVal = value >>> 0;
  const normFields = normalizeFields(safeWidth, fields);

  const strip = el('div', { className: 'bitfield-strip' });
  const summaries = el('div', { className: 'bitfield-summaries' });

  normFields.forEach((field) => {
    const span = field.hi - field.lo + 1;
    const fVal = extractFieldValue(uVal, field.hi, field.lo);
    const binStr = fVal.toString(2).padStart(span, '0');
    const hexStr = '0x' + fVal.toString(16).toUpperCase().padStart(Math.ceil(span / 4), '0');
    const rangeStr = field.hi === field.lo ? `[${field.hi}]` : `[${field.hi}:${field.lo}]`;

    const badge = el('span', { className: 'bitfield-name', textContent: field.name });
    badge.style.backgroundColor = field.color;

    const header = el('div', { className: 'bitfield-header' }, [
      badge,
      el('span', { className: 'bitfield-range mono', textContent: rangeStr })
    ]);
    header.style.borderBottomColor = field.color;

    const bitsRow = el('div', { className: 'bitfield-bits' });
    for (let pos = field.hi; pos >= field.lo; pos--) {
      const bit = (uVal >>> pos) & 1;
      const bitClasses = ['bitfield-bit', 'mono'];
      if (bit) bitClasses.push('on');
      if (interactive) bitClasses.push('interactive');

      const bitNode = interactive
        ? el('button', {
            type: 'button',
            className: bitClasses.join(' '),
            'aria-label': `Bit ${pos} (${field.name}), value ${bit}`,
            textContent: String(bit),
            onClick: () => onToggleBit && onToggleBit(pos, bit ^ 1)
          })
        : el('span', {
            className: bitClasses.join(' '),
            textContent: String(bit)
          });

      if (bit) {
        bitNode.style.borderColor = field.color;
      }

      bitsRow.append(
        el('div', { className: 'bitfield-cell' }, [
          el('span', { className: 'bitfield-idx mono', textContent: String(pos) }),
          bitNode
        ])
      );
    }

    const group = el('div', { className: 'bitfield-group' + (field.isGap ? ' is-gap' : '') }, [
      header,
      bitsRow
    ]);
    group.style.borderColor = field.color;
    strip.append(group);

    if (!field.isGap) {
      const swatch = el('span', { className: 'bitfield-swatch' });
      swatch.style.backgroundColor = field.color;
      const extra = field.valueText ? ` · ${field.valueText}` : '';
      summaries.append(
        el('div', { className: 'bitfield-summary-pill' }, [
          swatch,
          el('span', { className: 'bitfield-meta fw-bold', textContent: `${field.name} ${rangeStr}:` }),
          el('span', {
            className: 'bitfield-meta mono',
            textContent: `${hexStr} (${fVal}) · 0b${binStr}${extra}`
          })
        ])
      );
    }
  });

  return el('div', { className: 'bitfield-view' }, [strip, summaries]);
}
