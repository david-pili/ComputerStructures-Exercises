/* Exercise 1: Interconnect Topology & Latency / Bisection Calculator (c20s1v3 - c20s1v6) */
import { el, btn, svgEl, THEME } from '../../core/dom.js';
import { fmt, checkNumeric, pickRandom } from '../../core/math.js';
import { computeTopologyMetrics } from '../../core/concurrency.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';

const TOPOLOGIES = [
  {
    id: 'bus',
    label: 'Shared Bus',
    short: 'Bus',
    note: 'Single shared channel with N node interfaces; only 1 message can use the bus at a time and N loads slow signaling.'
  },
  {
    id: 'ring',
    label: 'Ring',
    short: 'Ring',
    note: 'Each node connects to neighbors in a cycle (N links); bidirectional halves worst-case hops and doubles bisection bandwidth.'
  },
  {
    id: 'mesh2d',
    label: '2D Mesh',
    short: '2D Mesh',
    note: 'Planar 4-neighbor grid with O(N) short local wires and O(sqrt(N)) latency—widely used in multi-core chips.'
  },
  {
    id: 'hypercube',
    label: 'Hypercube',
    short: 'Hypercube',
    note: 'Each of N = 2^k nodes connects to log2(N) bit-flipped neighbors, giving O(log N) hops and N/2 bisection links.'
  },
  {
    id: 'tree',
    label: 'Tree',
    short: 'Tree',
    note: 'O(N) links with O(log N) hops via ancestors, but a single root link creates an L_cut = 1 bisection bottleneck.'
  },
  {
    id: 'crossbar',
    label: 'Crossbar',
    short: 'Crossbar',
    note: 'N x N matrix of switches gives 1-hop latency and N concurrent paths, but switch count explodes as O(N^2).'
  },
  {
    id: 'complete',
    label: 'Complete Graph',
    short: 'Complete',
    note: 'Every node has a direct link to every other node (N(N-1)/2 links): 1-hop latency and huge bisection at O(N^2) wire cost.'
  }
];

const NODE_PRESETS = [4, 8, 16, 64];

const LATENCY_BISECTION_POOL = [
  { topology: 'mesh2d', nodes: 16, linkBandwidth: 8, linkPropDelay: 2, msgSize: 64, bidirectional: true },
  { topology: 'ring', nodes: 8, linkBandwidth: 4, linkPropDelay: 3, msgSize: 48, bidirectional: false },
  { topology: 'ring', nodes: 16, linkBandwidth: 8, linkPropDelay: 2, msgSize: 64, bidirectional: true },
  { topology: 'hypercube', nodes: 16, linkBandwidth: 16, linkPropDelay: 2, msgSize: 128, bidirectional: true },
  { topology: 'tree', nodes: 8, linkBandwidth: 8, linkPropDelay: 2, msgSize: 32, bidirectional: true },
  { topology: 'crossbar', nodes: 16, linkBandwidth: 16, linkPropDelay: 3, msgSize: 64, bidirectional: true },
  { topology: 'bus', nodes: 16, linkBandwidth: 4, linkPropDelay: 2, msgSize: 32, bidirectional: true }
];

const SCALING_COMPARE_POOL = [
  { nodes: 16 },
  { nodes: 64 },
  { nodes: 256 },
  { nodes: 4 }
];

const SVG_W = 480;
const SVG_H = 290;

function topoMeta(id) {
  return TOPOLOGIES.find((t) => t.id === id) || TOPOLOGIES[2];
}

function clampInt(val, min, max) {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function addArrowHead(svg, x1, y1, x2, y2, color, frac = 0.62) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const tx = x1 + dx * frac;
  const ty = y1 + dy * frac;
  const sz = 6.5;
  const p1 = `${(tx + ux * sz).toFixed(1)},${(ty + uy * sz).toFixed(1)}`;
  const p2 = `${(tx - ux * sz * 0.6 + px * sz * 0.55).toFixed(1)},${(ty - uy * sz * 0.6 + py * sz * 0.55).toFixed(1)}`;
  const p3 = `${(tx - ux * sz * 0.6 - px * sz * 0.55).toFixed(1)},${(ty - uy * sz * 0.6 - py * sz * 0.55).toFixed(1)}`;
  svg.appendChild(svgEl('polygon', { points: `${p1} ${p2} ${p3}`, fill: color }));
}

function drawNode(svg, x, y, label, role, r = 12) {
  const fill =
    role === 'src'
      ? THEME.blue
      : role === 'dst'
        ? THEME.green
        : role === 'path'
          ? THEME.amberPale
          : THEME.white;
  const stroke =
    role === 'src'
      ? THEME.blue
      : role === 'dst'
        ? THEME.greenDark
        : role === 'path'
          ? THEME.amberDark
          : THEME.slate;
  const textFill = role === 'src' || role === 'dst' ? THEME.white : THEME.ink;

  svg.appendChild(
    svgEl('circle', {
      cx: x.toFixed(1),
      cy: y.toFixed(1),
      r: String(r),
      fill,
      stroke,
      'stroke-width': role ? '2.2' : '1.5'
    })
  );
  svg.appendChild(
    svgEl(
      'text',
      {
        x: x.toFixed(1),
        y: (y + 3.5).toFixed(1),
        'text-anchor': 'middle',
        'font-size': r < 11 ? '8.5' : '10',
        'font-weight': '700',
        'font-family': 'monospace',
        fill: textFill
      },
      String(label)
    )
  );
}

function drawBisectionLine(svg, x1, y1, x2, y2, labelText) {
  svg.appendChild(
    svgEl('line', {
      x1: x1.toFixed(1),
      y1: y1.toFixed(1),
      x2: x2.toFixed(1),
      y2: y2.toFixed(1),
      stroke: THEME.purple,
      'stroke-width': '2',
      'stroke-dasharray': '6,4'
    })
  );
  svg.appendChild(
    svgEl(
      'text',
      {
        x: ((x1 + x2) / 2).toFixed(1),
        y: (Math.min(y1, y2) - 6).toFixed(1),
        'text-anchor': 'middle',
        'font-size': '10',
        'font-weight': '700',
        fill: THEME.purple
      },
      labelText
    )
  );
}

function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function bfsPath(n, adj, start, target) {
  const prev = new Array(n).fill(-1);
  const visited = new Array(n).fill(false);
  const q = [start];
  visited[start] = true;
  while (q.length > 0) {
    const u = q.shift();
    if (u === target) break;
    for (const v of adj[u]) {
      if (!visited[v]) {
        visited[v] = true;
        prev[v] = u;
        q.push(v);
      }
    }
  }
  if (!visited[target]) return [start];
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) path.push(cur);
  return path.reverse();
}

