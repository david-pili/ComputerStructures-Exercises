/* Shared SVG binary-tree renderer used by Prefix-Code (Ex 3) and Huffman (Ex 6) */
import { svgEl, THEME } from '../core/dom.js';

export function renderBinaryTreeSvg({
  roots,
  minWidth = 560,
  levelHeight = 56,
  getChildren,
  getEdgeLabel,
  getEdgeStyle,
  getNodeStyle,
  getNodeLabel,
  onNodeClick
}) {
  const rootList = Array.isArray(roots) ? roots : [roots];

  function depthOf(n) {
    if (!n) return 0;
    const ch = getChildren(n);
    if (!ch || ch.length === 0) return 1;
    return 1 + Math.max(...ch.map((c) => depthOf(c.node)));
  }

  const maxDepth = Math.max(...rootList.map(depthOf), 1);
  const width = Math.max(minWidth, rootList.length * 120);
  const height = Math.max(170, maxDepth * levelHeight + 40);
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height: String(height) });

  function drawNode(node, x, y, dx) {
    const children = getChildren(node) || [];
    children.forEach(({ node: child, side, bit }) => {
      const cx = side === 'left' ? x - dx : x + dx;
      const cy = y + levelHeight;
      const eStyle = getEdgeStyle ? getEdgeStyle(node, child, bit) : {};
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: y,
          x2: cx,
          y2: cy,
          stroke: eStyle.stroke || THEME.edgeGray,
          'stroke-width': eStyle.width || '2'
        })
      );
      const lbl = getEdgeLabel ? getEdgeLabel(node, child, bit) : bit;
      if (lbl !== null && lbl !== undefined) {
        svg.appendChild(
          svgEl(
            'text',
            {
              x: (x + cx) / 2 + (side === 'left' ? -10 : 10),
              y: (y + cy) / 2 - 4,
              'text-anchor': 'middle',
              'font-size': '12',
              'font-weight': '700',
              fill: eStyle.labelFill || THEME.muted
            },
            String(lbl)
          )
        );
      }
      drawNode(child, cx, cy, Math.max(22, dx * 0.54));
    });

    const nStyle = getNodeStyle(node);
    const nLabel = getNodeLabel(node);
    const g = svgEl('g', onNodeClick && nStyle.clickable ? { style: 'cursor:pointer;' } : {});
    if (onNodeClick && nStyle.clickable) {
      g.addEventListener('click', () => onNodeClick(node));
    }

    if (nStyle.haloStroke) {
      g.appendChild(
        svgEl('circle', {
          cx: x,
          cy: y,
          r: (nStyle.r || 16) + 6,
          fill: 'none',
          stroke: nStyle.haloStroke,
          'stroke-width': '2.5',
          'stroke-dasharray': '4,2'
        })
      );
    }

    g.appendChild(
      svgEl('circle', {
        cx: x,
        cy: y,
        r: nStyle.r || 16,
        fill: nStyle.fill || THEME.white,
        stroke: nStyle.stroke || THEME.muted,
        'stroke-width': nStyle.strokeWidth || '2'
      })
    );

    if (nLabel && nLabel.text) {
      g.appendChild(
        svgEl(
          'text',
          {
            x,
            y: y + (nLabel.dy ?? 4),
            'text-anchor': 'middle',
            'font-size': nLabel.fontSize || '12',
            'font-weight': '700',
            fill: nLabel.fill || THEME.ink
          },
          nLabel.text
        )
      );
    }
    svg.appendChild(g);
  }

  const slotW = width / rootList.length;
  rootList.forEach((r, idx) => {
    const cx = slotW * (idx + 0.5);
    const initDx = Math.min(130, slotW * 0.28);
    drawNode(r, cx, 26, Math.max(36, initDx));
  });

  return svg;
}
