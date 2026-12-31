/* Exercise 1: MMU, Page Table & TLB Translation Stepper (c16s1v2 - c16s1v6) */
import { el, btn, THEME } from '../../core/dom.js';
import { computeVmGeometry, splitVirtualAddress, translateVirtualAddress } from '../../core/memory.js';
import { toHex, evalExpr, checkNumeric, fmt, pickRandom } from '../../core/math.js';
import {
  createFormulaBox,
  createStatCards,
  createDataTable,
  createStepperControls,
  createToggleBar,
  createChallengeGroup
} from '../../components/ui.js';
import { createBitfieldView } from '../../components/bitfield.js';

const VM_PRESETS = [
  {
    id: 'compact_16',
    label: 'Compact 16b VA / 14b PA / 1KB (p=10)',
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    flagBits: 3,
    va: 0x1a2b,
    write: false,
    context: 0,
    useContextInTlb: true,
    flushTlb: false
  },
  {
    id: 'classic_32',
    label: 'Classic 32b VA / 30b PA / 4KB (p=12)',
    vaBits: 32,
    paBits: 30,
    pageBits: 12,
    flagBits: 3,
    va: 0x00004180,
    write: false,
    context: 1,
    useContextInTlb: true,
    flushTlb: false
  },
  {
    id: 'large_16k',
    label: 'Large-Page 32b VA / 16KB (p=14)',
    vaBits: 32,
    paBits: 30,
    pageBits: 14,
    flagBits: 3,
    va: 0x0001c040,
    write: false,
    context: 1,
    useContextInTlb: true,
    flushTlb: false
  },
  {
    id: 'break_page_fault',
    label: 'Break It: Page Fault (R=0)',
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    flagBits: 3,
    va: 0x1500,
    write: false,
    context: 0,
    useContextInTlb: true,
    flushTlb: false
  },
  {
    id: 'break_prot_fault',
    label: 'Break It: Write-Protection Trap',
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    flagBits: 3,
    va: 0x0480,
    write: true,
    context: 0,
    useContextInTlb: true,
    flushTlb: false
  },
  {
    id: 'break_stale_tlb',
    label: 'Break It: Stale TLB Across Context Switch',
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    flagBits: 3,
    va: 0x1a2b,
    write: false,
    context: 1,
    useContextInTlb: false,
    flushTlb: false
  }
];

const VA_BITS_OPTIONS = [12, 16, 20, 24, 32];
const PA_BITS_OPTIONS = [11, 14, 16, 20, 30, 32];
const PAGE_BITS_OPTIONS = [
  { value: 8, label: 'p = 8 (256 B)' },
  { value: 10, label: 'p = 10 (1 KB)' },
  { value: 12, label: 'p = 12 (4 KB)' },
  { value: 14, label: 'p = 14 (16 KB)' }
];
const FLAG_BITS_OPTIONS = [
  { value: 2, label: '2 bits (R, D)' },
  { value: 3, label: '3 bits (R, D, RO)' },
  { value: 4, label: '4 bits (R, D, RO, U)' }
];

const CONTEXT_PAGE_TABLES = {
  0: {
    0: { resident: 0, dirty: 0, readOnly: false, ppn: null, role: 'Null-guard page' },
    1: { resident: 1, dirty: 0, readOnly: true, ppn: 2, role: 'Code (.text)' },
    2: { resident: 1, dirty: 0, readOnly: true, ppn: 4, role: 'Shared library' },
    3: { resident: 0, dirty: 0, readOnly: false, ppn: 5, role: 'Swapped out' },
    4: { resident: 1, dirty: 1, readOnly: false, ppn: 5, role: 'Heap (dirty)' },
    5: { resident: 0, dirty: 0, readOnly: false, ppn: null, role: 'Unloaded stack' },
    6: { resident: 1, dirty: 0, readOnly: false, ppn: 9, role: 'Data (.data)' },
    7: { resident: 1, dirty: 0, readOnly: false, ppn: 1, role: 'Stack' }
  },
  1: {
    0: { resident: 0, dirty: 0, readOnly: false, ppn: null, role: 'Null-guard page' },
    1: { resident: 1, dirty: 0, readOnly: true, ppn: 6, role: 'Code (.text)' },
    2: { resident: 1, dirty: 0, readOnly: true, ppn: 10, role: 'Shared library' },
    3: { resident: 1, dirty: 0, readOnly: false, ppn: 11, role: 'Static data' },
    4: { resident: 1, dirty: 1, readOnly: false, ppn: 12, role: 'Heap (dirty)' },
    5: { resident: 0, dirty: 0, readOnly: false, ppn: null, role: 'Unloaded stack' },
    6: { resident: 1, dirty: 0, readOnly: false, ppn: 3, role: 'Data (.data)' },
    7: { resident: 1, dirty: 0, readOnly: false, ppn: 8, role: 'Stack' }
  }
};

const DEFAULT_TLB_ENTRIES = [
  { valid: true, context: 0, vpn: 6, ppn: 9, readOnly: false },
  { valid: true, context: 0, vpn: 1, ppn: 2, readOnly: true },
  { valid: true, context: 0, vpn: 4, ppn: 5, readOnly: false },
  { valid: true, context: 1, vpn: 7, ppn: 8, readOnly: false }
];

