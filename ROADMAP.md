# Computation Structures — Incremental Milestone Roadmap (`L02`–`L21`)

## 1. Overview & Baseline

**Completed Foundation:**
- **L01 (`info`, 11 videos):** 9 interactive exercises (`ex1`–`ex9`) live in native ES modules (`js/chapters/l01/`), using `js/core/` (`math.js`, `coding.js`, `dom.js`, `progress.js`), `js/components/` (`shell.js`, `ui.js`, `binary-tree.js`), and `css/style.css`.
- **Quality & Guardrails:** Browser unit test suite (`tests.html`, 14 tests), course-wide guidelines (`AGENTS.md`), scoped skills (`build-lecture-exercises`, `audit-exercise-usability`), and automated static verification (`.agents/skills/build-lecture-exercises/scripts/verify.py`).

**Remaining Scope:**
- **21 lecture topics (127 videos)** across 3 MIT 6.004 units (`L02`–`L21`), organized into **Milestone 0 (Hub Refactor)** plus **7 incremental content milestones (M1–M7)** of 2–4 related lectures each.
- Every milestone ships playable, self-contained chapter pages with unit-tested core logic and zero regressions to earlier chapters.

---

## 2. Milestone Summary (`M0`–`M7`)

| Milestone | Lectures (`videos/` folders) | Videos | New Shared Core / UI Primitives | Key Checkpoint |
| :--- | :--- | :---: | :--- | :--- |
| **M0** | Hub & Shell Refactor (`L01` migration) | 0 | `getChapterSummary()` hub cards, `shell.js` back-link | Multi-chapter hub live; `cs_l01_progress_v1` preserved |
| **M1** | `L02 digital`, `L03 cmos`, `L04 combinational` | 21 | `js/core/logic.js`, `js/components/truth-table.js` | Interactive VTC, CMOS duals, & K-map labs |
| **M2** | `L05 sequential`, `L06 fsm`, `L07 performance`, `L08 tradeoffs` | 23 | `js/core/timing.js`, `js/components/waveform.js` | **Unit 1 Complete** (L01–L08, 55 videos) |
| **M3** | `L09 isa`, `L10a assembly`, `L10b models` | 16 | `js/core/beta.js`, `js/components/bitfield.js` | Beta encoder, 2-pass assembler, & Turing stepper |
| **M4** | `L11 compilers`, `L12 stacks`, `L13 beta` | 16 | Extend `js/core/beta.js` (stack frames, control ROM) | AST compiler, stack tracer, & Beta datapath |
| **M5** | `L14 caches`, `L15 pipelined_beta` | 16 | `js/core/memory.js`, `js/core/pipeline.js`, `js/components/cycle-grid.js` | **Unit 2 Complete** (L09–L15, 48 videos) |
| **M6** | `L16 virtual_memory`, `L17 os`, `L18 interrupts` | 18 | Extend `js/core/memory.js` (VA->PA, TLB, deadlines) | Page-table/TLB, PCB context switch, & RTOS preemption |
| **M7** | `L19 synchronization`, `L20 communications`, `L21 parallel` | 17 | `js/core/concurrency.js` (semaphores, Amdahl, MESI) | **Full Course Complete** (L01–L21, 138 videos) |

---

## 3. Detailed Milestone Specifications

### M0: Multi-Chapter Hub & Navigation Shell
- **Goal:** Prepare the site for `L02`–`L21` without bloating `index.html` or breaking existing L01 `localStorage` progress.
- **Changes:**
  - Move current L01 page to `chapters/L01-info.html` (keeping `<body data-chapter="l01">` so `cs_l01_progress_v1` remains intact) and update its relative asset paths (`../css/style.css`, `../js/chapters/l01/index.js`).
  - Convert root `index.html` into a **Course Hub** organized by Unit 1–3, rendering live per-chapter completion cards using `getChapterSummary()` from `js/core/progress.js`.
  - Update `mountChapterShell()` in `js/components/shell.js` to include a compact `← All Chapters` link in the topbar/sidebar when `data-hub` is configured.
  - Confirm `.agents/skills/build-lecture-exercises/scripts/verify.py` validates both `index.html` and `chapters/*.html`.
- **Exit Criteria:** `chapters/L01-info.html` behaves identically to the current `index.html`, hub cards reflect live L01 completion, and `verify.py` exits 0.

---

