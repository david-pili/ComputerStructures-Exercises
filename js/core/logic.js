/* Pure L02-L04 digital logic helpers: VTC/static discipline, CMOS switch networks, timing, boolean & K-map analysis */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function classifyBand(v, VIL, VIH) {
  if (v <= VIL) return 'L';
  if (v >= VIH) return 'H';
  return 'FORBIDDEN';
}

/* ==========================================================================
 * L02: VTC & Static Discipline
 * ========================================================================== */

export function analyzeStaticDiscipline({ VOL, VIL, VIH, VOH }) {
  const errors = [];
  const nums = [VOL, VIL, VIH, VOH];
  if (nums.some((x) => typeof x !== 'number' || !Number.isFinite(x))) {
    errors.push('All voltage thresholds (VOL, VIL, VIH, VOH) must be finite numbers.');
    return { valid: false, NMH: NaN, NML: NaN, forbiddenWidth: NaN, errors };
  }

  if (VOL < 0) errors.push('VOL must be >= 0 V.');
  if (VOL >= VIL) errors.push('NML must be positive (require VOL < VIL).');
  if (VIL >= VIH) errors.push('Forbidden region width must be positive (require VIL < VIH).');
  if (VIH >= VOH) errors.push('NMH must be positive (require VIH < VOH).');

  const NMH = VOH - VIH;
  const NML = VIL - VOL;
  const forbiddenWidth = VIH - VIL;
  const valid = errors.length === 0 && NMH > 0 && NML > 0 && forbiddenWidth > 0;

  return { valid, NMH, NML, forbiddenWidth, errors };
}

export function evalVtc(vin, { VOL, VIL, VIH, VOH, VDD = 5 }) {
  const midGain = VIH !== VIL ? -(VOH - VOL) / (VIH - VIL) : -Infinity;
  let raw;

  if (vin <= 0) {
    raw = VDD;
  } else if (vin <= VIL) {
    raw = VIL > 0 ? VDD + (VOH - VDD) * (vin / VIL) : VOH;
  } else if (vin < VIH) {
    raw = VIH !== VIL ? VOH + midGain * (vin - VIL) : VOH;
  } else if (vin < VDD) {
    raw = VDD > VIH ? VOL * ((VDD - vin) / (VDD - VIH)) : VOL;
  } else {
    raw = 0;
  }

  const vout = clamp(raw, 0, VDD);
  const band = classifyBand(vin, VIL, VIH);
  return { vout, midGain, band };
}

export function simulateRestorationChain({ vin0, stages, noiseSequence = [], vtc }) {
  const { VOL, VIL, VIH, VOH, VDD = 5 } = vtc;
  const stageList = [];
  const forbiddenStages = [];
  let vin = vin0;

  for (let i = 0; i < stages; i++) {
    const vinBand = classifyBand(vin, VIL, VIH);
    const { vout } = evalVtc(vin, { VOL, VIL, VIH, VOH, VDD });
    const voutBand = vout <= VOL ? 'L' : vout >= VOH ? 'H' : 'FORBIDDEN';
    const noise = Number.isFinite(noiseSequence[i]) ? noiseSequence[i] : 0;
    const vAfterNoise = clamp(vout + noise, 0, VDD);
    const afterNoiseBand = classifyBand(vAfterNoise, VIL, VIH);
    const inForbidden = vinBand === 'FORBIDDEN' || afterNoiseBand === 'FORBIDDEN';
    if (inForbidden) forbiddenStages.push(i + 1);

    stageList.push({
      stage: i + 1,
      vin,
      vinBand,
      vout,
      voutBand,
      noise,
      vAfterNoise,
      afterNoiseBand,
      inForbidden
    });
    vin = vAfterNoise;
  }

  const finalVoltage = stageList.length > 0 ? stageList[stageList.length - 1].vAfterNoise : clamp(vin0, 0, VDD);
  const finalBand = classifyBand(finalVoltage, VIL, VIH);
  const stayedValid = classifyBand(vin0, VIL, VIH) !== 'FORBIDDEN' && forbiddenStages.length === 0;

  return {
    stages: stageList,
    finalVoltage,
    finalBand,
    stayedValid,
    forbiddenStages
  };
}

