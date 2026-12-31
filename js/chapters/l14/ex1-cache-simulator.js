/* Exercise 1: Address Split (Tag | Index | Offset) & Associativity Simulator (c14s1v7 - c14s1v10) */
import { el, btn, THEME } from '../../core/dom.js';
import { computeCacheGeometry, splitCacheAddress, simulateCacheAccesses } from '../../core/memory.js';
import { toHex, evalExpr, fmt, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createBitfieldView } from '../../components/bitfield.js';

const GEOM_PRESETS = [
  {
    id: 'dm8',
    label: 'DM 8 words (32B, 1w blk)',
    cacheBytes: 32,
    blockBytes: 4,
    assocMode: '1',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x000000e8,
    trace: 'R 0xE8, R 0xEC, R 0xF0, R 0xE8'
  },
  {
    id: 'dm16_b4',
    label: 'DM 16 words (64B, 4w blk)',
    cacheBytes: 64,
    blockBytes: 16,
    assocMode: '1',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x00000104,
    trace: 'R 0x100, R 0x104, R 0x10C, R 0x120'
  },
  {
    id: 'sa2_1024',
    label: '2-Way 1024B (16B blk)',
    cacheBytes: 1024,
    blockBytes: 16,
    assocMode: '2',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x0000037a,
    trace: 'R 0x37A, R 0x77A, R 0x370, R 0xB7A, R 0x37A'
  },
  {
    id: 'fa8',
    label: 'Fully Assoc 8w (32B, 1w blk)',
    cacheBytes: 32,
    blockBytes: 4,
    assocMode: 'fa',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x0000001c,
    trace: 'R 0x1C, R 0x3C, R 0x1C, R 0x3C'
  },
  {
    id: 'break_pingpong',
    label: 'Break It: DM Ping-Pong Thrashing',
    cacheBytes: 32,
    blockBytes: 4,
    assocMode: '1',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x0000001c,
    trace: 'R 0x1C, R 0x3C, R 0x1C, R 0x3C, R 0x1C, R 0x3C'
  },
  {
    id: 'break_dirty_wb',
    label: 'Break It: Write-Back Dirty Eviction',
    cacheBytes: 32,
    blockBytes: 4,
    assocMode: '1',
    writePolicy: 'write-back',
    replacement: 'lru',
    addr: 0x0000001c,
    trace: 'W 0x1C, R 0x1C, W 0x1C, R 0x3C, R 0x1C'
  }
];

const CAPACITY_OPTIONS = [
  { value: 32, label: '32 B (8 words)' },
  { value: 64, label: '64 B (16 words)' },
  { value: 128, label: '128 B (32 words)' },
  { value: 256, label: '256 B (64 words)' },
  { value: 1024, label: '1024 B (256 words)' }
];

const BLOCK_OPTIONS = [
  { value: 4, label: '4 B (1 word)' },
  { value: 8, label: '8 B (2 words)' },
  { value: 16, label: '16 B (4 words)' }
];

const ASSOC_OPTIONS = [
  { value: '1', label: 'Direct-Mapped (1-way)' },
  { value: '2', label: '2-way Set-Associative' },
  { value: '4', label: '4-way Set-Associative' },
  { value: 'fa', label: 'Fully Associative' }
];

const SPLIT_PROBLEMS = [
  { cacheBytes: 32, blockBytes: 4, ways: 1, addr: 0x000000e8 },
  { cacheBytes: 64, blockBytes: 16, ways: 1, addr: 0x0000014c },
  { cacheBytes: 1024, blockBytes: 16, ways: 2, addr: 0x0000037a },
  { cacheBytes: 256, blockBytes: 8, ways: 2, addr: 0x00000496 },
  { cacheBytes: 128, blockBytes: 16, ways: 2, addr: 0x000002b4 },
  { cacheBytes: 64, blockBytes: 4, ways: 4, addr: 0x000000f8 }
];

