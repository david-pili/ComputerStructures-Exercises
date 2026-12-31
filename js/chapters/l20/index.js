/* L20 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-topologies.js';
import { initEx2 } from './ex2-signaling-links.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2].forEach((fn) => fn(ctx));
});
