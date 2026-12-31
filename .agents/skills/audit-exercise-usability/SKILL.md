---
name: audit-exercise-usability
description: >-
  Audits existing interactive 6.004 exercises for natural usability, information
  balance, anti-redundancy, zero-flash MathJax rendering, stepper clarity, and
  concept-to-challenge alignment. Use when reviewing or refining exercises.
---

# Audit Exercise Usability & Information Balance

Run this checklist against any exercise in `ComputerStructures-Exercises/` to eliminate overload, redundancy, and interaction friction.

## Checklist

1. **Redundancy & Overload Check**
   - Does `.stats-grid` duplicate any scalar already shown in `.formula-sum`? Remove the duplicate.
   - Is `.concepts-box` concise (bulleted, scannable) rather than a wall of prose?
   - Are diagnostics and hints hidden until interaction or error?

2. **Formula Decomposition & MathJax Check**
   - Do all sum/budget/timing/bound readouts show term-by-term decomposition before the final result?
   - Do all dynamic updates invoke `createFormulaBox()` or synchronous `typeset(node)` from `js/core/dom.js` (`MathJax.tex2chtml()`) with zero `setTimeout` flicker?

3. **Stepper & Progressive-Reveal Check**
   - Does every logical phase (start/root, step, match/commit, return/reset) have its own visible state?
   - Are visual chunks/delimiters revealed only as each unit completes, without spoiling undecoded input?

4. **Naming, Axes & Completeness Check**
   - Are labels unambiguous (outcomes vs. trials), with explicit axis headers and legends on 2D grids/graphs?
   - Do filter/clue buttons show live remaining counts and avoid dead-end paths?
   - Does `<details class="concepts-box" open>` cover 100% of formulas and edge cases tested by the exercise's graded challenges?

5. **Architecture, Pragmatic DRY & Styling Check**
   - Is pure math/coding logic extracted to `js/core/` and covered in `tests.html`?
   - Are reused widgets using `js/components/ui.js` rather than duplicated DOM loops, while bespoke SVGs/choreography/custom `check` callbacks remain readable inline (no rigid JSON rule DSL)?
   - Are static datasets hoisted to module top level, and are static inline `style:` strings / raw hex colors replaced with `css/style.css` utility classes and `THEME` tokens?

6. **Static & Browser Verification**
   - Run `python3 .agents/skills/build-lecture-exercises/scripts/verify.py` after any fix.
   - Run the headless WebKit 6.0 + GTK 4 Broadway verifier to check `tests.html`, runtime JS/console/local-asset errors, responsive overflow across viewports (`1280x900`, `768x1024`, `390x844`), SVG `<text>`/`<rect>` clipping & label overlaps, and interactive spot checks:
     ```bash
     python3 .agents/skills/audit-exercise-usability/scripts/verify_browser.py
     ```
     Optional flags: `--viewports 1280x900,768x1024,390x844`, `--pages L07,L08`, `--skip-svg`, `--skip-spot-checks`, `--json-out <path>`, `--broadway-display :55`.
