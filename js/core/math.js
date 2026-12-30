/* Pure mathematical, formatting, expression evaluation, and sum-decomposition helpers */

function tokenizeExpr(str) {
  const tokens = [];
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (str.slice(i, i + 2) === '**') {
      tokens.push({ type: 'op', val: '**' });
      i += 2;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (str.slice(i, i + 2).toLowerCase() === '0b') {
      const m = str.slice(i).match(/^0[bB][01_]+/);
      if (!m) throw new Error('Invalid binary literal');
      tokens.push({ type: 'num', val: parseInt(m[0].slice(2).replace(/_/g, ''), 2) });
      i += m[0].length;
      continue;
    }
    if (str.slice(i, i + 2).toLowerCase() === '0x') {
      const m = str.slice(i).match(/^0[xX][0-9a-fA-F_]+/);
      if (!m) throw new Error('Invalid hex literal');
      tokens.push({ type: 'num', val: parseInt(m[0].slice(2).replace(/_/g, ''), 16) });
      i += m[0].length;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = str.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!m) throw new Error('Invalid number');
      const num = Number(m[0]);
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      tokens.push({ type: 'num', val: num });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const m = str.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      tokens.push({ type: 'id', val: m[0] });
      i += m[0].length;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  return tokens;
}

export function evalExpr(input) {
  if (typeof input === 'number') return input;
  const str = String(input || '').trim();
  if (!str) throw new Error('Empty expression');
  const tokens = tokenizeExpr(str);
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const FUNCS = {
    log2: (x) => Math.log2(x),
    log: (x) => Math.log(x),
    log10: (x) => Math.log10(x),
    pow: (x, y) => Math.pow(x, y),
    ceil: (x) => Math.ceil(x),
    floor: (x) => Math.floor(x),
    round: (x) => Math.round(x),
    abs: (x) => Math.abs(x),
    sqrt: (x) => Math.sqrt(x)
  };
  const CONSTS = { pi: Math.PI, e: Math.E };

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = consume().val;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv() {
    let left = parsePow();
    while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
      const op = consume().val;
      const right = parsePow();
      if (op === '/' && right === 0) throw new Error('Division by zero');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePow() {
    const base = parseUnary();
    if (peek() && peek().type === 'op' && (peek().val === '**' || peek().val === '^')) {
      consume();
      return Math.pow(base, parsePow());
    }
    return base;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && peek().val === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() && peek().type === 'op' && peek().val === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') {
      consume();
      return tok.val;
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume();
      const v = parseAddSub();
      if (!peek() || peek().val !== ')') throw new Error('Missing closing ")"');
      consume();
      return v;
    }
    if (tok.type === 'id') {
      consume();
      const name = tok.val.toLowerCase();
      if (peek() && peek().type === 'op' && peek().val === '(') {
        consume();
        const args = [];
        if (!peek() || peek().val !== ')') {
          while (true) {
            args.push(parseAddSub());
            if (peek() && peek().type === 'op' && peek().val === ',') {
              consume();
              continue;
            }
            break;
          }
        }
        if (!peek() || peek().val !== ')') throw new Error('Expected ")" after arguments');
        consume();
        if (!(name in FUNCS)) throw new Error(`Unknown function "${tok.val}"`);
        return FUNCS[name](...args);
      }
      if (name in CONSTS) return CONSTS[name];
      throw new Error(`Unknown identifier "${tok.val}"`);
    }
    throw new Error(`Unexpected token "${tok.val}"`);
  }

  const result = parseAddSub();
  if (pos < tokens.length) throw new Error('Unexpected trailing input');
  if (!Number.isFinite(result)) throw new Error('Result is not finite');
  return result;
}

export function checkNumeric(input, expected, tol = 0.01) {
  try {
    const got = evalExpr(input);
    return { ok: Math.abs(got - expected) <= tol, got };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export function fmt(n, digits = 3) {
  if (!Number.isFinite(n)) return '0';
  return Number(n.toFixed(digits)).toString();
}

export function entropy(probs) {
  let h = 0;
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i];
    if (p > 0) h += p * Math.log2(1 / p);
  }
  return h;
}

export function hammingDist(a, b) {
  let d = 0;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) d++;
  }
  return d;
}

export function toBin(n, bits) {
  const mask = (1 << bits) - 1;
  return (n & mask).toString(2).padStart(bits, '0');
}

export function toTwos(v, bits) {
  const mask = (1 << bits) - 1;
  const u = v & mask;
  const msb = 1 << (bits - 1);
  return u & msb ? u - (1 << bits) : u;
}

export function toSignedMag(v, bits) {
  const msb = 1 << (bits - 1);
  const mag = v & (msb - 1);
  return v & msb ? (mag === 0 ? '-0' : String(-mag)) : String(mag);
}

