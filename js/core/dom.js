/* DOM, SVG, palette tokens, feedback, and synchronous MathJax rendering */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const THEME = {
  amber: '#d97706',
  amberDark: '#92400e',
  amberEdge: '#b45309',
  amberSoft: '#fde68a',
  amberPale: '#fef3c7',
  green: '#16a34a',
  greenDark: '#15803d',
  greenSoft: '#dcfce7',
  red: '#dc2626',
  redDark: '#b91c1c',
  redSoft: '#fee2e2',
  redBorder: '#ef4444',
  blue: '#2563eb',
  blueSoft: '#dbeafe',
  purple: '#9333ea',
  slate: '#64748b',
  slateLight: '#cbd5e1',
  gridLine: '#e5e7eb',
  edgeGray: '#9ca3af',
  ink: '#111827',
  text: '#1f2937',
  muted: '#4b5563',
  white: '#ffffff',
  series: ['#d97706', '#2563eb', '#16a34a', '#9333ea', '#dc2626']
};

export function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === null || v === undefined) return;
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        node.setAttribute(k, String(v));
      }
    });
  }
  if (children !== undefined) {
    const list = Array.isArray(children) ? children : [children];
    list.forEach((c) => {
      if (c === null || c === undefined) return;
      if (typeof c === 'string' || typeof c === 'number') {
        node.appendChild(document.createTextNode(String(c)));
      } else {
        node.appendChild(c);
      }
    });
  }
  return node;
}

export function svgEl(tag, attrs, children) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    Object.entries(attrs).forEach(([k, v]) => {
      if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    });
  }
  if (children !== undefined) {
    (Array.isArray(children) ? children : [children]).forEach((c) => {
      if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else if (c) node.appendChild(c);
    });
  }
  return node;
}

export function setFeedback(target, ok, msg) {
  if (!target) return;
  target.className = 'feedback show ' + (ok === true ? 'ok' : ok === false ? 'err' : 'info');
  target.textContent = msg;
}

export function btn(label, onClick, opts = {}) {
  const size = opts.size === undefined ? 'sm' : opts.size;
  const classes = ['btn'];
  if (opts.variant) classes.push(`btn-${opts.variant}`);
  if (size) classes.push(`btn-${size}`);
  if (opts.active) classes.push('btn-active');
  return el('button', {
    type: 'button',
    className: classes.join(' '),
    textContent: label,
    disabled: opts.disabled ? 'disabled' : null,
    onClick
  });
}

function typesetSync(node) {
  if (!window.MathJax || typeof window.MathJax.tex2chtml !== 'function') {
    return false;
  }
  try {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (cur.parentElement && cur.parentElement.closest('mjx-container')) continue;
      if (cur.nodeValue && cur.nodeValue.indexOf('$') !== -1) {
        textNodes.push(cur);
      }
    }
    let rendered = false;
    textNodes.forEach((tn) => {
      const parts = tn.nodeValue.split(/\$([^$]+)\$/g);
      if (parts.length <= 1) return;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) {
          if (parts[i]) frag.appendChild(document.createTextNode(parts[i]));
        } else {
          frag.appendChild(window.MathJax.tex2chtml(parts[i], { display: false }));
          rendered = true;
        }
      }
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    });
    if (rendered && typeof window.MathJax.chtmlStylesheet === 'function') {
      const sheet = window.MathJax.chtmlStylesheet();
      if (sheet && !sheet.parentNode && document.head) {
        document.head.appendChild(sheet);
      }
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function typeset(node) {
  if (!node) {
    if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
      window.MathJax.typesetPromise().catch(() => {});
    }
    return;
  }
  if (typesetSync(node)) return;
  if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
    window.MathJax.startup.promise
      .then(() => {
        if (node.isConnected && !typesetSync(node) && typeof window.MathJax.typesetPromise === 'function') {
          return window.MathJax.typesetPromise([node]);
        }
      })
      .catch(() => {});
  } else if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
    window.MathJax.typesetPromise([node]).catch(() => {});
  }
}
