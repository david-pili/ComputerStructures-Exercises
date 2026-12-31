---
description: Course-wide usability, anti-redundancy, math rendering, and interactive exercise standards for ComputerStructures-Exercises.
---

# Interactive Exercise Guidelines (`ComputerStructures-Exercises`)

Design every demonstration and exercise to maximize **natural usability** and **conceptual clarity** while avoiding **information overload** and **redundant readouts**.

## 1. Information Balance & Anti-Redundancy
- **Single Source of Truth:** Never display the same computed value in two places (e.g., do not repeat a `.formula-sum` result inside a `.stats-grid` card). Keep stat cards only for distinct summary metrics not already shown in an equation.
- **Layered Progressive Disclosure:**
  1. Short 1–2 sentence task description.
  2. Collapsible `<details class="concepts-box" open>` with concise bulleted formulas.
  3. Direct-manipulation workbench (diagram, grid, switches, or stepper).
  4. Graded challenges with contextual feedback shown only after user action.
- **Unambiguous Naming & Axes:** Never conflate *number of outcomes* with *number of trials* (e.g., `Two-Dice Roll (36 outcomes)`, not `36 Two-Dice Outcomes`). Multi-dimensional grids/diagrams must label axes explicitly with color-coded headers and a short legend.

## 2. Natural Usability & Direct Manipulation
- **Manipulate, Don't Just Type:** Prefer clickable circuits, trees, bit switches, waveforms, and graphs over text-only drills.
- **Configurable Scale Parameters:** Where bit width, capacity, or geometry affects range or tradeoffs (e.g., $N$-bit integers, cache sets/blocks, pipeline stages), let learners adjust $N$ with presets + custom input.
- **Live Constraint Feedback & Deadlock-Free Paths:** Filter/clue controls must show live remaining counts `(wouldRemain)`, and every valid clue sequence must remain completable to a terminal state.
- **Intentional "Break It" Modes:** Include failure-mode sandboxes where learners can trigger edge cases (e.g., signed overflow, `-0`, prefix collisions, metastability, hazards, cache thrashing, 4-bit parity rectangles, deadlocks) and **visibly observe the actual failure/corruption** (e.g., stale data flagged as error, never a green valid bypass). Default presets must **not** pre-solve Challenge 1 on load.
- **Physical Fidelity Over Slider-Warping:** When modeling physical devices or circuits (e.g., VTC curves, CMOS timing), keep the underlying device curve fixed and let user controls adjust discipline thresholds or choose among discrete devices.

## 3. Decomposed Math & Zero-Flash Rendering
- **Show the Decomposition:** Any exercise computing a sum, timing budget, probability, or bound must show the full term-by-term decomposition in `.formula-sum` before the final scalar.
- **Synchronous MathJax:** Use MathJax 3 CDN (`tex-mml-chtml.js`) with inline `$ ... $` delimiters. Dynamic updates must render synchronously via `typeset(node)` in `js/core/dom.js` (`MathJax.tex2chtml()` + `MathJax.chtmlStylesheet()`) in the same event frame—never rely on debounced `setTimeout` + `typesetPromise` alone for interactive controls.
- **Escape Non-Math `$` Everywhere:** Because MathJax parses `inlineMath: [['$', '$']]` across dynamic HTML and JS strings (not just `.concepts-box`), never write bare currency `$100`/`$0`—use `USD` or `\$`.
- **Persistent Input Controls:** Mount `<input>`/`<select>` controls once outside dynamic `.innerHTML = ''` containers so typing and arrow keys never lose focus.

## 4. Faithful Steppers & Progressive Reveal
- **Explicit State Beats:** Every logical phase in a traversal, clock cycle, or pipeline execution (initial/root → intermediate → match/commit → explicit return/next cycle) must have its own visible step and distinct highlight.
- **Dynamic Grouping:** Visual boundaries, delimiters, or decoded chunks (such as `|`-separated symbol chunks) must appear dynamically only as each unit completes—never pre-split undecoded input.

## 5. Concept-to-Challenge Alignment
- Audit every graded challenge against its exercise's `<details class="concepts-box" open>`: any formula, identity, or edge case required to solve a challenge must be explicitly documented in that summary.

## 6. Static GitHub Pages & ES Module Architecture
- Use native ES modules (`<script type="module">`) organized into pure logic (`js/core/`), composable UI (`js/components/`), and per-exercise chapter modules (`js/chapters/<ch>/`), with `tests.html` covering core logic.
- **Rule-of-Three + Purity-Test Boundary:** Extract pure domain/math/coding logic into `js/core/` (covered by `tests.html`) and genuinely reused UI primitives into `js/components/`. Keep bespoke interaction choreography, unique SVG diagrams, and custom `check` callbacks inline inside each exercise module with static datasets hoisted to module top level—never build a rigid JSON rule DSL.
- **Styling & Palette Tokens:** Use semantic utility classes in `css/style.css` and `THEME` tokens in `js/core/dom.js` instead of static inline `style:` strings or raw hex literals in JS; reserve inline `style:` strictly for dynamic data-driven values (`width:%`, series colors) or SVG `cursor:pointer`.
- **Responsive Layout & SVG Safety:** Wrap tables in `.table-wrap`, use `minmax(0, 1fr)` grid tracks (not bare `1fr`) around wide content, bound `<select>` and `.slider-row input[type="range"]` widths on narrow viewports, and ensure SVG diagrams leave padding for axis/end labels so nothing clips or overlaps at `1280×900`, `768×1024`, or `390×844`.
- Use relative asset paths, `.nojekyll`, `localStorage` progress persistence, and zero external runtime dependencies beyond the optional MathJax 3 CDN (with graceful offline fallback).
- When adding chapters beyond L01, organize `index.html` as a course hub linking to per-chapter pages (e.g., `chapters/L01-info.html`, `chapters/L02-digital.html`) that use `mountChapterShell()` (`js/components/shell.js`) and share `css/style.css` and `js/core/` + `js/components/` via relative paths.