export function evalPhysicalVtc(vin, deviceId = 'cmos_sharp') {
  const maxV = deviceId === 'cmos_lab' ? 3 : 5;
  const v = clamp(Number(vin) || 0, 0, maxV);
  let vout;
  let gain;

  if (deviceId === 'cmos_lab') {
    // 3V CMOS inverter from Problem 1: CMOS VTC lab (PFET W=8, NFET W=8; VOL=0.3V, VOH=2.7V)
    // Asymmetric knee matches Jade sweep: Vout(0.8)≈2.88V, Vout(0.9)≥2.7V, Vout(1.25)≤0.3V
    const vm = 1.13;
    const k = v <= vm ? 9.7 : 19.0;
    const e = Math.exp(k * (v - vm));
    const sig = 1 / (1 + e);
    vout = clamp(3.0 * sig, 0, 3);
    gain = -3.0 * k * sig * (1 - sig);
  } else if (deviceId === 'cmos_sharp') {
    // Sharper symmetric CMOS inverter with midpoint gain G = -5
    const vm = 2.5;
    const k = 4.0;
    const e = Math.exp(k * (v - vm));
    const sig = 1 / (1 + e);
    vout = clamp(5.0 * sig, 0, 5);
    gain = -5.0 * k * sig * (1 - sig);
  } else if (deviceId === 'linear_weak') {
    // Break-It weak-gain linear device (|G| = 0.6 < 1)
    const raw = 4.0 - 0.6 * v;
    vout = clamp(raw, 0, 5);
    gain = raw > 0 && raw < 5 ? -0.6 : 0;
  } else {
    throw new Error(`Unknown physical VTC device "${deviceId}"`);
  }

  return { vout, gain, deviceId };
}

export function checkVtcAgainstDiscipline(deviceId, { VOL, VIL, VIH, VOH, VDD = 5 }) {
  const discipline = analyzeStaticDiscipline({ VOL, VIL, VIH, VOH });
  const violations = [...discipline.errors];

  const voutAtVil = evalPhysicalVtc(VIL, deviceId).vout;
  const voutAtVih = evalPhysicalVtc(VIH, deviceId).vout;
  const midVin = Number.isFinite(VIL) && Number.isFinite(VIH) ? (VIL + VIH) / 2 : VDD / 2;
  const midGain = evalPhysicalVtc(midVin, deviceId).gain;

  if (discipline.valid) {
    const samples = 40;
    let minLowVout = Infinity;
    const lowEnd = clamp(VIL, 0, VDD);
    for (let i = 0; i <= samples; i++) {
      const x = (i / samples) * lowEnd;
      const y = evalPhysicalVtc(x, deviceId).vout;
      if (y < minLowVout) minLowVout = y;
    }
    if (minLowVout < VOH - 1e-9) {
      const dec = Math.abs(minLowVout - VOH) < 0.005 ? 3 : 2;
      violations.push(
        `Low-input Vout drops to ${minLowVout.toFixed(dec)} V on [0, VIL], violating Vout >= VOH (${VOH.toFixed(dec)} V).`
      );
    }

    let maxHighVout = -Infinity;
    const highStart = clamp(VIH, 0, VDD);
    for (let i = 0; i <= samples; i++) {
      const x = highStart + (i / samples) * (VDD - highStart);
      const y = evalPhysicalVtc(x, deviceId).vout;
      if (y > maxHighVout) maxHighVout = y;
    }
    if (maxHighVout > VOL + 1e-9) {
      const dec = Math.abs(maxHighVout - VOL) < 0.005 ? 3 : 2;
      violations.push(
        `High-input Vout rises to ${maxHighVout.toFixed(dec)} V on [VIH, VDD], violating Vout <= VOL (${VOL.toFixed(dec)} V).`
      );
    }
  }

  return {
    passes: violations.length === 0,
    voutAtVil,
    voutAtVih,
    midGain,
    violations
  };
}

