/* Exercise 3: Prefix-Code Ambiguity Hunter & Tree Decoder (c1s2v1) */
import { el, btn, setFeedback, THEME } from '../../core/dom.js';
import { fmt, pickRandom } from '../../core/math.js';
import { buildTrie, findAllDecodings } from '../../core/coding.js';
import { createFormulaBox, createStepperControls, createChallengeGroup } from '../../components/ui.js';
import { renderBinaryTreeSvg } from '../../components/binary-tree.js';

const SYMS = ['A', 'B', 'C', 'D'];
const AMBIG_CB = { A: '0', B: '1', C: '10', D: '11' };
const DEC_TESTS = [
  { bits: '10011110', ans: 'CAAB' },
  { bits: '1011100', ans: 'DAB' },
  { bits: '0100101', ans: 'BCD' }
];

export function initEx3({ markDone }) {
  const root = document.getElementById('ex3-root');
  if (!root) return;

  let codebook = { A: '11', B: '0', C: '100', D: '101' };
  let bitstream = '01111';
  let stepIdx = 0;
  let currentPath = '';
  let matchedPath = '';
  let matchedSym = '';
  let decodedSyms = [];
  let decodedChunks = [];

  const codeGrid = el('div', { className: 'panel' });
  const avgLenBox = createFormulaBox();
  const statusLine = el('div', { className: 'feedback' });
  const treeWrap = el('div', { className: 'svg-wrap' });

  const bitInput = el('input', { type: 'text', value: bitstream, className: 'input-md' });
  const stepper = createStepperControls({
    intervalMs: 550,
    onStep: stepDecoder,
    onReset: () => resetDecoder()
  });
  const stripWrap = el('div');
  const outLine = el('div', { className: 'mono mt-xs text-sm' });
  const decoderPanel = el('div', { className: 'panel mt-md' }, [
    el('div', { className: 'panel-title', textContent: 'Step-by-Step Tree Decoder' }),
    el('div', { className: 'challenge-row' }, [el('label', { textContent: 'Bitstream:' }), bitInput, stepper.el]),
    stripWrap,
    outLine
  ]);

  bitInput.addEventListener('input', () => {
    const clean = bitInput.value.replace(/[^01]/g, '');
    if (clean !== bitInput.value) bitInput.value = clean;
    bitstream = clean;
    resetDecoder();
  });

  const codeInputs = {};
  const codeRow = el('div', { className: 'challenge-row' });
  SYMS.forEach((s) => {
    const inp = el('input', { type: 'text', value: codebook[s], className: 'input-xs' });
    inp.addEventListener('input', () => {
      codebook[s] = inp.value.trim();
      resetDecoder();
    });
    codeInputs[s] = inp;
    codeRow.append(el('label', { className: 'mono inline-label' }, [el('strong', { textContent: `${s}:` }), inp]));
  });
  codeGrid.append(el('div', { className: 'panel-title', textContent: 'Editable Codebook' }), codeRow);

  function resetDecoder() {
    stepper.stop();
    stepIdx = 0;
    currentPath = '';
    matchedPath = '';
    matchedSym = '';
    decodedSyms = [];
    decodedChunks = [];
    renderTreeAndDecoder();
  }

  function stepDecoder() {
    const { errors } = buildTrie(codebook, SYMS);
    if (errors.length > 0) return stepper.stop();
    if (matchedPath) {
      if (stepIdx >= bitstream.length) return stepper.stop();
      matchedPath = '';
      matchedSym = '';
      return renderTreeAndDecoder();
    }
    if (stepIdx >= bitstream.length) return stepper.stop();

    currentPath += bitstream[stepIdx++];
    const hit = SYMS.find((s) => codebook[s] === currentPath);
    if (hit) {
      decodedSyms.push(hit);
      decodedChunks.push({ start: stepIdx - currentPath.length, end: stepIdx, sym: hit });
      matchedPath = currentPath;
      matchedSym = hit;
      currentPath = '';
      if (stepIdx >= bitstream.length) stepper.stop();
    }
    renderTreeAndDecoder();
  }

  function renderTreeAndDecoder() {
    const { rootNode, errors } = buildTrie(codebook, SYMS);
    setFeedback(statusLine, errors.length === 0, errors.length === 0 ? 'Valid prefix-free encoding! Every symbol sits at a leaf.' : errors[0]);

    const allValidBits = SYMS.every((s) => /^[01]+$/.test((codebook[s] || '').trim()));
    if (allValidBits) {
      const lens = SYMS.map((s) => codebook[s].trim().length);
      const avg = lens.reduce((a, b) => a + b, 0) / 4;
      avgLenBox.update(`Average codeword length: $\\bar{L} = \\frac{${lens.join(' + ')}}{4} = ${fmt(avg, 2)}$ bits`);
    } else {
      avgLenBox.update('Average codeword length: enter valid 0/1 codewords for A, B, C, D.');
    }

    const activePath = matchedPath || currentPath;
    const svg = renderBinaryTreeSvg({
      roots: rootNode,
      getChildren: (node) => {
        const list = [];
        if (node.children['0']) list.push({ node: node.children['0'], side: 'left', bit: '0' });
        if (node.children['1']) list.push({ node: node.children['1'], side: 'right', bit: '1' });
        return list;
      },
      getEdgeStyle: (_p, child) => {
        const active = activePath.length > 0 && activePath.startsWith(child.path) && child.path.length <= activePath.length;
        return { stroke: active ? (matchedPath ? THEME.green : THEME.amber) : THEME.edgeGray, width: active ? '3' : '2', labelFill: THEME.muted };
      },
      getNodeStyle: (node) => {
        const isActive = node.path === activePath;
        const isMatchedLeaf = Boolean(matchedPath && node.path === matchedPath);
        const isLeafSym = node.syms.length === 1 && !node.children['0'] && !node.children['1'];
        if (node.conflict) return { fill: THEME.redSoft, stroke: THEME.redDark, strokeWidth: isActive ? '3.5' : '2' };
        if (isMatchedLeaf) return { fill: THEME.green, stroke: THEME.greenDark, strokeWidth: '3.5', haloStroke: THEME.green };
        if (isActive) return { fill: THEME.amberSoft, stroke: THEME.amber, strokeWidth: '3.5', haloStroke: THEME.amber };
        if (isLeafSym) return { fill: THEME.greenSoft, stroke: THEME.greenDark, strokeWidth: '2' };
        return { fill: THEME.white, stroke: THEME.muted, strokeWidth: '2' };
      },
      getNodeLabel: (node) => {
        const isMatchedLeaf = Boolean(matchedPath && node.path === matchedPath);
        const isActive = node.path === activePath;
        if (node.syms.length > 0) {
          return { text: node.syms.join(','), fontSize: '13', dy: 5, fill: node.conflict ? THEME.redDark : isMatchedLeaf ? THEME.white : THEME.ink };
        }
        if (node.path === '') return { text: 'R', fontSize: '11', dy: 4, fill: isActive ? THEME.amberDark : THEME.muted };
        return null;
      }
    });

    treeWrap.innerHTML = '';
    treeWrap.append(svg);

    stepper.sync({
      stepLabel: matchedPath && stepIdx < bitstream.length ? 'Step \u2192 Root' : 'Step',
      stepDisabled: errors.length > 0 || stepIdx >= bitstream.length,
      playDisabled: errors.length > 0,
      atEnd: stepIdx >= bitstream.length
    });

    const chunks = decodedChunks.map((c) => ({ ...c, decoded: true }));
    const remStart = decodedChunks.length > 0 ? decodedChunks[decodedChunks.length - 1].end : 0;
    if (remStart < bitstream.length) chunks.push({ start: remStart, end: bitstream.length, sym: null, decoded: false });

    const strip = el('div', { className: 'bitstream-strip' });
    chunks.forEach((chunk, cIdx) => {
      if (cIdx > 0) strip.append(el('span', { className: 'bit-delim', textContent: '|' }));
      const isDecoded = chunk.decoded;
      const isActiveChunk = !isDecoded && !matchedPath && stepIdx >= chunk.start && stepIdx < chunk.end;
      const bitsRow = el('div', { className: 'bit-chunk-bits' });
      for (let i = chunk.start; i < chunk.end; i++) {
        const cls = 'bit-chip' + (i < stepIdx ? ' consumed' : !matchedPath && i === stepIdx ? ' current' : '');
        bitsRow.append(el('span', { className: cls, textContent: bitstream[i] }));
      }
      strip.append(
        el('div', { className: 'bit-chunk' + (isDecoded ? ' decoded-chunk' : isActiveChunk ? ' active-chunk' : '') }, [
          bitsRow,
          el('div', { className: 'bit-chunk-label', textContent: isDecoded ? chunk.sym : '' })
        ])
      );
    });
    stripWrap.innerHTML = '';
    stripWrap.append(strip);

    let statusSuffix;
    if (matchedSym && stepIdx >= bitstream.length) statusSuffix = `Matched leaf: ${matchedSym} ("${matchedPath}") \u2014 done!`;
    else if (matchedSym) statusSuffix = `Matched leaf: ${matchedSym} ("${matchedPath}") \u2014 step to return to root`;
    else if (!currentPath) statusSuffix = `At root \u2014 ready for ${decodedSyms.length > 0 ? 'next' : 'first'} symbol`;
    else statusSuffix = `Traversing prefix: "${currentPath}"`;
    outLine.textContent = `Decoded: "${decodedSyms.join('')}"   |   ${statusSuffix}`;
  }

  function setPreset(cb, bits) {
    codebook = { ...cb };
    SYMS.forEach((s) => {
      codeInputs[s].value = codebook[s];
    });
    if (bits) {
      bitstream = bits;
      bitInput.value = bits;
    }
    resetDecoder();
  }

  const presetBar = el('div', { className: 'toolbar' }, [
    btn('Sheep Code (BAA)', () => setPreset({ A: '11', B: '0', C: '100', D: '101' }, '01111')),
    btn('Fixed 2-bit', () => setPreset({ A: '00', B: '01', C: '10', D: '11' }, '00010100')),
    btn('Ambiguous (Lecture)', () => setPreset({ A: '0', B: '1', C: '10', D: '11' }, '0110'))
  ]);

  let curDec = DEC_TESTS[0];

  const challenges = createChallengeGroup({
    title: 'Graded Challenges (complete all 3 to mark Exercise 3 done)',
    requiredKeys: ['col', 'fix', 'dec'],
    onAllPassed: () => markDone('ex3')
  });

  function renderChallenges() {
    const colInput = el('input', { type: 'text', placeholder: 'e.g. 0110', className: 'mono' });
    const decInput = el('input', { type: 'text', placeholder: 'e.g. CAAB', className: 'mono' });

    challenges.setItems([
      {
        key: 'col',
        prompt: '1) Find a Collision: Under {A:0, B:1, C:10, D:11}, enter any bitstring that has at least 2 distinct decodings.',
        controls: [colInput],
        buttonText: 'Test Collision',
        check: () => {
          const bits = colInput.value.trim();
          if (!/^[01]+$/.test(bits)) return { ok: false, msg: 'Enter a non-empty binary string (0s and 1s).' };
          const decs = findAllDecodings(AMBIG_CB, bits, 4);
          return decs.length >= 2
            ? { ok: true, msg: `Ambiguous! "${bits}" decodes as ${decs.slice(0, 3).join(' or ')}.` }
            : { ok: false, msg: `"${bits}" has ${decs.length} decoding(s). Try combining 1 with 10 or 11.` };
        }
      },
      {
        key: 'fix',
        prompt: '2) Fix the Codebook: Edit the codebook above so all 4 symbols {A,B,C,D} form a valid prefix-free code with average codeword length <= 2.25 bits.',
        buttonText: 'Verify Current Codebook',
        check: () => {
          const { errors } = buildTrie(codebook, SYMS);
          if (errors.length > 0) return { ok: false, msg: errors[0] };
          const avgLen = SYMS.reduce((s, k) => s + codebook[k].length, 0) / 4;
          return avgLen <= 2.25
            ? { ok: true, msg: `Valid prefix-free code! Average codeword length = ${fmt(avgLen, 2)} bits.` }
            : { ok: false, msg: `Valid prefix-free, but average length is ${fmt(avgLen, 2)} (> 2.25).` };
        }
      },
      {
        key: 'dec',
        prompt: `3) Using {A:11, B:0, C:100, D:101}, decode the bitstream "${curDec.bits}":`,
        controls: [decInput],
        buttonText: 'Check Decoding',
        extraButtons: [
          btn('New Bitstream', () => {
            curDec = pickRandom(DEC_TESTS);
            renderChallenges();
          })
        ],
        check: () =>
          decInput.value.trim().toUpperCase() === curDec.ans
            ? { ok: true, msg: `Correct! "${curDec.bits}" decodes to ${curDec.ans}.` }
            : { ok: false, msg: 'Not quite. Walk the tree from the root for each symbol.' }
      }
    ]);
  }

  root.append(presetBar, codeGrid, avgLenBox.el, statusLine, treeWrap, decoderPanel, challenges.el);
  renderTreeAndDecoder();
  renderChallenges();
}
