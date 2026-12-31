---
name: build-lecture-exercises
description: >-
  Builds standalone GitHub-Pages-ready interactive supplemental exercises for a
  6.004 lecture chapter from its video transcripts and HTML in ../ComputerStructures/videos/.
  Use when creating or expanding interactive exercises for any course topic (L01-L21).
---

# Build Interactive Lecture Exercises

Create standalone interactive labs and graded challenges for a 6.004 chapter while following [AGENTS.md](../../../AGENTS.md).

## Steps

1. **Survey Source Videos & Transcripts**
   - Read `../ComputerStructures/videos/<topic>/lecture.html` and all `*.srtx` files in that directory.
   - Verify **MIT 6.004 Beta-specific conventions** directly against `*.srtx` (do not assume generic textbook/MIPS defaults—e.g., Beta uses a 2-cycle `LD` load-use stall with `BYPASS_WB`, `SVC` vectors to `IllOp` `0x80000004`, and weak-priority ISR blocking only considers `pri(j) <= pri(i)`). Confirm every computed constant and dual topology against the source transcript before writing tests or hints.
   - Check [course-archetypes.md](./references/course-archetypes.md) to select the best interactive archetypes and "Break It" failure modes for the chapter's concepts.
   - Identify gaps where videos explain mechanisms or formulas without hands-on practice.

2. **Structure Per-Chapter Page & ES Modules**
   - When adding chapters beyond L01, organize `index.html` as a course hub linking to per-chapter pages (e.g., `chapters/L01-info.html`, `chapters/L02-digital.html`).
   - Share `../css/style.css`, `../js/core/`, and `../js/components/` via relative paths; use `mountChapterShell()` (`js/components/shell.js`) with `<body data-chapter="lNN">` so each chapter tracks completion independently in `localStorage`.
   - Follow the **Rule-of-Three + Purity-Test** boundary: put pure domain/math/coding helpers in `js/core/` (with unit tests in `tests.html`), reuse `js/components/ui.js` primitives (`createFormulaBox`, `createStatCards`, `createDataTable`, `createBitBank`, `createStepperControls`, `createToggleBar`, `createChallengeGroup`) and `renderBinaryTreeSvg` where appropriate, and keep bespoke choreography, unique SVGs, and custom `check` callbacks inline in `js/chapters/<ch>/ex*.js` with static datasets hoisted to module top level.

3. **Design for Usability & Low Clutter**
   - Keep each exercise focused on 1–2 core mechanisms; use direct manipulation (clickable diagrams/switches/waveforms/grids) rather than repetitive text boxes.
   - Assign each metric a single canonical readout (`.formula-sum` for decomposed equations; `.stats-grid` only for distinct summary stats).
   - Provide configurable scale parameters where appropriate (bit width, cache geometry, pipeline depth) and ensure all steppers expose explicit start/intermediate/terminal/next-cycle beats.
   - Use semantic CSS classes in `css/style.css` and `THEME` tokens in `js/core/dom.js` rather than static inline `style:` strings or raw hex literals in JS.

4. **Align Concepts, Challenges & MathJax**
   - Write `<details class="concepts-box" open>` for each exercise and cross-audit that every formula, rule, and edge case needed by its graded challenges is included.
   - Use inline `$ ... $` LaTeX and `createFormulaBox()` (or synchronous `typeset(node)` from `js/core/dom.js`) on every dynamic formula update.
   - Mount `<input>`/`<select>` controls once outside dynamic containers so typing never loses focus.

5. **Validate Before Finishing**
   - Run `python3 .agents/skills/build-lecture-exercises/scripts/verify.py` to verify:
     1. Clean `html.parser` parse and valid relative local `<link>`/`<script>` paths.
     2. Balanced `$` delimiters inside every `.concepts-box`.
     3. Balanced `()`, `{}`, `[]`, strings, template literals, and comments across all `.js` files.
     4. Complete ES module `import`/`export` graph resolution across `js/` and `tests.html`.
     5. Every `getElementById('...')` in JS matches an ID in the chapter HTML, and no unexpected static inline `style:` attributes crept into JS.
   - Run `python3 .agents/skills/audit-exercise-usability/scripts/verify_browser.py` (or `--pages L<NN>` for targeted edits) to verify `tests.html` passes, zero runtime JS/console/local-asset errors, zero horizontal overflow across `1280×900` / `768×1024` / `390×844` (including after loading dynamic tables), and zero SVG `<text>`/`<rect>` clipping or label overlaps.
