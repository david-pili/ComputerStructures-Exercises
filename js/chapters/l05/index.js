/* L05 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-latch-reg.js';
import { initEx2 } from './ex2-timing-budget.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2].forEach((fn) => fn(ctx));
});
