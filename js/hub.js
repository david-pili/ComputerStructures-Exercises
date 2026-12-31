/* Course Hub: Unit 1-3 chapter directory and live progress summary */
import { el } from './core/dom.js';
import { getChapterSummary, storageKeyFor } from './core/progress.js';

export const UNITS = [
  {
    id: 'unit-1',
    pill: 'Unit 1 \u00b7 L01\u2013L08 \u00b7 55 Videos',
    title: '1. Digital Circuits',
    chapters: [
      {
        id: 'l01',
        code: 'L01',
        title: 'Basics of Information',
        videos: 11,
        exercises: 9,
        href: 'chapters/L01-info.html',
        desc: 'Self-information, Shannon entropy, prefix-free trees, binary/hex, two\u2019s complement, Huffman, blocking & LZW, Hamming distance, and 2D parity.'
      },
      {
        id: 'l02',
        code: 'L02',
        title: 'The Digital Abstraction',
        videos: 7,
        exercises: 2,
        href: 'chapters/L02-digital.html',
        desc: 'Voltage transfer characteristics, static discipline thresholds, noise margins, and signal restoration chains.'
      },
      {
        id: 'l03',
        code: 'L03',
        title: 'CMOS Technology',
        videos: 7,
        exercises: 2,
        href: 'chapters/L03-cmos.html',
        desc: 'PFET/NFET pullup and pulldown dual networks, complementary gates, and propagation vs. contamination delay.'
      },
      {
        id: 'l04',
        code: 'L04',
        title: 'Combinational Logic',
        videos: 7,
        exercises: 2,
        href: 'chapters/L04-combinational.html',
        desc: 'Sum-of-products synthesis, interactive Karnaugh maps, static-1 hazards, and universal MUX/ROM implementation.'
      },
      {
        id: 'l05',
        code: 'L05',
        title: 'Sequential Logic',
        videos: 6,
        exercises: 2,
        href: 'chapters/L05-sequential.html',
        desc: 'D-latches vs. edge-triggered registers, setup/hold windows, and the dynamic discipline timing budget.'
      },
      {
        id: 'l06',
        code: 'L06',
        title: 'Finite State Machines',
        videos: 6,
        exercises: 2,
        href: 'chapters/L06-fsm.html',
        desc: 'State transition steppers, state encoding, Moore/Mealy truth tables, and asynchronous metastability.'
      },
      {
        id: 'l07',
        code: 'L07',
        title: 'Performance Measures',
        videos: 6,
        exercises: 2,
        href: 'chapters/L07-performance.html',
        desc: 'Latency vs. throughput, valid pipeline contours, clock period bottlenecks, synchronous vs. 4-phase self-timed handshakes, and fork-join timing.'
      },
      {
        id: 'l08',
        code: 'L08',
        title: 'Design Tradeoffs',
        videos: 5,
        exercises: 2,
        href: 'chapters/L08-tradeoffs.html',
        desc: 'Dynamic power scaling, delay-vs-area tradeoffs across RCA/CSA/CLA adders, and array vs. carry-save multipliers.'
      }
    ]
  },
  {
    id: 'unit-2',
    pill: 'Unit 2 \u00b7 L09\u2013L15 \u00b7 48 Videos',
    title: '2. Programmable Architectures',
    chapters: [
      {
        id: 'l09',
        code: 'L09',
        title: 'Machine Language & Beta ISA',
        videos: 9,
        exercises: 2,
        href: 'chapters/L09-isa.html',
        desc: '32-bit Beta instruction bitfields, ALU/memory/branch encoding, sign-extended literals, and PC-relative targets.'
      },
      {
        id: 'l10a',
        code: 'L10a',
        title: 'Assembly Language',
        videos: 4,
        exercises: 1,
        href: 'chapters/L10a-assembly.html',
        desc: 'Two-pass assembly, symbol table construction, forward-reference resolution, and branch offset bounds.'
      },
      {
        id: 'l10b',
        code: 'L10b',
        title: 'Models of Computation',
        videos: 3,
        exercises: 1,
        href: 'chapters/L10b-models.html',
        desc: 'Turing machine tape steppers, universal computation, decidability, and the halting-problem diagonalization.'
      },
      {
        id: 'l11',
        code: 'L11',
        title: 'Compilers',
        videos: 5,
        exercises: 2,
        href: 'chapters/L11-compilers.html',
        desc: 'Expression AST traversal, register allocation, statement compilation templates, peephole merging, and multi-pass CFG optimizations.'
      },
      {
        id: 'l12',
        code: 'L12',
        title: 'Procedures & Stacks',
        videos: 5,
        exercises: 1,
        href: 'chapters/L12-stacks.html',
        desc: 'Activation records, SP/BP/LP linkage, caller/callee-save discipline, and recursive stack frames.'
      },
      {
        id: 'l13',
        code: 'L13',
        title: 'Building the Beta',
        videos: 6,
        exercises: 1,
        href: 'chapters/L13-beta.html',
        desc: 'Single-cycle Beta datapath muxes, control-ROM signal tables, and illegal opcode traps.'
      },
      {
        id: 'l14',
        code: 'L14',
        title: 'Caches & Memory Hierarchy',
        videos: 10,
        exercises: 2,
        href: 'chapters/L14-caches.html',
        desc: 'Tag/index/offset splits, direct-mapped vs. N-way associativity, LRU/write-back evictions, and AMAT.'
      },
      {
        id: 'l15',
        code: 'L15',
        title: 'Pipelining the Beta',
        videos: 6,
        exercises: 1,
        href: 'chapters/L15-pipelined-beta.html',
        desc: '5-stage IF/RF/ALU/MEM/WB pipeline timelines, RAW hazards, forwarding/bypassing, and branch-delay flushes.'
      }
    ]
  },
  {
    id: 'unit-3',
    pill: 'Unit 3 \u00b7 L16\u2013L21 \u00b7 35 Videos',
    title: '3. Computer Organization',
    chapters: [
      {
        id: 'l16',
        code: 'L16',
        title: 'Virtual Memory',
        videos: 6,
        exercises: 1,
        href: 'chapters/L16-virtual-memory.html',
        desc: 'MMU VA-to-PA translation, page-table walks, TLB lookups, page faults, and stale TLB flushes.'
      },
      {
        id: 'l17',
        code: 'L17',
        title: 'Operating Systems',
        videos: 5,
        exercises: 1,
        href: 'chapters/L17-os.html',
        desc: 'Timesharing, process control blocks, SVC supervisor traps, and kernel/user mode transitions.'
      },
      {
        id: 'l18',
        code: 'L18',
        title: 'Interrupts & Real-Time',
        videos: 7,
        exercises: 1,
        href: 'chapters/L18-interrupts.html',
        desc: 'Device ISRs, weak vs. strong priority preemption, and real-time deadline schedulability budgets.'
      },
      {
        id: 'l19',
        code: 'L19',
        title: 'Synchronization & Semaphores',
        videos: 5,
        exercises: 1,
        href: 'chapters/L19-synchronization.html',
        desc: 'Producer/consumer interleavings, atomic test-and-set, semaphore wait/signal, and deadlock detection.'
      },
      {
        id: 'l20',
        code: 'L20',
        title: 'Inter-Process Communication',
        videos: 6,
        exercises: 2,
        href: 'chapters/L20-communications.html',
        desc: 'Bus, ring, 2D mesh, and crossbar topologies, bisection bandwidth, transmission-line termination, and 8b/10b differential signaling.'
      },
      {
        id: 'l21',
        code: 'L21',
        title: 'Parallel Processing',
        videos: 6,
        exercises: 3,
        href: 'chapters/L21-parallel.html',
        desc: 'Amdahl\u2019s Law speedup limits, MSI/MESI cache coherence, pipeline depth limits, ILP register renaming, and SIMD vector predication.'
      }
    ]
  }
];

