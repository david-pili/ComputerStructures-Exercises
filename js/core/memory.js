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
  let validLineCount = 0;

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
      } else if (!faHit && validLineCount >= g.totalLines) {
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
        validLineCount++;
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
