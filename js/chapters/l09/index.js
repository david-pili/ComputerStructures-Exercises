/* L09 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-beta-encoder.js';
import { initEx2 } from './ex2-branch-target.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2].forEach((fn) => fn(ctx));
});
