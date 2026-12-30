/* L01 chapter entry point */
import { mountChapterShell } from '../../components/shell.js';
import { initEx1 } from './ex1-uncertainty.js';
import { initEx2 } from './ex2-entropy.js';
import { initEx3 } from './ex3-prefix-tree.js';
import { initEx4 } from './ex4-binary-hex.js';
import { initEx5 } from './ex5-twos-complement.js';
import { initEx6 } from './ex6-huffman.js';
import { initEx7 } from './ex7-blocking-lzw.js';
import { initEx8 } from './ex8-hamming.js';
import { initEx9 } from './ex9-parity-2d.js';

document.addEventListener('DOMContentLoaded', () => {
  const ctx = mountChapterShell();
  [initEx1, initEx2, initEx3, initEx4, initEx5, initEx6, initEx7, initEx8, initEx9].forEach((fn) => fn(ctx));
});