export function simulateAnalogChain({
  vin0,
  stages,
  noiseSequence = [],
  vtc = { VOL: 0.5, VIL: 1.5, VIH: 3.5, VOH: 4.5, VDD: 5.0 }
}) {
  const { VIL = 1.5, VIH = 3.5, VDD = 5.0 } = vtc || {};
  const list = [];
  const forbiddenStages = [];
  let vin = vin0;

  for (let i = 0; i < stages; i++) {
    const vinBand = classifyBand(vin, VIL, VIH);
    const vout = clamp(vin, 0, VDD);
    const voutBand = classifyBand(vout, VIL, VIH);
    const noise = Number.isFinite(noiseSequence[i]) ? noiseSequence[i] : 0;
    const vAfterNoise = clamp(vout + noise, 0, VDD);
    const afterNoiseBand = classifyBand(vAfterNoise, VIL, VIH);
    const inForbidden = vinBand === 'FORBIDDEN' || afterNoiseBand === 'FORBIDDEN';
    if (inForbidden) forbiddenStages.push(i + 1);

    list.push({
      stage: i + 1,
      vin,
      vinBand,
      vout,
      voutBand,
      noise,
      vAfterNoise,
      afterNoiseBand,
      inForbidden
    });
    vin = vAfterNoise;
  }

  const finalVoltage = list.length > 0 ? list[list.length - 1].vAfterNoise : clamp(vin0, 0, VDD);
  const finalBand = classifyBand(finalVoltage, VIL, VIH);

  return {
    stages: list,
    finalVoltage,
    finalBand,
    stayedValid: classifyBand(vin0, VIL, VIH) !== 'FORBIDDEN' && forbiddenStages.length === 0,
    forbiddenStages
  };
}

/* ==========================================================================
 * L03: CMOS Switch Networks & Path Delay
 * ========================================================================== */

export function evalSwitchExpr(node, inputs) {
  if (!node) return false;
  switch (node.type) {
    case 'pfet':
      return inputs[node.name] === 0 || inputs[node.name] === false;
    case 'nfet':
      return inputs[node.name] === 1 || inputs[node.name] === true;
    case 'series':
      return (node.children || []).every((ch) => evalSwitchExpr(ch, inputs));
    case 'parallel':
      return (node.children || []).some((ch) => evalSwitchExpr(ch, inputs));
    default:
      throw new Error(`Unknown switch node type "${node.type}"`);
  }
}

export function analyzeCmosNetwork(pullup, pulldown, varNames) {
  const n = varNames.length;
  const total = 1 << n;
  const rows = [];
  let shortCount = 0;
  let floatCount = 0;

  for (let index = 0; index < total; index++) {
    const inputs = {};
    for (let k = 0; k < n; k++) {
      inputs[varNames[k]] = (index >> (n - 1 - k)) & 1;
    }
    const pullupOn = pullup ? evalSwitchExpr(pullup, inputs) : false;
    const pulldownOn = pulldown ? evalSwitchExpr(pulldown, inputs) : false;
    let out;
    if (pullupOn && pulldownOn) {
      out = 'SHORT';
      shortCount++;
    } else if (!pullupOn && !pulldownOn) {
      out = 'FLOAT';
      floatCount++;
    } else {
      out = pullupOn ? '1' : '0';
    }
    rows.push({
      index,
      inputs,
      pullupOn,
      pulldownOn,
      out,
      status: out
    });
  }

  return {
    rows,
    isValidComplementary: shortCount === 0 && floatCount === 0,
    shortCount,
    floatCount
  };
}

export function computePathDelay(nodes) {
  const list = Array.isArray(nodes) ? nodes : [];
  let tcd = 0;
  let tpd = 0;
  const tcdTerms = [];
  const tpdTerms = [];

  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    const cd = Number(node.tcd || 0);
    const pd = Number(node.tpd || 0);
    tcd += cd;
    tpd += pd;
    tcdTerms.push({ name: node.name || `G${i + 1}`, value: cd });
    tpdTerms.push({ name: node.name || `G${i + 1}`, value: pd });
  }

  return { tcd, tpd, tcdTerms, tpdTerms };
}

/* ==========================================================================
 * L04: Boolean Expressions, Truth Tables & Karnaugh Maps
 * ========================================================================== */