const PT_CHALLENGE_PROBLEMS = [
  { vaBits: 16, paBits: 14, pageBits: 10, flagBits: 2 },
  { vaBits: 32, paBits: 30, pageBits: 12, flagBits: 2 },
  { vaBits: 32, paBits: 30, pageBits: 14, flagBits: 3 },
  { vaBits: 20, paBits: 18, pageBits: 10, flagBits: 2 },
  { vaBits: 24, paBits: 20, pageBits: 12, flagBits: 4 }
];

const TRANSLATE_CHALLENGE_PROBLEMS = [
  {
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    va: 0x1a2b,
    write: false,
    context: 0,
    useContextInTlb: true,
    tlb: [{ valid: true, context: 0, vpn: 6, ppn: 9, readOnly: false }],
    pageTable: { 6: { resident: 1, ppn: 9, readOnly: false } }
  },
  {
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    va: 0x1a2b,
    write: false,
    context: 1,
    useContextInTlb: true,
    tlb: [{ valid: true, context: 0, vpn: 6, ppn: 9, readOnly: false }],
    pageTable: { 6: { resident: 1, ppn: 3, readOnly: false } }
  },
  {
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    va: 0x1a2b,
    write: false,
    context: 1,
    useContextInTlb: false,
    tlb: [{ valid: true, context: 0, vpn: 6, ppn: 9, readOnly: false }],
    pageTable: { 6: { resident: 1, ppn: 3, readOnly: false } }
  },
  {
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    va: 0x1540,
    write: false,
    context: 0,
    useContextInTlb: true,
    tlb: [{ valid: true, context: 0, vpn: 6, ppn: 9, readOnly: false }],
    pageTable: {
      5: { resident: 0, ppn: 4, readOnly: false },
      6: { resident: 1, ppn: 9, readOnly: false }
    }
  },
  {
    vaBits: 16,
    paBits: 14,
    pageBits: 10,
    va: 0x0480,
    write: true,
    context: 0,
    useContextInTlb: true,
    tlb: [{ valid: true, context: 0, vpn: 1, ppn: 2, readOnly: true }],
    pageTable: { 1: { resident: 1, ppn: 2, readOnly: true } }
  },
  {
    vaBits: 12,
    paBits: 11,
    pageBits: 8,
    va: 0x2c8,
    write: false,
    context: 0,
    useContextInTlb: true,
    tlb: [],
    pageTable: { 2: { resident: 1, ppn: 4, readOnly: false } }
  }
];

function formatBytesHuman(bytes) {
  if (bytes >= 1048576 && bytes % 1048576 === 0) return `${bytes / 1048576} MB`;
  if (bytes >= 1024 && bytes % 1024 === 0) return `${bytes / 1024} KB`;
  return `${bytes} B`;
}

function cloneDefaultTlb() {
  return DEFAULT_TLB_ENTRIES.map((e) => ({ ...e }));
}

function maskToWidth(valBig, width) {
  const mask = (1n << BigInt(width)) - 1n;
  const masked = valBig & mask;
  return Number(masked) >>> 0;
}

function classifyOutcome(res) {
  if (!res.ok) return res.fault;
  if (res.staleTlbHit) return 'STALE_TLB_HIT';
  return 'OK';
}

function describeTlbSummary(tlb) {
  if (!tlb || tlb.length === 0) return 'Empty';
  return tlb
    .map((e) => `(CTX ${e.context}, VPN ${toHex(e.vpn)} -> PPN ${toHex(e.ppn)}${e.readOnly ? ', RO' : ''})`)
    .join('; ');
}

function describePtSummary(pageTable) {
  return Object.entries(pageTable)
    .map(([vpn, pte]) => {
      const ppnStr = pte.ppn === null || pte.ppn === undefined ? '—' : toHex(pte.ppn);
      return `VPN ${toHex(Number(vpn))}: R=${pte.resident}, RO=${pte.readOnly ? 1 : 0}, PPN=${ppnStr}`;
    })
    .join('; ');
}