### M1: Digital Signals, CMOS & Combinational Logic (`L02`–`L04`, 21 videos)
- **Chapters & Videos:** `digital` (7), `cmos` (7), `combinational` (7).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L02 (`chapters/L02-digital.html`):**
    1. *Voltage Transfer Characteristic (VTC) & Static Discipline Explorer* — adjustable $V_{OL}, V_{IL}, V_{IH}, V_{OH}$ thresholds, live `.formula-sum` noise margins ($N_{MH} = V_{OH} - V_{IH}$, $N_{ML} = V_{IL} - V_{OL}$), and a **"Break It"** mode showing forbidden-zone / gain $< 1$ failures.
    2. *Signal Restoration Chain* — cascaded noisy buffers demonstrating noise-margin recovery vs. analog drift.
  - **L03 (`chapters/L03-cmos.html`):**
    1. *CMOS Pullup/Pulldown Dual Builder* — toggle series/parallel PFET & NFET switches to build NAND/NOR/complex gates; **"Break It"** mode detects non-complementary $V_{DD}$-to-GND shorts and floating outputs.
    2. *Propagation & Contamination Delay ($t_{PD}, t_{CD}$) Calculator* — decomposed critical-path vs. shortest-path timing sums and lenient vs. non-lenient glitch trace.
  - **L04 (`chapters/L04-combinational.html`):**
    1. *Sum-of-Products & Interactive Karnaugh Map* — clickable 2/3/4-variable K-map grouping prime implicants; **"Break It"** mode reveals static-1 hazards without the consensus term.
    2. *MUX & ROM Universal Logic Implementer* — wire truth tables onto $k$-input MUXes and ROMs.
- **Shared Library Additions (Rule of Three + Purity Test):**
  - `js/core/logic.js`: boolean expression evaluator, truth-table/minterm generator, K-map prime-implicant & consensus checker, CMOS network short/float detector.
  - `js/components/truth-table.js`: reusable interactive truth-table & clickable K-map grid primitive.
- **Exit Criteria:** L02–L04 live and linked from hub, unit tests in `tests.html` for `logic.js`, `verify.py` exit 0, usability audit pass.

---

### M2: Sequential Logic, FSMs & Performance Tradeoffs (`L05`–`L08`, 23 videos) — *Unit 1 Complete*
- **Chapters & Videos:** `sequential` (6), `fsm` (6), `performance` (6), `tradeoffs` (5).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L05 (`chapters/L05-sequential.html`):**
    1. *D-Latch vs. Edge-Triggered D-Register Waveform Lab* — step clock edges and toggle `D` near setup/hold windows; **"Break It"** mode triggers latch transparency and hold-time race-through.
    2. *Dynamic Discipline Timing Budget* — live `.formula-sum` checks for $t_{CLK} \ge t_{CD,\text{reg}} + t_{PD,\text{logic}} + t_{SETUP}$ and $t_{CD,\text{reg}} + t_{CD,\text{logic}} \ge t_{HOLD}$.
  - **L06 (`chapters/L06-fsm.html`):**
    1. *FSM State-Transition & Encoding Stepper* — step input sequences through state diagrams and binary state encodings ($\lceil \log_2 S \rceil$ flip-flops); **"Break It"** highlights unreachable states and asynchronous metastability.
    2. *FSM Truth-Table Synthesizer* — derive next-state and output equations from transition arcs.
  - **L07 (`chapters/L07-performance.html`):**
    1. *Pipeline Contour & Throughput Explorer* — place registers along valid pipeline contours; live `.formula-sum` for $T_{\text{clk}} = \max(t_{PD,i}) + t_{\text{reg}}$, latency $K \cdot T_{\text{clk}}$, and throughput $1/T_{\text{clk}}$; **"Break It"** catches invalid contours crossing paths unevenly.
  - **L08 (`chapters/L08-tradeoffs.html`):**
    1. *Dynamic Power ($C V_{DD}^2 f$) & Adder Architecture Tradeoff Lab* — compare ripple-carry, carry-select, and carry-lookahead $t_{PD}$ vs. area decompositions.
- **Shared Library Additions:**
  - `js/core/timing.js`: setup/hold/clock-period constraint solver, pipeline contour latency/throughput calculator, dynamic power & adder delay formulas.
  - `js/components/waveform.js`: shared SVG clock/signal timing diagram primitive (reused in M2 and M6).
- **Exit Criteria:** Unit 1 (L01–L08, 55 videos) complete on hub, `timing.js` tested in `tests.html`, `verify.py` exit 0.

---

