/* Pure L19 Synchronization/Deadlock, L20 Interconnection Topologies, and L21 Amdahl/MESI helpers */

const VALID_SEMAPHORE_MODES = new Set([
  'bounded-buffer',
  'atomic-mutex',
  'race-no-lock',
  'lost-wakeup',
  'deadlock',
  'custom'
]);

const VALID_TOPOLOGIES = new Set([
  'bus',
  'ring',
  'mesh2d',
  'hypercube',
  'tree',
  'crossbar',
  'complete'
]);

function isPowerOfTwo(n) {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

function defaultSemaphoreValue(semName, bufferCap) {
  if (semName === 'spaces') return bufferCap;
  if (semName === 'chars') return 0;
  return 1;
}

function buildDefaultOps(mode, bufferCap) {
  if (mode === 'bounded-buffer') {
    const ops = [
      { thread: 'Consumer', action: 'WAIT', sem: 'chars' },
      { thread: 'Producer', action: 'WAIT', sem: 'spaces' },
      { thread: 'Producer', action: 'WAIT', sem: 'mutex' },
      { thread: 'Producer', action: 'PUT' },
      { thread: 'Producer', action: 'SIGNAL', sem: 'mutex' },
      { thread: 'Producer', action: 'SIGNAL', sem: 'chars' },
      { thread: 'Consumer', action: 'WAIT', sem: 'mutex' },
      { thread: 'Consumer', action: 'GET' },
      { thread: 'Consumer', action: 'SIGNAL', sem: 'mutex' },
      { thread: 'Consumer', action: 'SIGNAL', sem: 'spaces' }
    ];
    const batch = Math.min(bufferCap, 2);
    for (let i = 0; i < batch; i++) {
      ops.push(
        { thread: 'Producer', action: 'WAIT', sem: 'spaces' },
        { thread: 'Producer', action: 'WAIT', sem: 'mutex' },
        { thread: 'Producer', action: 'PUT' },
        { thread: 'Producer', action: 'SIGNAL', sem: 'mutex' },
        { thread: 'Producer', action: 'SIGNAL', sem: 'chars' }
      );
    }
    for (let i = 0; i < batch; i++) {
      ops.push(
        { thread: 'Consumer', action: 'WAIT', sem: 'chars' },
        { thread: 'Consumer', action: 'WAIT', sem: 'mutex' },
        { thread: 'Consumer', action: 'GET' },
        { thread: 'Consumer', action: 'SIGNAL', sem: 'mutex' },
        { thread: 'Consumer', action: 'SIGNAL', sem: 'spaces' }
      );
    }
    return ops;
  }

  if (mode === 'atomic-mutex') {
    return [
      { thread: 'T0', action: 'WAIT', sem: 'lock' },
      { thread: 'T0', action: 'LD_BAL' },
      { thread: 'T1', action: 'WAIT', sem: 'lock' },
      { thread: 'T0', action: 'SUB_ST_BAL', amount: 50 },
      { thread: 'T0', action: 'SIGNAL', sem: 'lock' },
      { thread: 'T1', action: 'LD_BAL' },
      { thread: 'T1', action: 'SUB_ST_BAL', amount: 50 },
      { thread: 'T1', action: 'SIGNAL', sem: 'lock' }
    ];
  }

  if (mode === 'race-no-lock') {
    return [
      { thread: 'T0', action: 'LD_BAL' },
      { thread: 'T1', action: 'LD_BAL' },
      { thread: 'T0', action: 'SUB_ST_BAL', amount: 50 },
      { thread: 'T1', action: 'SUB_ST_BAL', amount: 50 }
    ];
  }

  if (mode === 'lost-wakeup') {
    return [
      { thread: 'P0', action: 'WAIT_CHECK', sem: 'spaces' },
      { thread: 'P1', action: 'WAIT_CHECK', sem: 'spaces' },
      { thread: 'P0', action: 'WAIT_DEC', sem: 'spaces' },
      { thread: 'P0', action: 'PUT' },
      { thread: 'P1', action: 'WAIT_DEC', sem: 'spaces' },
      { thread: 'P1', action: 'PUT' }
    ];
  }

  if (mode === 'deadlock') {
    return [
      { thread: 'T0', action: 'WAIT', sem: 'lockA' },
      { thread: 'T1', action: 'WAIT', sem: 'lockB' },
      { thread: 'T0', action: 'WAIT', sem: 'lockB' },
      { thread: 'T1', action: 'WAIT', sem: 'lockA' }
    ];
  }

  return [];
}

function findDeadlockCycle(blockedOn, heldSemaphores) {
  const blockedThreads = Array.from(blockedOn.keys());
  if (blockedThreads.length < 2) return null;

  // Build waits-for adjacency: blocked thread -> set of threads holding the awaited semaphore
  const adj = new Map();
  for (const t of blockedThreads) {
    const sem = blockedOn.get(t);
    const holders = [];
    for (const [candidate, held] of heldSemaphores.entries()) {
      if (candidate !== t && held.includes(sem)) {
        holders.push(candidate);
      }
    }
    adj.set(t, holders);
  }

  const state = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = done
  const stack = [];

  function dfs(node) {
    state.set(node, 1);
    stack.push(node);
    const neighbors = adj.get(node) || [];
    for (const nxt of neighbors) {
      if (!blockedOn.has(nxt)) continue;
      const st = state.get(nxt) || 0;
      if (st === 1) {
        const startIdx = stack.indexOf(nxt);
        return stack.slice(startIdx);
      }
      if (st === 0) {
        const found = dfs(nxt);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  }

  for (const t of blockedThreads) {
    if ((state.get(t) || 0) === 0) {
      const cycle = dfs(t);
      if (cycle) return cycle;
    }
  }
  return null;
}

/* ============================================================================
 * L19 Synchronization, Semaphores & Deadlock Helpers
 * ============================================================================ */

/**
 * Simulate semaphore synchronization, producer/consumer bounded buffers,
 * bank-balance race conditions, non-atomic lost wakeups, and circular-wait deadlocks.
 */
export function simulateSemaphoreTrace({
  mode = 'bounded-buffer',
  bufferCap = 2,
  ops,
  initialBalance = 100,
  semaphores: initialSemaphores
} = {}) {
  const effMode = String(mode || 'bounded-buffer').trim().toLowerCase();
  if (!VALID_SEMAPHORE_MODES.has(effMode)) {
    throw new Error(`Unsupported semaphore mode "${mode}"`);
  }

  const cap = Number(bufferCap);
  if (!Number.isInteger(cap) || cap < 1) {
    throw new Error(`bufferCap must be an integer >= 1, got ${bufferCap}`);
  }

  const initBal = Number(initialBalance);
  if (!Number.isFinite(initBal)) {
    throw new Error(`initialBalance must be finite, got ${initialBalance}`);
  }

  const hasCustomOps = Array.isArray(ops);
  const opList = hasCustomOps ? ops : buildDefaultOps(effMode, cap);

  const semaphores = {};
  let bufferCount = 0;

  if (!hasCustomOps) {
    if (effMode === 'bounded-buffer') {
      semaphores.spaces = cap;
      semaphores.chars = 0;
      semaphores.mutex = 1;
    } else if (effMode === 'atomic-mutex') {
      semaphores.lock = 1;
    } else if (effMode === 'lost-wakeup') {
      bufferCount = cap >= 2 ? 1 : 0;
      semaphores.spaces = 1;
      semaphores.chars = bufferCount;
      semaphores.mutex = 1;
    } else if (effMode === 'deadlock') {
      semaphores.lockA = 1;
      semaphores.lockB = 1;
    }
  }

  if (initialSemaphores && typeof initialSemaphores === 'object') {
    for (const [k, v] of Object.entries(initialSemaphores)) {
      const val = Number(v);
      if (Number.isFinite(val)) {
        semaphores[String(k)] = Math.trunc(val);
      }
    }
  }

  const threadOrder = [];
  const threadSet = new Set();
  function ensureThread(name) {
    const t = String(name || 'T0');
    if (!threadSet.has(t)) {
      threadSet.add(t);
      threadOrder.push(t);
    }
    return t;
  }

  if (!hasCustomOps) {
    if (effMode === 'bounded-buffer') {
      ensureThread('Producer');
      ensureThread('Consumer');
    } else if (effMode === 'atomic-mutex' || effMode === 'race-no-lock' || effMode === 'deadlock') {
      ensureThread('T0');
      ensureThread('T1');
    } else if (effMode === 'lost-wakeup') {
      ensureThread('P0');
      ensureThread('P1');
    }
  }

  for (const rawOp of opList) {
    if (rawOp && rawOp.thread !== undefined && rawOp.thread !== null) {
      ensureThread(rawOp.thread);
    }
    if (rawOp && rawOp.sem !== undefined && rawOp.sem !== null) {
      const s = String(rawOp.sem);
      if (!(s in semaphores)) {
        semaphores[s] = defaultSemaphoreValue(s, cap);
      }
    }
  }

  const rowsByThread = new Map();
  const rows = threadOrder.map((t) => {
    const row = { label: t, sublabel: '', cells: [] };
    rowsByThread.set(t, row);
    return row;
  });

  const waitQueues = new Map();
  const blockedOn = new Map();
  const heldSemaphores = new Map();
  const threadRegs = new Map();

  for (const t of threadOrder) {
    heldSemaphores.set(t, []);
    threadRegs.set(t, { loadedBalance: null, loadedVersion: null });
  }
  for (const s of Object.keys(semaphores)) {
    waitQueues.set(s, []);
  }

  let balance = initBal;
  let balanceVersion = 0;
  let deadlocked = false;
  let deadlockCycleThreads = null;
  let lostUpdate = false;
  let negativeSemaphore = false;
  const faults = [];
  const steps = [];
  let cycle = 0;

  for (let i = 0; i < opList.length; i++) {
    const rawOp = opList[i];
    if (!rawOp || typeof rawOp !== 'object') {
      throw new Error(`Invalid op at index ${i}`);
    }
    cycle += 1;
    const thread = ensureThread(rawOp.thread);
    const action = String(rawOp.action || '').trim().toUpperCase();
    const sem = rawOp.sem !== undefined && rawOp.sem !== null ? String(rawOp.sem) : null;

    if (sem !== null && !(sem in semaphores)) {
      semaphores[sem] = defaultSemaphoreValue(sem, cap);
      waitQueues.set(sem, []);
    }

    let cellKind = 'active';
    let cellText = action;
    let cellTitle = `${thread}: ${action}`;
    let stepFault = null;
    let blocked = false;

    if (blockedOn.has(thread)) {
      const waitSem = blockedOn.get(thread);
      blocked = true;
      cellKind = 'wait';
      cellText = `WAIT ${waitSem}`;
      cellTitle = `${thread} still blocked on ${waitSem}`;
    } else if (action === 'WAIT') {
      if (!sem) throw new Error(`WAIT op at index ${i} requires sem`);
      if (semaphores[sem] > 0) {
        semaphores[sem] -= 1;
        heldSemaphores.get(thread).push(sem);
        cellKind = 'active';
        cellText = `W(${sem})`;
        cellTitle = `${thread} wait(${sem}) -> ${sem}=${semaphores[sem]}`;
      } else if (semaphores[sem] < 0) {
        semaphores[sem] -= 1;
        negativeSemaphore = true;
        cellKind = 'err';
        cellText = `ERR ${sem}`;
        stepFault = {
          cycle,
          type: 'NEGATIVE_SEMAPHORE',
          thread,
          sem,
          detail: `${thread} wait(${sem}) drove ${sem} to ${semaphores[sem]}`
        };
        cellTitle = stepFault.detail;
        faults.push(stepFault);
      } else {
        blocked = true;
        waitQueues.get(sem).push(thread);
        blockedOn.set(thread, sem);
        cellKind = 'wait';
        cellText = `WAIT ${sem}`;
        cellTitle = `${thread} blocked on ${sem} (${sem}=0)`;
      }
    } else if (action === 'WAIT_CHECK') {
      if (!sem) throw new Error(`WAIT_CHECK op at index ${i} requires sem`);
      if (semaphores[sem] > 0) {
        cellKind = 'active';
        cellText = `CHK(${sem})`;
        cellTitle = `${thread} observed ${sem}=${semaphores[sem]} > 0`;
      } else {
        blocked = true;
        waitQueues.get(sem).push(thread);
        blockedOn.set(thread, sem);
        cellKind = 'wait';
        cellText = `WAIT ${sem}`;
        cellTitle = `${thread} blocked checking ${sem} (${sem}=${semaphores[sem]})`;
      }
    } else if (action === 'WAIT_DEC') {
      if (!sem) throw new Error(`WAIT_DEC op at index ${i} requires sem`);
      semaphores[sem] -= 1;
      heldSemaphores.get(thread).push(sem);
      if (semaphores[sem] < 0) {
        negativeSemaphore = true;
        cellKind = 'err';
        cellText = `ERR ${sem}=${semaphores[sem]}`;
        stepFault = {
          cycle,
          type: 'NEGATIVE_SEMAPHORE',
          thread,
          sem,
          detail: `${thread} non-atomic decrement drove ${sem} negative (${semaphores[sem]})`
        };
        cellTitle = stepFault.detail;
        faults.push(stepFault);
      } else {
        cellKind = 'active';
        cellText = `DEC(${sem})`;
        cellTitle = `${thread} decremented ${sem} -> ${sem}=${semaphores[sem]}`;
      }
    } else if (action === 'SIGNAL') {
      if (!sem) throw new Error(`SIGNAL op at index ${i} requires sem`);
      const held = heldSemaphores.get(thread);
      const heldIdx = held.indexOf(sem);
      if (heldIdx !== -1) held.splice(heldIdx, 1);

      const q = waitQueues.get(sem);
      if (q && q.length > 0) {
        const woken = q.shift();
        blockedOn.delete(woken);
        heldSemaphores.get(woken).push(sem);
        cellKind = 'active';
        cellText = `S(${sem})`;
        cellTitle = `${thread} signal(${sem}) woke ${woken}`;
      } else {
        semaphores[sem] += 1;
        cellKind = 'active';
        cellText = `S(${sem})`;
        cellTitle = `${thread} signal(${sem}) -> ${sem}=${semaphores[sem]}`;
      }
    } else if (action === 'PUT') {
      bufferCount += 1;
      if (bufferCount > cap) {
        cellKind = 'err';
        cellText = 'ERR PUT';
        stepFault = {
          cycle,
          type: 'BUFFER_OVERFLOW',
          thread,
          sem: null,
          detail: `${thread} PUT overflowed buffer (${bufferCount} > ${cap})`
        };
        cellTitle = stepFault.detail;
        faults.push(stepFault);
      } else {
        cellKind = 'active';
        cellText = 'PUT';
        cellTitle = `${thread} PUT (buffer=${bufferCount}/${cap})`;
      }
    } else if (action === 'GET') {
      bufferCount -= 1;
      if (bufferCount < 0) {
        cellKind = 'err';
        cellText = 'ERR GET';
        stepFault = {
          cycle,
          type: 'BUFFER_UNDERFLOW',
          thread,
          sem: null,
          detail: `${thread} GET underflowed empty buffer (${bufferCount})`
        };
        cellTitle = stepFault.detail;
        faults.push(stepFault);
      } else {
        cellKind = 'active';
        cellText = 'GET';
        cellTitle = `${thread} GET (buffer=${bufferCount}/${cap})`;
      }
    } else if (action === 'LD_BAL') {
      const regs = threadRegs.get(thread);
      regs.loadedBalance = balance;
      regs.loadedVersion = balanceVersion;
      cellKind = 'active';
      cellText = `LD(${balance})`;
      cellTitle = `${thread} loaded balance=${balance}`;
    } else if (action === 'SUB_ST_BAL') {
      const amount =
        rawOp.amount !== undefined && rawOp.amount !== null ? Number(rawOp.amount) : 50;
      if (!Number.isFinite(amount)) {
        throw new Error(`Invalid amount at op index ${i}: ${rawOp.amount}`);
      }
      const regs = threadRegs.get(thread);
      const base = regs.loadedBalance !== null ? regs.loadedBalance : balance;
      const stale = regs.loadedBalance !== null && regs.loadedVersion !== balanceVersion;
      balance = base - amount;
      balanceVersion += 1;
      regs.loadedBalance = null;
      regs.loadedVersion = null;

      if (stale) {
        lostUpdate = true;
        cellKind = 'err';
        cellText = `ST(${balance})!`;
        stepFault = {
          cycle,
          type: 'LOST_UPDATE',
          thread,
          sem: null,
          detail: `${thread} stored stale balance ${balance} (concurrent modification overwrote prior update)`
        };
        cellTitle = stepFault.detail;
        faults.push(stepFault);
      } else {
        cellKind = 'active';
        cellText = `ST(${balance})`;
        cellTitle = `${thread} stored balance=${balance}`;
      }
    } else {
      throw new Error(`Unsupported semaphore op action "${rawOp.action}"`);
    }

    rowsByThread.get(thread).cells.push({
      cycle,
      text: cellText,
      kind: cellKind,
      title: cellTitle
    });

    for (const other of threadOrder) {
      if (other !== thread && blockedOn.has(other)) {
        const waitSem = blockedOn.get(other);
        rowsByThread.get(other).cells.push({
          cycle,
          text: 'WAIT',
          kind: 'wait',
          title: `${other} waiting on ${waitSem}`
        });
      }
    }

    if (!deadlocked) {
      const foundCycle = findDeadlockCycle(blockedOn, heldSemaphores);
      if (foundCycle) {
        deadlocked = true;
        deadlockCycleThreads = foundCycle;
        const dlFault = {
          cycle,
          type: 'DEADLOCK',
          thread,
          sem,
          detail: `Circular wait deadlock among ${foundCycle.join(' <-> ')}`
        };
        faults.push(dlFault);
        if (!stepFault) stepFault = dlFault;
      }
    }

    steps.push({
      cycle,
      thread,
      action,
      sem,
      kind: cellKind,
      blocked,
      fault: stepFault,
      semaphores: { ...semaphores },
      bufferCount,
      balance
    });
  }

  if (deadlocked && deadlockCycleThreads) {
    cycle += 1;
    const dlSet = new Set(deadlockCycleThreads);
    const dlMsg = `Deadlock: ${deadlockCycleThreads.join(' <-> ')}`;
    for (const t of threadOrder) {
      if (dlSet.has(t)) {
        rowsByThread.get(t).cells.push({
          cycle,
          text: 'DEADLK',
          kind: 'err',
          title: dlMsg
        });
      } else if (blockedOn.has(t)) {
        rowsByThread.get(t).cells.push({
          cycle,
          text: 'WAIT',
          kind: 'wait',
          title: `${t} waiting on ${blockedOn.get(t)}`
        });
      }
    }
  }

  return {
    mode: effMode,
    bufferCap: cap,
    initialBalance: initBal,
    finalBalance: balance,
    semaphores: { ...semaphores },
    bufferCount,
    deadlocked,
    lostUpdate,
    negativeSemaphore,
    faults,
    steps,
    rows,
    numCycles: cycle
  };
}

/* ============================================================================
 * L20 System-Level Communication & Topology Helpers
 * ============================================================================ */

/**
 * Compute link/switch costs, bisection bandwidth, worst-case hop count,
 * and message latency metrics for canonical interconnection topologies.
 */
export function computeTopologyMetrics({
  topology = 'mesh2d',
  nodes = 16,
  linkBandwidth = 1,
  linkPropDelay = 1,
  msgSize = 64,
  bidirectional = true
} = {}) {
  const topo = String(topology || 'mesh2d').trim().toLowerCase();
  if (!VALID_TOPOLOGIES.has(topo)) {
    throw new Error(`Unsupported topology "${topology}"`);
  }

  const N = Number(nodes);
  if (!Number.isInteger(N) || N < 2) {
    throw new Error(`nodes must be an integer >= 2, got ${nodes}`);
  }

  const bw = Number(linkBandwidth);
  if (!Number.isFinite(bw) || bw <= 0) {
    throw new Error(`linkBandwidth must be > 0, got ${linkBandwidth}`);
  }

  const prop = Number(linkPropDelay);
  if (!Number.isFinite(prop) || prop < 0) {
    throw new Error(`linkPropDelay must be >= 0, got ${linkPropDelay}`);
  }

  const size = Number(msgSize);
  if (!Number.isFinite(size) || size < 0) {
    throw new Error(`msgSize must be >= 0, got ${msgSize}`);
  }

  const bidir = Boolean(bidirectional);

  let links;
  let switches;
  let worstHops;
  let bisectionLinks;
  let maxConcurrentMsgs;
  let costOrder;
  let latencyOrder;

  if (topo === 'bus') {
    links = 1;
    switches = N;
    worstHops = 1;
    bisectionLinks = 1;
    maxConcurrentMsgs = 1;
    costOrder = 'O(N)';
    latencyOrder = 'O(1)';
  } else if (topo === 'ring') {
    links = N;
    switches = links;
    worstHops = bidir ? Math.floor(N / 2) : N - 1;
    bisectionLinks = bidir ? 2 : 1;
    maxConcurrentMsgs = N;
    costOrder = 'O(N)';
    latencyOrder = 'O(N)';
  } else if (topo === 'mesh2d') {
    const r = Math.floor(Math.sqrt(N));
    const c = Math.ceil(N / r);
    const fullRows = Math.floor(N / c);
    const remCols = N % c;
    let horizLinks = fullRows * (c - 1);
    if (remCols > 1) horizLinks += remCols - 1;
    const vertLinks = N - c;
    links = horizLinks + vertLinks;
    switches = links;
    worstHops = (r - 1) + (c - 1);
    bisectionLinks = Math.min(r, c);
    maxConcurrentMsgs = N;
    costOrder = 'O(N)';
    latencyOrder = 'O(sqrt(N))';
  } else if (topo === 'hypercube') {
    links = isPowerOfTwo(N) ? (N / 2) * Math.round(Math.log2(N)) : Math.round((N / 2) * Math.log2(N));
    switches = links;
    worstHops = Math.ceil(Math.log2(N));
    bisectionLinks = Math.floor(N / 2);
    maxConcurrentMsgs = N;
    costOrder = 'O(N log N)';
    latencyOrder = 'O(log N)';
  } else if (topo === 'tree') {
    links = N - 1;
    switches = links;
    worstHops = 2 * Math.ceil(Math.log2(N));
    bisectionLinks = 1;
    maxConcurrentMsgs = N;
    costOrder = 'O(N)';
    latencyOrder = 'O(log N)';
  } else if (topo === 'crossbar') {
    links = N;
    switches = N * N;
    worstHops = 1;
    bisectionLinks = Math.floor(N / 2);
    maxConcurrentMsgs = N;
    costOrder = 'O(N^2)';
    latencyOrder = 'O(1)';
  } else {
    // complete
    links = (N * (N - 1)) / 2;
    switches = links;
    worstHops = 1;
    bisectionLinks = Math.floor(N / 2) * Math.ceil(N / 2);
    maxConcurrentMsgs = N;
    costOrder = 'O(N^2)';
    latencyOrder = 'O(1)';
  }

  const bisectionBw = bisectionLinks * bw;
  const serializationTime = size / bw;
  const propLatency = worstHops * prop;
  const worstLatency = propLatency + serializationTime;

  return {
    topology: topo,
    nodes: N,
    linkBandwidth: bw,
    linkPropDelay: prop,
    msgSize: size,
    bidirectional: bidir,
    links,
    switches,
    worstHops,
    bisectionLinks,
    bisectionBw,
    serializationTime,
    propLatency,
    worstLatency,
    maxConcurrentMsgs,
    costOrder,
    latencyOrder
  };
}

/* ============================================================================
 * L21 Amdahl's Law & MESI Cache Coherence Helpers
 * ============================================================================ */

/**
 * Compute Amdahl's Law speedup, parallel efficiency, and infinite-core ceiling.
 */
export function computeAmdahl({ parallelFraction = 0.8, processors = 4 } = {}) {
  const f = Number(parallelFraction);
  if (!Number.isFinite(f) || f < 0 || f > 1) {
    throw new Error(`parallelFraction must be in [0, 1], got ${parallelFraction}`);
  }

  const p = Number(processors);
  if (!Number.isFinite(p) || p < 1) {
    throw new Error(`processors must be >= 1, got ${processors}`);
  }

  const serialFraction = 1 - f;
  const parallelTime = f / p;
  const normalizedTime = serialFraction + parallelTime;
  const speedup = 1 / normalizedTime;
  const maxSpeedupInfinite = serialFraction > 0 ? 1 / serialFraction : Infinity;
  const efficiency = speedup / p;

  return {
    parallelFraction: f,
    serialFraction,
    processors: p,
    parallelTime,
    normalizedTime,
    speedup,
    maxSpeedupInfinite,
    efficiency
  };
}

/**
 * Simulate single-line MESI snooping cache coherence across N cores,
 * tracking bus events, data sources, invalidations, writebacks, and false sharing.
 */
export function simulateMesiCoherence({ numCores = 3, accesses = [] } = {}) {
  const nCores = Number(numCores);
  if (!Number.isInteger(nCores) || nCores < 1) {
    throw new Error(`numCores must be an integer >= 1, got ${numCores}`);
  }

  const accList = Array.isArray(accesses) ? accesses : [];
  const states = Array.from({ length: nCores }, () => 'I');
  const coreWordOffsets = Array.from({ length: nCores }, () => new Set());

  let hits = 0;
  let misses = 0;
  let busTransactions = 0;
  let invalidations = 0;
  let writebacks = 0;
  let falseSharingEvents = 0;

  const steps = accList.map((rawAcc, stepIdx) => {
    if (!rawAcc || typeof rawAcc !== 'object') {
      throw new Error(`Invalid access at index ${stepIdx}`);
    }

    const core = Number(rawAcc.core);
    if (!Number.isInteger(core) || core < 0 || core >= nCores) {
      throw new Error(`core must be an integer in [0, ${nCores - 1}], got ${rawAcc.core}`);
    }

    const op = String(rawAcc.op || 'R').trim().toUpperCase();
    if (op !== 'R' && op !== 'W') {
      throw new Error(`Unsupported access op "${rawAcc.op}" at index ${stepIdx}`);
    }

    const wordOffset =
      rawAcc.wordOffset !== undefined && rawAcc.wordOffset !== null
        ? Number(rawAcc.wordOffset)
        : 0;
    if (!Number.isInteger(wordOffset) || wordOffset < 0) {
      throw new Error(`wordOffset must be an integer >= 0, got ${rawAcc.wordOffset}`);
    }

    const prevState = states[core];
    let hit = false;
    let busEvent = 'NONE';
    let dataSource = 'LOCAL_CACHE';
    const invalidatedCores = [];
    let writeback = false;
    let falseSharing = false;

    if (op === 'R') {
      if (prevState === 'M' || prevState === 'E' || prevState === 'S') {
        hit = true;
        hits += 1;
        busEvent = 'NONE';
        dataSource = 'LOCAL_CACHE';
      } else {
        hit = false;
        misses += 1;
        busEvent = 'BUS_RD';
        busTransactions += 1;

        let dirtyCore = -1;
        let hasCleanSharer = false;
        for (let k = 0; k < nCores; k++) {
          if (k === core) continue;
          if (states[k] === 'M') {
            dirtyCore = k;
          } else if (states[k] === 'E' || states[k] === 'S') {
            hasCleanSharer = true;
            states[k] = 'S';
          }
        }

        if (dirtyCore !== -1) {
          writeback = true;
          writebacks += 1;
          dataSource = `CORE_${dirtyCore}`;
          states[dirtyCore] = 'S';
          states[core] = 'S';
        } else if (hasCleanSharer) {
          dataSource = 'MEMORY';
          states[core] = 'S';
        } else {
          dataSource = 'MEMORY';
          states[core] = 'E';
        }
      }
      coreWordOffsets[core].add(wordOffset);
    } else {
      // op === 'W'
      if (prevState === 'M') {
        hit = true;
        hits += 1;
        busEvent = 'NONE';
        dataSource = 'LOCAL_CACHE';
        coreWordOffsets[core].add(wordOffset);
      } else if (prevState === 'E') {
        hit = true;
        hits += 1;
        busEvent = 'NONE';
        dataSource = 'LOCAL_CACHE';
        states[core] = 'M';
        coreWordOffsets[core].add(wordOffset);
      } else if (prevState === 'S') {
        hit = true;
        hits += 1;
        busEvent = 'UPGRADE_INV';
        busTransactions += 1;
        dataSource = 'LOCAL_CACHE';

        for (let k = 0; k < nCores; k++) {
          if (k === core) continue;
          if (states[k] === 'S' || states[k] === 'M' || states[k] === 'E') {
            if (states[k] === 'S' || states[k] === 'M') {
              for (const priorOff of coreWordOffsets[k]) {
                if (priorOff !== wordOffset) {
                  falseSharing = true;
                  break;
                }
              }
            }
            states[k] = 'I';
            coreWordOffsets[k].clear();
            invalidatedCores.push(k);
            invalidations += 1;
          }
        }

        states[core] = 'M';
        coreWordOffsets[core].add(wordOffset);
        if (falseSharing) falseSharingEvents += 1;
      } else {
        // prevState === 'I'
        hit = false;
        misses += 1;
        busEvent = 'BUS_RDX';
        busTransactions += 1;

        let dirtyCore = -1;
        for (let k = 0; k < nCores; k++) {
          if (k === core) continue;
          if (states[k] === 'M') {
            dirtyCore = k;
            writeback = true;
            writebacks += 1;
          }
          if (states[k] === 'S' || states[k] === 'M' || states[k] === 'E') {
            if (states[k] === 'S' || states[k] === 'M') {
              for (const priorOff of coreWordOffsets[k]) {
                if (priorOff !== wordOffset) {
                  falseSharing = true;
                  break;
                }
              }
            }
            states[k] = 'I';
            coreWordOffsets[k].clear();
            invalidatedCores.push(k);
            invalidations += 1;
          }
        }

        dataSource = dirtyCore !== -1 ? `CORE_${dirtyCore}` : 'MEMORY';
        states[core] = 'M';
        coreWordOffsets[core].add(wordOffset);
        if (falseSharing) falseSharingEvents += 1;
      }
    }

    return {
      step: stepIdx,
      core,
      op,
      wordOffset,
      value: rawAcc.value !== undefined ? rawAcc.value : null,
      prevState,
      newState: states[core],
      hit,
      busEvent,
      dataSource,
      invalidatedCores,
      writeback,
      falseSharing,
      states: [...states]
    };
  });

  return {
    numCores: nCores,
    hits,
    misses,
    busTransactions,
    invalidations,
    writebacks,
    falseSharingEvents,
    steps,
    finalStates: [...states]
  };
}
