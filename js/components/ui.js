/* Composable UI widgets shared across chapters and exercises */
import { el, btn, setFeedback, typeset } from '../core/dom.js';

export function createFormulaBox(initialLines = []) {
  const box = el('div', { className: 'formula-sum' });

  function update(lines) {
    const arr = Array.isArray(lines) ? lines : [lines];
    box.innerHTML = '';
    if (arr.length === 1) {
      box.textContent = arr[0];
    } else {
      arr.forEach((line) => {
        if (typeof line === 'string') box.append(el('div', { textContent: line }));
        else if (line) box.append(line);
      });
    }
    typeset(box);
  }

  if (initialLines.length > 0) update(initialLines);
  return { el: box, update };
}

export function createStatCards(initialItems = []) {
  const grid = el('div', { className: 'stats-grid' });

  function update(items) {
    grid.innerHTML = '';
    items.forEach(({ label, value }) => {
      grid.append(
        el('div', { className: 'stat-card' }, [
          el('div', { className: 'stat-label', textContent: label }),
          el('div', { className: 'stat-value', textContent: String(value) })
        ])
      );
    });
  }

  if (initialItems.length > 0) update(initialItems);
  return { el: grid, update };
}

export function createDataTable({ headers, rows }) {
  const tbl = el('table', { className: 'data-table' });
  tbl.append(
    el('thead', null, [
      el(
        'tr',
        null,
        headers.map((h) =>
          h && typeof h === 'object' && !(h instanceof Node)
            ? el('th', { className: h.className || '', textContent: h.text })
            : el('th', { textContent: h })
        )
      )
    ])
  );
  const tbody = el('tbody');
  rows.forEach((row) => {
    tbody.append(
      el(
        'tr',
        null,
        row.map((cell) => {
          if (cell && typeof cell === 'object' && !Array.isArray(cell) && !(cell instanceof Node)) {
            return el(cell.header ? 'th' : 'td', { className: cell.className || '', textContent: cell.text });
          }
          return el('td', null, cell);
        })
      )
    );
  });
  tbl.append(tbody);
  return el('div', { className: 'table-wrap' }, [tbl]);
}

export function createBitBank({ width, value, msbNegative = false, nibbleGroup = false, onToggle }) {
  const bank = el('div', { className: 'bit-bank' });

  function makeSwitch(pos) {
    const isMsb = msbNegative && pos === width - 1;
    const bitOn = (value >> pos) & 1;
    const wt = isMsb ? -(1 << pos) : 1 << pos;
    return el(
      'button',
      {
        type: 'button',
        className: 'bit-switch' + (bitOn ? ' on' : '') + (isMsb ? ' neg-msb' : ''),
        onClick: () => onToggle(pos)
      },
      [
        el('span', { className: 'bit-val', textContent: String(bitOn) }),
        el('span', { className: 'bit-wt', textContent: String(wt) })
      ]
    );
  }

  if (nibbleGroup) {
    const rem = width % 4;
    const groupSizes = [];
    if (rem > 0) groupSizes.push(rem);
    for (let i = 0; i < Math.floor(width / 4); i++) groupSizes.push(4);
    let pos = width - 1;
    groupSizes.forEach((gsz) => {
      const nib = el('div', { className: 'nibble-group' });
      for (let b = 0; b < gsz; b++) nib.append(makeSwitch(pos--));
      bank.append(nib);
    });
  } else {
    for (let pos = width - 1; pos >= 0; pos--) {
      bank.append(makeSwitch(pos));
    }
  }

  return bank;
}

