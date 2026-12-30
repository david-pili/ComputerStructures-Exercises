/* L08 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-power-adders.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1].forEach((fn) => fn(ctx));
});