function renderDetailedSvg(svg, metrics) {
  const { topology, nodes: N, bidirectional, worstHops, bisectionLinks } = metrics;

  if (topology === 'bus') {
    const busY = 148;
    const xStart = 52;
    const xEnd = 428;
    const twoRows = N > 6;
    const topCount = twoRows ? Math.ceil(N / 2) : N;
    const botCount = twoRows ? N - topCount : 0;

    svg.appendChild(
      svgEl('line', {
        x1: xStart,
        y1: busY,
        x2: xEnd,
        y2: busY,
        stroke: THEME.amberDark,
        'stroke-width': '5',
        'stroke-linecap': 'round'
      })
    );

    const coords = [];
    for (let i = 0; i < N; i++) {
      const isTop = !twoRows || i < topCount;
      const idxInRow = isTop ? i : i - topCount;
      const rowTotal = isTop ? topCount : botCount;
      const x = rowTotal === 1 ? 240 : xStart + 18 + (idxInRow / (rowTotal - 1)) * (xEnd - xStart - 36);
      const y = isTop ? (twoRows ? 68 : 88) : 226;
      coords.push({ x, y });
    }

    const dst = N - 1;
    coords.forEach((pt, i) => {
      const onPath = i === 0 || i === dst;
      svg.appendChild(
        svgEl('line', {
          x1: pt.x.toFixed(1),
          y1: pt.y.toFixed(1),
          x2: pt.x.toFixed(1),
          y2: busY,
          stroke: onPath ? THEME.red : THEME.edgeGray,
          'stroke-width': onPath ? '2.6' : '1.5'
        })
      );
    });

    svg.appendChild(
      svgEl('line', {
        x1: coords[0].x.toFixed(1),
        y1: busY,
        x2: coords[dst].x.toFixed(1),
        y2: busY,
        stroke: THEME.red,
        'stroke-width': '3.5'
      })
    );

    drawBisectionLine(svg, 240, 38, 240, 256, `Bisection Cut: ${bisectionLinks} shared bus`);
    coords.forEach((pt, i) => {
      const role = i === 0 ? 'src' : i === dst ? 'dst' : null;
      drawNode(svg, pt.x, pt.y, i, role, N > 12 ? 10 : 12);
    });

    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Shared Bus: 1 channel, ${N} interfaces (max 1 concurrent msg, H_worst = 1)`
      )
    );
    return;
  }

  if (topology === 'ring') {
    const cx = 240;
    const cy = 148;
    const radius = 94;
    const coords = [];
    for (let i = 0; i < N; i++) {
      const ang = -Math.PI / 2 + Math.PI / N + (2 * Math.PI * i) / N;
      coords.push({
        x: cx + radius * Math.cos(ang),
        y: cy + radius * Math.sin(ang)
      });
    }

    const dst = bidirectional ? Math.floor(N / 2) : N - 1;
    const pathSet = new Set();
    const pathNodes = new Set();
    for (let k = 0; k < dst; k++) {
      pathSet.add(`${k}-${(k + 1) % N}`);
      pathNodes.add(k);
      pathNodes.add((k + 1) % N);
    }

    for (let i = 0; i < N; i++) {
      const nxt = (i + 1) % N;
      const onPath = pathSet.has(`${i}-${nxt}`);
      const p1 = coords[i];
      const p2 = coords[nxt];
      svg.appendChild(
        svgEl('line', {
          x1: p1.x.toFixed(1),
          y1: p1.y.toFixed(1),
          x2: p2.x.toFixed(1),
          y2: p2.y.toFixed(1),
          stroke: onPath ? THEME.red : THEME.edgeGray,
          'stroke-width': onPath ? '3.2' : '1.8'
        })
      );
      if (!bidirectional) {
        addArrowHead(svg, p1.x, p1.y, p2.x, p2.y, onPath ? THEME.red : THEME.slate, 0.56);
      }
    }

    const cutX = N % 2 === 1 ? 248 : 240;
    drawBisectionLine(
      svg,
      cutX,
      36,
      cutX,
      258,
      `Bisection Cut: ${bisectionLinks} link${bisectionLinks > 1 ? 's' : ''} (${bidirectional ? 'bidir' : 'unidir'})`
    );

    coords.forEach((pt, i) => {
      const role = i === 0 ? 'src' : i === dst ? 'dst' : pathNodes.has(i) ? 'path' : null;
      drawNode(svg, pt.x, pt.y, i, role, N > 12 ? 10 : 12);
    });

    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `${bidirectional ? 'Bidirectional' : 'Unidirectional'} Ring: N = ${N} links, H_worst = ${worstHops} hops (0 -> ${dst})`
      )
    );
    return;
  }

  if (topology === 'mesh2d') {
    const r = Math.floor(Math.sqrt(N));
    const c = Math.ceil(N / r);
    const x0 = c === 1 ? 240 : 88;
    const xSpan = c === 1 ? 0 : 304;
    const y0 = r === 1 ? 148 : 66;
    const ySpan = r === 1 ? 0 : 164;

    const coords = [];
    for (let i = 0; i < N; i++) {
      const row = Math.floor(i / c);
      const col = i % c;
      coords.push({
        row,
        col,
        x: c === 1 ? x0 : x0 + (col / (c - 1)) * xSpan,
        y: r === 1 ? y0 : y0 + (row / (r - 1)) * ySpan
      });
    }

    // Build exact worst-case path of length (r - 1) + (c - 1)
    const pathNodesList = [];
    if (N === r * c) {
      for (let col = 0; col < c; col++) pathNodesList.push(col);
      for (let row = 1; row < r; row++) pathNodesList.push(row * c + (c - 1));
    } else {
      for (let col = c - 1; col >= 0; col--) pathNodesList.push(col);
      for (let row = 1; row < r; row++) pathNodesList.push(row * c);
    }
    const srcNode = pathNodesList[0];
    const dstNode = pathNodesList[pathNodesList.length - 1];
    const pathNodeSet = new Set(pathNodesList);
    const pathEdgeSet = new Set();
    for (let k = 0; k < pathNodesList.length - 1; k++) {
      pathEdgeSet.add(edgeKey(pathNodesList[k], pathNodesList[k + 1]));
    }

    for (let i = 0; i < N; i++) {
      const { row, col } = coords[i];
      if (col + 1 < c && i + 1 < N) {
        const j = i + 1;
        const onPath = pathEdgeSet.has(edgeKey(i, j));
        svg.appendChild(
          svgEl('line', {
            x1: coords[i].x.toFixed(1),
            y1: coords[i].y.toFixed(1),
            x2: coords[j].x.toFixed(1),
            y2: coords[j].y.toFixed(1),
            stroke: onPath ? THEME.red : THEME.edgeGray,
            'stroke-width': onPath ? '3.2' : '1.8'
          })
        );
      }
      if (row + 1 < r && i + c < N) {
        const j = i + c;
        const onPath = pathEdgeSet.has(edgeKey(i, j));
        svg.appendChild(
          svgEl('line', {
            x1: coords[i].x.toFixed(1),
            y1: coords[i].y.toFixed(1),
            x2: coords[j].x.toFixed(1),
            y2: coords[j].y.toFixed(1),
            stroke: onPath ? THEME.red : THEME.edgeGray,
            'stroke-width': onPath ? '3.2' : '1.8'
          })
        );
      }
    }

    const splitCol = Math.max(1, Math.floor(c / 2));
    const cutX = c === 1 ? 240 : x0 + ((splitCol - 0.5) / (c - 1)) * xSpan;
    drawBisectionLine(svg, cutX, 40, cutX, 255, `Bisection Cut: L_cut = ${bisectionLinks}`);

    coords.forEach((pt, i) => {
      const role = i === srcNode ? 'src' : i === dstNode ? 'dst' : pathNodeSet.has(i) ? 'path' : null;
      drawNode(svg, pt.x, pt.y, i, role, N > 12 ? 10 : 12);
    });

    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `2D Mesh (${r} x ${c}): ${metrics.links} links, H_worst = ${worstHops} hops (${srcNode} -> ${dstNode})`
      )
    );
    return;
  }

  if (topology === 'hypercube') {
    const d = Math.ceil(Math.log2(N));
    const coords = new Array(N);
    const fullCount = 1 << d;

    function posFor(idx) {
      if (d === 1) {
        return idx === 0 ? { x: 145, y: 148 } : { x: 335, y: 148 };
      }
      if (d === 2) {
        const pts = [
          { x: 145, y: 92 },
          { x: 145, y: 204 },
          { x: 335, y: 92 },
          { x: 335, y: 204 }
        ];
        return pts[idx];
      }
      if (d === 3) {
        const pts = [
          { x: 96, y: 92 },
          { x: 184, y: 74 },
          { x: 96, y: 214 },
          { x: 184, y: 196 },
          { x: 296, y: 74 },
          { x: 384, y: 92 },
          { x: 296, y: 196 },
          { x: 384, y: 214 }
        ];
        return pts[idx];
      }
      // d === 4: two side-by-side 3D cubes (MSB 0 on left, MSB 1 on right)
      const msb = (idx >> 3) & 1;
      const sub = idx & 7;
      const baseX = msb === 0 ? 58 : 272;
      const subOffsets = [
        { x: 0, y: 78 },
        { x: 82, y: 54 },
        { x: 0, y: 162 },
        { x: 82, y: 138 },
        { x: 48, y: 102 },
        { x: 130, y: 78 },
        { x: 48, y: 186 },
        { x: 130, y: 162 }
      ];
      return { x: baseX + subOffsets[sub].x, y: 22 + subOffsets[sub].y };
    }

    const adj = Array.from({ length: N }, () => []);
    for (let i = 0; i < N; i++) {
      coords[i] = posFor(i);
      for (let b = 0; b < d; b++) {
        const j = i ^ (1 << b);
        if (j < N) adj[i].push(j);
      }
    }

    // Farthest reachable node from 0
    let dst = N - 1;
    let bestDist = -1;
    for (let i = 0; i < N; i++) {
      const p = bfsPath(N, adj, 0, i);
      if (p.length - 1 > bestDist) {
        bestDist = p.length - 1;
        dst = i;
      }
    }
    const pathList = bfsPath(N, adj, 0, dst);
    const pathNodeSet = new Set(pathList);
    const pathEdgeSet = new Set();
    for (let k = 0; k < pathList.length - 1; k++) {
      pathEdgeSet.add(edgeKey(pathList[k], pathList[k + 1]));
    }

    for (let i = 0; i < N; i++) {
      for (const j of adj[i]) {
        if (j <= i) continue;
        const onPath = pathEdgeSet.has(edgeKey(i, j));
        const p1 = coords[i];
        const p2 = coords[j];
        svg.appendChild(
          svgEl('line', {
            x1: p1.x.toFixed(1),
            y1: p1.y.toFixed(1),
            x2: p2.x.toFixed(1),
            y2: p2.y.toFixed(1),
            stroke: onPath ? THEME.red : THEME.edgeGray,
            'stroke-width': onPath ? '3' : '1.4'
          })
        );
      }
    }

    drawBisectionLine(svg, 240, 34, 240, 256, `Bisection Cut: L_cut = ${bisectionLinks}`);

    coords.forEach((pt, i) => {
      const role = i === 0 ? 'src' : i === dst ? 'dst' : pathNodeSet.has(i) ? 'path' : null;
      drawNode(svg, pt.x, pt.y, i, role, N > 8 ? 9.5 : 11.5);
    });

    const exactNote = N === fullCount ? `${d}-cube` : `subset of ${d}-cube`;
    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Hypercube (${exactNote}): ${metrics.links} links, H_worst = ${worstHops} hops`
      )
    );
    return;
  }

  if (topology === 'tree') {
    const maxLevel = Math.floor(Math.log2(N));
    const coords = new Array(N);
    const levelCounts = {};
    for (let i = 0; i < N; i++) {
      const lv = Math.floor(Math.log2(i + 1));
      levelCounts[lv] = (levelCounts[lv] || 0) + 1;
    }

    const levelY0 = 56;
    const levelSpan = maxLevel === 0 ? 0 : 176 / maxLevel;
    for (let i = 0; i < N; i++) {
      const lv = Math.floor(Math.log2(i + 1));
      const slots = 1 << lv;
      const posInLv = i - (slots - 1);
      const x = 44 + ((posInLv + 0.5) / slots) * (SVG_W - 88);
      const y = levelY0 + lv * levelSpan;
      coords[i] = { x, y };
    }

    const adj = Array.from({ length: N }, () => []);
    for (let i = 1; i < N; i++) {
      const p = Math.floor((i - 1) / 2);
      adj[i].push(p);
      adj[p].push(i);
    }

    // Find longest simple path in tree
    let bestPath = [0];
    for (let a = 0; a < N; a++) {
      for (let b = a + 1; b < N; b++) {
        const p = bfsPath(N, adj, a, b);
        if (p.length > bestPath.length) bestPath = p;
      }
    }
    const srcNode = bestPath[0];
    const dstNode = bestPath[bestPath.length - 1];
    const pathNodeSet = new Set(bestPath);
    const pathEdgeSet = new Set();
    for (let k = 0; k < bestPath.length - 1; k++) {
      pathEdgeSet.add(edgeKey(bestPath[k], bestPath[k + 1]));
    }

    for (let i = 1; i < N; i++) {
      const p = Math.floor((i - 1) / 2);
      const onPath = pathEdgeSet.has(edgeKey(i, p));
      svg.appendChild(
        svgEl('line', {
          x1: coords[p].x.toFixed(1),
          y1: coords[p].y.toFixed(1),
          x2: coords[i].x.toFixed(1),
          y2: coords[i].y.toFixed(1),
          stroke: onPath ? THEME.red : THEME.edgeGray,
          'stroke-width': onPath ? '3' : '1.7'
        })
      );
    }

    if (N >= 2) {
      const cutY = (coords[0].y + coords[1].y) / 2;
      drawBisectionLine(svg, 115, cutY, 244, cutY + 14, `Root Bottleneck Cut: L_cut = ${bisectionLinks}`);
    }

    coords.forEach((pt, i) => {
      const role = i === srcNode ? 'src' : i === dstNode ? 'dst' : pathNodeSet.has(i) ? 'path' : null;
      drawNode(svg, pt.x, pt.y, i, role, N > 12 ? 9.5 : 11.5);
    });

    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Tree: ${metrics.links} links, root cut = 1 link, bound H_worst = 2*ceil(log2 N) = ${worstHops} hops`
      )
    );
    return;
  }

  if (topology === 'crossbar') {
    const leftX = 112;
    const gridLeft = 148;
    const gridTop = 66;
    const gridSize = 176;
    const step = N === 1 ? 0 : gridSize / (N - 1);

    // Input/output lines
    for (let i = 0; i < N; i++) {
      const y = gridTop + i * step;
      const x = gridLeft + i * step;
      svg.appendChild(
        svgEl('line', {
          x1: leftX,
          y1: y.toFixed(1),
          x2: (gridLeft + gridSize + 14).toFixed(1),
          y2: y.toFixed(1),
          stroke: i === 0 ? THEME.red : THEME.slateLight,
          'stroke-width': i === 0 ? '2.2' : '1.2'
        })
      );
      svg.appendChild(
        svgEl('line', {
          x1: x.toFixed(1),
          y1: (gridTop - 14).toFixed(1),
          x2: x.toFixed(1),
          y2: (gridTop + gridSize + 14).toFixed(1),
          stroke: i === N - 1 ? THEME.red : THEME.slateLight,
          'stroke-width': i === N - 1 ? '2.2' : '1.2'
        })
      );

      if (N <= 12 || i % 2 === 0 || i === N - 1) {
        svg.appendChild(
          svgEl('text', { x: leftX - 6, y: (y + 3).toFixed(1), 'text-anchor': 'end', 'font-size': '9', 'font-family': 'monospace', fill: THEME.text }, `In${i}`)
        );
        svg.appendChild(
          svgEl('text', { x: x.toFixed(1), y: (gridTop - 18).toFixed(1), 'text-anchor': 'middle', 'font-size': '9', 'font-family': 'monospace', fill: THEME.text }, `O${i}`)
        );
      }
    }

    // N^2 crosspoint switches
    const swR = N > 12 ? 2.8 : N > 8 ? 3.5 : 4.5;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const cx = gridLeft + c * step;
        const cy = gridTop + r * step;
        const isMain = r === 0 && c === N - 1;
        const isParallel = r > 0 && c === r - 1;
        svg.appendChild(
          svgEl('circle', {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: String(isMain ? swR + 1.5 : swR),
            fill: isMain ? THEME.red : isParallel ? THEME.green : THEME.white,
            stroke: isMain ? THEME.redDark : isParallel ? THEME.greenDark : THEME.slate,
            'stroke-width': isMain || isParallel ? '1.6' : '1'
          })
        );
      }
    }

    // Bisection cut marker separating left/right node halves
    const split = Math.floor(N / 2);
    const cutX = gridLeft + (split - 0.5) * step;
    drawBisectionLine(svg, cutX, 26, cutX, 260, `Bisection Cut: L_cut = ${bisectionLinks}`);

    svg.appendChild(
      svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Crossbar: ${N} x ${N} = ${metrics.switches} switches, H_worst = 1, max ${N} concurrent msgs`
      )
    );
    return;
  }

  // complete graph
  const cx = 240;
  const cy = 148;
  const radius = 94;
  const coords = [];
  for (let i = 0; i < N; i++) {
    const ang = -Math.PI / 2 + Math.PI / N + (2 * Math.PI * i) / N;
    coords.push({
      x: cx + radius * Math.cos(ang),
      y: cy + radius * Math.sin(ang)
    });
  }
  const dst = Math.floor(N / 2);
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const isMain = i === 0 && j === dst;
      svg.appendChild(
        svgEl('line', {
          x1: coords[i].x.toFixed(1),
          y1: coords[i].y.toFixed(1),
          x2: coords[j].x.toFixed(1),
          y2: coords[j].y.toFixed(1),
          stroke: isMain ? THEME.red : THEME.slateLight,
          'stroke-width': isMain ? '3.2' : '1'
        })
      );
    }
  }
  const cutX = N % 2 === 1 ? 248 : 240;
  drawBisectionLine(svg, cutX, 36, cutX, 258, `Bisection Cut: L_cut = ${bisectionLinks}`);
  coords.forEach((pt, i) => {
    const role = i === 0 ? 'src' : i === dst ? 'dst' : null;
    drawNode(svg, pt.x, pt.y, i, role, N > 12 ? 10 : 12);
  });
  svg.appendChild(
    svgEl('text', { x: 240, y: 278, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
      `Complete Graph: ${metrics.links} direct links, H_worst = 1 hop`
    )
  );
}