const SIM_PROBLEMS = [
  {
    cacheBytes: 32,
    blockBytes: 4,
    ways: 1,
    writePolicy: 'write-back',
    replacement: 'lru',
    accesses: [
      { op: 'R', addr: 0x1c },
      { op: 'R', addr: 0x3c },
      { op: 'R', addr: 0x1c },
      { op: 'R', addr: 0x3c },
      { op: 'R', addr: 0x1c }
    ],
    secondMetric: 'conflictMisses',
    secondLabel: 'Conflict Misses'
  },
  {
    cacheBytes: 32,
    blockBytes: 4,
    ways: 2,
    writePolicy: 'write-back',
    replacement: 'lru',
    accesses: [
      { op: 'R', addr: 0x1c },
      { op: 'R', addr: 0x3c },
      { op: 'R', addr: 0x1c },
      { op: 'R', addr: 0x3c },
      { op: 'R', addr: 0x1c }
    ],
    secondMetric: 'conflictMisses',
    secondLabel: 'Conflict Misses'
  },
  {
    cacheBytes: 32,
    blockBytes: 4,
    ways: 1,
    writePolicy: 'write-back',
    replacement: 'lru',
    accesses: [
      { op: 'W', addr: 0x1c },
      { op: 'R', addr: 0x1c },
      { op: 'R', addr: 0x3c },
      { op: 'W', addr: 0x3c },
      { op: 'R', addr: 0x1c }
    ],
    secondMetric: 'writebackCount',
    secondLabel: 'Write-Backs'
  },
  {
    cacheBytes: 64,
    blockBytes: 16,
    ways: 1,
    writePolicy: 'write-back',
    replacement: 'lru',
    accesses: [
      { op: 'W', addr: 0x00 },
      { op: 'R', addr: 0x08 },
      { op: 'R', addr: 0x40 },
      { op: 'W', addr: 0x44 },
      { op: 'R', addr: 0x00 }
    ],
    secondMetric: 'writebackCount',
    secondLabel: 'Write-Backs'
  },
  {
    cacheBytes: 16,
    blockBytes: 4,
    ways: 2,
    writePolicy: 'write-back',
    replacement: 'lru',
    accesses: [
      { op: 'R', addr: 0x00 },
      { op: 'R', addr: 0x10 },
      { op: 'R', addr: 0x00 },
      { op: 'R', addr: 0x20 },
      { op: 'R', addr: 0x00 }
    ],
    secondMetric: 'conflictMisses',
    secondLabel: 'Conflict Misses'
  }
];

function parseTraceText(text) {
  const rawTokens = String(text || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return { accesses: [], error: 'Enter at least one access such as "R 0x1C, W 0x3C".' };
  }

  const accesses = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    const parts = tok.split(/\s+/);
    let op = 'R';
    let addrStr = parts[0];
    if (parts.length === 2 && /^[rwRW]$/.test(parts[0])) {
      op = parts[0].toUpperCase();
      addrStr = parts[1];
    } else if (parts.length > 2) {
      return { accesses: [], error: `Invalid access token "${tok}". Use "R 0x1C" or "W 0x3C".` };
    }
    try {
      const val = evalExpr(addrStr);
      if (!Number.isInteger(val) || val < 0 || val > 0xffffffff) {
        return { accesses: [], error: `Address out of 32-bit range in "${tok}".` };
      }
      accesses.push({ op, addr: val >>> 0 });
    } catch (e) {
      return { accesses: [], error: `Could not parse address in "${tok}".` };
    }
  }
  return { accesses, error: null };
}

function formatTraceText(accesses) {
  return accesses.map((a) => `${a.op} ${toHex(a.addr)}`).join(', ');
}