export function initEx1({ markDone }) {
  const root = document.getElementById('ex1-root');
  if (!root) return;

  const state = {
    vaBits: VM_PRESETS[0].vaBits,
    paBits: VM_PRESETS[0].paBits,
    pageBits: VM_PRESETS[0].pageBits,
    flagBits: VM_PRESETS[0].flagBits,
    va: VM_PRESETS[0].va,
    write: VM_PRESETS[0].write,
    context: VM_PRESETS[0].context,
    useContextInTlb: VM_PRESETS[0].useContextInTlb,
    tlb: cloneDefaultTlb(),
    step: 0
  };

  function currentGeom() {
    return computeVmGeometry({
      vaBits: state.vaBits,
      paBits: state.paBits,
      pageBits: state.pageBits,
      flagBits: state.flagBits
    });
  }

  const presetBar = createToggleBar(
    VM_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    {
      initialValue: VM_PRESETS[0].id,
      onSelect: (id) => {
        const p = VM_PRESETS.find((item) => item.id === id);
        if (!p) return;
        stepper.stop();
        state.vaBits = p.vaBits;
        state.paBits = p.paBits;
        state.pageBits = p.pageBits;
        state.flagBits = p.flagBits;
        state.va = p.va >>> 0;
        state.write = p.write;
        state.context = p.context;
        state.useContextInTlb = p.useContextInTlb;
        state.tlb = p.flushTlb ? [] : cloneDefaultTlb();
        state.step = 0;
        syncControlsFromState();
        render();
      }
    }
  );

  // Persistent controls mounted once outside dynamic containers
  const vaBitsSelect = el(
    'select',
    { 'aria-label': 'Virtual address width in bits' },
    VA_BITS_OPTIONS.map((w) => el('option', { value: String(w), textContent: `${w}-bit VA` }))
  );
  const paBitsSelect = el(
    'select',
    { 'aria-label': 'Physical address width in bits' },
    PA_BITS_OPTIONS.map((w) => el('option', { value: String(w), textContent: `${w}-bit PA` }))
  );
  const pageBitsSelect = el(
    'select',
    { 'aria-label': 'Page offset bits p' },
    PAGE_BITS_OPTIONS.map((o) => el('option', { value: String(o.value), textContent: o.label }))
  );
  const flagBitsSelect = el(
    'select',
    { 'aria-label': 'PTE flag bits' },
    FLAG_BITS_OPTIONS.map((o) => el('option', { value: String(o.value), textContent: o.label }))
  );

  const vaInput = el('input', {
    type: 'text',
    className: 'input-md',
    value: toHex(state.va, state.vaBits),
    placeholder: '0x1A2B',
    'aria-label': 'Virtual address in hex or decimal'
  });

  const rwSelect = el('select', { 'aria-label': 'Access operation Read or Write' }, [
    el('option', { value: 'R', textContent: 'Read (LD)' }),
    el('option', { value: 'W', textContent: 'Write (ST)' })
  ]);

  const ctxSelect = el('select', { 'aria-label': 'Active process context' }, [
    el('option', { value: '0', textContent: 'CTX 0 (Process A)' }),
    el('option', { value: '1', textContent: 'CTX 1 (Process B)' })
  ]);

  const tlbTagSelect = el('select', { 'aria-label': 'TLB hardware context tagging' }, [
    el('option', { value: 'on', textContent: 'TLB Context-Tagging ON' }),
    el('option', { value: 'off', textContent: 'TLB Context-Tagging OFF' })
  ]);

  function syncControlsFromState() {
    Array.from(vaBitsSelect.options).forEach((opt) => {
      opt.disabled = Number(opt.value) <= state.pageBits;
    });
    if (state.vaBits <= state.pageBits) {
      state.vaBits = VA_BITS_OPTIONS.find((w) => w > state.pageBits) || 32;
    }

    Array.from(paBitsSelect.options).forEach((opt) => {
      opt.disabled = Number(opt.value) <= state.pageBits;
    });
    if (state.paBits <= state.pageBits) {
      state.paBits = PA_BITS_OPTIONS.find((w) => w > state.pageBits) || 30;
    }

    state.va = maskToWidth(BigInt(state.va), state.vaBits);

    vaBitsSelect.value = String(state.vaBits);
    paBitsSelect.value = String(state.paBits);
    pageBitsSelect.value = String(state.pageBits);
    flagBitsSelect.value = String(state.flagBits);
    vaInput.value = toHex(state.va, state.vaBits);
    rwSelect.value = state.write ? 'W' : 'R';
    ctxSelect.value = String(state.context);
    tlbTagSelect.value = state.useContextInTlb ? 'on' : 'off';
  }

  function onGeomControlChange() {
    stepper.stop();
    presetBar.setActive(null);
    state.pageBits = Number(pageBitsSelect.value);
    state.vaBits = Number(vaBitsSelect.value);
    state.paBits = Number(paBitsSelect.value);
    state.flagBits = Number(flagBitsSelect.value);
    syncControlsFromState();
    render();
  }

  vaBitsSelect.addEventListener('change', onGeomControlChange);
  paBitsSelect.addEventListener('change', onGeomControlChange);
  pageBitsSelect.addEventListener('change', onGeomControlChange);
  flagBitsSelect.addEventListener('change', onGeomControlChange);

  vaInput.addEventListener('input', () => {
    try {
      const val = evalExpr(vaInput.value);
      if (Number.isInteger(val) && val >= 0) {
        state.va = maskToWidth(BigInt(val), state.vaBits);
        presetBar.setActive(null);
        render();
      }
    } catch (e) {
      // Wait for complete valid address while typing
    }
  });

  rwSelect.addEventListener('change', () => {
    state.write = rwSelect.value === 'W';
    presetBar.setActive(null);
    render();
  });

  ctxSelect.addEventListener('change', () => {
    state.context = Number(ctxSelect.value);
    presetBar.setActive(null);
    render();
  });

  tlbTagSelect.addEventListener('change', () => {
    state.useContextInTlb = tlbTagSelect.value === 'on';
    presetBar.setActive(null);
    render();
  });

  const flushBtn = btn('Flush TLB', () => {
    stepper.stop();
    state.tlb = state.tlb.map((e) => ({ ...e, valid: false }));
    presetBar.setActive(null);
    render();
  });

  const restoreTlbBtn = btn('Restore TLB', () => {
    stepper.stop();
    state.tlb = cloneDefaultTlb();
    presetBar.setActive(null);
    render();
  });

  const stepper = createStepperControls({
    showBack: true,
    showPlay: true,
    intervalMs: 750,
    onStep: () => {
      if (state.step < 2) {
        state.step++;
        if (state.step >= 2) stepper.stop();
        render();
      } else {
        stepper.stop();
        render();
      }
    },
    onBack: () => {
      stepper.stop();
      if (state.step > 0) {
        state.step--;
        render();
      }
    },
    onReset: () => {
      state.step = 0;
      render();
    }
  });

  const controlsPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'VM Geometry, Access Request & Context Controls' }),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['VA Width:', vaBitsSelect]),
      el('label', { className: 'inline-label' }, ['PA Width:', paBitsSelect]),
      el('label', { className: 'inline-label' }, ['Page Size:', pageBitsSelect]),
      el('label', { className: 'inline-label' }, ['PTE Flags:', flagBitsSelect])
    ]),
    el('div', { className: 'toolbar' }, [
      el('label', { className: 'inline-label' }, ['Virtual Address:', vaInput]),
      el('label', { className: 'inline-label' }, ['Op:', rwSelect]),
      el('label', { className: 'inline-label' }, ['Context:', ctxSelect]),
      el('label', { className: 'inline-label' }, ['TLB Tags:', tlbTagSelect])
    ]),
    el('div', { className: 'toolbar' }, [
      stepper.el,
      flushBtn,
      restoreTlbBtn
    ])
  ]);

  const stepBanner = el('div', { className: 'mono-block mb-sm' });
  const vaBitfieldHost = el('div');
  const paBitfieldHost = el('div');
  const bitfieldPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-title', textContent: 'Virtual-to-Physical Address Bitfields (click VA bits to flip)' }),
    stepBanner,
    vaBitfieldHost,
    el('div', { className: 'mt-sm' }, [paBitfieldHost])
  ]);

  const tlbTableHost = el('div', { className: 'cache-set-table-wrap' });
  const ptTableHost = el('div', { className: 'cache-set-table-wrap' });
  const mmuTablesPanel = el('div', { className: 'timing-grid' }, [
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'TLB (Fully-Associative Translation Cache)' }),
      tlbTableHost
    ]),
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-title', textContent: 'Active Process Page Table (click a row to load its VPN)' }),
      ptTableHost
    ])
  ]);

  const formulaBox = createFormulaBox();
  const stats = createStatCards();

  function renderAddressBitfields(geom, split, res) {
    vaBitfieldHost.innerHTML = '';
    vaBitfieldHost.append(
      el('div', { className: 'text-sm text-muted mb-sm', textContent: `Virtual Address (${geom.vaBits} bits): VPN [${geom.fields.vpn[0]}:${geom.fields.vpn[1]}] | Offset [${geom.fields.offset[0]}:${geom.fields.offset[1]}]` }),
      createBitfieldView({
        width: geom.vaBits,
        value: split.va,
        fields: [
          {
            name: 'VPN',
            hi: geom.fields.vpn[0],
            lo: geom.fields.vpn[1],
            color: THEME.blue,
            valueText: `${geom.vpnBits}b`
          },
          {
            name: 'OFFSET',
            hi: geom.fields.offset[0],
            lo: geom.fields.offset[1],
            color: THEME.green,
            valueText: `${geom.pageBits}b`
          }
        ],
        interactive: true,
        onToggleBit: (pos) => {
          const flipped = BigInt(state.va) ^ (1n << BigInt(pos));
          state.va = maskToWidth(flipped, geom.vaBits);
          vaInput.value = toHex(state.va, geom.vaBits);
          presetBar.setActive(null);
          render();
        }
      })
    );

    paBitfieldHost.innerHTML = '';
    if (state.step < 2) {
      paBitfieldHost.append(
        el('div', {
          className: 'mono-block text-muted',
          textContent:
            state.step === 0
              ? 'Step 0 (Idle): VA split into VPN | Offset. Advance to Step 1 to probe the TLB.'
              : 'Step 1 (TLB Lookup): Advance to Step 2 to walk the Page Table (if missed) and assemble PA.'
        })
      );
      return;
    }

    if (!res.ok) {
      paBitfieldHost.append(
        el('div', {
          className: 'mono-block asm-row-err',
          textContent:
            res.fault === 'PAGE_FAULT'
              ? `PAGE_FAULT (R=0): VPN ${toHex(res.vpn)} is not resident in CTX ${state.context}. No PA assembled; OS page-fault handler must load the page from disk.`
              : `PROTECTION_FAULT (RO=1): Write access denied on read-only VPN ${toHex(res.vpn)} in CTX ${state.context}.`
        })
      );
      return;
    }

    const paNotes = [
      el('div', {
        className: 'text-sm text-muted mb-sm',
        textContent: `Physical Address (${geom.paBits} bits): PPN [${geom.fields.ppn[0]}:${geom.fields.ppn[1]}] | Offset [${geom.fields.offset[0]}:${geom.fields.offset[1]}] -> ${toHex(res.pa, geom.paBits)}`
      }),
      createBitfieldView({
        width: geom.paBits,
        value: res.pa,
        fields: [
          {
            name: 'PPN',
            hi: geom.fields.ppn[0],
            lo: geom.fields.ppn[1],
            color: res.staleTlbHit ? THEME.red : THEME.amber,
            valueText: `${geom.ppnBits}b`
          },
          {
            name: 'OFFSET',
            hi: geom.fields.offset[0],
            lo: geom.fields.offset[1],
            color: THEME.green,
            valueText: `${geom.pageBits}b (unchanged)`
          }
        ],
        interactive: false
      })
    ];

    if (res.staleTlbHit) {
      const expectedStr =
        res.expectedPa !== null
          ? `${toHex(res.expectedPa, geom.paBits)} (PPN ${toHex(res.expectedPpn)})`
          : 'PAGE_FAULT (non-resident in CTX ' + state.context + ')';
      paNotes.push(
        el('div', {
          className: 'mono-block asm-row-err mt-xs',
          textContent: `STALE TLB HIT! Context-Tagging is OFF and TLB was not flushed: VPN ${toHex(res.vpn)} matched an old CTX 0 entry (PPN ${toHex(res.ppn)} -> ${toHex(res.pa, geom.paBits)}) instead of CTX ${state.context}'s mapping (${expectedStr}). Enable TLB Context-Tagging or click Flush TLB to fix.`
        })
      );
    }

    paBitfieldHost.append(...paNotes);
  }

  function renderStepBanner(geom, split, res) {
    stepBanner.innerHTML = '';
    const opStr = state.write ? 'WRITE' : 'READ';

    if (state.step === 0) {
      stepBanner.append(
        el('span', { className: 'badge-warn', textContent: 'STEP 0 / 2 · VA SPLIT' }),
        ` ${opStr} ${toHex(split.va, geom.vaBits)} in CTX ${state.context} -> VPN = ${toHex(split.vpn)} (${split.vpn}), Offset = ${toHex(split.offset)} (${split.offset}).`
      );
      return;
    }

    if (state.step === 1) {
      if (res.tlbHit) {
        stepBanner.append(
          el('span', {
            className: res.staleTlbHit ? 'badge-err' : 'badge-ok',
            textContent: res.staleTlbHit ? 'STEP 1 / 2 · STALE TLB HIT!' : 'STEP 1 / 2 · TLB HIT'
          }),
          res.staleTlbHit
            ? ` TLB matched VPN ${toHex(res.vpn)} ignoring CTX! Returned stale PPN ${toHex(res.ppn)} from another process.`
            : ` TLB matched ${state.useContextInTlb ? `(CTX ${state.context}, VPN ${toHex(res.vpn)})` : `VPN ${toHex(res.vpn)}`} -> PPN ${toHex(res.ppn)} (skips page-table walk).`
        );
      } else {
        stepBanner.append(
          el('span', { className: 'badge-warn', textContent: 'STEP 1 / 2 · TLB MISS' }),
          ` No valid TLB entry for ${state.useContextInTlb ? `(CTX ${state.context}, VPN ${toHex(res.vpn)})` : `VPN ${toHex(res.vpn)}`}. Next: walk CTX ${state.context}'s page table in DRAM.`
        );
      }
      return;
    }

    // Step 2
    if (!res.ok) {
      stepBanner.append(
        el('span', { className: 'badge-err', textContent: `STEP 2 / 2 · ${res.fault}` }),
        res.fault === 'PAGE_FAULT'
          ? ` Page table lookup for VPN ${toHex(res.vpn)} found R=0 -> CPU traps to OS Page-Fault Handler.`
          : ` Protection check failed: ${opStr} attempted on Read-Only (RO=1) VPN ${toHex(res.vpn)}.`
      );
      return;
    }

    if (res.staleTlbHit) {
      stepBanner.append(
        el('span', { className: 'badge-err', textContent: 'STEP 2 / 2 · WRONG PA (STALE TLB)' }),
        ` Assembled ${toHex(res.pa, geom.paBits)} using stale PPN ${toHex(res.ppn)} (CTX ${state.context} expects ${res.expectedPa !== null ? toHex(res.expectedPa, geom.paBits) : 'PAGE_FAULT'}).`
      );
      return;
    }

    stepBanner.append(
      el('span', { className: 'badge-ok', textContent: 'STEP 2 / 2 · PA COMMITTED' }),
      ` ${res.tlbHit ? 'TLB Hit' : 'Page-Table Walk -> Refill TLB'} -> PPN ${toHex(res.ppn)} | Offset ${toHex(res.offset)} = PA ${toHex(res.pa, geom.paBits)}${state.write ? ' (sets D=1)' : ''}.`
    );
  }

  function renderTlbTable(split, res) {
    const matchedIdx = state.tlb.findIndex((entry) => {
      if (!entry || !entry.valid) return false;
      if (entry.vpn !== split.vpn) return false;
      return state.useContextInTlb ? entry.context === state.context : true;
    });

    const rows = state.tlb.map((entry, idx) => {
      const isMatch = state.step >= 1 && idx === matchedIdx;
      const isStaleMatch = isMatch && res.staleTlbHit;
      let rowCls = '';
      if (state.step >= 1) {
        if (isStaleMatch) rowCls = 'asm-row-err';
        else if (isMatch) rowCls = 'asm-row-active';
        else if (!entry.valid) rowCls = 'text-muted';
      } else if (!entry.valid) {
        rowCls = 'text-muted';
      }

      const vBadge = entry.valid
        ? el('span', { className: 'badge-ok', textContent: '1' })
        : el('span', { className: 'badge-err', textContent: '0' });

      const ctxCell = state.useContextInTlb
        ? `CTX ${entry.context}`
        : `CTX ${entry.context} (ignored)`;

      let matchText = '—';
      if (state.step >= 1) {
        if (isStaleMatch) matchText = 'STALE HIT';
        else if (isMatch) matchText = 'HIT';
        else if (entry.valid) matchText = 'miss';
        else matchText = 'invalid';
      }

      return [
        { className: rowCls, text: String(idx) },
        vBadge,
        { className: `${rowCls} mono`, text: ctxCell },
        { className: `${rowCls} mono fw-bold`, text: toHex(entry.vpn) },
        { className: `${rowCls} mono`, text: toHex(entry.ppn) },
        { className: `${rowCls} mono`, text: entry.readOnly ? '1' : '0' },
        { className: `${rowCls} fw-bold`, text: matchText }
      ];
    });

    tlbTableHost.innerHTML = '';
    tlbTableHost.append(
      createDataTable({
        headers: ['Slot', 'V', 'Tag CTX', 'VPN', 'PPN', 'RO', 'Probe'],
        rows
      }),
      el('div', {
        className: 'text-sm text-muted mt-xs',
        textContent: state.useContextInTlb
          ? 'Context-Tagging ON: TLB compares both CTX and VPN (no flush needed on switch).'
          : 'Context-Tagging OFF: TLB compares VPN only — switching contexts without Flush TLB risks stale hits!'
      })
    );
  }

  function renderPageTable(geom, split, res) {
    const pt = CONTEXT_PAGE_TABLES[state.context] || CONTEXT_PAGE_TABLES[0];
    const walkingPt = state.step >= 2 && !res.tlbHit;
    const rows = Object.entries(pt).map(([vpnKey, pte]) => {
      const vpnNum = Number(vpnKey);
      const isSelectedVpn = vpnNum === split.vpn;
      const isWalkTarget = walkingPt && isSelectedVpn;

      let rowCls = '';
      if (isWalkTarget) {
        rowCls = res.ok ? 'asm-row-active' : 'asm-row-err';
      } else if (isSelectedVpn && state.step >= 1) {
        rowCls = res.staleTlbHit ? 'asm-row-err' : 'cell-highlight';
      }

      const dirtyNow =
        isWalkTarget && res.ok && state.write
          ? '1*'
          : String(pte.dirty);

      const loadBtn = btn(
        toHex(vpnNum),
        () => {
          stepper.stop();
          const newVa = (BigInt(vpnNum) << BigInt(geom.pageBits)) | BigInt(split.offset);
          state.va = maskToWidth(newVa, geom.vaBits);
          vaInput.value = toHex(state.va, geom.vaBits);
          presetBar.setActive(null);
          render();
        },
        { active: isSelectedVpn }
      );

      return [
        loadBtn,
        el('span', { className: pte.resident ? 'badge-ok' : 'badge-err', textContent: String(pte.resident) }),
        { className: `${rowCls} mono`, text: dirtyNow },
        { className: `${rowCls} mono`, text: pte.readOnly ? '1' : '0' },
        { className: `${rowCls} mono fw-bold`, text: pte.ppn !== null ? toHex(pte.ppn) : '—' },
        { className: `${rowCls} text-sm`, text: pte.role }
      ];
    });

    ptTableHost.innerHTML = '';
    ptTableHost.append(
      createDataTable({
        headers: ['VPN', 'R', 'D', 'RO', 'PPN', 'Region / Note'],
        rows
      }),
      el('div', {
        className: 'text-sm text-muted mt-xs',
        textContent:
          split.vpn > 7
            ? `Active CTX ${state.context} table shows VPNs 0x00–0x07; VPN ${toHex(split.vpn)} is unmapped (R=0, PAGE_FAULT).`
            : `Showing sample VPNs 0x00–0x07 for CTX ${state.context} (* D transitions to 1 on write).`
      })
    );
  }

  function render() {
    const geom = currentGeom();
    const split = splitVirtualAddress(state.va, geom);
    const activePt = CONTEXT_PAGE_TABLES[state.context] || CONTEXT_PAGE_TABLES[0];
    const res = translateVirtualAddress({
      va: state.va,
      geom,
      pageTable: activePt,
      tlb: state.tlb,
      context: state.context,
      useContextInTlb: state.useContextInTlb,
      write: state.write
    });

    stepper.sync({
      stepLabel: state.step >= 2 ? 'Done (2/2)' : `Step (${state.step}/2)`,
      stepDisabled: state.step >= 2,
      backDisabled: state.step <= 0,
      playDisabled: false,
      atEnd: state.step >= 2
    });

    renderStepBanner(geom, split, res);
    renderAddressBitfields(geom, split, res);
    renderTlbTable(split, res);
    renderPageTable(geom, split, res);

    // Decomposed .formula-sum (never duplicated in .stats-grid)
    const ptBytesStr = Number.isInteger(geom.pageTableBytes)
      ? `${geom.pageTableBytes.toLocaleString()} bytes (${formatBytesHuman(geom.pageTableBytes)})`
      : `${fmt(geom.pageTableBytes, 2)} bytes`;

    const geomLine =
      `$\\text{Page Table Size} = 2^{|\\text{VPN}|} \\times (|\\text{PPN}| + \\text{flags}) = 2^{${geom.vpnBits}} \\times (${geom.ppnBits} + ${geom.flagBits}) = ${geom.numVirtualPages.toLocaleString()} \\times ${geom.pteBits}\\text{ b} = ${geom.pageTableBits.toLocaleString()}\\text{ bits} = \\text{${ptBytesStr}}$`;

    let transLine = `$\\text{VA} = (\\text{VPN} \\ll p) \\mid \\text{Offset} = (${toHex(split.vpn)} \\ll ${geom.pageBits}) \\mid ${toHex(split.offset)} = \\text{${toHex(split.va, geom.vaBits)}}$`;
    if (state.step >= 2) {
      if (res.ok) {
        transLine += ` $\\implies \\text{PA} = (\\text{PPN} \\ll p) \\mid \\text{Offset} = (${toHex(res.ppn)} \\ll ${geom.pageBits}) \\mid ${toHex(res.offset)} = \\text{${toHex(res.pa, geom.paBits)}}$`;
        if (res.staleTlbHit) {
          transLine += ` (stale!; CTX ${state.context} expects ${res.expectedPa !== null ? toHex(res.expectedPa, geom.paBits) : 'PAGE_FAULT'})`;
        }
      } else {
        transLine += ` $\\implies \\text{${res.fault}}$ (no PA)`;
      }
    }

    formulaBox.update([geomLine, transLine]);

    // Distinct summary stats (no duplication of numVirtualPages, pageTableBytes, VPN, PPN, or Offset)
    let lookupPath = 'Idle (Step 0)';
    if (state.step === 1) {
      lookupPath = res.staleTlbHit ? 'Stale TLB Match' : res.tlbHit ? 'TLB Hit' : 'TLB Miss';
    } else if (state.step >= 2) {
      if (res.staleTlbHit) lookupPath = 'Stale TLB Hit (1 DRAM)';
      else if (res.tlbHit) lookupPath = 'TLB Hit (1 DRAM)';
      else lookupPath = 'PT Walk (2 DRAM)';
    }

    let statusText = 'Pending';
    if (state.step >= 2) {
      if (!res.ok) statusText = res.fault;
      else if (res.staleTlbHit) statusText = 'STALE_TLB_HIT';
      else statusText = state.write ? 'OK (Write, D=1)' : 'OK (Read)';
    }

    stats.update([
      {
        label: 'Active Context',
        value: `CTX ${state.context} (${state.useContextInTlb ? 'TLB Tag ON' : 'TLB Tag OFF'})`
      },
      { label: 'Lookup Path', value: lookupPath },
      { label: 'Fault / Status', value: statusText },
      { label: 'Page Size', value: `${formatBytesHuman(geom.pageSizeBytes)} (p=${geom.pageBits})` }
    ]);
  }

  /* ------------------------------------------------------------------
   * Graded Challenges
   * ------------------------------------------------------------------ */
  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete both to mark Exercise 1 done)',
    newButtonLabel: 'New Problems',
    requiredKeys: ['pt_size', 'va_translate'],
    onNewProblems: pickChallenges,
    onAllPassed: () => markDone('ex1')
  });

  function pickChallenges() {
    const p1 = pickRandom(PT_CHALLENGE_PROBLEMS);
    const g1 = computeVmGeometry(p1);

    const entriesInp = el('input', { type: 'text', className: 'input-md', placeholder: 'e.g. 2^20 or 1048576' });
    const bytesInp = el('input', { type: 'text', className: 'input-md', placeholder: 'e.g. 2^20 * 20 / 8' });

    const p2 = pickRandom(TRANSLATE_CHALLENGE_PROBLEMS);
    const g2 = computeVmGeometry({ vaBits: p2.vaBits, paBits: p2.paBits, pageBits: p2.pageBits, flagBits: 3 });
    const res2 = translateVirtualAddress({
      va: p2.va,
      geom: g2,
      pageTable: p2.pageTable,
      tlb: p2.tlb,
      context: p2.context,
      useContextInTlb: p2.useContextInTlb,
      write: p2.write
    });
    const expectedStatus = classifyOutcome(res2);

    const statusSel = el('select', { 'aria-label': 'Translation outcome status' }, [
      el('option', { value: 'OK', textContent: 'OK (Valid Translation)' }),
      el('option', { value: 'PAGE_FAULT', textContent: 'PAGE_FAULT (R=0)' }),
      el('option', { value: 'PROTECTION_FAULT', textContent: 'PROTECTION_FAULT (RO=1 on Write)' }),
      el('option', { value: 'STALE_TLB_HIT', textContent: 'STALE_TLB_HIT (Wrong CTX Match)' })
    ]);
    const paInp = el('input', { type: 'text', className: 'input-sm', placeholder: '0x... or 0' });

    const p2Prompt = el('div', null, [
      el('div', {
        textContent: `2) Given ${p2.vaBits}-bit VA, ${p2.paBits}-bit PA, page offset p=${p2.pageBits} (${formatBytesHuman(g2.pageSizeBytes)} pages), active CTX ${p2.context}, TLB Context-Tagging ${p2.useContextInTlb ? 'ON' : 'OFF'}:`
      }),
      el('div', {
        className: 'mono-block mt-xs',
        textContent: `Access: ${p2.write ? 'Write' : 'Read'} VA ${toHex(p2.va, p2.vaBits)} | TLB: ${describeTlbSummary(p2.tlb)} | CTX ${p2.context} PT: ${describePtSummary(p2.pageTable)}`
      }),
      el('div', {
        className: 'text-sm text-muted mt-xs',
        textContent: 'Select the MMU outcome and enter the resulting physical address PA (enter 0 if a fault traps; for STALE_TLB_HIT enter the stale PA produced by the MMU):'
      })
    ]);

    challenges.setItems([
      {
        key: 'pt_size',
        prompt: `1) A system uses ${p1.vaBits}-bit virtual addresses, ${p1.paBits}-bit physical addresses, page size ${formatBytesHuman(g1.pageSizeBytes)} (p=${p1.pageBits}), and ${p1.flagBits} flag bits per PTE. Enter the number of entries in the flat page table and its total size in bytes (arithmetic like 2^6 * 6 / 8 is accepted):`,
        controls: [
          el('label', { className: 'inline-label' }, ['Entries:', entriesInp]),
          el('label', { className: 'inline-label' }, ['Total Size (bytes):', bytesInp])
        ],
        buttonText: 'Check Page Table',
        check: () => {
          const rEntries = checkNumeric(entriesInp.value, g1.numVirtualPages, 0.01);
          const rBytes = checkNumeric(bytesInp.value, g1.pageTableBytes, 0.01);
          if (rEntries.ok && rBytes.ok) {
            return {
              ok: true,
              msg: `Correct! |VPN| = ${p1.vaBits} - ${p1.pageBits} = ${g1.vpnBits} bits -> 2^${g1.vpnBits} = ${g1.numVirtualPages.toLocaleString()} entries; PTE = (${p1.paBits} - ${p1.pageBits}) + ${p1.flagBits} = ${g1.pteBits} bits -> ${g1.pageTableBytes.toLocaleString()} bytes.`
            };
          }
          return {
            ok: false,
            msg: `Check both values: |VPN| = ${p1.vaBits} - ${p1.pageBits} = ${g1.vpnBits} (entries = 2^${g1.vpnBits}), |PPN| = ${p1.paBits} - ${p1.pageBits} = ${g1.ppnBits}, PTE = ${g1.ppnBits} + ${p1.flagBits} bits, bytes = (entries * PTE) / 8.`
          };
        }
      },
      {
        key: 'va_translate',
        prompt: p2Prompt,
        controls: [
          el('label', { className: 'inline-label' }, ['Status:', statusSel]),
          el('label', { className: 'inline-label' }, ['PA:', paInp])
        ],
        buttonText: 'Check Translation',
        check: () => {
          const gotStatus = statusSel.value;
          const expectedPaVal = res2.ok ? res2.pa : 0;
          const trimmedPa = paInp.value.trim().toLowerCase();
          const paCheck =
            !res2.ok && (trimmedPa === '' || trimmedPa === '0' || trimmedPa === 'none' || trimmedPa === 'fault' || trimmedPa === 'n/a')
              ? { ok: true, got: 0 }
              : checkNumeric(paInp.value, expectedPaVal, 0.01);

          if (gotStatus === expectedStatus && paCheck.ok) {
            const paDetail = res2.ok
              ? `PA = (${toHex(res2.ppn)} << ${p2.pageBits}) | ${toHex(res2.offset)} = ${toHex(res2.pa, p2.paBits)}`
              : `No PA produced (${expectedStatus})`;
            return {
              ok: true,
              msg: `Correct! VPN = ${toHex(res2.vpn)}, Offset = ${toHex(res2.offset)} -> ${expectedStatus}; ${paDetail}.`
            };
          }
          return {
            ok: false,
            msg: `Not quite. Split VA ${toHex(p2.va, p2.vaBits)} with p=${p2.pageBits} -> VPN=${toHex(res2.vpn)}, Offset=${toHex(res2.offset)}. Check TLB (${p2.useContextInTlb ? 'comparing CTX + VPN' : 'ignoring CTX!'}), then Page Table R and RO flags.`
          };
        }
      }
    ]);
  }

  root.append(presetBar.el, controlsPanel, bitfieldPanel, mmuTablesPanel, formulaBox.el, stats.el, challenges.el);
  syncControlsFromState();
  render();
  pickChallenges();
}
