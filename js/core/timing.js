/* Pure L05-L08 timing, FSM, pipeline contour, dynamic power, and adder tradeoff helpers */

const EPS = 1e-9;

/* ==========================================================================
 * L05: Sequential Discipline Timing
 * ========================================================================== */

export function maxLogicPd({ tClk, tPdReg, tSetup }) {
  return tClk - tPdReg - tSetup;
}

export function checkSequentialTiming({
  tClk,
  tCdReg,
  tPdReg,
  tCdLogic,
  tPdLogic,
  tSetup,
  tHold
}) {
  const minTClk = tPdReg + tPdLogic + tSetup;
  const setupSlack = tClk - minTClk;
  const minHoldBudget = tCdReg + tCdLogic;
  const holdSlack = minHoldBudget - tHold;
  const setupOk = setupSlack >= -EPS;
  const holdOk = holdSlack >= -EPS;
  const valid = setupOk && holdOk;

  return {
    minTClk,
    setupSlack,
    minHoldBudget,
    holdSlack,
    setupOk,
    holdOk,
    valid
  };
}

export function buildDSegments(pattern, tEdge, totalTime = 16) {
  const te = Math.max(0.25, Math.min(totalTime - 0.25, tEdge));
  if (pattern === 'step_fall') {
    return [
      { start: 0, end: te, value: 1 },
      { start: te, end: totalTime, value: 0 }
    ];
  }
  if (pattern === 'pulse') {
    const tEnd = Math.min(totalTime, te + 2.0);
    const segs = [{ start: 0, end: te, value: 0 }];
    if (tEnd > te) segs.push({ start: te, end: tEnd, value: 1 });
    if (tEnd < totalTime) segs.push({ start: tEnd, end: totalTime, value: 0 });
    return segs;
  }
  return [
    { start: 0, end: te, value: 0 },
    { start: te, end: totalTime, value: 1 }
  ];
}

export function sampleSegsAt(segs, t) {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (t >= s.start - 1e-9 && t < s.end - 1e-9) return s.value;
  }
  return segs.length ? segs[segs.length - 1].value : 0;
}

export function getDTransitions(segs) {
  const list = [];
  for (let i = 1; i < segs.length; i++) {
    if (segs[i].value !== segs[i - 1].value) {
      list.push({ t: segs[i].start, from: segs[i - 1].value, to: segs[i].value });
    }
  }
  return list;
}

export function mergeSegments(segs) {
  const out = [];
  segs.forEach((s) => {
    if (s.end <= s.start + 1e-9) return;
    const prev = out[out.length - 1];
    if (
      prev &&
      Math.abs(prev.end - s.start) < 1e-9 &&
      prev.value === s.value &&
      Boolean(prev.fault) === Boolean(s.fault) &&
      (prev.label || '') === (s.label || '')
    ) {
      prev.end = s.end;
    } else {
      out.push({ ...s });
    }
  });
  return out;
}

export function computeRegisterTrace(
  dSegs,
  {
    totalTime = 16,
    risingEdges = [4, 12],
    tSetup = 1.5,
    tHold = 1.0,
    tCd = 0.5,
    tPd = 1.5,
    initialValue = 0
  } = {}
) {
  const transitions = getDTransitions(dSegs);
  const violations = [];
  const segs = [];
  let curT = 0;
  let curVal = initialValue;

  risingEdges.forEach((tr, idx) => {
    const nextEdge = idx + 1 < risingEdges.length ? risingEdges[idx + 1] : totalTime;
    const winStart = tr - tSetup;
    const winEnd = tr + tHold;
    const bad = transitions.filter((ev) => ev.t > winStart + 1e-9 && ev.t < winEnd - 1e-9);

    if (bad.length > 0) {
      const kind = bad.some((ev) => ev.t < tr) ? 'Setup' : 'Hold';
      violations.push({ edge: tr, kind, events: bad });
      const tCdEnd = Math.min(totalTime, tr + tCd);
      const tFaultEnd = idx + 1 < risingEdges.length ? Math.min(totalTime, nextEdge + tCd) : totalTime;
      if (tCdEnd > curT) {
        segs.push({ start: curT, end: tCdEnd, value: curVal });
      }
      segs.push({ start: tCdEnd, end: tFaultEnd, value: 'X', fault: true, label: `${kind} Viol.` });
      curT = tFaultEnd;
      curVal = 'X';
      return;
    }

    const sampled = sampleSegsAt(dSegs, tr);
    if (curVal === 'X') {
      const tPdEnd = Math.min(totalTime, tr + tPd);
      if (tPdEnd > curT) {
        segs.push({ start: curT, end: tPdEnd, value: 'X', fault: false, label: 'tCD..tPD' });
      }
      curT = tPdEnd;
      curVal = sampled;
    } else if (sampled !== curVal) {
      const tCdEnd = Math.min(totalTime, tr + tCd);
      const tPdEnd = Math.min(totalTime, tr + tPd);
      if (tCdEnd > curT) segs.push({ start: curT, end: tCdEnd, value: curVal });
      if (tPdEnd > tCdEnd) segs.push({ start: tCdEnd, end: tPdEnd, value: 'X', fault: false, label: 'tPD' });
      curT = tPdEnd;
      curVal = sampled;
    }
  });

  if (curT < totalTime) {
    segs.push({ start: curT, end: totalTime, value: curVal });
  }

  return { qSegs: mergeSegments(segs), violations };
}

