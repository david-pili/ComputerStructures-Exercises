/* L21 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1, initEx2 } from './ex1-amdahl-mesi.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2].forEach((fn) => fn(ctx));
});