### M3: Beta ISA, Assembly & Models of Computation (`L09`, `L10a`, `L10b`, 16 videos)
- **Chapters & Videos:** `isa` (9), `assembly` (4), `models` (3).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L09 (`chapters/L09-isa.html`):**
    1. *32-Bit Beta Instruction Encoder/Decoder* — clickable `OPCODE[31:26]`, `RC`, `RA`, `RB`/16-bit signed literal bitfields with live hex/binary/assembly disassembly.
    2. *PC-Relative Branch Target Calculator* — decomposed `PC + 4 + 4 * sext(C)`; **"Break It"** demonstrates 16-bit sign-extension truncation and unaligned offsets.
  - **L10a (`chapters/L10-assembly.html`):**
    1. *Two-Pass Assembler & Symbol Table Stepper* — step Pass 1 (label address assignment) and Pass 2 (branch offset resolution); **"Break It"** catches forward-reference and out-of-range branch errors.
  - **L10b (`chapters/L10-models.html`):**
    1. *Turing Machine Tape & State Stepper* — step head movement, tape symbols, and halting states; **"Break It"** demonstrates non-halting loops and the halting-problem diagonalization contradiction.
- **Shared Library Additions:**
  - `js/core/beta.js`: 32-bit Beta instruction encode/decode, `sext16`, branch-target math, two-pass symbol resolver, and Turing machine step engine.
  - `js/components/bitfield.js`: generalized interactive bit-field slicer/comparator (reused across L09, L13, L14, L16).
- **Exit Criteria:** L09–L10b live on hub, `beta.js` tested in `tests.html`, `verify.py` exit 0.

---

### M4: Compilers, Procedures/Stacks & Building the Beta (`L11`–`L13`, 16 videos)
- **Chapters & Videos:** `compilers` (5), `stacks` (5), `beta` (6).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L11 (`chapters/L11-compilers.html`):**
    1. *Expression AST to Beta Assembly Stepper* — visualize expression parse trees (reusing `renderBinaryTreeSvg`), register allocation, and generated Beta instructions; **"Break It"** shows register clobbering when temps aren't spilled.
  - **L12 (`chapters/L12-stacks.html`):**
    1. *Activation Record & Stack-Frame Tracer* — step `CALL` / `RTN` across `SP`, `BP`, `LP`, saved registers, and `BP - 4*k` arguments; **"Break It"** demonstrates missing callee-save restore and dangling `LP`.
  - **L13 (`chapters/L13-beta.html`):**
    1. *Beta Datapath & Control-ROM Workbench* — select instruction class (`ALU`, `LD`, `ST`, `BEQ/BNE`, `JMP`) and toggle `PCSEL`, `ASEL`, `BSEL`, `ALUOP`, `WDSEL`, `WERF`, `WR`; **"Break It"** triggers wrong mux routing and `ILLOP` traps.
- **Shared Library Additions:**
  - Extend `js/core/beta.js` with stack-frame layout offsets, expression AST-to-Beta compiler rules, and Beta control-signal truth verifier.
- **Exit Criteria:** L11–L13 live on hub, `beta.js` unit tests expanded, `verify.py` exit 0.

---

### M5: Caches & Pipelined Beta (`L14`–`L15`, 16 videos) — *Unit 2 Complete*
- **Chapters & Videos:** `caches` (10), `pipelined_beta` (6).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L14 (`chapters/L14-caches.html`):**
    1. *Address Split (`Tag | Index | Offset`) & Associativity Simulator* — configure direct-mapped, $N$-way set-associative, or fully associative caches (reusing `bitfield.js`) and step memory accesses; **"Break It"** demonstrates direct-mapped ping-pong conflict thrashing and dirty write-back evictions.
    2. *AMAT Explorer* — decomposed `.formula-sum` for $\text{AMAT} = t_{\text{hit}} + \text{MissRate} \cdot t_{\text{miss}}$.
  - **L15 (`chapters/L15-pipelined-beta.html`):**
    1. *5-Stage (`IF/RF/ALU/MEM/WB`) Pipeline Hazard Timeline* — step instruction sequences with forwarding/bypassing toggled on/off; **"Break It"** exposes RAW hazards without bypass, 1-cycle load-use bubbles, and branch-delay flushes.
- **Shared Library Additions:**
  - `js/core/memory.js`: cache geometry bit-splitter, LRU/FIFO set-associative hit/miss/dirty-eviction simulator, AMAT math.
  - `js/core/pipeline.js`: 5-stage Beta hazard detector, stall/bypass cycle schedule generator, CPI calculator.
  - `js/components/cycle-grid.js`: reusable cycle-by-cycle timeline grid (reused in L15, L17, L18, L19).