export function computeLatchTrace(
  dSegs,
  {
    totalTime = 16,
    openWindows = [
      { open: 4, close: 8 },
      { open: 12, close: 16 }
    ],
    tPd = 0.75,
    tSetup = 1.5,
    tHold = 0.75,
    initialValue = 0
  } = {}
) {
  const transitions = getDTransitions(dSegs);
  const violations = [];
  const segs = [];

  let curT = 0;
  let heldVal = initialValue;

  openWindows.forEach((win, idx) => {
    if (win.open > curT) {
      segs.push({ start: curT, end: win.open, value: heldVal });
      curT = win.open;
    }

    let qOpen = heldVal;
    const dAtOpen = sampleSegsAt(dSegs, win.open);
    const changesInOpen = [];

    if (dAtOpen !== qOpen || qOpen === 'X') {
      changesInOpen.push({ at: win.open, to: dAtOpen });
    }
    transitions.forEach((ev) => {
      if (ev.t > win.open + 1e-9 && ev.t < win.close - 1e-9) {
        changesInOpen.push({ at: ev.t, to: ev.to });
      }
    });

    changesInOpen.forEach((ch) => {
      const tStart = Math.max(curT, ch.at);
      const tSettle = Math.min(win.close, ch.at + tPd);
      if (tStart > curT) {
        segs.push({ start: curT, end: tStart, value: qOpen });
      }
      if (tSettle > tStart) {
        segs.push({ start: tStart, end: tSettle, value: 'X', fault: false });
      }
      curT = tSettle;
      qOpen = ch.to;
    });

    if (win.close > curT) {
      segs.push({ start: curT, end: win.close, value: qOpen });
      curT = win.close;
    }

    if (win.close < totalTime) {
      const bad = transitions.filter(
        (ev) => ev.t > win.close - tSetup + 1e-9 && ev.t < win.close + tHold - 1e-9
      );
      if (bad.length > 0) {
        const kind = bad.some((ev) => ev.t < win.close) ? 'Setup' : 'Hold';
        violations.push({ edge: win.close, kind, events: bad });
        heldVal = 'X';
        const nextOpen = idx + 1 < openWindows.length ? openWindows[idx + 1].open : totalTime;
        segs.push({ start: win.close, end: nextOpen, value: 'X', fault: true, label: `${kind} Viol.` });
        curT = nextOpen;
      } else {
        heldVal = sampleSegsAt(dSegs, win.close);
      }
    }
  });

  if (curT < totalTime) {
    segs.push({ start: curT, end: totalTime, value: heldVal });
  }

  return { qSegs: mergeSegments(segs), violations };
}

/* ==========================================================================
 * L06: Finite State Machines (FSMs)
 * ========================================================================== */

export function fsmBitsNeeded(numStates) {
  return numStates <= 1 ? 0 : Math.ceil(Math.log2(numStates));
}