export function groupBinFromLsb(val, width) {
  const s = toBin(val, width);
  const rem = width % 4;
  const chunks = [];
  if (rem > 0) chunks.push(s.slice(0, rem));
  for (let i = rem; i < width; i += 4) {
    chunks.push(s.slice(i, i + 4));
  }
  return chunks.join(' ');
}

export function fmtInvProb(pLabel, p) {
  const m = String(pLabel || '').match(/^(\d+)\/(\d+)$/);
  if (m) return m[1] === '1' ? m[2] : `${m[2]}/${m[1]}`;
  return `1/${fmt(p, 3)}`;
}

export function decomposeUnsignedSum(val, bitWidth, prefix = 'Binary sum') {
  const powTerms = [];
  const valTerms = [];
  for (let pos = bitWidth - 1; pos >= 0; pos--) {
    if ((val >> pos) & 1) {
      powTerms.push(`1\\cdot 2^{${pos}}`);
      valTerms.push(String(1 << pos));
    }
  }
  if (powTerms.length === 0) return `${prefix}: $0 = 0$`;
  if (powTerms.length === 1) return `${prefix}: $${powTerms[0]} = ${val}$`;
  return `${prefix}: $${powTerms.join(' + ')} = ${valTerms.join(' + ')} = ${val}$`;
}

export function decomposeTwosSum(uVal, bitWidth, prefix = "Two's Complement") {
  const tcVal = toTwos(uVal, bitWidth);
  const powTerms = [];
  const valTerms = [];
  for (let pos = bitWidth - 1; pos >= 0; pos--) {
    if ((uVal >> pos) & 1) {
      if (pos === bitWidth - 1) {
        powTerms.push(`-1\\cdot 2^{${pos}}`);
        valTerms.push(String(-(1 << pos)));
      } else {
        const sign = powTerms.length === 0 ? '' : ' + ';
        powTerms.push(`${sign}1\\cdot 2^{${pos}}`);
        valTerms.push(`${valTerms.length === 0 ? '' : ' + '}${1 << pos}`);
      }
    }
  }
  if (powTerms.length === 0) return `${prefix}: $0 = 0$`;
  if (powTerms.length === 1) return `${prefix}: $${powTerms[0]} = ${tcVal}$`;
  return `${prefix}: $${powTerms.join('')} = ${valTerms.join('')} = ${tcVal}$`;
}

export function decomposeSignedMagSum(uVal, bitWidth, prefix = 'Signed Magnitude') {
  const signBit = (uVal >> (bitWidth - 1)) & 1;
  const signStr = signBit ? '-' : '+';
  const magVal = uVal & ((1 << (bitWidth - 1)) - 1);
  const smVal = toSignedMag(uVal, bitWidth);
  const powTerms = [];
  const valTerms = [];
  for (let pos = bitWidth - 2; pos >= 0; pos--) {
    if ((uVal >> pos) & 1) {
      powTerms.push(`1\\cdot 2^{${pos}}`);
      valTerms.push(String(1 << pos));
    }
  }
  if (powTerms.length === 0) {
    return signBit
      ? `${prefix}: $(-1)^{1}\\cdot (0) = -0$ (ambiguous zero!)`
      : `${prefix}: $(-1)^{0}\\cdot (0) = +0$`;
  }
  if (powTerms.length === 1) {
    return `${prefix}: $(-1)^{${signBit}}\\cdot (${powTerms[0]}) = ${signStr}(${magVal}) = ${smVal}$`;
  }
  return `${prefix}: $(-1)^{${signBit}}\\cdot (${powTerms.join(' + ')}) = ${signStr}(${valTerms.join(' + ')}) = ${smVal}$`;
}

export function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function normalizeWeights(weights) {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  return sum <= 0 ? weights.map(() => 1 / weights.length) : weights.map((w) => w / sum);
}

export function toHex(val, bitWidth = 0) {
  const digits = bitWidth > 0 ? Math.ceil(bitWidth / 4) : 0;
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

export function expectedLength(entries) {
  return entries.reduce((s, e) => s + e.p * (e.len ?? e.code.length), 0);
}

export function decomposeExpectedLength(entries) {
  const terms = entries.map((e) => {
    const len = e.len ?? e.code.length;
    return e.pLabel ? `(${e.pLabel})\\cdot ${len}` : `${fmt(e.p, 3)}\\cdot ${len}`;
  });
  return { terms, value: expectedLength(entries), expr: terms.join(' + ') };
}

export function decomposeEntropySum(items) {
  const normalized = items.map((it) => (typeof it === 'number' ? { p: it, pLabel: null } : it));
  const probs = normalized.map((it) => it.p);
  const terms = normalized
    .filter((it) => it.p > 0)
    .map((it) =>
      it.pLabel
        ? `(${it.pLabel})\\log_2(${fmtInvProb(it.pLabel, it.p)})`
        : `${fmt(it.p, 3)}\\log_2(1/${fmt(it.p, 3)})`
    );
  return { terms, H: entropy(probs), expr: terms.join(' + ') };
}
