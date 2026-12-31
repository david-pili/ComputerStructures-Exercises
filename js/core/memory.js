/* Pure L14 Cache geometry, bit-slicing, set-associative simulation, and AMAT helpers */

function isPowerOfTwo(n) {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

function log2Int(n) {
  return Math.round(Math.log2(n));
}

function sliceBits(valBig, hi, lo) {
  if (hi < lo) return 0;
  const width = BigInt(hi - lo + 1);
  const mask = (1n << width) - 1n;
  return Number((valBig >> BigInt(lo)) & mask);
}

/**
 * Compute cache geometry from either word-based (cacheWords, blockWords, wordBytes)
 * or byte-based (cacheBytes, blockBytes) parameters.
 */
export function computeCacheGeometry({
  addrBits = 32,
  cacheWords,
  blockWords,
  cacheBytes,
  blockBytes,
  ways = 1,
  wordBytes = 4
} = {}) {
  const ab = Number(addrBits);
  const wb = Number(wordBytes);
  const w = Number(ways);

  if (!Number.isInteger(ab) || ab < 1 || ab > 53) {
    throw new Error(`addrBits must be an integer in [1, 53], got ${addrBits}`);
  }
  if (!isPowerOfTwo(wb)) {
    throw new Error(`wordBytes must be a power of 2, got ${wordBytes}`);
  }
  if (!Number.isInteger(w) || w < 1) {
    throw new Error(`ways must be an integer >= 1, got ${ways}`);
  }

  let effBlockBytes;
  let effBlockWords;
  let effCacheBytes;
  let effCacheWords;

  if (cacheBytes !== undefined && cacheBytes !== null) {
    effCacheBytes = Number(cacheBytes);
    if (blockBytes !== undefined && blockBytes !== null) {
      effBlockBytes = Number(blockBytes);
    } else if (blockWords !== undefined && blockWords !== null) {
      effBlockBytes = Number(blockWords) * wb;
    } else {
      effBlockBytes = wb;
    }
    effBlockWords = effBlockBytes / wb;
    effCacheWords = effCacheBytes / wb;
  } else if (cacheWords !== undefined && cacheWords !== null) {
    effCacheWords = Number(cacheWords);
    effBlockWords = blockWords !== undefined && blockWords !== null ? Number(blockWords) : 1;
    effBlockBytes = effBlockWords * wb;
    effCacheBytes = effCacheWords * wb;
  } else {
    throw new Error('Provide either cacheWords or cacheBytes');
  }

  if (!isPowerOfTwo(effBlockBytes)) {
    throw new Error(`blockBytes must be a power of 2, got ${effBlockBytes}`);
  }
  if (!Number.isInteger(effCacheBytes) || effCacheBytes < effBlockBytes || effCacheBytes % effBlockBytes !== 0) {
    throw new Error(`cacheBytes (${effCacheBytes}) must be a positive multiple of blockBytes (${effBlockBytes})`);
  }

  const totalLines = effCacheBytes / effBlockBytes;
  if (totalLines % w !== 0) {
    throw new Error(`totalLines (${totalLines}) must be divisible by ways (${w})`);
  }

  const numSets = totalLines / w;
  if (!isPowerOfTwo(numSets)) {
    throw new Error(`numSets (${numSets}) must be a power of 2`);
  }

  const offsetBits = log2Int(effBlockBytes);
  const indexBits = log2Int(numSets);
  const tagBits = ab - indexBits - offsetBits;

  if (tagBits < 0) {
    throw new Error(
      `addrBits (${ab}) too small for indexBits (${indexBits}) + offsetBits (${offsetBits})`
    );
  }

  const byteOffsetBits = Math.min(offsetBits, log2Int(wb));
  const wordOffsetBits = Math.max(0, offsetBits - byteOffsetBits);

  const fields = {
    tag: tagBits > 0 ? [ab - 1, indexBits + offsetBits] : null,
    index: indexBits > 0 ? [offsetBits + indexBits - 1, offsetBits] : null,
    offset: offsetBits > 0 ? [offsetBits - 1, 0] : null
  };

  return {
    addrBits: ab,
    wordBytes: wb,
    ways: w,
    blockWords: effBlockWords,
    blockBytes: effBlockBytes,
    cacheWords: effCacheWords,
    cacheBytes: effCacheBytes,
    totalLines,
    numSets,
    offsetBits,
    wordOffsetBits,
    byteOffsetBits,
    indexBits,
    tagBits,
    fields
  };
}

/**
 * Unsigned bit-slicing of an address according to a cache geometry object.
 */
export function splitCacheAddress(addr, geom) {
  if (!geom) throw new Error('geom is required');
  const rawNum = Number(addr);
  if (!Number.isFinite(rawNum)) throw new Error(`Invalid address: ${addr}`);

  const addrMask = (1n << BigInt(geom.addrBits)) - 1n;
  const uBig = BigInt(Math.trunc(rawNum)) & addrMask;

  const offset = geom.offsetBits > 0 ? sliceBits(uBig, geom.offsetBits - 1, 0) : 0;
  const byteOffset = geom.byteOffsetBits > 0 ? sliceBits(uBig, geom.byteOffsetBits - 1, 0) : 0;
  const wordOffset =
    geom.wordOffsetBits > 0
      ? sliceBits(uBig, geom.offsetBits - 1, geom.byteOffsetBits)
      : 0;
  const index =
    geom.indexBits > 0
      ? sliceBits(uBig, geom.offsetBits + geom.indexBits - 1, geom.offsetBits)
      : 0;
  const tag =
    geom.tagBits > 0
      ? sliceBits(uBig, geom.addrBits - 1, geom.offsetBits + geom.indexBits)
      : 0;

  return {
    addr: geom.addrBits <= 32 ? Number(uBig & 0xffffffffn) >>> 0 : Number(uBig),
    tag,
    index,
    offset,
    wordOffset,
    byteOffset
  };
}

/**
 * Simulate cache accesses with configurable ways, write-back/write-through, and LRU/FIFO.
 */
export function simulateCacheAccesses({
  geom,
  ways,
  writePolicy = 'write-back',
  replacement = 'lru',
  accesses = []
} = {}) {
  const effectiveWays = ways !== undefined && ways !== null ? Number(ways) : geom?.ways ?? 1;
  let g = geom;
  if (!g) {
    g = computeCacheGeometry({ cacheWords: 8, blockWords: 1, ways: effectiveWays });
  } else if (g.ways !== effectiveWays) {
    g = computeCacheGeometry({
      addrBits: g.addrBits,
      cacheBytes: g.cacheBytes,
      blockBytes: g.blockBytes,
      wordBytes: g.wordBytes,
      ways: effectiveWays
    });
  }

  const wp = String(writePolicy).toLowerCase();
  if (wp !== 'write-back' && wp !== 'write-through') {
    throw new Error(`Unsupported writePolicy "${writePolicy}"`);
  }
  const rep = String(replacement).toLowerCase();
  if (rep !== 'lru' && rep !== 'fifo') {
    throw new Error(`Unsupported replacement policy "${replacement}"`);
  }

  const sets = Array.from({ length: g.numSets }, () =>
    Array.from({ length: g.ways }, (_, wayIdx) => ({
      way: wayIdx,
      valid: false,
      tag: null,
      dirty: false,
      blockAddr: null,
      lastUsed: -1,
      insertedAt: -1
    }))
  );

  // Track seen blocks and a shadow fully-associative LRU of totalLines for 3Cs classification
  const seenBlocks = new Set();
  const shadowFaOrder = [];

  function touchShadowFa(blockKey) {
    const idx = shadowFaOrder.indexOf(blockKey);
    if (idx !== -1) {
      shadowFaOrder.splice(idx, 1);
      shadowFaOrder.push(blockKey);
      return true;
    }
    if (shadowFaOrder.length >= g.totalLines) {
      shadowFaOrder.shift();
    }
    shadowFaOrder.push(blockKey);
    return false;
  }

  let hits = 0;
  let misses = 0;
  let writebackCount = 0;
  let writeThroughCount = 0;
  let compulsoryMisses = 0;
  let conflictMisses = 0;
  let capacityMisses = 0;

  const steps = accesses.map((rawAcc, stepIdx) => {
    const acc =
      typeof rawAcc === 'object' && rawAcc !== null
        ? rawAcc
        : { op: 'R', addr: rawAcc };
    const op = String(acc.op || 'R').trim().toUpperCase() === 'W' ? 'W' : 'R';
    const parts = splitCacheAddress(acc.addr, g);
    const blockKey = `${parts.tag}:${parts.index}`;
    const blockAddr = Number((BigInt(parts.addr) >> BigInt(g.offsetBits)) << BigInt(g.offsetBits));

    const setLines = sets[parts.index];
    const hitWayIdx = setLines.findIndex((line) => line.valid && line.tag === parts.tag);
    const faHit = touchShadowFa(blockKey);

    let hit = false;
    let chosenWay = hitWayIdx;
    let missType = null;
    let evicted = null;
    let writeback = false;
    let writeThrough = false;

    if (hitWayIdx !== -1) {
      hit = true;
      hits++;
      const line = setLines[hitWayIdx];
      line.lastUsed = stepIdx;
      if (op === 'W') {
        if (wp === 'write-back') {
          line.dirty = true;
        } else {
          writeThrough = true;
          writeThroughCount++;
        }
      }
      seenBlocks.add(blockKey);
    } else {
      misses++;
      const wasSeen = seenBlocks.has(blockKey);
      if (!wasSeen) {
        missType = 'compulsory';
        compulsoryMisses++;
      } else if (!faHit) {
        missType = 'capacity';
        capacityMisses++;
      } else {
        missType = 'conflict';
        conflictMisses++;
      }
      seenBlocks.add(blockKey);

      const emptyIdx = setLines.findIndex((line) => !line.valid);
      if (emptyIdx !== -1) {
        chosenWay = emptyIdx;
      } else {
        chosenWay = 0;
        for (let i = 1; i < setLines.length; i++) {
          const cur = setLines[i];
          const best = setLines[chosenWay];
          if (rep === 'fifo') {
            if (cur.insertedAt < best.insertedAt) chosenWay = i;
          } else if (cur.lastUsed < best.lastUsed) {
            chosenWay = i;
          }
        }
        const victim = setLines[chosenWay];
        if (wp === 'write-back' && victim.dirty) {
          writeback = true;
          writebackCount++;
        }
        evicted = {
          way: chosenWay,
          tag: victim.tag,
          blockAddr: victim.blockAddr,
          dirty: victim.dirty,
          writeback
        };
      }

      const target = setLines[chosenWay];
      target.valid = true;
      target.tag = parts.tag;
      target.blockAddr = blockAddr;
      target.lastUsed = stepIdx;
      target.insertedAt = stepIdx;
      if (op === 'W') {
        if (wp === 'write-back') {
          target.dirty = true;
        } else {
          target.dirty = false;
          writeThrough = true;
          writeThroughCount++;
        }
      } else {
        target.dirty = false;
      }
    }

    return {
      step: stepIdx,
      op,
      addr: parts.addr,
      tag: parts.tag,
      index: parts.index,
      offset: parts.offset,
      wordOffset: parts.wordOffset,
      byteOffset: parts.byteOffset,
      way: chosenWay,
      hit,
      missType,
      conflictMiss: missType === 'conflict',
      evicted,
      writeback,
      writeThrough
    };
  });

  const total = hits + misses;
  const hitRate = total > 0 ? hits / total : 0;
  const missRate = total > 0 ? misses / total : 0;

  return {
    geom: g,
    steps,
    hits,
    misses,
    hitRate,
    missRate,
    writebacks: writebackCount,
    writebackCount,
    writeThroughCount,
    compulsoryMisses,
    conflictMisses,
    capacityMisses,
    finalSets: sets.map((setLines) => setLines.map((line) => ({ ...line })))
  };
}

/**
 * Compute 1-level or 2-level Average Memory Access Time (AMAT) with decomposed terms.
 */
export function computeAmat({
  hitTime,
  missRate,
  missPenalty = 0,
  l2HitTime = 0,
  l2MissRate = 0,
  l2MissPenalty = 0
} = {}) {
  const h1 = Number(hitTime) || 0;
  const mr1 = Number(missRate) || 0;
  const mp1 = Number(missPenalty) || 0;
  const h2 = Number(l2HitTime) || 0;
  const mr2 = Number(l2MissRate) || 0;
  const mp2 = Number(l2MissPenalty) || 0;

  const hasL2 = h2 > 0 || mr2 > 0 || mp2 > 0;
  const effectiveMissPenalty = hasL2 ? h2 + mr2 * mp2 : mp1;
  const missContribution = mr1 * effectiveMissPenalty;
  const amat = h1 + missContribution;

  const terms = hasL2
    ? [
        { label: 'L1 Hit Time', value: h1 },
        { label: 'L1 Miss Rate', value: mr1 },
        { label: 'L2 Hit Time', value: h2 },
        { label: 'L2 Miss Penalty', value: mr2 * mp2 },
        { label: 'Effective Miss Penalty', value: effectiveMissPenalty },
        { label: 'L1 Miss Contribution', value: missContribution }
      ]
    : [
        { label: 'Hit Time', value: h1 },
        { label: 'Miss Penalty', value: mp1 },
        { label: 'Miss Contribution', value: missContribution }
      ];

  return {
    amat,
    effectiveMissPenalty,
    terms
  };
}

/* ============================================================================
 * L16 Virtual Memory, Page Table & TLB Helpers
 * ============================================================================ */

function computePhysicalAddr(ppn, offset, pageBits) {
  const paBig = (BigInt(ppn) << BigInt(pageBits)) | BigInt(offset);
  return paBig <= 0xffffffffn ? Number(paBig) >>> 0 : Number(paBig);
}

function lookupPageTableEntry(pageTable, vpn) {
  if (!pageTable) return null;
  if (pageTable instanceof Map) {
    if (pageTable.has(vpn)) return pageTable.get(vpn) ?? null;
    if (pageTable.has(String(vpn))) return pageTable.get(String(vpn)) ?? null;
    return null;
  }
  if (Array.isArray(pageTable)) {
    return pageTable[vpn] ?? null;
  }
  if (typeof pageTable === 'object') {
    return pageTable[vpn] ?? null;
  }
  return null;
}

/**
 * Compute virtual-memory address geometry and flat page-table size.
 */
export function computeVmGeometry({
  vaBits = 32,
  paBits = 30,
  pageBits = 12,
  flagBits = 2,
  pteBits
} = {}) {
  const va = Number(vaBits);
  const pa = Number(paBits);
  const pg = Number(pageBits);
  const fl = Number(flagBits);

  if (!Number.isInteger(pg) || pg < 1) {
    throw new Error(`pageBits must be an integer >= 1, got ${pageBits}`);
  }
  if (!Number.isInteger(va) || va <= pg || va > 53) {
    throw new Error(`vaBits must be an integer in (${pg}, 53], got ${vaBits}`);
  }
  if (!Number.isInteger(pa) || pa <= pg || pa > 53) {
    throw new Error(`paBits must be an integer in (${pg}, 53], got ${paBits}`);
  }
  if (!Number.isInteger(fl) || fl < 0) {
    throw new Error(`flagBits must be an integer >= 0, got ${flagBits}`);
  }

  const vpnBits = va - pg;
  const ppnBits = pa - pg;
  const pageSizeBytes = 2 ** pg;
  const numVirtualPages = 2 ** vpnBits;
  const numPhysicalPages = 2 ** ppnBits;

  let effectivePteBits;
  if (pteBits !== undefined && pteBits !== null) {
    effectivePteBits = Number(pteBits);
    if (!Number.isInteger(effectivePteBits) || effectivePteBits < 1) {
      throw new Error(`pteBits must be an integer >= 1, got ${pteBits}`);
    }
  } else {
    effectivePteBits = ppnBits + fl;
  }

  const pageTableBits = numVirtualPages * effectivePteBits;
  const pageTableBytes = pageTableBits / 8;

  return {
    vaBits: va,
    paBits: pa,
    pageBits: pg,
    flagBits: fl,
    vpnBits,
    ppnBits,
    pageSizeBytes,
    numVirtualPages,
    numPhysicalPages,
    effectivePteBits,
    pteBits: effectivePteBits,
    pageTableBits,
    pageTableBytes,
    fields: {
      vpn: [va - 1, pg],
      offset: [pg - 1, 0],
      ppn: [pa - 1, pg]
    }
  };
}

/**
 * Split a virtual address into unsigned VPN and page offset using BigInt masking.
 */
export function splitVirtualAddress(va, vmGeom) {
  if (!vmGeom) throw new Error('vmGeom is required');
  const vaBits = Number(vmGeom.vaBits);
  const pageBits = Number(vmGeom.pageBits);
  if (!Number.isInteger(vaBits) || vaBits < 2 || vaBits > 53) {
    throw new Error(`Invalid vmGeom.vaBits: ${vmGeom.vaBits}`);
  }
  if (!Number.isInteger(pageBits) || pageBits < 1 || pageBits >= vaBits) {
    throw new Error(`Invalid vmGeom.pageBits: ${vmGeom.pageBits}`);
  }

  let rawBig;
  if (typeof va === 'bigint') {
    rawBig = va;
  } else {
    const rawNum = Number(va);
    if (!Number.isFinite(rawNum)) throw new Error(`Invalid virtual address: ${va}`);
    rawBig = BigInt(Math.trunc(rawNum));
  }

  const vaMask = (1n << BigInt(vaBits)) - 1n;
  const uBig = rawBig & vaMask;
  const offsetMask = (1n << BigInt(pageBits)) - 1n;
  const offset = Number(uBig & offsetMask);
  const vpn = Number(uBig >> BigInt(pageBits));
  const maskedVa = vaBits <= 32 ? Number(uBig & 0xffffffffn) >>> 0 : Number(uBig);

  return {
    va: maskedVa,
    vpn,
    offset
  };
}

/**
 * Translate a virtual address through a TLB and page table, supporting
 * context-tag checking, missing-flush stale TLB hits, page faults, and write protection.
 */
export function translateVirtualAddress({
  va,
  geom,
  pageTable = {},
  tlb = [],
  context = 0,
  useContextInTlb = true,
  write = false
} = {}) {
  const g = geom || computeVmGeometry();
  const { vpn, offset } = splitVirtualAddress(va, g);
  const ctx = Number(context ?? 0);
  const isWrite = Boolean(write);
  const checkCtx = Boolean(useContextInTlb);

  const pte = lookupPageTableEntry(pageTable, vpn);
  const pteResident = Boolean(
    pte && (pte.resident !== undefined ? pte.resident : pte.valid)
  );
  const expectedPpn =
    pteResident && pte.ppn !== undefined && pte.ppn !== null ? Number(pte.ppn) : null;
  const expectedPa =
    expectedPpn !== null ? computePhysicalAddr(expectedPpn, offset, g.pageBits) : null;

  const tlbEntries = Array.isArray(tlb) ? tlb : [];
  const tlbEntry = tlbEntries.find((entry) => {
    if (!entry || !entry.valid) return false;
    if (Number(entry.vpn) !== vpn) return false;
    if (checkCtx) {
      return Number(entry.context ?? 0) === ctx;
    }
    return true;
  });

  if (tlbEntry) {
    const ppn = Number(tlbEntry.ppn);
    const entryContext = Number(tlbEntry.context ?? 0);
    const staleTlbHit = !checkCtx && entryContext !== ctx;

    if (isWrite && Boolean(tlbEntry.readOnly)) {
      return {
        ok: false,
        fault: 'PROTECTION_FAULT',
        staleTlbHit,
        tlbHit: true,
        vpn,
        offset,
        ppn,
        pa: null,
        expectedPpn,
        expectedPa,
        context: ctx
      };
    }

    return {
      ok: true,
      fault: null,
      staleTlbHit,
      tlbHit: true,
      vpn,
      offset,
      ppn,
      pa: computePhysicalAddr(ppn, offset, g.pageBits),
      expectedPpn,
      expectedPa,
      context: ctx
    };
  }

  if (!pte || !pteResident) {
    return {
      ok: false,
      fault: 'PAGE_FAULT',
      staleTlbHit: false,
      tlbHit: false,
      vpn,
      offset,
      ppn: null,
      pa: null,
      expectedPpn: null,
      expectedPa: null,
      context: ctx
    };
  }

  if (isWrite && Boolean(pte.readOnly)) {
    return {
      ok: false,
      fault: 'PROTECTION_FAULT',
      staleTlbHit: false,
      tlbHit: false,
      vpn,
      offset,
      ppn: expectedPpn,
      pa: null,
      expectedPpn,
      expectedPa,
      context: ctx
    };
  }

  return {
    ok: true,
    fault: null,
    staleTlbHit: false,
    tlbHit: false,
    vpn,
    offset,
    ppn: expectedPpn,
    pa: expectedPa,
    expectedPpn,
    expectedPa,
    context: ctx
  };
}

/* ============================================================================
 * L17 OS Timesharing, PCB & Trap Helpers
 * ============================================================================ */

const KERNEL_PC_BIT = 0x80000000;
const KERNEL_VECTORS = Object.freeze({
  TIMER_IRQ: 0x80000008,
  SVC_DONE: 0x80000004,
  SVC_RETRY: 0x80000004,
  PRIV_OP: 0x80000004
});

/**
 * Simulate round-robin OS timesharing with user/kernel modes (PC[31]),
 * XP adjustment on trap return, and PCB save/restore across context switches.
 */
export function simulateOsTimesharing({
  processes = [],
  steps = 8,
  quantum = 2,
  events = [],
  skipXpAdjustOnIrq = false,
  skipSaveRestore = false
} = {}) {
  const rawProcs =
    Array.isArray(processes) && processes.length > 0
      ? processes
      : [
          { name: 'P0', pc: 0x00001000, r0: 10, context: 0 },
          { name: 'P1', pc: 0x00002000, r0: 20, context: 1 }
        ];

  const pcbs = rawProcs.map((p, idx) => {
    const obj = typeof p === 'string' ? { name: p } : p || {};
    const name = String(obj.name ?? obj.id ?? `P${idx}`);
    const rawPc = Number(obj.pc);
    const pc = Number.isFinite(rawPc) ? (Math.trunc(rawPc) >>> 0) & 0x7fffffff : (idx + 1) * 0x1000;
    const rawR0 = Number(obj.r0);
    const r0 = Number.isFinite(rawR0) ? Math.trunc(rawR0) : (idx + 1) * 10;
    const xp = obj.xp !== undefined && obj.xp !== null ? Number(obj.xp) >>> 0 : 0;
    const context = obj.context !== undefined && obj.context !== null ? Number(obj.context) : idx;
    return {
      id: obj.id ?? name,
      name,
      pc,
      r0,
      xp,
      mode: 'USER',
      context,
      faults: [],
      corruptedState: false,
      skippedResume: false
    };
  });

  const numCycles = Math.max(1, Math.trunc(Number(steps) || 8));
  const effQuantum = Math.max(1, Math.trunc(Number(quantum) || 2));
  const eventByCycle = new Map();
  (Array.isArray(events) ? events : []).forEach((ev) => {
    if (!ev || ev.cycle === undefined || ev.cycle === null) return;
    const c = Math.trunc(Number(ev.cycle));
    if (!eventByCycle.has(c)) {
      eventByCycle.set(c, ev);
    }
  });

  const rows = [
    ...pcbs.map((p) => ({
      label: p.name,
      sublabel: `ctx ${p.context}`,
      cells: []
    })),
    {
      label: 'Kernel (OS)',
      sublabel: 'PC[31]=1',
      cells: []
    }
  ];
  const kernelRowIdx = pcbs.length;

  const trace = [];
  const allFaults = [];
  let activeIdx = 0;
  let userRunCount = 0;

  for (let cycle = 1; cycle <= numCycles; cycle++) {
    const explicitEvent = eventByCycle.get(cycle) || null;
    const shouldTimerIrq = !explicitEvent && userRunCount >= effQuantum;
    const cycleFaults = [];

    if (explicitEvent || shouldTimerIrq) {
      const eventType = explicitEvent
        ? String(explicitEvent.type || 'TIMER_IRQ').trim().toUpperCase()
        : 'TIMER_IRQ';
      const targetIdx =
        explicitEvent &&
        explicitEvent.procIndex !== undefined &&
        explicitEvent.procIndex !== null &&
        Number.isInteger(Number(explicitEvent.procIndex)) &&
        Number(explicitEvent.procIndex) >= 0 &&
        Number(explicitEvent.procIndex) < pcbs.length
          ? Number(explicitEvent.procIndex)
          : activeIdx;

      const proc = pcbs[targetIdx];
      const xpBefore = (proc.pc + 4) >>> 0;
      let resumedPc = xpBefore;

      if (eventType === 'TIMER_IRQ' || eventType === 'SVC_RETRY') {
        if (skipXpAdjustOnIrq) {
          resumedPc = xpBefore;
          proc.skippedResume = true;
          const fault = {
            cycle,
            type: 'SKIPPED_INSTRUCTION',
            procIndex: targetIdx,
            proc: proc.name,
            detail: `${eventType} resumed at XP (0x${xpBefore.toString(16)}) instead of XP - 4 (0x${((xpBefore - 4) >>> 0).toString(16)})`
          };
          cycleFaults.push(fault);
          proc.faults.push(fault);
          allFaults.push(fault);
        } else {
          resumedPc = (xpBefore - 4) >>> 0;
        }
      } else if (eventType === 'SVC_DONE') {
        resumedPc = xpBefore;
      } else if (eventType === 'PRIV_OP') {
        resumedPc = xpBefore;
        const fault = {
          cycle,
          type: 'PRIV_OP',
          procIndex: targetIdx,
          proc: proc.name,
          detail: `Privileged operation attempted in USER mode (PC[31]=0) at 0x${proc.pc.toString(16)}`
        };
        cycleFaults.push(fault);
        proc.faults.push(fault);
        allFaults.push(fault);
      }

      proc.xp = xpBefore;
      proc.pc = resumedPc & 0x7fffffff;

      let nextIdx = activeIdx;
      if (eventType === 'TIMER_IRQ' || eventType === 'PRIV_OP') {
        if (pcbs.length > 1) {
          nextIdx = (targetIdx + 1) % pcbs.length;
          if (skipSaveRestore) {
            const nextProc = pcbs[nextIdx];
            nextProc.r0 = proc.r0;
            nextProc.corruptedState = true;
            const fault = {
              cycle,
              type: 'CORRUPTED_PCB_STATE',
              procIndex: nextIdx,
              proc: nextProc.name,
              detail: `Skipped PCB save/restore on ${proc.name} -> ${nextProc.name}; leaked r0=${proc.r0}`
            };
            cycleFaults.push(fault);
            nextProc.faults.push(fault);
            allFaults.push(fault);
          }
        }
        userRunCount = 0;
      } else {
        nextIdx = targetIdx;
      }

      const hasErr = cycleFaults.length > 0;
      const kernelPc = (KERNEL_VECTORS[eventType] ?? KERNEL_PC_BIT) >>> 0;

      rows[kernelRowIdx].cells.push({
        cycle,
        text: hasErr ? 'ERR' : eventType === 'TIMER_IRQ' ? 'IRQ' : eventType === 'SVC_DONE' ? 'SVC' : eventType === 'SVC_RETRY' ? 'RETRY' : 'TRAP',
        kind: hasErr ? 'err' : 'kernel',
        title: hasErr
          ? cycleFaults.map((f) => f.detail).join('; ')
          : `Kernel ${eventType} for ${proc.name} (XP=0x${xpBefore.toString(16)}, resume=0x${resumedPc.toString(16)})`
      });

      pcbs.forEach((p, idx) => {
        rows[idx].cells.push({
          cycle,
          text: 'WAIT',
          kind: 'wait',
          title: `${p.name} paused during kernel ${eventType}`
        });
      });

      trace.push({
        cycle,
        activeProc: proc.name,
        procIndex: targetIdx,
        mode: 'KERNEL',
        pc: kernelPc,
        pcBit31: 1,
        r0: proc.r0,
        context: proc.context,
        event: eventType,
        xpBefore,
        resumedPc,
        faults: cycleFaults
      });

      activeIdx = nextIdx;
    } else {
      const proc = pcbs[activeIdx];
      const instrPc = proc.pc;
      const userFaults = [];

      if (proc.skippedResume) {
        proc.skippedResume = false;
        userFaults.push({
          cycle,
          type: 'SKIPPED_INSTRUCTION',
          procIndex: activeIdx,
          proc: proc.name,
          detail: `${proc.name} resumed at skipped PC 0x${instrPc.toString(16)}`
        });
      }
      if (proc.corruptedState) {
        proc.corruptedState = false;
        userFaults.push({
          cycle,
          type: 'CORRUPTED_PCB_STATE',
          procIndex: activeIdx,
          proc: proc.name,
          detail: `${proc.name} observed leaked register r0=${proc.r0}`
        });
      }

      const isErr = userFaults.length > 0;
      rows[activeIdx].cells.push({
        cycle,
        text: isErr ? 'ERR' : proc.name,
        kind: isErr ? 'err' : 'user',
        title: isErr
          ? userFaults.map((f) => f.detail).join('; ')
          : `${proc.name} USER cycle (PC=0x${instrPc.toString(16)}, r0=${proc.r0})`
      });

      pcbs.forEach((p, idx) => {
        if (idx !== activeIdx) {
          rows[idx].cells.push({
            cycle,
            text: 'WAIT',
            kind: 'wait',
            title: `${p.name} ready / waiting`
          });
        }
      });

      trace.push({
        cycle,
        activeProc: proc.name,
        procIndex: activeIdx,
        mode: 'USER',
        pc: instrPc,
        pcBit31: 0,
        r0: proc.r0,
        context: proc.context,
        event: null,
        xpBefore: null,
        resumedPc: null,
        faults: userFaults
      });

      proc.pc = (proc.pc + 4) & 0x7fffffff;
      proc.r0 += 1;
      userRunCount++;
    }
  }

  return {
    rows,
    numCycles,
    trace,
    finalPcbs: pcbs.map((p) => ({
      id: p.id,
      name: p.name,
      pc: p.pc,
      r0: p.r0,
      xp: p.xp,
      mode: p.mode,
      context: p.context,
      faults: [...p.faults]
    })),
    faults: allFaults
  };
}

/* ============================================================================
 * L18 Real-Time Interrupts, Priority Preemption & Deadline Budget Helpers
 * ============================================================================ */

/**
 * Compute per-ISR CPU utilization, worst-case latency, and completion bounds
 * under weak (non-preemptive) or strong (preemptive) priority scheduling.
 */
export function computeIsrBudgets(tasks = [], { mode = 'weak' } = {}) {
  const effMode = String(mode || 'weak').trim().toLowerCase();
  if (effMode !== 'weak' && effMode !== 'strong') {
    throw new Error(`Unsupported ISR priority mode "${mode}"`);
  }

  const normalized = (Array.isArray(tasks) ? tasks : []).map((t, idx) => {
    const id = t.id ?? t.name ?? `ISR${idx}`;
    const name = String(t.name ?? t.id ?? `ISR ${idx}`);
    const serviceTime = Math.max(0, Number(t.serviceTime) || 0);
    const period =
      t.period !== undefined && t.period !== null && Number(t.period) > 0
        ? Number(t.period)
        : Infinity;
    const deadline =
      t.deadline !== undefined && t.deadline !== null
        ? Number(t.deadline)
        : Number.isFinite(period)
          ? period
          : serviceTime;
    const priority = t.priority !== undefined && t.priority !== null ? Number(t.priority) : 0;
    return {
      index: idx,
      id,
      name,
      serviceTime,
      period,
      deadline,
      priority
    };
  });

  const totalUtilization = normalized.reduce(
    (sum, t) => sum + (Number.isFinite(t.period) && t.period > 0 ? t.serviceTime / t.period : 0),
    0
  );
  const maxDeadline = normalized.reduce(
    (m, t) => Math.max(m, Number.isFinite(t.deadline) ? t.deadline : 0),
    1
  );

  const evaluated = normalized.map((task) => {
    const utilization =
      Number.isFinite(task.period) && task.period > 0 ? task.serviceTime / task.period : 0;
    const maxAllowableLatency = task.deadline - task.serviceTime;
    const higherTasks = normalized.filter((other) => other.priority > task.priority);
    const higherService = higherTasks.reduce((sum, other) => sum + other.serviceTime, 0);

    if (effMode === 'weak') {
      const otherMaxService = normalized.reduce(
        (mx, other) =>
          other.index !== task.index && other.priority <= task.priority
            ? Math.max(mx, other.serviceTime)
            : mx,
        0
      );
      const worstLatency = otherMaxService + higherService;
      const worstCompletion = worstLatency + task.serviceTime;
      const meetsDeadline = worstCompletion <= task.deadline + 1e-9;

      return {
        id: task.id,
        name: task.name,
        period: task.period,
        serviceTime: task.serviceTime,
        deadline: task.deadline,
        priority: task.priority,
        utilization,
        maxAllowableLatency,
        otherMaxService,
        higherService,
        worstLatency,
        singleShotWorstCompletion: worstCompletion,
        periodicWorstCompletion: worstCompletion,
        worstCompletion,
        meetsDeadline
      };
    }

    // Strong (preemptive) priority mode
    const otherMaxService = 0;
    const singleShotWorstCompletion = higherService + task.serviceTime;
    const worstLatency = higherService;

    let r = task.serviceTime;
    const cap = Math.max(maxDeadline, task.period || 0, singleShotWorstCompletion, 1) * 100;
    let periodicWorstCompletion = singleShotWorstCompletion;

    if (r === 0) {
      periodicWorstCompletion = 0;
    } else {
      for (let iter = 0; iter < 200; iter++) {
        let interference = 0;
        for (const hk of higherTasks) {
          if (Number.isFinite(hk.period) && hk.period > 0) {
            interference += Math.ceil(r / hk.period) * hk.serviceTime;
          } else {
            interference += hk.serviceTime;
          }
        }
        const next = task.serviceTime + interference;
        if (next === r) {
          periodicWorstCompletion = next;
          break;
        }
        if (next > cap) {
          periodicWorstCompletion = Infinity;
          break;
        }
        r = next;
        periodicWorstCompletion = next;
      }
    }

    const worstCompletion = periodicWorstCompletion;
    const meetsDeadline = worstCompletion <= task.deadline + 1e-9;

    return {
      id: task.id,
      name: task.name,
      period: task.period,
      serviceTime: task.serviceTime,
      deadline: task.deadline,
      priority: task.priority,
      utilization,
      maxAllowableLatency,
      otherMaxService,
      higherService,
      worstLatency,
      singleShotWorstCompletion,
      periodicWorstCompletion,
      worstCompletion,
      meetsDeadline
    };
  });

  return {
    mode: effMode,
    totalUtilization,
    schedulableUtilization: totalUtilization <= 1 + 1e-9,
    allMeetDeadlines: evaluated.every((t) => t.meetsDeadline),
    tasks: evaluated
  };
}

/**
 * Discrete-time ISR scheduler supporting weak (non-preemptive) and strong
 * (preemptive PRI check) priority scheduling across concrete arrival events.
 */
export function simulateIsrSchedule({
  tasks = [],
  arrivals = [],
  mode = 'weak',
  maxTime
} = {}) {
  const effMode = String(mode || 'weak').trim().toLowerCase();
  if (effMode !== 'weak' && effMode !== 'strong') {
    throw new Error(`Unsupported ISR priority mode "${mode}"`);
  }

  const taskList = Array.isArray(tasks) ? tasks : [];
  const taskMap = new Map();
  const orderedIds = [];

  taskList.forEach((t, idx) => {
    const id = t.id ?? t.name ?? `ISR${idx}`;
    const norm = {
      id,
      name: String(t.name ?? t.id ?? `ISR ${idx}`),
      serviceTime: Math.max(1, Math.trunc(Number(t.serviceTime ?? 1))),
      deadline:
        t.deadline !== undefined && t.deadline !== null
          ? Math.max(1, Math.trunc(Number(t.deadline)))
          : t.period !== undefined && t.period !== null && Number(t.period) > 0
            ? Math.max(1, Math.trunc(Number(t.period)))
            : Math.max(1, Math.trunc(Number(t.serviceTime ?? 1))) * 2,
      period:
        t.period !== undefined && t.period !== null && Number(t.period) > 0
          ? Math.trunc(Number(t.period))
          : null,
      priority: t.priority !== undefined && t.priority !== null ? Number(t.priority) : 0
    };
    taskMap.set(id, norm);
    if (norm.name !== id) taskMap.set(norm.name, norm);
    orderedIds.push(id);
  });

  let rawArrivals = Array.isArray(arrivals) ? arrivals : [];
  if (rawArrivals.length === 0 && taskList.length > 0) {
    const genLimit =
      maxTime !== undefined && maxTime !== null ? Math.max(1, Math.trunc(Number(maxTime))) : null;
    rawArrivals = [];
    orderedIds.forEach((id) => {
      const t = taskMap.get(id);
      if (genLimit !== null && t.period && t.period > 0) {
        for (let at = 0; at < genLimit; at += t.period) {
          rawArrivals.push({ id, arrival: at });
        }
      } else {
        rawArrivals.push({ id, arrival: 0 });
      }
    });
  }

  const jobs = rawArrivals.map((raw, seq) => {
    const lookupKey = raw.taskId ?? raw.id ?? raw.name ?? `ISR${seq}`;
    const base = taskMap.get(lookupKey);
    const id = base ? base.id : lookupKey;
    const name = raw.name ?? base?.name ?? String(id);
    const arrival = Math.max(0, Math.trunc(Number(raw.arrival ?? raw.time ?? 0)));
    const serviceTime = Math.max(1, Math.trunc(Number(raw.serviceTime ?? base?.serviceTime ?? 1)));
    const deadline = Math.max(
      1,
      Math.trunc(Number(raw.deadline ?? base?.deadline ?? base?.period ?? serviceTime * 2))
    );
    const priority = Number(raw.priority ?? base?.priority ?? 0);

    if (!taskMap.has(id)) {
      const added = { id, name, serviceTime, deadline, period: null, priority };
      taskMap.set(id, added);
      orderedIds.push(id);
    }

    return {
      seq,
      id,
      name,
      arrival,
      serviceTime,
      remaining: serviceTime,
      deadline,
      absDeadline: arrival + deadline,
      priority,
      start: null
    };
  });

  const rowsById = new Map();
  const rows = orderedIds.map((id) => {
    const t = taskMap.get(id);
    const row = {
      label: t.name,
      sublabel: `PRI ${t.priority}`,
      cells: []
    };
    rowsById.set(id, row);
    return row;
  });

  const hasMaxTime = maxTime !== undefined && maxTime !== null;
  const maxT = hasMaxTime ? Math.max(1, Math.trunc(Number(maxTime))) : null;
  const maxArrival = jobs.reduce((mx, j) => Math.max(mx, j.arrival), 0);
  const arrivalsByTick = new Map();
  jobs.forEach((j) => {
    if (!arrivalsByTick.has(j.arrival)) arrivalsByTick.set(j.arrival, []);
    arrivalsByTick.get(j.arrival).push(j);
  });

  function pickHighestPriority(queue) {
    if (queue.length === 0) return -1;
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      const cand = queue[i];
      const best = queue[bestIdx];
      if (
        cand.priority > best.priority ||
        (cand.priority === best.priority &&
          (cand.arrival < best.arrival ||
            (cand.arrival === best.arrival && cand.seq < best.seq)))
      ) {
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const pending = [];
  let currentJob = null;
  const completions = [];
  const missedDeadlines = [];
  const preemptions = [];

  let tick = 0;
  while (
    hasMaxTime
      ? tick < maxT
      : tick <= maxArrival || currentJob !== null || pending.length > 0
  ) {
    const newlyArrived = arrivalsByTick.get(tick);
    if (newlyArrived) {
      for (const job of newlyArrived) {
        pending.push(job);
      }
    }

    if (effMode === 'strong' && currentJob !== null && pending.length > 0) {
      const bestIdx = pickHighestPriority(pending);
      const best = pending[bestIdx];
      if (best.priority > currentJob.priority) {
        preemptions.push({
          time: tick,
          tick,
          preemptedId: currentJob.id,
          preemptorId: best.id,
          fromPriority: currentJob.priority,
          toPriority: best.priority
        });
        pending.splice(bestIdx, 1);
        pending.push(currentJob);
        currentJob = best;
      }
    }

    if (currentJob === null && pending.length > 0) {
      const bestIdx = pickHighestPriority(pending);
      currentJob = pending.splice(bestIdx, 1)[0];
    }

    if (currentJob !== null) {
      if (currentJob.start === null) {
        currentJob.start = tick;
      }
      currentJob.remaining -= 1;
    }

    // Record cycle-grid cells for active and pending tasks at this tick
    const pendingByTask = new Map();
    for (const p of pending) {
      if (!pendingByTask.has(p.id)) pendingByTask.set(p.id, []);
      pendingByTask.get(p.id).push(p);
    }

    for (const id of orderedIds) {
      const row = rowsById.get(id);
      if (currentJob && currentJob.id === id) {
        const overdue = tick >= currentJob.absDeadline;
        row.cells.push({
          cycle: tick,
          text: overdue ? 'MISS' : 'ISR',
          kind: overdue ? 'err' : 'isr',
          title: overdue
            ? `${currentJob.name} missed deadline ${currentJob.absDeadline} (remaining ${currentJob.remaining})`
            : `${currentJob.name} running ISR (PRI ${currentJob.priority}, remaining ${currentJob.remaining})`
        });
      } else if (pendingByTask.has(id)) {
        const waitJobs = pendingByTask.get(id);
        const overdue = waitJobs.some((w) => tick >= w.absDeadline);
        row.cells.push({
          cycle: tick,
          text: overdue ? 'MISS' : 'WAIT',
          kind: overdue ? 'err' : 'wait',
          title: overdue
            ? `${waitJobs[0].name} deadline expired while waiting`
            : `${waitJobs[0].name} pending (PRI ${waitJobs[0].priority})`
        });
      }
    }

    if (currentJob !== null && currentJob.remaining === 0) {
      const finish = tick + 1;
      const latency = currentJob.start - currentJob.arrival;
      const completionTime = finish - currentJob.arrival;
      const met = completionTime <= currentJob.deadline;
      const comp = {
        id: currentJob.id,
        arrival: currentJob.arrival,
        start: currentJob.start,
        finish,
        latency,
        completionTime,
        deadline: currentJob.deadline,
        met
      };
      completions.push(comp);
      if (!met) {
        missedDeadlines.push({
          ...comp,
          missedAt: currentJob.absDeadline
        });
      }
      currentJob = null;
    }

    tick += 1;
    if (tick > 100000) {
      throw new Error('ISR schedule exceeded 100000 ticks');
    }
  }

  // Record any incomplete jobs whose deadline already expired by end of horizon
  const incomplete = [];
  if (currentJob) incomplete.push(currentJob);
  incomplete.push(...pending);
  for (const job of incomplete) {
    if (job.absDeadline <= tick) {
      missedDeadlines.push({
        id: job.id,
        arrival: job.arrival,
        start: job.start,
        finish: null,
        latency: job.start !== null ? job.start - job.arrival : null,
        completionTime: null,
        deadline: job.deadline,
        met: false,
        missedAt: job.absDeadline
      });
    }
  }

  return {
    mode: effMode,
    numCycles: tick,
    rows,
    completions,
    missedDeadlines,
    preemptions,
    preemptionCount: preemptions.length
  };
}

export function assignEarliestDeadlinePriorities(tasks = []) {
  const sorted = [...tasks].sort((a, b) => a.deadline - b.deadline || a.serviceTime - b.serviceTime);
  const priMap = new Map();
  const topPri = Math.min(7, sorted.length);
  sorted.forEach((t, idx) => {
    priMap.set(t.id, Math.max(1, topPri - idx));
  });
  return tasks.map((t) => ({ ...t, priority: priMap.get(t.id) }));
}

export function findBottleneckTaskId(budgetResult, scheduleResult, preferredId) {
  const missedId = scheduleResult?.missedDeadlines?.[0]?.id;
  if (missedId) return missedId;
  const boundFail = budgetResult?.tasks?.find((t) => !t.meetsDeadline);
  if (boundFail) return boundFail.id;
  if (preferredId && budgetResult?.tasks?.some((t) => t.id === preferredId)) {
    return preferredId;
  }
  return budgetResult?.tasks?.[0]?.id || null;
}
