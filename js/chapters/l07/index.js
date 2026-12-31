/* L07 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-pipeline-contours.js';
import { initEx2 } from './ex2-handshakes.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  initEx1(ctx);
  initEx2(document.getElementById('ex2-root'), ctx.progress.markDone);
});