function describeAssoc(ways, totalLines) {
  if (ways >= totalLines) return `Fully Associative (${ways}-way)`;
  if (ways === 1) return 'Direct-Mapped (1-way)';
  return `${ways}-way Set-Associative`;
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    cacheBytes: GEOM_PRESETS[0].cacheBytes,
    blockBytes: GEOM_PRESETS[0].blockBytes,
    assocMode: GEOM_PRESETS[0].assocMode,
    writePolicy: GEOM_PRESETS[0].writePolicy,
    replacement: GEOM_PRESETS[0].replacement,
    inspectedAddr: GEOM_PRESETS[0].addr,
    traceText: GEOM_PRESETS[0].trace,
    accesses: parseTraceText(GEOM_PRESETS[0].trace).accesses,
    traceError: null,
    cursor: 0,
    showAllSets: false
  };

  function resolveWays() {
    const totalLines = Math.max(1, state.cacheBytes / state.blockBytes);
    if (state.assocMode === 'fa') return totalLines;
    const requested = Number(state.assocMode) || 1;
    return Math.min(requested, totalLines);
  }

  function currentGeom() {
    return computeCacheGeometry({
      addrBits: 32,
      cacheBytes: state.cacheBytes,
      blockBytes: state.blockBytes,
      ways: resolveWays(),
      wordBytes: 4
    });
  }

  const presetBar = createToggleBar(
    GEOM_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: GEOM_PRESETS[0].id,
      onSelect: (id) => {
        const p = GEOM_PRESETS.find((item) => item.id === id);
        if (!p) return;
        stepper.stop();
        state.cacheBytes = p.cacheBytes;
        state.blockBytes = p.blockBytes;
        state.assocMode = p.assocMode;
        state.writePolicy = p.writePolicy;
        state.replacement = p.replacement;
        state.inspectedAddr = p.addr >>> 0;
        state.traceText = p.trace;
        state.accesses = parseTraceText(p.trace).accesses;
        state.traceError = null;
        state.cursor = 0;
        state.showAllSets = false;
        syncControlsFromState();
        render();
      }
    }
  );

  // Persistent controls mounted once outside dynamic containers
  const capSelect = el(
    'select',
    { 'aria-label': 'Cache data capacity' },
    CAPACITY_OPTIONS.map((o) => el('option', { value: String(o.value), textContent: o.label }))
  );
  const blkSelect = el(
    'select',
    { 'aria-label': 'Block size' },
    BLOCK_OPTIONS.map((o) => el('option', { value: String(o.value), textContent: o.label }))
  );
  const assocSelect = el(
    'select',
    { 'aria-label': 'Associativity' },
    ASSOC_OPTIONS.map((o) => el('option', { value: o.value, textContent: o.label }))
  );
  const wpSelect = el('select', { 'aria-label': 'Write policy' }, [
    el('option', { value: 'write-back', textContent: 'Write-Back (Dirty Bit)' }),
    el('option', { value: 'write-through', textContent: 'Write-Through' })
  ]);
  const repSelect = el('select', { 'aria-label': 'Replacement policy' }, [
    el('option', { value: 'lru', textContent: 'LRU (Least Recently Used)' }),
    el('option', { value: 'fifo', textContent: 'FIFO (First-In, First-Out)' })
  ]);

  const addrInput = el('input', {
    type: 'text',
    className: 'input-md',
    value: toHex(state.inspectedAddr, 32),
    placeholder: '0x000000E8',
    'aria-label': '32-bit hex address to inspect'
  });

  const traceInput = el('input', {
    type: 'text',
    className: 'input-md input-flex-wide',
    value: state.traceText,
    placeholder: 'R 0x1C, R 0x3C, W 0x1C',
    'aria-label': 'Memory access trace'
  });

  const showAllChk = el('input', { type: 'checkbox' });

  function syncControlsFromState() {
    capSelect.value = String(state.cacheBytes);
    blkSelect.value = String(state.blockBytes);

    const totalLines = state.cacheBytes / state.blockBytes;
    Array.from(assocSelect.options).forEach((opt) => {
      if (opt.value !== 'fa') {
        opt.disabled = Number(opt.value) > totalLines;
      }
    });
    if (state.assocMode !== 'fa' && Number(state.assocMode) > totalLines) {
      state.assocMode = 'fa';
    }
    assocSelect.value = state.assocMode;

    wpSelect.value = state.writePolicy;
    repSelect.value = state.replacement;
    repSelect.disabled = resolveWays() === 1;
    addrInput.value = toHex(state.inspectedAddr, 32);
    traceInput.value = state.traceText;
    showAllChk.checked = state.showAllSets;
  }

  function onGeometryChange() {
    stepper.stop();
    presetBar.setActive(null);
    state.cacheBytes = Number(capSelect.value);
    state.blockBytes = Number(blkSelect.value);
    state.assocMode = assocSelect.value;
    state.writePolicy = wpSelect.value;
    state.replacement = repSelect.value;
    state.cursor = Math.min(state.cursor, state.accesses.length);
    syncControlsFromState();
    render();
  }

  capSelect.addEventListener('change', onGeometryChange);
  blkSelect.addEventListener('change', onGeometryChange);
  assocSelect.addEventListener('change', onGeometryChange);
  wpSelect.addEventListener('change', onGeometryChange);
  repSelect.addEventListener('change', onGeometryChange);

  addrInput.addEventListener('input', () => {
    try {
      const val = evalExpr(addrInput.value);
      if (Number.isInteger(val) && val >= 0 && val <= 0xffffffff) {
        state.inspectedAddr = val >>> 0;
        presetBar.setActive(null);
        render();
      }
    } catch (e) {
      // Wait for complete valid address while typing
    }
  });

  function applyTraceFromInput() {
    stepper.stop();
    const parsed = parseTraceText(traceInput.value);
    state.traceText = traceInput.value;
    if (parsed.error) {
      state.traceError = parsed.error;
    } else {
      state.traceError = null;
      state.accesses = parsed.accesses;
      state.cursor = 0;
      if (state.accesses.length > 0) {
        state.inspectedAddr = state.accesses[0].addr;
        addrInput.value = toHex(state.inspectedAddr, 32);
      }
    }
    presetBar.setActive(null);
    render();
  }

  traceInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyTraceFromInput();
  });

  showAllChk.addEventListener('change', () => {
    state.showAllSets = showAllChk.checked;
    render();
  });

  function appendAccess(op) {
    stepper.stop();
    state.accesses = [...state.accesses, { op, addr: state.inspectedAddr >>> 0 }];
    state.traceText = formatTraceText(state.accesses);
    state.traceError = null;
    traceInput.value = state.traceText;
    presetBar.setActive(null);
    render();
  }

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 650,
    onStep: () => {
      if (state.cursor < state.accesses.length) {
        state.cursor++;
        state.inspectedAddr = state.accesses[state.cursor - 1].addr;
        addrInput.value = toHex(state.inspectedAddr, 32);
        if (state.cursor >= state.accesses.length) stepper.stop();
        render();
      } else {
        stepper.stop();
        render();
      }
    },
    onBack: () => {
      stepper.stop();
      if (state.cursor > 0) {
        state.cursor--;
        if (state.cursor > 0) {
          state.inspectedAddr = state.accesses[state.cursor - 1].addr;
          addrInput.value = toHex(state.inspectedAddr, 32);
        }
        render();
      }
    },
    onReset: () => {
      state.cursor = 0;
      if (state.accesses.length > 0) {
        state.inspectedAddr = state.accesses[0].addr;
        addrInput.value = toHex(state.inspectedAddr, 32);
      }
      render();
    }
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Cache Geometry, Replacement & Write Strategy' }),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Capacity:', capSelect]),
      el('label', { className: 'inline-label' }, ['Block Size:', blkSelect]),
      el('label', { className: 'inline-label' }, ['Associativity:', assocSelect]),
      el('label', { className: 'inline-label' }, ['Write Policy:', wpSelect]),
      el('label', { className: 'inline-label' }, ['Replacement:', repSelect])
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Inspect Address:', addrInput]),
      btn('Append Read (R)', () => appendAccess('R')),
      btn('Append Write (W)', () => appendAccess('W'))
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Access Trace:', traceInput]),
      btn('Apply Trace', applyTraceFromInput, { variant: 'primary' }),
      stepper.el
    ])
  ]);

  const bitfieldHost = el('div');
  const bitfieldSubtitle = el('div', { className: 'text-sm text-muted mb-sm' });
  const bitfieldPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: '32-Bit Address Inspector (click any bit to flip)' }),
    bitfieldSubtitle,
    bitfieldHost
  ]);

  const stepBanner = el('div', { className: 'mono-block mb-sm' });
  const setTableHost = el('div', { className: 'cache-set-table-wrap' });
  const setToggleWrap = el('div', { className: 'toolbar mt-xs' }, [
    el('label', { className: 'inline-label' }, [showAllChk, 'Show all empty sets when > 16 sets'])
  ]);
  const cachePanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Live Cache Set / Way Array' }),
    stepBanner,
    setTableHost,
    setToggleWrap
  ]);

  const traceLogHost = el('div', { className: 'cache-set-table-wrap mt-sm' });
  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function renderBitfield(geom, parts) {
    const fields = [];
    if (geom.tagBits > 0) {
      fields.push({
        name: 'TAG',
        hi: geom.fields.tag[0],
        lo: geom.fields.tag[1],
        color: THEME.amber,
        valueText: `${geom.tagBits}b`
      });
    }
    if (geom.indexBits > 0) {
      fields.push({
        name: 'INDEX',
        hi: geom.fields.index[0],
        lo: geom.fields.index[1],
        color: THEME.blue,
        valueText: `Set ${parts.index} of ${geom.numSets}`
      });
    }
    if (geom.offsetBits > 0) {
      const offNote =
        geom.wordOffsetBits > 0
          ? `wordOff=${parts.wordOffset}, byteOff=${parts.byteOffset}`
          : `byteOff=${parts.byteOffset} (4B word)`;
      fields.push({
        name: 'OFFSET',
        hi: geom.fields.offset[0],
        lo: geom.fields.offset[1],
        color: THEME.green,
        valueText: offNote
      });
    }

    bitfieldSubtitle.textContent =
      geom.indexBits === 0
        ? `Fully Associative: 1 set (0 Index bits) · ${geom.wordOffsetBits} word-offset + ${geom.byteOffsetBits} byte-offset bits.`
        : `Set-indexed lookup: ${geom.tagBits}-bit Tag | ${geom.indexBits}-bit Index (${geom.numSets} sets) | ${geom.offsetBits}-bit Offset (${geom.wordOffsetBits} word + ${geom.byteOffsetBits} byte).`;

    bitfieldHost.innerHTML = '';
    bitfieldHost.append(
      createBitfieldView({
        width: 32,
        value: state.inspectedAddr,
        fields,
        interactive: true,
        onToggleBit: (pos) => {
          state.inspectedAddr = (state.inspectedAddr ^ (1 << pos)) >>> 0;
          addrInput.value = toHex(state.inspectedAddr, 32);
          presetBar.setActive(null);
          render();
        }
      })
    );
  }

  function renderCacheTable(geom, sim, parts) {
    const lastStep = state.cursor > 0 ? sim.steps[state.cursor - 1] : null;
    const activeSet = lastStep ? lastStep.index : parts.index;

    stepBanner.innerHTML = '';
    if (state.traceError) {
      stepBanner.append(el('span', { className: 'badge-err', textContent: 'TRACE ERROR' }), ' ', state.traceError);
    } else if (!lastStep) {
      stepBanner.append(
        el('span', { className: 'badge-warn', textContent: `STEP 0 / ${state.accesses.length}` }),
        ` Initial cold cache: all ${geom.totalLines} lines empty (V=0, D=0). Inspected address ${toHex(state.inspectedAddr)} maps to Set ${parts.index}.`
      );
    } else {
      const outcomeBadge = lastStep.hit
        ? el('span', { className: 'badge-ok', textContent: `HIT · Way ${lastStep.way}` })
        : el('span', {
            className: 'badge-err',
            textContent: `MISS (${lastStep.missType}) · Way ${lastStep.way}`
          });
      const details = [` Step ${state.cursor}/${state.accesses.length}: ${lastStep.op} ${toHex(lastStep.addr)} (Tag=${toHex(lastStep.tag)}, Set=${lastStep.index}, Off=${lastStep.offset})`];
      if (lastStep.evicted) {
        details.push(
          ` · Evicted Tag=${toHex(lastStep.evicted.tag)} (${toHex(lastStep.evicted.blockAddr)})${
            lastStep.writeback ? ' -> DIRTY WRITE-BACK TO DRAM!' : ' (clean)'
          }`
        );
      } else if (lastStep.writeThrough) {
        details.push(' · Write-Through to DRAM');
      } else if (lastStep.op === 'W' && state.writePolicy === 'write-back') {
        details.push(' · Set D=1');
      }
      stepBanner.append(outcomeBadge, ...details);
    }

    const totalSets = geom.numSets;
    setToggleWrap.classList.toggle('hidden', totalSets <= 16);

    const visibleSetIndices = [];
    for (let s = 0; s < totalSets; s++) {
      const hasValid = sim.finalSets[s].some((l) => l.valid);
      if (totalSets <= 16 || state.showAllSets || hasValid || s === activeSet) {
        visibleSetIndices.push(s);
      }
    }

    const tbl = el('table', { className: 'cache-set-table' });
    const hdrRow = el('tr', null, [
      el('th', { textContent: 'Set' }),
      ...Array.from({ length: geom.ways }, (_, w) => el('th', { textContent: `Way ${w}` }))
    ]);
    tbl.append(el('thead', null, [hdrRow]));

    const tbody = el('tbody');
    visibleSetIndices.forEach((s) => {
      const row = el('tr');
      const setLabel = s === activeSet ? `Set ${s} \u25c0` : `Set ${s}`;
      row.append(el('th', { textContent: setLabel, className: s === activeSet ? 'cell-highlight' : '' }));

      sim.finalSets[s].forEach((line, w) => {
        const cellClasses = ['cache-way-cell'];
        const isTarget = lastStep && lastStep.index === s && lastStep.way === w;
        if (isTarget) {
          if (lastStep.hit) cellClasses.push('cache-way-hit');
          else if (lastStep.evicted) cellClasses.push('cache-way-evict');
          else cellClasses.push('cache-way-miss');
        } else if (!line.valid) {
          cellClasses.push('cache-way-empty');
        } else if (line.dirty) {
          cellClasses.push('cache-way-dirty');
        } else {
          cellClasses.push('cache-way-valid');
        }

        if (!line.valid) {
          row.append(
            el('td', null, [
              el('div', { className: cellClasses.join(' ') }, [
                el('div', { className: 'fw-bold', textContent: 'V=0 · Empty' }),
                el('div', { className: 'cache-way-meta', textContent: 'D=0 · Tag=—' })
              ])
            ])
          );
          return;
        }

        const ageLabel = state.replacement === 'fifo' ? `In:#${line.insertedAt + 1}` : `LRU:#${line.lastUsed + 1}`;
        const statusBadges = [
          el('span', { className: 'badge-ok', textContent: 'V=1' }),
          el('span', {
            className: line.dirty ? 'badge-warn' : 'badge-ok',
            textContent: `D=${line.dirty ? 1 : 0}`
          })
        ];
        if (isTarget) {
          statusBadges.push(
            el('span', {
              className: lastStep.hit ? 'badge-ok' : 'badge-err',
              textContent: lastStep.hit ? 'HIT' : lastStep.evicted ? 'EVICT+FILL' : 'FILL'
            })
          );
        }

        row.append(
          el('td', null, [
            el('div', { className: cellClasses.join(' ') }, [
              el('div', { className: 'cache-way-meta' }, statusBadges),
              el('div', {
                className: 'fw-bold',
                textContent: `Tag ${toHex(line.tag)} · Blk ${toHex(line.blockAddr)}`
              }),
              el('div', { className: 'cache-way-meta text-muted' }, [
                geom.ways > 1 ? ageLabel : 'Direct-Mapped'
              ])
            ])
          ])
        );
      });

      tbody.append(row);
    });

    if (totalSets > 16 && !state.showAllSets && visibleSetIndices.length < totalSets) {
      const omitted = totalSets - visibleSetIndices.length;
      tbody.append(
        el('tr', null, [
          el('td', {
            colspan: String(geom.ways + 1),
            className: 'text-muted text-sm',
            textContent: `(${omitted} empty sets hidden — check "Show all empty sets" above to expand all ${totalSets} sets)`
          })
        ])
      );
    }

    tbl.append(tbody);
    setTableHost.innerHTML = '';
    setTableHost.append(tbl);
  }

  function renderTraceTable(sim) {
    traceLogHost.innerHTML = '';
    if (state.accesses.length === 0) return;

    const fullPreview = simulateCacheAccesses({
      geom: sim.geom,
      writePolicy: state.writePolicy,
      replacement: state.replacement,
      accesses: state.accesses
    });

    const rows = fullPreview.steps.map((st, idx) => {
      const executed = idx < state.cursor;
      const isCurrent = idx === state.cursor - 1;
      const rowCls = isCurrent ? 'asm-row-active' : executed ? '' : 'text-muted';
      const outcomeNode = executed
        ? el('span', {
            className: st.hit ? 'badge-ok' : 'badge-err',
            textContent: st.hit ? 'HIT' : `MISS (${st.missType})`
          })
        : el('span', { className: 'text-muted', textContent: 'pending' });

      let memAction = '—';
      if (executed) {
        if (st.writeback) memAction = `Write-Back ${toHex(st.evicted.blockAddr)} (D=1)`;
        else if (st.evicted) memAction = `Evict ${toHex(st.evicted.blockAddr)} (clean)`;
        else if (st.writeThrough) memAction = 'Write-Through to DRAM';
        else if (st.op === 'W' && state.writePolicy === 'write-back') memAction = 'Mark D=1';
      }

      return [
        { className: rowCls, text: String(idx + 1) },
        { className: `${rowCls} mono fw-bold`, textContent: `${st.op} ${toHex(st.addr)}`, text: `${st.op} ${toHex(st.addr)}` },
        { className: `${rowCls} mono`, text: `${toHex(st.tag)} / ${st.index} / ${st.offset}` },
        outcomeNode,
        { className: rowCls, text: executed ? `Way ${st.way}` : '—' },
        { className: rowCls, text: memAction }
      ];
    });

    traceLogHost.append(
      createDataTable({
        headers: ['#', 'Access', 'Tag / Set / Off', 'Outcome', 'Way', 'Eviction / DRAM Action'],
        rows
      })
    );
  }

  function render() {
    const geom = currentGeom();
    const parts = splitCacheAddress(state.inspectedAddr, geom);
    const activeAccesses = state.accesses.slice(0, state.cursor);
    const sim = simulateCacheAccesses({
      geom,
      writePolicy: state.writePolicy,
      replacement: state.replacement,
      accesses: activeAccesses
    });

    stepper.sync({
      stepLabel: state.cursor >= state.accesses.length ? 'Done' : `Step (${state.cursor}/${state.accesses.length})`,
      stepDisabled: state.cursor >= state.accesses.length || state.accesses.length === 0,
      backDisabled: state.cursor <= 0,
      playDisabled: state.accesses.length === 0,
      atEnd: state.cursor >= state.accesses.length
    });

    renderBitfield(geom, parts);
    renderCacheTable(geom, sim, parts);
    renderTraceTable(sim);

    const blkAddr = Number((BigInt(parts.addr) >> BigInt(geom.offsetBits)) << BigInt(geom.offsetBits));
    const lines = [
      `$32 = |\\text{Tag}| + |\\text{Index}| + |\\text{Offset}| = ${geom.tagBits} + ${geom.indexBits} + ${geom.offsetBits}\\text{ bits}$` +
        (geom.wordOffsetBits > 0
          ? ` ($|\\text{Offset}| = ${geom.wordOffsetBits}\\text{ word} + ${geom.byteOffsetBits}\\text{ byte}$)`
          : ` ($|\\text{Offset}| = ${geom.byteOffsetBits}\\text{ byte}$)`),
      `$\\text{numSets} = \\frac{${geom.cacheBytes}\\text{ B}}{${geom.blockBytes}\\text{ B} \\cdot ${geom.ways}} = ${geom.numSets}$` +
        ` $\\implies$ $\\text{${toHex(parts.addr)}}$: $\\text{Tag} = \\text{${toHex(parts.tag)}}$, $\\text{Index} = ${parts.index}$, $\\text{Offset} = ${parts.offset}$ (Block $\\text{${toHex(blkAddr)}}$)`
    ];

    if (state.cursor > 0) {
      const hitPct = fmt(sim.hitRate * 100, 1);
      const missPct = fmt(sim.missRate * 100, 1);
      lines.push(
        `$\\text{Accesses} = ${sim.hits}\\text{ hits} + (${sim.compulsoryMisses}\\text{ comp} + ${sim.conflictMisses}\\text{ conf} + ${sim.capacityMisses}\\text{ cap}) = ${state.cursor}$` +
          ` $\\implies \\text{Hit Rate} = ${hitPct}\\%,\\; \\text{Miss Rate} = ${missPct}\\%$`
      );
    } else {
      lines.push('Step through the trace to accumulate Hits and 3Cs Misses (Compulsory + Conflict + Capacity).');
    }

    formulaBox.update(lines);

    const tagMetaBitsPerLine = geom.tagBits + 1 + (state.writePolicy === 'write-back' ? 1 : 0);
    const dataBitsPerLine = geom.blockBytes * 8;
    const overheadPct = fmt((tagMetaBitsPerLine / (tagMetaBitsPerLine + dataBitsPerLine)) * 100, 1);

    const lastStep = state.cursor > 0 ? sim.steps[state.cursor - 1] : null;
    const lastOutcome = !lastStep
      ? `Ready (${state.accesses.length} accesses)`
      : lastStep.hit
        ? `HIT in Set ${lastStep.index}, Way ${lastStep.way}`
        : `MISS (${lastStep.missType})${lastStep.writeback ? ' · Dirty WB' : ''}`;

    stats.update([
      { label: 'Organization', value: `${geom.totalLines} lines · ${describeAssoc(geom.ways, geom.totalLines)}` },
      { label: 'SRAM Tag/V/D Overhead', value: `${tagMetaBitsPerLine}b / line (${overheadPct}%)` },
      { label: 'DRAM Write Traffic', value: `WB: ${sim.writebackCount} · WT: ${sim.writeThroughCount}` },
      { label: 'Trace Status', value: lastOutcome }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['addr_split', 'cache_sim'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const p1 = pickRandom(SPLIT_PROBLEMS);
    const g1 = computeCacheGeometry({
      addrBits: 32,
      cacheBytes: p1.cacheBytes,
      blockBytes: p1.blockBytes,
      ways: p1.ways,
      wordBytes: 4
    });
    const split1 = splitCacheAddress(p1.addr, g1);

    const tagInp = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 0x1' });
    const idxInp = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 7' });
    const offInp = el('input', { type: 'text', className: 'input-sm', placeholder: 'e.g. 0' });

    const p2 = pickRandom(SIM_PROBLEMS);
    const g2 = computeCacheGeometry({
      addrBits: 32,
      cacheBytes: p2.cacheBytes,
      blockBytes: p2.blockBytes,
      ways: p2.ways,
      wordBytes: 4
    });
    const sim2 = simulateCacheAccesses({
      geom: g2,
      writePolicy: p2.writePolicy,
      replacement: p2.replacement,
      accesses: p2.accesses
    });

    const hitsInp = el('input', { type: 'text', className: 'input-xs', placeholder: 'Hits' });
    const secInp = el('input', { type: 'text', className: 'input-xs', placeholder: p2.secondLabel });

    challenges.setItems([
      {
        key: 'addr_split',
        prompt: `1) In a ${p1.cacheBytes}B (${p1.cacheBytes / 4}-word) ${describeAssoc(
          p1.ways,
          g1.totalLines
        )} cache with ${p1.blockBytes}B (${p1.blockBytes / 4}-word) blocks, slice 32-bit address ${toHex(
          p1.addr,
          32
        )} into Tag, Index, and Offset values (decimal or 0x hex):`,
        controls: [
          el('label', { className: 'inline-label' }, ['Tag:', tagInp]),
          el('label', { className: 'inline-label' }, ['Index:', idxInp]),
          el('label', { className: 'inline-label' }, ['Offset:', offInp])
        ],
        buttonText: 'Check Address Split',
        check: () => {
          let gotTag;
          let gotIdx;
          let gotOff;
          try {
            gotTag = evalExpr(tagInp.value);
            gotIdx = evalExpr(idxInp.value);
            gotOff = evalExpr(offInp.value);
          } catch (e) {
            return { ok: false, msg: 'Enter valid integers or hex literals (e.g. 0x1, 7, 0) in all three fields.' };
          }
          if (gotTag === split1.tag && gotIdx === split1.index && gotOff === split1.offset) {
            return {
              ok: true,
              msg: `Correct! ${g1.tagBits}b Tag = ${toHex(split1.tag)} (${split1.tag}), ${g1.indexBits}b Index = ${split1.index}, ${g1.offsetBits}b Offset = ${split1.offset}.`
            };
          }
          return {
            ok: false,
            msg: `Check bit widths: Offset = log2(${p1.blockBytes}) = ${g1.offsetBits}b, Index = log2(${g1.numSets}) = ${g1.indexBits}b, Tag = remaining ${g1.tagBits}b.`
          };
        }
      },
      {
        key: 'cache_sim',
        prompt: `2) Starting with an empty ${p2.cacheBytes}B ${describeAssoc(p2.ways, g2.totalLines)} cache (${
          p2.blockBytes
        }B blocks, ${p2.writePolicy}, ${p2.replacement.toUpperCase()}), run [${formatTraceText(
          p2.accesses
        )}]. Enter total Hits and ${p2.secondLabel}:`,
        controls: [
          el('label', { className: 'inline-label' }, ['Hits:', hitsInp]),
          el('label', { className: 'inline-label' }, [`${p2.secondLabel}:`, secInp])
        ],
        buttonText: 'Check Simulation',
        check: () => {
          let gotHits;
          let gotSec;
          try {
            gotHits = evalExpr(hitsInp.value);
            gotSec = evalExpr(secInp.value);
          } catch (e) {
            return { ok: false, msg: 'Enter integer counts for both Hits and ' + p2.secondLabel + '.' };
          }
          const expectedSec = sim2[p2.secondMetric];
          if (gotHits === sim2.hits && gotSec === expectedSec) {
            return {
              ok: true,
              msg: `Correct! Hits = ${sim2.hits}, ${p2.secondLabel} = ${expectedSec} (Misses: ${sim2.misses}, Compulsory: ${sim2.compulsoryMisses}, Conflict: ${sim2.conflictMisses}, Write-Backs: ${sim2.writebackCount}).`
            };
          }
          return {
            ok: false,
            msg: `Not quite (got Hits=${gotHits}, ${p2.secondLabel}=${gotSec}). Trace each address's Index (${g2.indexBits}b) and Tag (${g2.tagBits}b); remember write-back sets D=1 on writes and writes back only when a dirty line is evicted.`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, bitfieldPanel, cachePanel, traceLogHost, formulaBox.el, stats.el, challenges.el);
  syncControlsFromState();
  render();
  pickChallenges();
}