function normalizeTransitions(transitions) {
  if (Array.isArray(transitions)) {
    return transitions.map((t) => ({
      from: t.from ?? t.state,
      input: t.input,
      to: t.to ?? t.nextState ?? t.next,
      output: t.output ?? null
    }));
  }
  if (transitions && typeof transitions === 'object') {
    const list = [];
    Object.entries(transitions).forEach(([from, entries]) => {
      if (Array.isArray(entries)) {
        entries.forEach((t) => {
          list.push({
            from,
            input: t.input,
            to: t.to ?? t.nextState ?? t.next,
            output: t.output ?? null
          });
        });
      } else if (entries && typeof entries === 'object') {
        Object.entries(entries).forEach(([input, target]) => {
          if (target && typeof target === 'object') {
            list.push({
              from,
              input,
              to: target.to ?? target.nextState ?? target.next,
              output: target.output ?? null
            });
          } else {
            list.push({ from, input, to: target, output: null });
          }
        });
      }
    });
    return list;
  }
  return [];
}

export function analyzeFsm(states, transitions, initialState) {
  const stateList = Array.isArray(states) ? [...states] : [];
  const stateSet = new Set(stateList);
  const edgeList = normalizeTransitions(transitions);
  const adj = new Map();
  stateList.forEach((s) => adj.set(s, []));
  edgeList.forEach((e) => {
    if (adj.has(e.from) && stateSet.has(e.to)) {
      adj.get(e.from).push(e.to);
    }
  });

  const visited = new Set();
  const reachable = [];
  if (stateSet.has(initialState)) {
    const queue = [initialState];
    visited.add(initialState);
    while (queue.length > 0) {
      const cur = queue.shift();
      reachable.push(cur);
      const nexts = adj.get(cur) || [];
      for (let i = 0; i < nexts.length; i++) {
        const nxt = nexts[i];
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
  }

  const unreachable = stateList.filter((s) => !visited.has(s));
  const totalStates = stateList.length;
  const minFlipFlops = fsmBitsNeeded(totalStates);

  return {
    reachable,
    unreachable,
    totalStates,
    minFlipFlops
  };
}

export function stepFsm(transitions, state, input) {
  const edgeList = normalizeTransitions(transitions);
  const match = edgeList.find(
    (e) => e.from === state && (e.input === input || String(e.input) === String(input))
  );
  if (!match) {
    return { nextState: null, output: null };
  }
  return {
    nextState: match.to,
    output: match.output ?? null
  };
}

/* ==========================================================================
 * L07: Pipelining Contours & Performance Metrics
 * ========================================================================== */

export function computePipelineMetrics({ stageDelays, tReg = 0 }) {
  const delays = Array.isArray(stageDelays) ? stageDelays : [];
  const kStages = delays.length;
  const maxStageDelay = kStages ? Math.max(...delays) : 0;
  const tClk = maxStageDelay + tReg;
  const throughput = tClk > 0 ? 1 / tClk : 0;
  const latency = kStages * tClk;

  return {
    kStages,
    maxStageDelay,
    tClk,
    throughput,
    latency
  };
}

function normalizeEdgeKey(e) {
  if (typeof e === 'string') return e;
  if (Array.isArray(e)) return `${e[0]}->${e[1]}`;
  if (e && typeof e === 'object') return `${e.from}->${e.to}`;
  return '';
}

function parseEdgePair(e) {
  if (typeof e === 'string') {
    const idx = e.indexOf('->');
    if (idx !== -1) return [e.slice(0, idx).trim(), e.slice(idx + 2).trim()];
  } else if (Array.isArray(e)) {
    return [e[0], e[1]];
  } else if (e && typeof e === 'object') {
    return [e.from, e.to];
  }
  return null;
}

export function validatePipelineContours({
  nodes = [],
  edges = [],
  regEdges = [],
  inputs = [],
  outputs = []
}) {
  const adj = new Map();
  (nodes || []).forEach((n) => {
    const id = typeof n === 'string' ? n : n.id;
    if (id !== undefined) adj.set(id, []);
  });

  (edges || []).forEach((e) => {
    const pair = parseEdgePair(e);
    if (!pair) return;
    const [u, v] = pair;
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u).push(v);
  });

  const regSet = new Set(Array.from(regEdges || [], normalizeEdgeKey));
  const inputList = Array.isArray(inputs) ? inputs : [];
  const outputList = Array.isArray(outputs) ? outputs : [];
  const outputSet = new Set(outputList);

  const pathCounts = [];
  const reachedOutputs = new Set();
  const activeInputs = new Set();
  let hasCycle = false;

  function dfs(u, startInput, path, regCount, visiting) {
    if (hasCycle) return;
    if (outputSet.has(u)) {
      reachedOutputs.add(u);
      activeInputs.add(startInput);
      pathCounts.push({ path: [...path], regs: regCount });
    }
    const nexts = adj.get(u) || [];
    for (let i = 0; i < nexts.length; i++) {
      const v = nexts[i];
      if (visiting.has(v)) {
        hasCycle = true;
        return;
      }
      const edgeKey = `${u}->${v}`;
      const nextRegs = regCount + (regSet.has(edgeKey) ? 1 : 0);
      visiting.add(v);
      path.push(v);
      dfs(v, startInput, path, nextRegs, visiting);
      path.pop();
      visiting.delete(v);
      if (hasCycle) return;
    }
  }

  for (let i = 0; i < inputList.length; i++) {
    const inp = inputList[i];
    if (!adj.has(inp)) continue;
    const visiting = new Set([inp]);
    dfs(inp, inp, [inp], 0, visiting);
    if (hasCycle) break;
  }

  if (hasCycle) {
    return {
      valid: false,
      kStages: 0,
      minRegs: 0,
      maxRegs: 0,
      pathCounts: [],
      invalidReason: 'Circuit graph contains a combinational cycle.'
    };
  }

  if (pathCounts.length === 0) {
    return {
      valid: false,
      kStages: 0,
      minRegs: 0,
      maxRegs: 0,
      pathCounts: [],
      invalidReason: 'No directed paths found from inputs to outputs.'
    };
  }

  const counts = pathCounts.map((p) => p.regs);
  const minRegs = Math.min(...counts);
  const maxRegs = Math.max(...counts);

  if (outputList.some((o) => !reachedOutputs.has(o))) {
    return {
      valid: false,
      kStages: 0,
      minRegs,
      maxRegs,
      pathCounts,
      invalidReason: 'Not all outputs are reachable from circuit inputs.'
    };
  }

  if (inputList.some((inp) => !activeInputs.has(inp))) {
    return {
      valid: false,
      kStages: 0,
      minRegs,
      maxRegs,
      pathCounts,
      invalidReason: 'Not all inputs connect to a circuit output.'
    };
  }

  if (minRegs !== maxRegs) {
    return {
      valid: false,
      kStages: 0,
      minRegs,
      maxRegs,
      pathCounts,
      invalidReason: `Paths cross unequal register counts (min ${minRegs}, max ${maxRegs}).`
    };
  }

  return {
    valid: true,
    kStages: minRegs,
    minRegs,
    maxRegs,
    pathCounts,
    invalidReason: null
  };
}

/* ==========================================================================
 * L08: Dynamic Power & Adder Architecture Tradeoffs
 * ========================================================================== */

export function computeDynamicPower({ alpha = 1, C, Vdd, f }) {
  return alpha * C * Vdd * Vdd * f;
}

export function computeAdderMetrics({
  width,
  type,
  blockSize = 4,
  tFa = 2,
  tMux = 1,
  tGate = 1
}) {
  if (type === 'ripple') {
    const tpd = width * tFa;
    const area = width;
    return {
      type,
      width,
      tpd,
      area,
      stagesOrBlocks: width
    };
  }

  if (type === 'carry-select') {
    const blocks = Math.ceil(width / blockSize);
    const tpd = blockSize * tFa + Math.max(0, blocks - 1) * tMux;
    const firstBlock = Math.min(blockSize, width);
    const upperBits = Math.max(0, width - firstBlock);
    const area =
      blocks <= 1
        ? width
        : width + upperBits + 0.5 * (upperBits + (blocks - 1));
    return {
      type,
      width,
      tpd,
      area,
      stagesOrBlocks: blocks
    };
  }

  if (type === 'carry-lookahead') {
    const levels = Math.max(1, Math.ceil(Math.log2(Math.max(2, width))));
    const tpd = 2 * levels * tGate;
    const area = width + Math.max(0, width - 1);
    return {
      type,
      width,
      tpd,
      area,
      stagesOrBlocks: levels
    };
  }

  throw new Error(`Unknown adder type "${type}"`);
}

export function computeUnpipelinedDelay(dag) {
  const nodeMap = new Map((dag.nodes || []).map((n) => [n.id, n]));
  const inEdges = new Map((dag.nodes || []).map((n) => [n.id, []]));
  (dag.edges || []).forEach((e) => {
    const pair = parseEdgePair(e);
    if (pair && inEdges.has(pair[1])) inEdges.get(pair[1]).push(pair[0]);
  });
  const memo = new Map();

  function maxTo(id) {
    if (memo.has(id)) return memo.get(id);
    const preds = inEdges.get(id) || [];
    const bestPred = preds.length ? Math.max(...preds.map((p) => maxTo(p))) : 0;
    const val = (nodeMap.get(id)?.delay || 0) + bestPred;
    memo.set(id, val);
    return val;
  }

  return Math.max(...(dag.outputs || []).map((o) => maxTo(o)));
}

export function computeStageBreakdown(dag, regEdges, kStages) {
  const regSet = regEdges instanceof Set ? regEdges : new Set(Array.from(regEdges || [], normalizeEdgeKey));
  const nodeMap = new Map((dag.nodes || []).map((n) => [n.id, n]));
  const inEdges = new Map((dag.nodes || []).map((n) => [n.id, []]));
  (dag.edges || []).forEach((e) => {
    const pair = parseEdgePair(e);
    if (pair && inEdges.has(pair[1])) {
      inEdges.get(pair[1]).push({ from: pair[0], to: pair[1], key: `${pair[0]}->${pair[1]}` });
    }
  });

  const regsBefore = new Map();
  function getRegsBefore(id) {
    if (regsBefore.has(id)) return regsBefore.get(id);
    const preds = inEdges.get(id) || [];
    if (preds.length === 0) {
      regsBefore.set(id, 0);
      return 0;
    }
    const val = getRegsBefore(preds[0].from) + (regSet.has(preds[0].key) ? 1 : 0);
    regsBefore.set(id, val);
    return val;
  }
  (dag.nodes || []).forEach((n) => getRegsBefore(n.id));

  const combNodes = (dag.nodes || []).filter((n) => n.kind === 'comb');
  const nodeStage = new Map();
  let maxNodeStage = 0;
  combNodes.forEach((n) => {
    const s = regsBefore.get(n.id) + 1;
    nodeStage.set(n.id, s);
    if (s > maxNodeStage) maxNodeStage = s;
  });

  const numStages = kStages === 0 ? 1 : Math.max(kStages, maxNodeStage);
  const stageNodes = Array.from({ length: numStages }, () => []);
  combNodes.forEach((n) => {
    stageNodes[nodeStage.get(n.id) - 1].push(n);
  });

  const arrDelay = new Map();
  function getStageArr(id, s) {
    if (arrDelay.has(id)) return arrDelay.get(id);
    const preds = (inEdges.get(id) || []).filter((e) => {
      if (regSet.has(e.key)) return false;
      const pNode = nodeMap.get(e.from);
      return pNode && pNode.kind === 'comb' && nodeStage.get(e.from) === s;
    });
    const prev = preds.length ? Math.max(...preds.map((e) => getStageArr(e.from, s))) : 0;
    const total = (nodeMap.get(id)?.delay || 0) + prev;
    arrDelay.set(id, total);
    return total;
  }

  const stageDelays = stageNodes.map((nodesInStage, idx) => {
    if (nodesInStage.length === 0) return 0;
    const s = idx + 1;
    return Math.max(...nodesInStage.map((n) => getStageArr(n.id, s)));
  });

  const outputSet = new Set(dag.outputs || []);
  const unregisteredOutputs = (dag.edges || [])
    .map((e) => parseEdgePair(e))
    .filter((pair) => pair && outputSet.has(pair[1]) && !regSet.has(`${pair[0]}->${pair[1]}`))
    .map((pair) => `${pair[0]}->${pair[1]}`);

  return {
    nodeStage,
    regsBefore,
    stageNodes,
    stageDelays,
    unregisteredOutputs
  };
}

export function simulateHandshakeTrace({ mode = 'sync', delayB = 2, delayC = 3 } = {}) {
  const effMode = String(mode || 'sync').trim().toLowerCase();
  const dB = Math.max(1, Math.trunc(Number(delayB) || 2));
  const dC = Math.max(1, Math.trunc(Number(delayC) || 3));

  if (effMode === 'sync') {
    const tReadyA = 1;
    const tReadyB = 1 + 2 * Math.max(0, dB - 1);
    const tTransfer = 1 + 2 * dB;
    const totalTime = Math.max(8, tTransfer + 3);

    const clkSegments = [];
    for (let t = 0; t < totalTime; t += 1) {
      clkSegments.push({ start: t, end: t + 1, value: t % 2 === 1 ? 1 : 0 });
    }

    const hereSegs = mergeSegments([
      { start: 0, end: tReadyA, value: 0 },
      { start: tReadyA, end: tTransfer, value: 1 },
      { start: tTransfer, end: totalTime, value: 0 }
    ]);
    const gotSegs = mergeSegments([
      { start: 0, end: tReadyB, value: 0 },
      { start: tReadyB, end: tTransfer, value: 1 },
      { start: tTransfer, end: totalTime, value: 0 }
    ]);

    const phases = [
      {
        phase: 1,
        time: tReadyA,
        signal: 'HERE-IS-X',
        value: 1,
        description: `Upstream A asserts HERE-IS-X at t=${tReadyA} (will have data ready for next rising CLK).`
      },
      {
        phase: 2,
        time: tReadyB,
        signal: 'GOT-X',
        value: 1,
        description: `Downstream B finishes prior work after ${dB} cycle(s) and asserts GOT-X at t=${tReadyB}.`
      },
      {
        phase: 3,
        time: tTransfer,
        signal: 'TRANSFER',
        value: 1,
        description: `Rising CLK edge at t=${tTransfer} sees both HERE-IS-X=1 and GOT-X=1: data transfers and both signals drop.`
      }
    ];

    return {
      mode: effMode,
      delayB: dB,
      delayC: dC,
      totalTime,
      transferTime: tTransfer,
      cycleTime: tTransfer - tReadyA,
      signals: [
        { name: 'CLK', segments: clkSegments },
        { name: 'HERE-IS-X', segments: hereSegs },
        { name: 'GOT-X', segments: gotSegs }
      ],
      phases
    };
  }

  if (effMode === 'async-4phase') {
    const t1 = 1;
    const t2 = t1 + dB;
    const t3 = t2 + 1;
    const t4 = t3 + 1;
    const totalTime = Math.max(8, t4 + 2);

    const hereSegs = mergeSegments([
      { start: 0, end: t1, value: 0 },
      { start: t1, end: t3, value: 1 },
      { start: t3, end: totalTime, value: 0 }
    ]);
    const gotSegs = mergeSegments([
      { start: 0, end: t2, value: 0 },
      { start: t2, end: t4, value: 1 },
      { start: t4, end: totalTime, value: 0 }
    ]);

    const phases = [
      {
        phase: 1,
        time: t1,
        signal: 'HERE-IS-X',
        value: 1,
        description: `Phase 1 (t=${t1}): GOT-X is 0, so upstream asserts HERE-IS-X↑ with new data.`
      },
      {
        phase: 2,
        time: t2,
        signal: 'GOT-X',
        value: 1,
        description: `Phase 2 (t=${t2}): Downstream consumes data after delay ${dB} and asserts GOT-X↑.`
      },
      {
        phase: 3,
        time: t3,
        signal: 'HERE-IS-X',
        value: 0,
        description: `Phase 3 (t=${t3}): Upstream sees GOT-X=1 and deasserts HERE-IS-X↓.`
      },
      {
        phase: 4,
        time: t4,
        signal: 'GOT-X',
        value: 0,
        description: `Phase 4 (t=${t4}): Downstream sees HERE-IS-X=0 and deasserts GOT-X↓ (idle, ready for next transfer).`
      }
    ];

    return {
      mode: effMode,
      delayB: dB,
      delayC: dC,
      totalTime,
      transferTime: t2,
      cycleTime: t4 - t1,
      signals: [
        { name: 'HERE-IS-X', segments: hereSegs },
        { name: 'GOT-X', segments: gotSegs }
      ],
      phases
    };
  }

  if (effMode === 'fork-join') {
    const t1 = 1;
    const tBHi = t1 + dB;
    const tCHi = t1 + dC;
    const tJoinHi = Math.max(tBHi, tCHi) + 1;
    const tALo = tJoinHi + 1;
    const tBLo = tALo + (dB > dC ? 2 : 1);
    const tCLo = tALo + (dC > dB ? 2 : 1);
    const tJoinLo = Math.max(tBLo, tCLo) + 1;
    const totalTime = Math.max(10, tJoinLo + 2);

    const hereSegs = mergeSegments([
      { start: 0, end: t1, value: 0 },
      { start: t1, end: tALo, value: 1 },
      { start: tALo, end: totalTime, value: 0 }
    ]);
    const bGotSegs = mergeSegments([
      { start: 0, end: tBHi, value: 0 },
      { start: tBHi, end: tBLo, value: 1 },
      { start: tBLo, end: totalTime, value: 0 }
    ]);
    const cGotSegs = mergeSegments([
      { start: 0, end: tCHi, value: 0 },
      { start: tCHi, end: tCLo, value: 1 },
      { start: tCLo, end: totalTime, value: 0 }
    ]);
    const joinGotSegs = mergeSegments([
      { start: 0, end: tJoinHi, value: 0 },
      { start: tJoinHi, end: tJoinLo, value: 1 },
      { start: tJoinLo, end: totalTime, value: 0 }
    ]);

    const phases = [
      {
        phase: 1,
        time: t1,
        signal: 'HERE-IS-X',
        value: 1,
        description: `Phase 1 (t=${t1}): A asserts HERE-IS-X↑ to both B and C.`
      },
      {
        phase: 2,
        time: Math.min(tBHi, tCHi),
        signal: dB <= dC ? 'B_GOT-X' : 'C_GOT-X',
        value: 1,
        description: `Faster branch (${dB <= dC ? 'B' : 'C'}) asserts GOT-X↑ at t=${Math.min(tBHi, tCHi)}; join waits for slower branch (${dB <= dC ? 'C' : 'B'} at t=${Math.max(tBHi, tCHi)}).`
      },
      {
        phase: 3,
        time: tJoinHi,
        signal: 'JOIN_GOT-X',
        value: 1,
        description: `Phase 2 Join (t=${tJoinHi}): Both B_GOT-X and C_GOT-X are 1, so yellow join asserts JOIN_GOT-X↑ to A.`
      },
      {
        phase: 4,
        time: tALo,
        signal: 'HERE-IS-X',
        value: 0,
        description: `Phase 3 (t=${tALo}): A sees JOIN_GOT-X=1 and deasserts HERE-IS-X↓.`
      },
      {
        phase: 5,
        time: tJoinLo,
        signal: 'JOIN_GOT-X',
        value: 0,
        description: `Phase 4 Join (t=${tJoinLo}): Both B_GOT-X and C_GOT-X are 0, so yellow join deasserts JOIN_GOT-X↓.`
      }
    ];

    return {
      mode: effMode,
      delayB: dB,
      delayC: dC,
      totalTime,
      transferTime: tJoinHi,
      cycleTime: tJoinLo - t1,
      signals: [
        { name: 'HERE-IS-X', segments: hereSegs },
        { name: 'B_GOT-X', segments: bGotSegs },
        { name: 'C_GOT-X', segments: cGotSegs },
        { name: 'JOIN_GOT-X', segments: joinGotSegs }
      ],
      phases
    };
  }

  throw new Error(`Unsupported handshake mode "${mode}"`);
}

function signedFromBits(valBig, bits) {
  const w = BigInt(bits);
  const signBit = 1n << (w - 1n);
  const mod = 1n << w;
  const masked = valBig & (mod - 1n);
  return masked & signBit ? Number(masked - mod) : Number(masked);
}

export function computeMultPartialProducts({ a, b, width = 4, signed = false } = {}) {
  const w = Math.trunc(Number(width));
  if (!Number.isInteger(w) || w < 2 || w > 16) {
    throw new Error(`Multiplier width must be an integer in [2, 16], got ${width}`);
  }

  const isSigned = Boolean(signed);
  const maskBig = (1n << BigInt(w)) - 1n;
  const aBig = BigInt(Math.trunc(Number(a) || 0)) & maskBig;
  const bBig = BigInt(Math.trunc(Number(b) || 0)) & maskBig;

  const aVal = isSigned ? signedFromBits(aBig, w) : Number(aBig);
  const bVal = isSigned ? signedFromBits(bBig, w) : Number(bBig);

  const rows = [];
  let rawSum = 0n;
  let numNandGates = 0;

  for (let j = 0; j < w; j++) {
    const bj = Number((bBig >> BigInt(j)) & 1n);
    const bits = [];
    let rowVal = 0n;
    for (let i = 0; i < w; i++) {
      const ai = Number((aBig >> BigInt(i)) & 1n);
      const rawBit = ai & bj;
      const complemented = isSigned ? (j < w - 1 ? i === w - 1 : i < w - 1) : false;
      const bit = complemented ? rawBit ^ 1 : rawBit;
      if (complemented) numNandGates++;
      bits.push({ i, j, col: i + j, rawBit, bit, complemented });
      if (bit) {
        rowVal += 1n << BigInt(i + j);
      }
    }
    rawSum += rowVal;
    rows.push({
      row: j,
      bBit: bj,
      shift: j,
      bits,
      rowValue: Number(rowVal)
    });
  }

  const constants = isSigned
    ? [
        { col: w, bit: 1 },
        { col: 2 * w - 1, bit: 1 }
      ]
    : [];
  for (const c of constants) {
    rawSum += 1n << BigInt(c.col);
  }

  const prodWidth = 2 * w;
  const prodMask = (1n << BigInt(prodWidth)) - 1n;
  const productBitsBig = rawSum & prodMask;
  const product = isSigned ? signedFromBits(productBitsBig, prodWidth) : Number(productBitsBig);
  const expectedProduct = aVal * bVal;

  return {
    width: w,
    signed: isSigned,
    aVal,
    bVal,
    aBinary: aBig.toString(2).padStart(w, '0'),
    bBinary: bBig.toString(2).padStart(w, '0'),
    rows,
    constants,
    rawSum: Number(rawSum),
    productWidth: prodWidth,
    productBits: Number(productBitsBig),
    productBinary: productBitsBig.toString(2).padStart(prodWidth, '0'),
    product,
    expectedProduct,
    matches: product === expectedProduct,
    numPartialProducts: w,
    numAndGates: w * w - numNandGates,
    numNandGates
  };
}

export function computeMultiplierMetrics({ width, arch } = {}) {
  const n = Math.trunc(Number(width));
  if (!Number.isInteger(n) || n < 2) {
    throw new Error(`Multiplier width must be an integer >= 2, got ${width}`);
  }
  const effArch = String(arch || '').trim().toLowerCase();

  if (effArch === 'comb-array') {
    const clockPeriod = 2 * n;
    const latency = 2 * n;
    const throughput = 1 / latency;
    const area = n * n;
    return {
      width: n,
      arch: effArch,
      clockPeriod,
      latency,
      throughput,
      area,
      stagesOrSteps: 1,
      latencyOrder: 'Theta(N)',
      throughputOrder: 'Theta(1/N)',
      areaOrder: 'Theta(N^2)'
    };
  }

  if (effArch === 'pipelined-csa') {
    const stages = 2 * n;
    const clockPeriod = 2;
    const latency = stages * clockPeriod;
    const throughput = 1 / clockPeriod;
    const area = Math.round(1.5 * n * n);
    return {
      width: n,
      arch: effArch,
      clockPeriod,
      latency,
      throughput,
      area,
      stagesOrSteps: stages,
      latencyOrder: 'Theta(N)',
      throughputOrder: 'Theta(1)',
      areaOrder: 'Theta(N^2)'
    };
  }

  if (effArch === 'seq-csa') {
    const steps = 2 * n;
    const clockPeriod = 1;
    const latency = steps * clockPeriod;
    const throughput = 1 / latency;
    const area = n;
    return {
      width: n,
      arch: effArch,
      clockPeriod,
      latency,
      throughput,
      area,
      stagesOrSteps: steps,
      latencyOrder: 'Theta(N)',
      throughputOrder: 'Theta(1/N)',
      areaOrder: 'Theta(N)'
    };
  }

  throw new Error(`Unknown multiplier architecture "${arch}"`);
}
