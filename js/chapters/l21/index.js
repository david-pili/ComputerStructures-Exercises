/* L21 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1, initEx2 } from './ex1-amdahl-mesi.js';
import { initEx3 } from './ex3-ilp-simd.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2, initEx3].forEach((fn) => fn(ctx));
});
