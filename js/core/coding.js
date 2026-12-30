/* Pure coding-theory, Huffman, LZW, Hamming, and 2D parity algorithms */
import { hammingDist } from './math.js';

export function buildTrie(codebook, syms) {
  const rootNode = { path: '', syms: [], children: {} };
  const errors = [];
  syms.forEach((s) => {
    const code = (codebook[s] || '').trim();
    if (!/^[01]+$/.test(code)) {
      errors.push(`Symbol ${s} has invalid code "${code}" (use 0/1 only).`);
      return;
    }
    let cur = rootNode;
    for (let i = 0; i < code.length; i++) {
      const b = code[i];
      if (!cur.children[b]) {
        cur.children[b] = { path: cur.path + b, syms: [], children: {} };
      }
      cur = cur.children[b];
    }
    cur.syms.push(s);
  });

  function inspect(node) {
    const hasChildren = Boolean(node.children['0'] || node.children['1']);
    if (node.syms.length > 1) {
      errors.push(`Duplicate codeword "${node.path}" assigned to ${node.syms.join(', ')}.`);
      node.conflict = true;
    }
    if (node.syms.length > 0 && hasChildren) {
      errors.push(`Prefix collision: "${node.path}" (${node.syms.join(',')}) is an interior node.`);
      node.conflict = true;
    }
    if (node.children['0']) inspect(node.children['0']);
    if (node.children['1']) inspect(node.children['1']);
  }
  inspect(rootNode);
  return { rootNode, errors };
}

export function findAllDecodings(codebook, bits, limit = 3) {
  const entries = Object.entries(codebook).filter(([, c]) => /^[01]+$/.test(c));
  const results = [];
  function dfs(pos, acc) {
    if (results.length >= limit) return;
    if (pos === bits.length) {
      results.push(acc.join(''));
      return;
    }
    for (let i = 0; i < entries.length; i++) {
      const [sym, code] = entries[i];
      if (bits.startsWith(code, pos)) {
        acc.push(sym);
        dfs(pos + code.length, acc);
        acc.pop();
      }
    }
  }
  dfs(0, []);
  return results;
}

export function collectTreeCodes(root) {
  if (!root) return [];
  const codes = [];
  function walk(n, prefix) {
    if (!n.left && !n.right) {
      codes.push({ label: n.label, p: n.p, pLabel: n.pLabel, code: prefix || '0' });
      return;
    }
    if (n.left) walk(n.left, prefix + (n.leftBit ?? '0'));
    if (n.right) walk(n.right, prefix + (n.rightBit ?? '1'));
  }
  walk(root, '');
  codes.sort((a, b) => a.label.localeCompare(b.label));
  return codes;
}

export function isMinimalMergePair(forest, idA, idB) {
  if (forest.length < 2) return { ok: false, smallest: [] };
  const a = forest.find((n) => n.id === idA);
  const b = forest.find((n) => n.id === idB);
  if (!a || !b || a === b) return { ok: false, smallest: [] };
  const sorted = [...forest].sort((x, y) => x.p - y.p);
  const maxAllowed = sorted[1].p + 1e-9;
  return { ok: a.p <= maxAllowed && b.p <= maxAllowed, smallest: [sorted[0], sorted[1]] };
}

export function buildHuffmanCodes(items) {
  if (items.length === 0) return {};
  if (items.length === 1) return { [items[0].label]: '0' };
  const nodes = items.map((it, idx) => ({ id: idx, label: it.label, p: it.p, left: null, right: null }));
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.p - b.p);
    const a = nodes.shift();
    const b = nodes.shift();
    nodes.push({ id: -1, label: '', p: a.p + b.p, left: a, right: b });
  }
  const codes = {};
  collectTreeCodes(nodes[0]).forEach((entry) => {
    codes[entry.label] = entry.code;
  });
  return codes;
}

export function genCoinBlocks(pTails, k) {
  const pHeads = 1 - pTails;
  const items = [];
  const total = 1 << k;
  for (let m = 0; m < total; m++) {
    let lbl = '';
    let p = 1;
    for (let b = k - 1; b >= 0; b--) {
      if ((m >> b) & 1) {
        lbl += 'T';
        p *= pTails;
      } else {
        lbl += 'H';
        p *= pHeads;
      }
    }
    items.push({ label: lbl, p });
  }
  return items;
}

export function computeLzw(input) {
  const clean = (input || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ABABABABA';
  const dict = {};
  let nextCode = 0;
  for (let i = 0; i < clean.length; i++) {
    if (!(clean[i] in dict)) dict[clean[i]] = nextCode++;
  }
  const steps = [];
  let w = '';
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    const wc = w + c;
    if (wc in dict) {
      w = wc;
    } else {
      const emitted = dict[w];
      dict[wc] = nextCode++;
      steps.push({ phrase: w, nextChar: c, emitted, added: wc, addedCode: dict[wc], dictSize: nextCode });
      w = c;
    }
  }
  if (w) {
    steps.push({ phrase: w, nextChar: '(EOF)', emitted: dict[w], added: null, addedCode: null, dictSize: nextCode });
  }
  return { clean, steps };
}

export function codebookStats(words) {
  if (words.length < 2) return { dmin: null, detect: 0, correct: 0 };
  let dmin = Infinity;
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const d = hammingDist(words[i], words[j]);
      if (d < dmin) dmin = d;
    }
  }
  return {
    dmin,
    detect: Math.max(0, dmin - 1),
    correct: Math.floor((dmin - 1) / 2)
  };
}

export function analyze2DParity(grid) {
  const badRows = [];
  for (let r = 0; r < 3; r++) {
    const sum = grid[r][0] + grid[r][1] + grid[r][2] + grid[r][3];
    if (sum % 2 !== 0) badRows.push(r);
  }
  const badCols = [];
  for (let c = 0; c < 3; c++) {
    const sum = grid[0][c] + grid[1][c] + grid[2][c] + grid[3][c];
    if (sum % 2 !== 0) badCols.push(c);
  }
  return { badRows, badCols };
}

export function make2DParityGrid(data3x3) {
  const g = data3x3.map((row) => [row[0], row[1], row[2], (row[0] + row[1] + row[2]) % 2]);
  g.push([
    (g[0][0] + g[1][0] + g[2][0]) % 2,
    (g[0][1] + g[1][1] + g[2][1]) % 2,
    (g[0][2] + g[1][2] + g[2][2]) % 2,
    null
  ]);
  return g;
}

export function extract2DDataRows(grid) {
  return [0, 1, 2].map((r) => grid[r].slice(0, 3).join(''));
}