export const CHAPTERS = UNITS.flatMap((u) => u.chapters);

function buildChapterCard(ch) {
  const isActive = Boolean(ch.href);
  if (!isActive) {
    return el('div', { className: 'hub-card upcoming' }, [
      el('div', { className: 'hub-card-top' }, [
        el('div', null, [
          el('span', { className: 'hub-card-code', textContent: ch.code }),
          el('h3', { textContent: ch.title })
        ]),
        el('span', { className: 'status-badge', textContent: 'Coming Soon' })
      ]),
      el('p', { className: 'hub-card-desc', textContent: ch.desc }),
      el('div', { className: 'hub-card-footer' }, [
        el('div', { className: 'hub-card-meta' }, [
          el('span', { textContent: `${ch.videos} videos` }),
          el('span', { textContent: 'Upcoming' })
        ])
      ])
    ]);
  }

  const summary = getChapterSummary(ch.id, ch.exercises);
  const pct = summary.total > 0 ? Math.round((summary.done / summary.total) * 100) : 0;
  const allDone = summary.total > 0 && summary.done >= summary.total;
  const badgeText = allDone ? 'Completed' : `${summary.done} / ${summary.total} Done`;

  const fill = el('div', { className: 'progress-fill' });
  fill.style.width = `${pct}%`;

  return el('a', { className: 'hub-card', href: ch.href }, [
    el('div', { className: 'hub-card-top' }, [
      el('div', null, [
        el('span', { className: 'hub-card-code', textContent: ch.code }),
        el('h3', { textContent: ch.title })
      ]),
      el('span', {
        className: allDone ? 'status-badge done' : 'status-badge',
        textContent: badgeText
      })
    ]),
    el('p', { className: 'hub-card-desc', textContent: ch.desc }),
    el('div', { className: 'hub-card-footer' }, [
      el('div', { className: 'hub-card-meta' }, [
        el('span', { textContent: `${ch.videos} videos \u00b7 ${ch.exercises} exercises` }),
        el('span', { className: 'hub-card-cta', textContent: summary.done > 0 ? 'Continue \u2192' : 'Start \u2192' })
      ]),
      el('div', { className: 'progress-track', 'aria-label': `${ch.code} completion` }, [fill])
    ])
  ]);
}

