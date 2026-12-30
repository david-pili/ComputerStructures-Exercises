/* Reusable SVG digital timing/waveform diagram primitive */
import { svgEl, THEME } from '../core/dom.js';

let patternSeq = 0;

function bandPalette(band) {
  if (band.color) {
    return {
      fill: band.fill || band.color,
      stroke: band.color,
      text: band.textColor || band.color
    };
  }
  switch (band.kind) {
    case 'hold':
      return { fill: THEME.blueSoft, stroke: THEME.blue, text: THEME.blue };
    case 'error':
    case 'violation':
      return { fill: THEME.redSoft, stroke: THEME.red, text: THEME.redDark };
    case 'ok':
    case 'valid':
      return { fill: THEME.greenSoft, stroke: THEME.green, text: THEME.greenDark };
    case 'setup':
    default:
      return { fill: THEME.amberPale, stroke: THEME.amber, text: THEME.amberDark };
  }
}

function normalizeSegments(sig, totalTime) {
  if (Array.isArray(sig.segments) && sig.segments.length > 0) {
    return sig.segments.map((s) => ({
      start: Number(s.start ?? s.t0 ?? s.from ?? 0),
      end: Number(s.end ?? s.t1 ?? s.to ?? totalTime),
      value: s.value ?? s.val ?? s.state ?? 'X',
      label: s.label ?? s.text ?? '',
      fault: Boolean(s.fault || s.invalid)
    }));
  }
  const vals = sig.values || sig.trace;
  if (Array.isArray(vals) && vals.length > 0) {
    const dt = totalTime / vals.length;
    return vals.map((v, i) => ({
      start: i * dt,
      end: (i + 1) * dt,
      value: v,
      label: '',
      fault: false
    }));
  }
  return [];
}

function levelY(val, yTop, yBot, yMid) {
  if (val === 1 || val === '1' || val === true) return yTop;
  if (val === 0 || val === '0' || val === false) return yBot;
  return yMid;
}

function isBinaryVal(val) {
  return val === 1 || val === '1' || val === true || val === 0 || val === '0' || val === false;
}

function chooseTickStep(totalTime, plotW, stepWidth) {
  if (totalTime <= 0) return 1;
  const maxTicks = Math.max(2, Math.floor(plotW / Math.max(28, stepWidth)));
  const raw = totalTime / maxTicks;
  const niceSteps = [1, 2, 5, 10, 20, 25, 50, 100];
  for (let i = 0; i < niceSteps.length; i++) {
    if (niceSteps[i] >= raw) return niceSteps[i];
  }
  return Math.ceil(raw);
}

