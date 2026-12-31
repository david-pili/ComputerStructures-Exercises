# 6.004 Course Archetypes Reference (`L01`–`L21`)

Use this reference when designing exercises for any topic in `../ComputerStructures/videos/<topic>/`.

## Interactive Archetypes
1. **Decomposed Formula & Tradeoff Explorer** — live sliders/inputs + `.formula-sum` term-by-term breakdown.
2. **Direct-Manipulation Structural Builder** — clickable trees, circuits, K-maps, diagrams, or geometries.
3. **Cycle / Step-Through Execution Visualizer** — explicit start → step → match/commit → next-cycle stepper.
4. **Bit-Field & Representation Comparator** — clickable bit banks / field splitters with live encodings.
5. **2D Grid & "Break It" Failure-Mode Lab** — 2D matrices, conflict grids, or intentional edge-case sandboxes.

---

## Unit 1: Digital Circuits (`L01`–`L08`)

| Lecture | Folder (`videos/`) | Videos | Primary Archetypes | Key Decomposed Formulas / Budgets | "Break It" Failure Modes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| L01. Basics of Information | `info` | 11 | 1, 2, 3, 4, 5 | $\log_2(N/M)$, $H(X)=\sum p_i\log_2(1/p_i)$, $\sum b_i 2^i$, $E[L]=\sum p_i\ell_i$, 2D parity | Prefix collisions, `-0`, signed overflow, 4-bit parity rectangle |
| L02. The Digital Abstraction | `digital` | 7 | 1, 2 | $N_M = V_{OL}/V_{OH}$ margins: $N_{MH}=V_{OH}-V_{IH}$, $N_{ML}=V_{IL}-V_{OL}$ | Invalid/forbidden voltage zone, gain $< 1$ failing static discipline |
| L03. CMOS Technology | `cmos` | 7 | 2, 1 | Complementary pullup (PFET) / pulldown (NFET) duals; $t_{PD}, t_{CD}$ | Non-complementary short ($V_{DD}$ to GND), floating output, non-lenient glitch |
| L04. Combinational Logic | `combinational` | 7 | 2, 5 | Sum-of-products minterms, K-map prime implicants, MUX/ROM truth tables | Redundant/non-minimal implicants, static hazard without consensus term |
| L05. Sequential Logic | `sequential` | 6 | 3, 1 | $t_{CLK} \ge t_{CD,\text{reg}} + t_{PD,\text{logic}} + t_{SETUP}$, $t_{CD,\text{reg}} + t_{CD,\text{logic}} \ge t_{HOLD}$ | Hold-time violation (race-through), setup-time violation, latch transparency |
| L06. Finite State Machines | `fsm` | 6 | 2, 3 | State count $\lceil\log_2 S\rceil$ bits, next-state/output truth tables | Unreachable states, asynchronous input metastability |
| L07. Performance Measures | `performance` | 6 | 2, 1, 3 | $K$-stage pipeline $T_{\text{clk}} = \max(t_{PD,i}) + t_{\text{reg}}$, throughput $= 1/T_{\text{clk}}$, latency $= K \cdot T_{\text{clk}}$ | Unbalanced pipeline stage bottleneck, invalid contour crossing |
| L08. Design Tradeoffs | `tradeoffs` | 5 | 1, 2 | Dynamic power $P \propto C V_{DD}^2 f$, carry-select/lookahead $t_{PD}$ & area | $V_{DD}$ vs. frequency scaling limit, ripple-carry worst-case path |

---

## Unit 2: Programmable Architectures (`L09`–`L15`)

| Lecture | Folder (`videos/`) | Videos | Primary Archetypes | Key Decomposed Formulas / Budgets | "Break It" Failure Modes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| L09. Instruction Set Architectures | `isa` | 9 | 4, 3 | 32-bit Beta fields (`OPCODE[31:26]`, `RC`, `RA`, `RB`/`literal[15:0]`), branch target `PC + 4 + 4*sext(C)` | Sign-extension truncation, unaligned PC offset |
| L10a. Assembly Language | `assembly` | 4 | 3, 4 | Two-pass symbol table addresses, macro expansion | Forward-reference offset error, branch out of 16-bit signed range |
| L10b. Models of Computation | `models` | 3 | 3 | Turing Machine tape/head/state transition table & step trace | Non-halting loop, halting-problem diagonalization contradiction |
| L11. Compilers | `compilers` | 5 | 2, 3 | Expression AST → register-allocated Beta assembly, stack temp count | Register clobbering, operator precedence mismatch |
| L12. Procedures & Stacks | `stacks` | 5 | 3 | Activation record offsets (`BP - 4*k`, `LP`, `BP`, saved regs, args) | Stack frame corruption, missing callee-save restore, dangling `LP` |
| L13. Building the Beta | `beta` | 6 | 3, 4 | Control signals (`PCSEL`, `ASEL`, `BSEL`, `ALUOP`, `WDSEL`, `WERF`, `WR`) per instruction | Wrong `WDSEL`/`BSEL` mux routing, illegal opcode (`ILLOP`) vector |
| L14. Caches & Memory Hierarchy | `caches` | 10 | 4, 1, 5 | `AMAT = HitTime + MissRate * MissPenalty`, `Tag | Index | BlockOffset` bit split | Direct-mapped ping-pong conflict thrashing, write-back dirty eviction |
| L15. Pipelining the Beta | `pipelined_beta` | 6 | 3, 5 | 5-stage (`IF/RF/ALU/MEM/WB`) cycles, CPI with stalls/bypassing | RAW data hazard without bypass, load-use 1-cycle bubble, branch delay/flush |

---

## Unit 3: Computer Organization (`L16`–`L21`)

| Lecture | Folder (`videos/`) | Videos | Primary Archetypes | Key Decomposed Formulas / Budgets | "Break It" Failure Modes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| L16. Virtual Memory | `virtual_memory` | 6 | 4, 3, 1 | `VA = VPN | Offset` → `PA = PPN | Offset`, page table size $= 2^{|VPN|} \times \text{PTE}$ | TLB miss + page fault (`R=0`), write-protection violation, context-switch stale TLB |
| L17. Virtualizing the Processor | `os` | 5 | 3 | Timesharing quantum, PCB register save/restore, `SVC` trap handler | User-mode privileged/illegal op trap, missing `XP` (`-4` adjustment) |
| L18. Devices & Interrupts | `interrupts` | 7 | 3, 1 | Real-time deadline budget $\sum C_i \le T$, weak vs. strong priority preemption | Missed deadline under weak priority inversion, stack overflow on nested interrupts |
| L19. Concurrency & Synchronization | `synchronization` | 5 | 3, 5 | Semaphore `wait(S)`/`signal(S)` count invariant, bounded-buffer slots | Lost wakeup / race without atomic `test-and-set`, circular wait deadlock |
| L20. System-level Communication | `communications` | 6 | 1, 5 | Bandwidth, bisection bandwidth, hop count, latency $= t_{\text{prop}} + L/BW$ | Bus contention bottleneck, crossbar $O(N^2)$ scaling, link failure |
| L21. Parallel Processing | `parallel` | 6 | 3, 5, 1 | Speedup $S = 1 / ((1 - f) + f/P)$ (Amdahl's Law), MSI/MESI state transitions | False sharing cache-line ping-pong, Amdahl serial bottleneck |