export function renderHub() {
  const root = document.getElementById('hub-units-root');
  const progressText = document.getElementById('hub-progress-text');
  const progressFill = document.getElementById('hub-progress-fill');
  if (!root) return;

  root.innerHTML = '';

  let totalDone = 0;
  let totalExercises = 0;

  UNITS.forEach((unit) => {
    const cards = unit.chapters.map((ch) => {
      if (ch.href && ch.exercises > 0) {
        const s = getChapterSummary(ch.id, ch.exercises);
        totalDone += s.done;
        totalExercises += s.total;
      }
      return buildChapterCard(ch);
    });

    const section = el('section', { id: unit.id, className: 'hub-unit' }, [
      el('div', { className: 'section-heading' }, [
        el('span', { className: 'section-pill', textContent: unit.pill }),
        el('h2', { textContent: unit.title })
      ]),
      el('div', { className: 'hub-grid' }, cards)
    ]);

    root.append(section);
  });

  if (progressText) {
    progressText.textContent = `${totalDone} / ${totalExercises} completed`;
  }
  if (progressFill) {
    const pct = totalExercises > 0 ? Math.round((totalDone / totalExercises) * 100) : 0;
    progressFill.style.width = `${pct}%`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderHub();
  const resetBtn = document.getElementById('hub-reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      try {
        CHAPTERS.forEach((ch) => localStorage.removeItem(storageKeyFor(ch.id)));
      } catch (e) {
        // ignore storage access errors
      }
      renderHub();
    });
  }
});