export function renderWaveformSvg({
  totalTime,
  stepWidth = 40,
  clockPeriod = null,
  signals = [],
  bands = [],
  markers = [],
  width = 680,
  rowHeight = 36
}) {
  const sigList = Array.isArray(signals) ? signals : [];
  const bandList = Array.isArray(bands) ? bands : [];
  const markerList = Array.isArray(markers) ? markers : [];

  let inferredEnd = Number(totalTime);
  if (!Number.isFinite(inferredEnd) || inferredEnd <= 0) {
    inferredEnd = 10;
    sigList.forEach((sig) => {
      (sig.segments || []).forEach((s) => {
        const end = Number(s.end ?? s.t1 ?? s.to ?? 0);
        if (end > inferredEnd) inferredEnd = end;
      });
    });
  }
  const T = inferredEnd;

  const labelColW = 108;
  const padR = 24;
  const topPad = 24;
  const rowGap = 10;
  const axisH = 28;
  const svgW = Math.max(360, Number(width) || 680);
  const plotW = Math.max(180, svgW - labelColW - padR);
  const tracksH = Math.max(1, sigList.length) * (rowHeight + rowGap);
  const svgH = topPad + tracksH + axisH;
  const tracksTop = topPad;
  const tracksBot = topPad + tracksH - rowGap;

  const xOf = (t) => labelColW + (Math.max(0, Math.min(T, t)) / T) * plotW;

  const uid = ++patternSeq;
  const hatchWarnId = `wave-hatch-warn-${uid}`;
  const hatchErrId = `wave-hatch-err-${uid}`;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${svgW} ${svgH}`,
    width: '100%',
    height: String(svgH)
  });

  // Hatch patterns for 'X' (changing / indeterminate) intervals
  const defs = svgEl('defs');
  [
    { id: hatchWarnId, bg: THEME.amberPale, stripe: THEME.amber },
    { id: hatchErrId, bg: THEME.redSoft, stripe: THEME.red }
  ].forEach(({ id, bg, stripe }) => {
    const pat = svgEl('pattern', {
      id,
      width: '8',
      height: '8',
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)'
    });
    pat.appendChild(svgEl('rect', { x: 0, y: 0, width: 8, height: 8, fill: bg }));
    pat.appendChild(
      svgEl('line', {
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 8,
        stroke: stripe,
        'stroke-width': '2',
        'stroke-opacity': '0.45'
      })
    );
    defs.appendChild(pat);
  });
  svg.appendChild(defs);

  // Shaded vertical time bands (setup/hold/forbidden windows)
  bandList.forEach((band) => {
    const s = Number(band.start ?? band.t0 ?? band.from ?? 0);
    const e = Number(band.end ?? band.t1 ?? band.to ?? s);
    if (!(e > s)) return;
    const x1 = xOf(s);
    const x2 = xOf(e);
    const pal = bandPalette(band);
    const g = svgEl('g');
    g.appendChild(
      svgEl('rect', {
        x: x1,
        y: tracksTop - 4,
        width: Math.max(1, x2 - x1),
        height: tracksBot - tracksTop + 8,
        fill: pal.fill,
        'fill-opacity': '0.5',
        stroke: pal.stroke,
        'stroke-width': '1',
        'stroke-dasharray': '3,2'
      })
    );
    if (band.label) {
      g.appendChild(
        svgEl(
          'text',
          {
            x: (x1 + x2) / 2,
            y: tracksTop - 8,
            'text-anchor': 'middle',
            'font-size': '10',
            'font-weight': '700',
            fill: pal.text
          },
          String(band.label)
        )
      );
    }
    svg.appendChild(g);
  });

  // Grid ticks & vertical grid lines
  const tickStep = chooseTickStep(T, plotW, stepWidth);
  const axisY = topPad + tracksH;
  for (let t = 0; t <= T + 1e-9; t += tickStep) {
    const clampedT = Math.min(T, Number(t.toFixed(6)));
    const x = xOf(clampedT);
    svg.appendChild(
      svgEl('line', {
        x1: x,
        y1: tracksTop,
        x2: x,
        y2: axisY,
        stroke: THEME.gridLine,
        'stroke-width': '1'
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: x,
        y1: axisY,
        x2: x,
        y2: axisY + 5,
        stroke: THEME.slate,
        'stroke-width': '1.2'
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x,
          y: axisY + 18,
          'text-anchor': 'middle',
          'font-size': '11',
          'font-family': 'var(--mono)',
          fill: THEME.muted
        },
        String(Number(clampedT.toFixed(2)))
      )
    );
  }

  // Optional rising clock-edge guide lines & edge triangles
  if (Number.isFinite(clockPeriod) && clockPeriod > 0) {
    for (let t = 0; t <= T + 1e-9; t += clockPeriod) {
      const x = xOf(t);
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: tracksTop - 2,
          x2: x,
          y2: axisY,
          stroke: THEME.amberEdge,
          'stroke-width': '1.2',
          'stroke-dasharray': '4,3',
          'stroke-opacity': '0.65'
        })
      );
      svg.appendChild(
        svgEl('polygon', {
          points: `${x},${tracksTop - 9} ${x - 4},${tracksTop - 2} ${x + 4},${tracksTop - 2}`,
          fill: THEME.amber
        })
      );
    }
  }

  // Horizontal time axis baseline
  svg.appendChild(
    svgEl('line', {
      x1: labelColW,
      y1: axisY,
      x2: labelColW + plotW,
      y2: axisY,
      stroke: THEME.slate,
      'stroke-width': '1.5'
    })
  );

  // Signal rows
  sigList.forEach((sig, idx) => {
    const rowY = topPad + idx * (rowHeight + rowGap);
    const yTop = rowY + 5;
    const yBot = rowY + rowHeight - 5;
    const yMid = (yTop + yBot) / 2;
    const strokeCol = sig.color || THEME.series[idx % THEME.series.length];
    const name = sig.name || sig.label || `S${idx}`;

    // Track row guide lines (low & high)
    svg.appendChild(
      svgEl('line', {
        x1: labelColW,
        y1: yBot,
        x2: labelColW + plotW,
        y2: yBot,
        stroke: THEME.gridLine,
        'stroke-width': '1'
      })
    );

    // Signal label on left
    svg.appendChild(
      svgEl(
        'text',
        {
          x: labelColW - 10,
          y: yMid + 4,
          'text-anchor': 'end',
          'font-size': '12',
          'font-weight': '700',
          'font-family': 'var(--mono)',
          fill: THEME.text
        },
        name
      )
    );

    const segs = normalizeSegments(sig, T);
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.end <= seg.start) continue;
      const x1 = xOf(seg.start);
      const x2 = xOf(seg.end);
      const w = x2 - x1;
      const val = seg.value;
      const upperVal = typeof val === 'string' ? val.toUpperCase() : val;

      // Transition vertical line from previous segment
      if (i > 0) {
        const prev = segs[i - 1];
        const prevUpper = typeof prev.value === 'string' ? prev.value.toUpperCase() : prev.value;
        if (isBinaryVal(prev.value) && isBinaryVal(val) && levelY(prev.value, yTop, yBot, yMid) !== levelY(val, yTop, yBot, yMid)) {
          svg.appendChild(
            svgEl('line', {
              x1,
              y1: yTop,
              x2: x1,
              y2: yBot,
              stroke: strokeCol,
              'stroke-width': '2.2'
            })
          );
        } else if (prevUpper !== upperVal && (prevUpper === 'X' || upperVal === 'X' || prevUpper === 'Z' || upperVal === 'Z')) {
          svg.appendChild(
            svgEl('line', {
              x1,
              y1: yTop,
              x2: x1,
              y2: yBot,
              stroke: strokeCol,
              'stroke-width': '1.6'
            })
          );
        }
      }

      if (upperVal === 'X') {
        const hatchUrl = seg.fault ? `url(#${hatchErrId})` : `url(#${hatchWarnId})`;
        const edgeCol = seg.fault ? THEME.red : THEME.amberEdge;
        svg.appendChild(
          svgEl('rect', {
            x: x1,
            y: yTop,
            width: Math.max(1, w),
            height: yBot - yTop,
            fill: hatchUrl,
            stroke: edgeCol,
            'stroke-width': '1.6'
          })
        );
      } else if (upperVal === 'Z') {
        svg.appendChild(
          svgEl('line', {
            x1,
            y1: yMid,
            x2: x2,
            y2: yMid,
            stroke: THEME.slate,
            'stroke-width': '2',
            'stroke-dasharray': '4,3'
          })
        );
      } else {
        const y = levelY(val, yTop, yBot, yMid);
        svg.appendChild(
          svgEl('line', {
            x1,
            y1: y,
            x2: x2,
            y2: y,
            stroke: strokeCol,
            'stroke-width': '2.4',
            'stroke-linecap': 'square'
          })
        );
      }

      if (seg.label && w >= 20) {
        svg.appendChild(
          svgEl(
            'text',
            {
              x: (x1 + x2) / 2,
              y: yMid + 4,
              'text-anchor': 'middle',
              'font-size': '10',
              'font-weight': '700',
              'font-family': 'var(--mono)',
              fill: upperVal === 'X' && seg.fault ? THEME.redDark : THEME.ink
            },
            String(seg.label)
          )
        );
      }
    }
  });

  // Vertical markers (e.g., clock edges, sample cursors, violation indicators)
  markerList.forEach((m) => {
    const t = Number(m.time ?? m.t ?? 0);
    const x = xOf(t);
    const col = m.color || THEME.red;
    const g = svgEl('g');
    g.appendChild(
      svgEl('line', {
        x1: x,
        y1: tracksTop - 4,
        x2: x,
        y2: axisY,
        stroke: col,
        'stroke-width': '1.8',
        'stroke-dasharray': m.solid ? null : '5,3'
      })
    );
    if (m.arrow !== false) {
      g.appendChild(
        svgEl('polygon', {
          points: `${x},${tracksTop - 3} ${x - 4},${tracksTop - 10} ${x + 4},${tracksTop - 10}`,
          fill: col
        })
      );
    }
    if (m.label) {
      g.appendChild(
        svgEl(
          'text',
          {
            x: x + 4,
            y: tracksTop - 11,
            'text-anchor': 'start',
            'font-size': '10',
            'font-weight': '700',
            fill: col
          },
          String(m.label)
        )
      );
    }
    svg.appendChild(g);
  });

  return svg;
}
