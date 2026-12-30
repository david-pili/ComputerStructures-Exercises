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