function renderSchematicSvg(svg, metrics) {
  const { topology, nodes: N, switches, links, worstHops, bisectionLinks, bisectionBw, linkBandwidth, bidirectional } = metrics;
  const leftN = Math.floor(N / 2);
  const rightN = N - leftN;
  const meta = topoMeta(topology);

  if (topology === 'bus') {
    svg.appendChild(
      svgEl('rect', { x: 40, y: 128, width: 400, height: 22, rx: 6, fill: THEME.redSoft, stroke: THEME.red, 'stroke-width': '2' })
    );
    svg.appendChild(
      svgEl('text', { x: 240, y: 143, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: THEME.redDark },
        `1 Shared Bus Channel (BW = ${fmt(linkBandwidth, 1)} B/cyc, max 1 msg)`
      )
    );
    for (let i = 0; i < 8; i++) {
      const x = 68 + i * 49;
      svg.appendChild(svgEl('line', { x1: x, y1: 80, x2: x, y2: 128, stroke: i === 0 || i === 7 ? THEME.red : THEME.slate, 'stroke-width': '2' }));
      svg.appendChild(svgEl('rect', { x: x - 16, y: 54, width: 32, height: 24, rx: 5, fill: i === 0 ? THEME.blue : i === 7 ? THEME.green : THEME.white, stroke: THEME.slate, 'stroke-width': '1.5' }));
      svg.appendChild(svgEl('text', { x, y: 70, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: i === 0 || i === 7 ? THEME.white : THEME.ink }, i === 0 ? 'N0' : i === 7 ? `N${N - 1}` : '...'));
    }
    drawBisectionLine(svg, 240, 32, 240, 210, `Bisection Cut: 1 link (${fmt(bisectionBw, 1)} B/cyc)`);
    svg.appendChild(
      svgEl('text', { x: 240, y: 235, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: THEME.redDark },
        `${N} electrical loads on 1 shared wire -> severe contention & signal reflections`
      )
    );
    svg.appendChild(
      svgEl('text', { x: 240, y: 266, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Schematic for N = ${N}: 1 link, ${switches} bus interfaces, H_worst = ${worstHops}`
      )
    );
    return;
  }

  if (topology === 'crossbar') {
    svg.appendChild(
      svgEl('rect', { x: 110, y: 48, width: 260, height: 158, rx: 8, fill: THEME.redSoft, stroke: THEME.red, 'stroke-width': '2' })
    );
    for (let k = 1; k < 6; k++) {
      const gx = 110 + (k * 260) / 6;
      const gy = 48 + (k * 158) / 6;
      svg.appendChild(svgEl('line', { x1: gx, y1: 48, x2: gx, y2: 206, stroke: THEME.redBorder, 'stroke-width': '1', opacity: '0.45' }));
      svg.appendChild(svgEl('line', { x1: 110, y1: gy, x2: 370, y2: gy, stroke: THEME.redBorder, 'stroke-width': '1', opacity: '0.45' }));
    }
    svg.appendChild(
      svgEl('text', { x: 240, y: 120, 'text-anchor': 'middle', 'font-size': '14', 'font-weight': '700', fill: THEME.redDark },
        `${N} x ${N} Crossbar Matrix`
      )
    );
    svg.appendChild(
      svgEl('text', { x: 240, y: 142, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', 'font-family': 'monospace', fill: THEME.ink },
        `${switches.toLocaleString()} crosspoint switches!`
      )
    );
    svg.appendChild(
      svgEl('text', { x: 240, y: 164, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `Compare 2D Mesh at N=${N}: ${computeTopologyMetrics({ topology: 'mesh2d', nodes: N }).links} links`
      )
    );
    drawBisectionLine(svg, 240, 28, 240, 224, `Bisection Cut: L_cut = ${bisectionLinks}`);
    svg.appendChild(
      svgEl('text', { x: 240, y: 266, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
        `O(N^2) switch explosion: H_worst = 1, max ${N} concurrent msgs, BW_bisect = ${fmt(bisectionBw, 1)} B/cyc`
      )
    );
    return;
  }

  // Scalable cluster schematic for Ring / Mesh2D / Hypercube / Tree / Complete when N > 16
  svg.appendChild(
    svgEl('rect', { x: 38, y: 66, width: 148, height: 128, rx: 10, fill: THEME.blueSoft, stroke: THEME.blue, 'stroke-width': '2' })
  );
  svg.appendChild(
    svgEl('rect', { x: 294, y: 66, width: 148, height: 128, rx: 10, fill: THEME.greenSoft, stroke: THEME.greenDark, 'stroke-width': '2' })
  );

  svg.appendChild(
    svgEl('text', { x: 112, y: 114, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.ink },
      `Left Half (${leftN} nodes)`
    )
  );
  svg.appendChild(
    svgEl('text', { x: 112, y: 134, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: THEME.muted },
      `Nodes 0 .. ${leftN - 1}`
    )
  );
  svg.appendChild(
    svgEl('text', { x: 368, y: 114, 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: THEME.ink },
      `Right Half (${rightN} nodes)`
    )
  );
  svg.appendChild(
    svgEl('text', { x: 368, y: 134, 'text-anchor': 'middle', 'font-size': '10', 'font-family': 'monospace', fill: THEME.muted },
      `Nodes ${leftN} .. ${N - 1}`
    )
  );

  // Representative bisection crossing links
  const shown = Math.min(5, bisectionLinks);
  for (let i = 0; i < shown; i++) {
    const y = shown === 1 ? 130 : 88 + (i / (shown - 1)) * 84;
    const isWorst = i === 0;
    svg.appendChild(
      svgEl('line', {
        x1: 186,
        y1: y.toFixed(1),
        x2: 294,
        y2: y.toFixed(1),
        stroke: isWorst ? THEME.red : THEME.slate,
        'stroke-width': isWorst ? '3' : '1.6'
      })
    );
  }
  if (bisectionLinks > shown) {
    svg.appendChild(
      svgEl('text', { x: 240, y: 190, 'text-anchor': 'middle', 'font-size': '10', 'font-weight': '700', fill: THEME.slate },
        `(${bisectionLinks} total cut links)`
      )
    );
  }

  drawBisectionLine(svg, 240, 38, 240, 214, `Bisection Cut: L_cut = ${bisectionLinks}`);

  const dirTag = topology === 'ring' ? (bidirectional ? ' (Bidir)' : ' (Unidir)') : '';
  svg.appendChild(
    svgEl('text', { x: 240, y: 244, 'text-anchor': 'middle', 'font-size': '11', 'font-weight': '700', fill: THEME.ink },
      `${meta.label}${dirTag} Schematic (N = ${N}): ${links.toLocaleString()} links, H_worst = ${worstHops} hops`
    )
  );
  svg.appendChild(
    svgEl('text', { x: 240, y: 266, 'text-anchor': 'middle', 'font-size': '10.5', fill: THEME.muted },
      `Cost: ${metrics.costOrder} | Latency: ${metrics.latencyOrder} | BW_bisect = ${fmt(bisectionBw, 1)} B/cycle`
    )
  );
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    topology: 'mesh2d',
    nodes: 16,
    linkBandwidth: 8,
    linkPropDelay: 2,
    msgSize: 64,
    bidirectional: true,
    presetMode: null
  };

  /* ------------------------------------------------------------------------
   * Persistent Controls (mounted ONCE outside dynamic containers)
   * ------------------------------------------------------------------------ */
  const topoSelect = el(
    'select',
    { id: 'l20-topo-select', 'aria-label': 'Interconnect Topology' },
    TOPOLOGIES.map((t) => {
      const opt = el('option', { value: t.id, textContent: t.label });
      if (t.id === state.topology) opt.selected = true;
      return opt;
    })
  );

  const nodesInput = el('input', {
    id: 'l20-nodes-input',
    type: 'number',
    className: 'input-xs',
    min: '2',
    max: '1024',
    step: '1',
    value: String(state.nodes),
    'aria-label': 'Number of nodes N'
  });

  const nodesBar = createToggleBar(
    NODE_PRESETS.map((n) => ({ value: n, label: `N=${n}` })),
    {
      initialValue: state.nodes,
      onSelect: (n) => {
        state.nodes = n;
        state.presetMode = null;
        nodesInput.value = String(n);
        render();
      }
    }
  );

  const bwInput = el('input', {
    id: 'l20-bw-input',
    type: 'number',
    className: 'input-xs',
    min: '1',
    max: '1024',
    step: '1',
    value: String(state.linkBandwidth),
    'aria-label': 'Link bandwidth in bytes per cycle'
  });

  const propInput = el('input', {
    id: 'l20-prop-input',
    type: 'number',
    className: 'input-xs',
    min: '0',
    max: '100',
    step: '1',
    value: String(state.linkPropDelay),
    'aria-label': 'Per-hop propagation delay in cycles'
  });

  const sizeInput = el('input', {
    id: 'l20-size-input',
    type: 'number',
    className: 'input-xs',
    min: '0',
    max: '65536',
    step: '8',
    value: String(state.msgSize),
    'aria-label': 'Message size in bytes'
  });

  const bidirCheckbox = el('input', {
    id: 'l20-bidir-input',
    type: 'checkbox',
    checked: state.bidirectional ? 'checked' : null
  });
  const bidirLabel = el('label', { className: 'inline-label', for: 'l20-bidir-input' }, [
    bidirCheckbox,
    'Bidirectional Ring'
  ]);

  function syncInputsFromState() {
    topoSelect.value = state.topology;
    nodesInput.value = String(state.nodes);
    nodesBar.setActive(NODE_PRESETS.includes(state.nodes) ? state.nodes : null);
    bwInput.value = String(state.linkBandwidth);
    propInput.value = String(state.linkPropDelay);
    sizeInput.value = String(state.msgSize);
    bidirCheckbox.checked = state.bidirectional;
  }

  topoSelect.addEventListener('change', () => {
    state.topology = topoSelect.value;
    state.presetMode = null;
    render();
  });

  nodesInput.addEventListener('input', () => {
    const raw = Number(nodesInput.value);
    if (!Number.isInteger(raw) || raw < 2) return;
    state.nodes = clampInt(raw, 2, 1024);
    state.presetMode = null;
    nodesBar.setActive(NODE_PRESETS.includes(state.nodes) ? state.nodes : null);
    render();
  });

  bwInput.addEventListener('input', () => {
    const raw = Number(bwInput.value);
    if (!Number.isFinite(raw) || raw <= 0) return;
    state.linkBandwidth = Math.min(1024, raw);
    state.presetMode = null;
    render();
  });

  propInput.addEventListener('input', () => {
    const raw = Number(propInput.value);
    if (!Number.isFinite(raw) || raw < 0) return;
    state.linkPropDelay = Math.min(100, raw);
    state.presetMode = null;
    render();
  });

  sizeInput.addEventListener('input', () => {
    const raw = Number(sizeInput.value);
    if (!Number.isFinite(raw) || raw < 0) return;
    state.msgSize = Math.min(65536, raw);
    state.presetMode = null;
    render();
  });

  bidirCheckbox.addEventListener('change', () => {
    state.bidirectional = bidirCheckbox.checked;
    state.presetMode = null;
    render();
  });

  const baselineBtn = btn('Baseline (2D Mesh, N=16)', () => {
    state.topology = 'mesh2d';
    state.nodes = 16;
    state.linkBandwidth = 8;
    state.linkPropDelay = 2;
    state.msgSize = 64;
    state.bidirectional = true;
    state.presetMode = null;
    syncInputsFromState();
    render();
  });

  const breakBusBtn = btn(
    'Break It: Bus Contention Bottleneck (N=64)',
    () => {
      state.topology = 'bus';
      state.nodes = 64;
      state.presetMode = 'break-bus';
      syncInputsFromState();
      render();
    },
    { variant: 'ghost' }
  );

  const breakXbarBtn = btn(
    'Break It: Crossbar O(N^2) Switch Explosion (N=64)',
    () => {
      state.topology = 'crossbar';
      state.nodes = 64;
      state.presetMode = 'break-crossbar';
      syncInputsFromState();
      render();
    },
    { variant: 'ghost' }
  );

  const controlsPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Interconnect Parameters & Failure-Mode Presets' }),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label', for: 'l20-topo-select' }, ['Topology:', topoSelect]),
      el('span', { className: 'inline-label' }, ['Nodes N:', nodesBar.el, nodesInput]),
      bidirLabel
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label', for: 'l20-bw-input' }, ['Link BW (B/cycle):', bwInput]),
      el('label', { className: 'inline-label', for: 'l20-prop-input' }, ['Hop Prop Delay (cycles):', propInput]),
      el('label', { className: 'inline-label', for: 'l20-size-input' }, ['Message Size (B):', sizeInput])
    ]),
    el('div', { className: 'toolbar' }, [baselineBtn, breakBusBtn, breakXbarBtn])
  ]);

  /* ------------------------------------------------------------------------
   * Dynamic Readouts & Visualizer Containers
   * ------------------------------------------------------------------------ */
  const svgWrap = el('div', { className: 'svg-wrap' });
  const svgLegend = el('div', { className: 'kmap-group-legend mt-xs' }, [
    el('span', { className: 'gate-pill', textContent: 'Blue: Source | Green: Worst-Case Dest' }),
    el('span', { className: 'badge-err', textContent: 'Red: Worst-Case Path (H_worst)' }),
    el('span', { className: 'badge-warn', textContent: 'Dashed Purple: Bisection Cut (L_cut)' })
  ]);

  const stats = createStatCards();
  const diagBox = el('div', { className: 'feedback' });
  const formulaBox = createFormulaBox();
  const tableHost = el('div', { className: 'mt-sm' });

  const visualGrid = el('div', { className: 'vtc-grid' }, [
    el('div', null, [svgWrap, svgLegend]),
    el('div', null, [stats.el, diagBox, formulaBox.el])
  ]);

  const vizPanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Topology Visualizer, Latency Decomposition & Bisection Cut' }),
    visualGrid
  ]);

  const comparePanel = el('section', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Side-by-Side Comparison Across All 7 Topologies (click any row to inspect)' }),
    tableHost
  ]);

  function render() {
    const metrics = computeTopologyMetrics({
      topology: state.topology,
      nodes: state.nodes,
      linkBandwidth: state.linkBandwidth,
      linkPropDelay: state.linkPropDelay,
      msgSize: state.msgSize,
      bidirectional: state.bidirectional
    });

    // 1. SVG Visualizer
    const svg = svgEl('svg', {
      viewBox: `0 0 ${SVG_W} ${SVG_H}`,
      width: '100%',
      height: String(SVG_H),
      class: 'centered-svg'
    });
    if (metrics.nodes <= 16) {
      renderDetailedSvg(svg, metrics);
    } else {
      renderSchematicSvg(svg, metrics);
    }
    svgWrap.innerHTML = '';
    svgWrap.append(svg);

    // 2. Stat Cards (ONLY distinct summary metrics—never duplicate formula-sum fields)
    const meta = topoMeta(metrics.topology);
    let topoDisplay = meta.label;
    if (metrics.topology === 'ring') {
      topoDisplay = `${meta.label} (${metrics.bidirectional ? 'Bidir' : 'Unidir'})`;
    } else if (metrics.topology === 'mesh2d') {
      const r = Math.floor(Math.sqrt(metrics.nodes));
      const c = Math.ceil(metrics.nodes / r);
      topoDisplay = `${meta.label} (${r}x${c})`;
    }
    const physText =
      metrics.topology === 'bus'
        ? `${metrics.links} link / ${metrics.switches} I/Fs`
        : metrics.topology === 'crossbar'
          ? `${metrics.links} links / ${metrics.switches.toLocaleString()} sw`
          : `${metrics.links.toLocaleString()} links`;

    stats.update([
      { label: 'Topology', value: topoDisplay },
      { label: 'Physical Links / Switches', value: physText },
      { label: 'Max Concurrent Msgs', value: `${metrics.maxConcurrentMsgs}` },
      { label: 'Cost & Latency Scaling', value: `${metrics.costOrder} / ${metrics.latencyOrder}` }
    ]);

    // 3. Contextual Diagnostics ("Break It" + topology note)
    breakBusBtn.classList.toggle('btn-active', state.presetMode === 'break-bus');
    breakXbarBtn.classList.toggle('btn-active', state.presetMode === 'break-crossbar');

    if (state.presetMode === 'break-bus' || (metrics.topology === 'bus' && metrics.nodes >= 16)) {
      diagBox.className = 'feedback show err';
      diagBox.textContent =
        `Bus contention bottleneck (N = ${metrics.nodes}): all ${metrics.nodes} nodes share 1 wire, capping concurrency at 1 message and bisection bandwidth at ${fmt(metrics.bisectionBw, 2)} B/cycle while ${metrics.nodes} capacitive taps degrade signal integrity.`;
    } else if (state.presetMode === 'break-crossbar' || (metrics.topology === 'crossbar' && metrics.nodes >= 32)) {
      const meshEquiv = computeTopologyMetrics({ topology: 'mesh2d', nodes: metrics.nodes });
      const ratio = metrics.switches / meshEquiv.links;
      diagBox.className = 'feedback show err';
      diagBox.textContent =
        `Crossbar O(N^2) switch explosion (N = ${metrics.nodes}): ${metrics.switches.toLocaleString()} crosspoint switches are needed vs. only ${meshEquiv.links.toLocaleString()} links in a 2D mesh (${fmt(ratio, 1)}x more hardware) plus O(N) capacitive fanout on every row/column.`;
    } else if (metrics.topology === 'tree' && metrics.nodes >= 8) {
      diagBox.className = 'feedback show info';
      diagBox.textContent =
        `Tree root bottleneck: although latency is O(log N) = ${metrics.worstHops} hops, all cross-half traffic passes through L_cut = 1 root link unless link capacity grows toward the root (fat-tree).`;
    } else {
      diagBox.className = 'feedback show info';
      diagBox.textContent = meta.note;
    }

    // 4. Decomposed .formula-sum (worst-case message latency + bisection bandwidth)
    formulaBox.update([
      `Worst-case latency: $T_{\\text{msg}} = H_{\\text{worst}} \\cdot t_{\\text{prop}} + \\frac{L_{\\text{msg}}}{\\text{BW}} = (${metrics.worstHops} \\cdot ${fmt(metrics.linkPropDelay, 2)}) + \\frac{${fmt(metrics.msgSize, 2)}}{${fmt(metrics.linkBandwidth, 2)}} = ${fmt(metrics.propLatency, 2)} + ${fmt(metrics.serializationTime, 2)} = ${fmt(metrics.worstLatency, 2)}\\text{ cycles}$`,
      `Bisection bandwidth: $\\text{BW}_{\\text{bisect}} = L_{\\text{cut}} \\cdot \\text{BW} = ${metrics.bisectionLinks} \\cdot ${fmt(metrics.linkBandwidth, 2)} = ${fmt(metrics.bisectionBw, 2)}\\text{ B/cycle}$`
    ]);

    // 5. Side-by-Side Comparison Table across all 7 topologies
    const rows = TOPOLOGIES.map((t) => {
      const m = computeTopologyMetrics({
        topology: t.id,
        nodes: state.nodes,
        linkBandwidth: state.linkBandwidth,
        linkPropDelay: state.linkPropDelay,
        msgSize: state.msgSize,
        bidirectional: state.bidirectional
      });
      const isActive = t.id === state.topology;
      const nameSuffix = t.id === 'ring' ? (state.bidirectional ? ' (Bidir)' : ' (Unidir)') : '';
      return [
        { text: `${t.label}${nameSuffix}`, className: isActive ? 'cell-highlight' : 'fw-bold' },
        { text: m.links.toLocaleString(), className: 'mono text-right' },
        { text: m.switches.toLocaleString(), className: 'mono text-right' },
        { text: String(m.worstHops), className: 'mono text-right' },
        { text: String(m.bisectionLinks), className: 'mono text-right' },
        { text: `${fmt(m.bisectionBw, 1)} B/cyc`, className: 'mono text-right' },
        { text: `${fmt(m.worstLatency, 2)} cyc`, className: 'mono text-right' },
        { text: `${m.costOrder} / ${m.latencyOrder}`, className: 'mono' }
      ];
    });

    const tbl = createDataTable({
      headers: [
        'Topology',
        { text: 'Links', className: 'text-right' },
        { text: 'Switches / I/F', className: 'text-right' },
        { text: 'H_worst', className: 'text-right' },
        { text: 'L_cut', className: 'text-right' },
        { text: 'BW_bisect', className: 'text-right' },
        { text: 'T_msg', className: 'text-right' },
        'Cost / Latency'
      ],
      rows
    });

    const trList = tbl.querySelectorAll('tbody tr');
    trList.forEach((tr, idx) => {
      const topoId = TOPOLOGIES[idx].id;
      if (topoId === state.topology) tr.classList.add('asm-row-active');
      tr.addEventListener('click', () => {
        state.topology = topoId;
        state.presetMode = null;
        topoSelect.value = topoId;
        render();
      });
    });

    tableHost.innerHTML = '';
    tableHost.append(tbl);
  }

  /* ------------------------------------------------------------------------
   * Graded Challenges (2 challenges -> markDone('ex1'))
   * ------------------------------------------------------------------------ */
  let curLatProb = LATENCY_BISECTION_POOL[0];
  let curScaleProb = SCALING_COMPARE_POOL[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['latency-bisect', 'scaling-compare'],
    onNewProblems: () => {
      curLatProb = pickRandom(LATENCY_BISECTION_POOL);
      curScaleProb = pickRandom(SCALING_COMPARE_POOL);
      renderChallenges();
    },
    onAllPassed: () => markDone('ex1')
  });

  function renderChallenges() {
    const exp1 = computeTopologyMetrics(curLatProb);
    const topoLabel1 =
      curLatProb.topology === 'ring'
        ? `${topoMeta(curLatProb.topology).label} (${curLatProb.bidirectional ? 'bidirectional' : 'unidirectional'})`
        : topoMeta(curLatProb.topology).label;

    const inpLat = el('input', { type: 'text', className: 'input-sm', placeholder: 'T_msg (cyc)' });
    const inpBw = el('input', { type: 'text', className: 'input-sm', placeholder: 'BW_bisect' });

    const busExp = computeTopologyMetrics({ topology: 'bus', nodes: curScaleProb.nodes });
    const meshExp = computeTopologyMetrics({ topology: 'mesh2d', nodes: curScaleProb.nodes });
    const cubeExp = computeTopologyMetrics({ topology: 'hypercube', nodes: curScaleProb.nodes });
    const xbarExp = computeTopologyMetrics({ topology: 'crossbar', nodes: curScaleProb.nodes });

    const inpBus = el('input', { type: 'text', className: 'input-xs', placeholder: 'Bus I/F' });
    const inpMesh = el('input', { type: 'text', className: 'input-xs', placeholder: 'Mesh links' });
    const inpCube = el('input', { type: 'text', className: 'input-xs', placeholder: 'Cube links' });
    const inpXbar = el('input', { type: 'text', className: 'input-xs', placeholder: 'Xbar sw' });

    challenges.setItems([
      {
        key: 'latency-bisect',
        prompt: `1) Message Latency & Bisection Bandwidth: Consider a ${topoLabel1} with N = ${curLatProb.nodes} nodes, link bandwidth BW = ${curLatProb.linkBandwidth} B/cycle, per-hop propagation delay t_prop = ${curLatProb.linkPropDelay} cycles, and message size L_msg = ${curLatProb.msgSize} B. Enter worst-case message latency T_msg (cycles) and bisection bandwidth BW_bisect (B/cycle):`,
        controls: [
          el('span', { className: 'inline-label' }, ['T_msg:', inpLat]),
          el('span', { className: 'inline-label' }, ['BW_bisect:', inpBw])
        ],
        check: () => {
          const r1 = checkNumeric(inpLat.value, exp1.worstLatency, 0.01);
          const r2 = checkNumeric(inpBw.value, exp1.bisectionBw, 0.01);
          if (r1.ok && r2.ok) {
            return {
              ok: true,
              msg: `Correct! H_worst = ${exp1.worstHops}, T_msg = ${exp1.worstHops}*${exp1.linkPropDelay} + ${exp1.msgSize}/${exp1.linkBandwidth} = ${fmt(exp1.worstLatency, 2)} cycles, and BW_bisect = ${exp1.bisectionLinks}*${exp1.linkBandwidth} = ${fmt(exp1.bisectionBw, 2)} B/cycle.`
            };
          }
          return {
            ok: false,
            msg: `Check T_msg = H_worst * t_prop + L_msg / BW and BW_bisect = L_cut * BW for ${topoLabel1} (N = ${curLatProb.nodes}).`
          };
        }
      },
      {
        key: 'scaling-compare',
        prompt: `2) Switch & Link Scaling (N = ${curScaleProb.nodes}): Compare hardware cost for N = ${curScaleProb.nodes} nodes across all four architectures by entering (a) Shared Bus interfaces/switches, (b) 2D Mesh links, (c) Hypercube links, and (d) Crossbar crosspoint switches:`,
        controls: [
          el('span', { className: 'inline-label' }, ['Bus I/F:', inpBus]),
          el('span', { className: 'inline-label' }, ['Mesh links:', inpMesh]),
          el('span', { className: 'inline-label' }, ['Hypercube links:', inpCube]),
          el('span', { className: 'inline-label' }, ['Crossbar switches:', inpXbar])
        ],
        check: () => {
          const r1 = checkNumeric(inpBus.value, busExp.switches, 0.01);
          const r2 = checkNumeric(inpMesh.value, meshExp.links, 0.01);
          const r3 = checkNumeric(inpCube.value, cubeExp.links, 0.01);
          const r4 = checkNumeric(inpXbar.value, xbarExp.switches, 0.01);
          if (r1.ok && r2.ok && r3.ok && r4.ok) {
            return {
              ok: true,
              msg: `Correct! At N = ${curScaleProb.nodes}: Bus = ${busExp.switches} I/Fs, 2D Mesh = ${meshExp.links} links, Hypercube = ${cubeExp.links} links, Crossbar = ${xbarExp.switches} switches.`
            };
          }
          return {
            ok: false,
            msg: `Check the scaling formulas for N = ${curScaleProb.nodes}: Bus = N, 2D Mesh = 2N - 2*sqrt(N), Hypercube = (N/2)*log2(N), Crossbar = N^2.`
          };
        }
      }
    ]);
  }

  root.append(controlsPanel, vizPanel, comparePanel, challenges.el);
  syncInputsFromState();
  render();
  renderChallenges();
}