function tokenizeBoolExpr(str, knownVars) {
  const tokens = [];
  const sortedVars = [...knownVars].sort((a, b) => b.length - a.length);
  let i = 0;

  while (i < str.length) {
    const ch = str[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (str.slice(i, i + 2) === '&&') {
      tokens.push({ type: 'op', val: '&' });
      i += 2;
      continue;
    }
    if (str.slice(i, i + 2) === '||') {
      tokens.push({ type: 'op', val: '|' });
      i += 2;
      continue;
    }
    if ("!~'&*|()+^".includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '0' || ch === '1') {
      tokens.push({ type: 'lit', val: Number(ch) });
      i++;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const m = str.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      const word = m[0];
      if (knownVars.has(word)) {
        tokens.push({ type: 'id', val: word });
        i += word.length;
        continue;
      }
      const lower = word.toLowerCase();
      if (lower === 'true') {
        tokens.push({ type: 'lit', val: 1 });
        i += word.length;
        continue;
      }
      if (lower === 'false') {
        tokens.push({ type: 'lit', val: 0 });
        i += word.length;
        continue;
      }
      // Try splitting concatenated single/multi-letter known variables (e.g. "AB" -> A, B)
      if (sortedVars.length > 0) {
        let j = 0;
        const parts = [];
        while (j < word.length) {
          const match = sortedVars.find((v) => word.startsWith(v, j));
          if (!match) break;
          parts.push(match);
          j += match.length;
        }
        if (j === word.length && parts.length > 0) {
          parts.forEach((p) => tokens.push({ type: 'id', val: p }));
          i += word.length;
          continue;
        }
      }
      throw new Error(`Unknown variable "${word}"`);
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  return tokens;
}

export function evalBoolExpr(expr, env = {}) {
  const str = String(expr ?? '').trim();
  if (!str) throw new Error('Empty boolean expression');
  const knownVars = new Set(Object.keys(env));
  const tokens = tokenizeBoolExpr(str, knownVars);
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function startsPrimary(tok) {
    if (!tok) return false;
    if (tok.type === 'lit' || tok.type === 'id') return true;
    return tok.type === 'op' && (tok.val === '(' || tok.val === '!' || tok.val === '~');
  }

  function parseOr() {
    let left = parseXor();
    while (peek() && peek().type === 'op' && (peek().val === '|' || peek().val === '+')) {
      consume();
      const right = parseXor();
      left = left | right;
    }
    return left;
  }

  function parseXor() {
    let left = parseAnd();
    while (peek() && peek().type === 'op' && peek().val === '^') {
      consume();
      const right = parseAnd();
      left = left ^ right;
    }
    return left;
  }

  function parseAnd() {
    let left = parseUnary();
    while (peek()) {
      if (peek().type === 'op' && (peek().val === '&' || peek().val === '*')) {
        consume();
        left = left & parseUnary();
      } else if (startsPrimary(peek())) {
        left = left & parseUnary();
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().val === '!' || peek().val === '~')) {
      consume();
      return parseUnary() ? 0 : 1;
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let val = parsePrimary();
    while (peek() && peek().type === 'op' && peek().val === "'") {
      consume();
      val = val ? 0 : 1;
    }
    return val;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of boolean expression');
    if (tok.type === 'lit') {
      consume();
      return tok.val ? 1 : 0;
    }
    if (tok.type === 'id') {
      consume();
      if (!(tok.val in env)) throw new Error(`Unknown variable "${tok.val}"`);
      return env[tok.val] ? 1 : 0;
    }
    if (tok.type === 'op' && tok.val === '(') {
      consume();
      const v = parseOr();
      if (!peek() || peek().type !== 'op' || peek().val !== ')') {
        throw new Error('Missing closing ")"');
      }
      consume();
      return v;
    }
    throw new Error(`Unexpected token "${tok.val}"`);
  }

  const res = parseOr();
  if (pos < tokens.length) throw new Error(`Unexpected trailing token "${tokens[pos].val}"`);
  return res ? 1 : 0;
}

export function generateTruthTable(varNames, fnOrExpr) {
  const n = varNames.length;
  const total = 1 << n;
  const rows = [];

  for (let index = 0; index < total; index++) {
    const inputs = {};
    for (let k = 0; k < n; k++) {
      inputs[varNames[k]] = (index >> (n - 1 - k)) & 1;
    }
    const raw = typeof fnOrExpr === 'function' ? fnOrExpr(inputs, index) : evalBoolExpr(fnOrExpr, inputs);
    const out = raw === 'X' || raw === null ? 'X' : raw ? 1 : 0;
    rows.push({ index, inputs, out });
  }
  return rows;
}

function grayCodes(bits) {
  if (bits === 1) return ['0', '1'];
  if (bits === 2) return ['00', '01', '11', '10'];
  throw new Error(`Unsupported K-map axis width: ${bits}`);
}

export function kmapSpec(varNames) {
  const n = varNames.length;
  if (n < 2 || n > 4) {
    throw new Error(`kmapSpec supports 2, 3, or 4 variables (got ${n})`);
  }
  const split = Math.floor(n / 2);
  const rowVars = varNames.slice(0, split);
  const colVars = varNames.slice(split);
  const rowCodes = grayCodes(rowVars.length);
  const colCodes = grayCodes(colVars.length);
  const grid = rowCodes.map((rc) => colCodes.map((cc) => parseInt(rc + cc, 2)));

  return { rowVars, colVars, rowCodes, colCodes, grid };
}

function readTruthValue(truthValues, m) {
  if (!truthValues) return 1;
  const entry = truthValues[m];
  if (entry && typeof entry === 'object') return entry.out;
  return entry;
}

function isZeroVal(v) {
  return v === 0 || v === '0';
}

function isOneVal(v) {
  return v === 1 || v === '1';
}

function computeProductTerm(minterms, varNames) {
  const n = varNames.length;
  const parts = [];
  for (let k = 0; k < n; k++) {
    const bitPos = n - 1 - k;
    let seen0 = false;
    let seen1 = false;
    for (let i = 0; i < minterms.length; i++) {
      if ((minterms[i] >> bitPos) & 1) seen1 = true;
      else seen0 = true;
    }
    if (seen0 && !seen1) parts.push(`${varNames[k]}'`);
    else if (seen1 && !seen0) parts.push(varNames[k]);
  }
  return parts.length === 0 ? '1' : parts.join('');
}

export function validateKmapGroup(minterms, varNames, truthValues) {
  const n = varNames.length;
  const maxMinterm = 1 << n;
  const raw = Array.isArray(minterms) ? minterms : [];
  const unique = [...new Set(raw)];
  const size = raw.length;

  const hasDuplicates = unique.length !== raw.length;
  const isPow2 = size > 0 && (size & (size - 1)) === 0 && size <= maxMinterm;
  const inRange = unique.every((m) => Number.isInteger(m) && m >= 0 && m < maxMinterm);

  let isValidRect = !hasDuplicates && isPow2 && inRange;
  let fixedCount = 0;

  if (isValidRect) {
    for (let bit = 0; bit < n; bit++) {
      let seen0 = false;
      let seen1 = false;
      for (let i = 0; i < unique.length; i++) {
        if ((unique[i] >> bit) & 1) seen1 = true;
        else seen0 = true;
      }
      if (seen0 !== seen1) fixedCount++;
    }
    if (1 << (n - fixedCount) !== size) {
      isValidRect = false;
    }
  }

  const hasZero = truthValues
    ? unique.some((m) => Number.isInteger(m) && m >= 0 && m < maxMinterm && isZeroVal(readTruthValue(truthValues, m)))
    : false;

  const term = isValidRect ? computeProductTerm(unique, varNames) : null;
  const valid = isValidRect && !hasZero;

  return { valid, hasZero, term, size };
}

function findPrimeImplicants(n, truthValues) {
  const total = 1 << n;
  const subcubes = [];
  const count = Math.pow(3, n);

  for (let code = 0; code < count; code++) {
    let tmp = code;
    const digits = [];
    for (let k = 0; k < n; k++) {
      digits.push(tmp % 3); // 0=fixed 0, 1=fixed 1, 2=free
      tmp = Math.floor(tmp / 3);
    }

    const minterms = [];
    for (let m = 0; m < total; m++) {
      let ok = true;
      for (let k = 0; k < n; k++) {
        if (digits[k] !== 2 && ((m >> k) & 1) !== digits[k]) {
          ok = false;
          break;
        }
      }
      if (ok) minterms.push(m);
    }

    let coversZero = false;
    let onesMask = 0;
    let fullMask = 0;
    for (let i = 0; i < minterms.length; i++) {
      const m = minterms[i];
      fullMask |= 1 << m;
      const v = readTruthValue(truthValues, m);
      if (isZeroVal(v)) {
        coversZero = true;
        break;
      }
      if (isOneVal(v)) onesMask |= 1 << m;
    }

    if (!coversZero && onesMask !== 0) {
      subcubes.push({ fullMask, onesMask, size: minterms.length });
    }
  }

  return subcubes.filter(
    (p, idx) =>
      !subcubes.some((q, j) => j !== idx && q.size > p.size && (p.fullMask & q.fullMask) === p.fullMask)
  );
}

function minImplicantCoverCount(primes, targetMask) {
  if (targetMask === 0) return 0;
  let best = primes.length + 1;

  function search(coveredMask, chosenCount) {
    if (chosenCount >= best) return;
    if (coveredMask === targetMask) {
      best = chosenCount;
      return;
    }
    const uncovered = targetMask & ~coveredMask;
    // Pick the uncovered minterm covered by the fewest primes (minimum remaining values heuristic)
    let bestBit = -1;
    let bestChoices = null;
    for (let m = 0; m < 16; m++) {
      if ((uncovered >> m) & 1) {
        const bit = 1 << m;
        const choices = primes.filter((p) => (p.onesMask & bit) !== 0);
        if (choices.length === 0) return;
        if (!bestChoices || choices.length < bestChoices.length) {
          bestBit = m;
          bestChoices = choices;
          if (choices.length === 1) break;
        }
      }
    }
    if (bestBit === -1) return;
    bestChoices.sort((a, b) => (b.onesMask & uncovered) - (a.onesMask & uncovered));
    for (let i = 0; i < bestChoices.length; i++) {
      search(coveredMask | bestChoices[i].onesMask, chosenCount + 1);
    }
  }

  search(0, 0);
  return best;
}

export function analyzeKmapCover(groups, truthValues, varNames) {
  const n = varNames.length;
  const total = 1 << n;
  const normGroups = (groups || []).map((g) => (Array.isArray(g) ? g : g && g.minterms ? g.minterms : []));
  const groupResults = normGroups.map((g) => validateKmapGroup(g, varNames, truthValues));

  const hasZeroError = groupResults.some((r) => r.hasZero);
  const allGroupsValid = groupResults.every((r) => r.valid);

  const coveredSet = new Set();
  const groupSets = [];
  normGroups.forEach((g, idx) => {
    const s = new Set(g);
    if (groupResults[idx].valid) {
      s.forEach((m) => coveredSet.add(m));
      groupSets.push(s);
    }
  });

  const ones = [];
  let targetMask = 0;
  for (let m = 0; m < total; m++) {
    if (isOneVal(readTruthValue(truthValues, m))) {
      ones.push(m);
      targetMask |= 1 << m;
    }
  }

  const uncoveredOnes = ones.filter((m) => !coveredSet.has(m));
  const coveredAllOnes = uncoveredOnes.length === 0;

  // Detect static-1 hazards: adjacent 1-minterms differing by 1 bit without a shared group
  const hazardPairs = [];
  for (let i = 0; i < ones.length; i++) {
    for (let j = i + 1; j < ones.length; j++) {
      const a = ones[i];
      const b = ones[j];
      const diff = a ^ b;
      if (diff !== 0 && (diff & (diff - 1)) === 0) {
        const sharesGroup = groupSets.some((gs) => gs.has(a) && gs.has(b));
        if (!sharesGroup) {
          hazardPairs.push([a, b]);
        }
      }
    }
  }

  let isMinimal = false;
  if (coveredAllOnes && !hasZeroError && allGroupsValid) {
    if (targetMask === 0) {
      isMinimal = normGroups.length === 0;
    } else {
      const primes = findPrimeImplicants(n, truthValues);
      const primeMasks = new Set(primes.map((p) => p.fullMask));
      const minCount = minImplicantCoverCount(primes, targetMask);
      const allArePrime = normGroups.every((g) => {
        const mask = g.reduce((acc, m) => acc | (1 << m), 0);
        return primeMasks.has(mask);
      });
      isMinimal = allArePrime && normGroups.length === minCount;
    }
  }

  return {
    coveredAllOnes,
    hasZeroError,
    uncoveredOnes,
    hazardPairs,
    isMinimal,
    allGroupsValid,
    groupResults
  };
}

export function solveMux4Input(v0, v1) {
  if (v0 === 0 && v1 === 0) return '0';
  if (v0 === 1 && v1 === 1) return '1';
  if (v0 === 0 && v1 === 1) return 'C';
  return "C'";
}

export function solveMinimalSop3(bits, varLatex = ['S_1', 'S_0', 'X']) {
  // bits: length-8 array indexed by (b0<<2 | b1<<1 | b2)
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

  // Generate all 27 subcubes (d0, d1, d2 in {0, 1, 2=free})
  const subcubes = [];
  for (let c = 0; c < 27; c++) {
    const d2 = c % 3;
    const d1 = Math.floor(c / 3) % 3;
    const d0 = Math.floor(c / 9);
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

  const primes = subcubes.filter(
    (p, i) => !subcubes.some((q, j) => j !== i && q.size > p.size && (p.mask & q.mask) === p.mask)
  );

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