export function createStepperControls({ onStep, onBack, onReset, intervalMs = 550, showPlay = true, showBack = false }) {
  let playTimer = null;
  let lastState = {};

  const stepBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm btn-primary',
    textContent: 'Step',
    onClick: () => onStep()
  });

  const backBtn = showBack
    ? el('button', {
        type: 'button',
        className: 'btn btn-sm',
        textContent: 'Back',
        onClick: () => onBack && onBack()
      })
    : null;

  const playBtn = showPlay
    ? el('button', {
        type: 'button',
        className: 'btn btn-sm',
        textContent: 'Auto-play',
        onClick: () => {
          if (playTimer) {
            stop();
            sync(lastState);
          } else {
            if (lastState.atEnd && onReset) onReset({ restartForPlay: true });
            playTimer = setInterval(() => onStep(), intervalMs);
            sync(lastState);
          }
        }
      })
    : null;

  const resetBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm btn-ghost',
    textContent: 'Reset',
    onClick: () => {
      stop();
      onReset();
    }
  });

  function stop() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
  }

  function sync(state = {}) {
    lastState = state;
    stepBtn.textContent = state.stepLabel || 'Step';
    stepBtn.disabled = Boolean(state.stepDisabled);
    if (backBtn) backBtn.disabled = Boolean(state.backDisabled);
    if (playBtn) {
      playBtn.textContent = playTimer ? 'Pause' : 'Auto-play';
      playBtn.disabled = Boolean(state.playDisabled);
    }
  }

  const wrap = el('span', { className: 'inline-label' }, [stepBtn, backBtn, playBtn, resetBtn]);
  return { el: wrap, sync, stop, isPlaying: () => Boolean(playTimer) };
}

export function createToggleBar(items, { initialValue, size = 'sm', trailing = [], onSelect }) {
  let activeVal = initialValue;
  const buttons = new Map();

  const bar = el('div', { className: 'toolbar' }, [
    ...items.map(({ value, label }) => {
      const b = btn(
        label,
        () => {
          setActive(value);
          if (onSelect) onSelect(value);
        },
        { size, active: value === activeVal }
      );
      buttons.set(value, b);
      return b;
    }),
    ...trailing
  ]);

  function setActive(val) {
    activeVal = val;
    buttons.forEach((b, v) => b.classList.toggle('btn-active', v === activeVal));
  }

  return { el: bar, setActive };
}

export function createChallengeGroup({ title, newButtonLabel, onNewProblems, requiredKeys = [], onAllPassed }) {
  const passed = new Set();
  const box = el('div', { className: 'challenge-box' });
  const body = el('div');

  const headerChildren = [el('span', { textContent: title })];
  if (onNewProblems) {
    headerChildren.push(btn(newButtonLabel || 'New Problems', () => onNewProblems()));
  }
  box.append(el('div', { className: 'challenge-title' }, headerChildren), body);

  function markSubDone(key) {
    passed.add(key);
    if (requiredKeys.length > 0 && requiredKeys.every((k) => passed.has(k)) && onAllPassed) {
      onAllPassed();
    }
  }

  function setItems(items) {
    body.innerHTML = '';
    items.forEach(({ key, prompt, controls = [], buttonText = 'Check', extraButtons = [], check }, idx) => {
      const fb = el('div', { className: 'feedback' });
      const runCheck = () => {
        const res = check();
        if (!res) return;
        setFeedback(fb, res.ok, res.msg);
        if (res.ok === true && key) markSubDone(key);
      };

      controls.forEach((ctrl) => {
        if (ctrl && ctrl.tagName === 'INPUT') {
          ctrl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') runCheck();
          });
        }
      });

      const promptNode =
        typeof prompt === 'string'
          ? el('div', { className: idx > 0 ? 'mt-sm' : '', textContent: prompt })
          : prompt;
      if (promptNode instanceof Node && idx > 0 && typeof prompt !== 'string') {
        promptNode.classList.add('mt-sm');
      }

      body.append(
        promptNode,
        el('div', { className: 'challenge-row' }, [
          ...controls,
          btn(buttonText, runCheck, { variant: 'primary' }),
          ...extraButtons
        ]),
        fb
      );
    });
  }

  return { el: box, setItems, markSubDone };
}