- **Exit Criteria:** Unit 2 (L09–L15, 48 videos) complete on hub, `memory.js` and `pipeline.js` tested in `tests.html`, `verify.py` exit 0.

---

### M6: Virtual Memory, OS Processes & Interrupts (`L16`–`L18`, 18 videos)
- **Chapters & Videos:** `virtual_memory` (6), `os` (5), `interrupts` (7).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L16 (`chapters/L16-virtual-memory.html`):**
    1. *MMU, Page Table & TLB Translation Stepper* — split `VA = VPN | Offset` -> `PA = PPN | Offset` (reusing `bitfield.js`), step TLB lookup + page-table walk, and compute page-table size $2^{|\text{VPN}|} \times \text{PTE}$; **"Break It"** triggers page faults (`R=0`), write-protection traps, and stale TLBs across context switches.
  - **L17 (`chapters/L17-os.html`):**
    1. *Timesharing, PCB & `SVC` Trap Stepper* — step user-mode execution, timer/`SVC` trap into kernel `XP` (`XP - 4` adjustment), and PCB register save/restore.
  - **L18 (`chapters/L18-interrupts.html`):**
    1. *Weak vs. Strong Priority Preemption & Deadline Budget* — schedule competing device ISRs on `cycle-grid.js` with `.formula-sum` deadline checks ($\sum C_i \le T$); **"Break It"** demonstrates missed deadlines under weak priority inversion.
- **Shared Library Additions:**
  - Extend `js/core/memory.js` with VA->PA translation, TLB/page-table state, and real-time ISR deadline/preemption scheduler helpers.
- **Exit Criteria:** L16–L18 live on hub, `memory.js` unit tests expanded, `verify.py` exit 0.

---

### M7: Concurrency, Communication & Parallel Processing (`L19`–`L21`, 17 videos) — *Full Course Complete*
- **Chapters & Videos:** `synchronization` (5), `communications` (6), `parallel` (6).
- **Planned Exercises & "Break It" Sandboxes:**
  - **L19 (`chapters/L19-synchronization.html`):**
    1. *Semaphore (`wait`/`signal`) & Bounded-Buffer Interleaving Stepper* — step producer/consumer schedules; **"Break It"** triggers lost wakeups without atomic `test-and-set` and circular-wait deadlocks.
  - **L20 (`chapters/L20-communications.html`):**
    1. *Interconnect Topology & Latency/Bisection Calculator* — compare bus, ring, 2D mesh, and crossbar ($O(N^2)$ scaling, hop count, bisection bandwidth, and decomposed latency $t_{\text{prop}} + L/\text{BW}$).
  - **L21 (`chapters/L21-parallel.html`):**
    1. *Amdahl's Law & MSI/MESI Cache Coherence Lab* — live `.formula-sum` speedup $S = 1 / ((1 - f) + f/P)$ and step-by-step core cache invalidations; **"Break It"** demonstrates false-sharing cache-line ping-pong.
- **Shared Library Additions:**
  - `js/core/concurrency.js`: semaphore/deadlock interleaving checker, topology bisection/latency formulas, Amdahl speedup, and MSI/MESI state-transition helper.
- **Exit Criteria:** All 22 topics (`L01`–`L21`, 138 videos) live on the hub, full `tests.html` suite passing, `verify.py` exit 0.

---

## 4. Standard Per-Milestone Workflow

Execute each milestone (`M1`–`M7`) using this repeatable loop:
1. **Survey:** Read `../ComputerStructures/videos/<topic>/lecture.html` and `*.srtx` transcripts per [build-lecture-exercises/SKILL.md](.agents/skills/build-lecture-exercises/SKILL.md).
2. **Extract & Test Core Logic:** Implement pure algorithms/formulas in `js/core/*.js` and add unit tests to `tests.html` first.
3. **Build Exercises:** Create `chapters/L<NN>-<topic>.html` and `js/chapters/l<nn>/ex*.js`, reusing `js/components/` primitives and keeping bespoke SVG/choreography + `check` callbacks inline with top-level static datasets.
4. **Audit Usability:** Run the [audit-exercise-usability/SKILL.md](.agents/skills/audit-exercise-usability/SKILL.md) checklist (single source of truth, decomposed `.formula-sum`, synchronous `typeset`, explicit stepper beats, 1-to-1 `.concepts-box` coverage).
5. **Verify:** Run `python3 .agents/skills/build-lecture-exercises/scripts/verify.py` and confirm `tests.html` passes in browser before moving to the next milestone.
