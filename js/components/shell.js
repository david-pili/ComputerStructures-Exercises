/* Auto-discovered chapter shell: topbar, sidebar TOC, section filter, and progress */
import { el } from '../core/dom.js';
import { createChapterProgress } from '../core/progress.js';

export function mountChapterShell() {
  const main = document.querySelector('main.main-content');
  const chapterId = document.body.dataset.chapter || 'l01';
  const title = document.body.dataset.title || 'Computation Structures';
  const subtitle = document.body.dataset.subtitle || 'Interactive Supplemental Exercises';
  const hubHref = document.body.dataset.hub || '';

  const sections = Array.from(document.querySelectorAll('.topic-section'));
  const cards = Array.from(document.querySelectorAll('.exercise-card[data-ex]'));
  const exerciseIds = cards.map((c) => c.dataset.ex);

  const progressText = el('span', { id: 'progress-text', textContent: `0 / ${exerciseIds.length} completed` });
  const progressFill = el('div', { id: 'progress-bar-fill', className: 'progress-fill' });
  const resetBtn = el('button', {
    id: 'reset-progress-btn',
    className: 'btn btn-ghost btn-sm',
    type: 'button',
    textContent: 'Reset Progress'
  });

  const brandChildren = [];
  if (hubHref) {
    brandChildren.push(
      el('a', { className: 'hub-back-link', href: hubHref, textContent: '\u2190 All Chapters' })
    );
  }
  brandChildren.push(
    el('span', { className: 'brand-badge', textContent: '6.004' }),
    el('div', null, [
      el('h1', { textContent: title }),
      el('p', { className: 'subtitle', textContent: subtitle })
    ])
  );

  const topbar = el('header', { className: 'topbar' }, [
    el('div', { className: 'topbar-inner' }, [
      el('div', { className: 'brand' }, brandChildren),
      el('div', { className: 'progress-panel' }, [
        el('div', { className: 'progress-meta' }, [progressText, resetBtn]),
        el('div', { className: 'progress-track', 'aria-label': 'Exercise completion progress' }, [progressFill])
      ])
    ])
  ]);

  const navGroups = [];
  const filterOptions = [el('option', { value: 'all', textContent: 'All Sections' })];

  sections.forEach((sec) => {
    const secId = sec.id;
    const h2 = sec.querySelector('.section-heading h2');
    const secTitle = h2 ? h2.textContent.trim() : secId;
    filterOptions.push(el('option', { value: secId, textContent: secTitle }));

    const secCards = Array.from(sec.querySelectorAll('.exercise-card[data-ex]'));
    const navItems = secCards.map((card) => {
      const exId = card.dataset.ex;
      const h3 = card.querySelector('.exercise-header h3');
      const shortTitle = card.dataset.nav || (h3 ? h3.textContent.replace(/^Exercise\s+\d+:\s*/i, '') : exId);
      const exNum = exId.replace(/^ex/i, '');
      const labelText = /^\d+\./.test(shortTitle) ? shortTitle : `${exNum}. ${shortTitle}`;
      return el('a', { className: 'nav-item', href: `#${card.id}`, 'data-ex': exId }, [
        el('span', { className: 'nav-status', id: `nav-status-${exId}` }),
        labelText
      ]);
    });

    navGroups.push(
      el('div', { className: 'nav-group' }, [
        el('a', { className: 'nav-section', href: `#${secId}`, textContent: secTitle }),
        ...navItems
      ])
    );
  });

  const filterSelect = el('select', { id: 'section-filter' }, filterOptions);
  filterSelect.addEventListener('change', () => {
    const val = filterSelect.value;
    sections.forEach((sec) => {
      sec.classList.toggle('hidden', val !== 'all' && sec.dataset.section !== val && sec.id !== val);
    });
  });

  const sidebar = el('aside', { className: 'sidebar', 'aria-label': 'Exercise Navigation' }, [
    el('div', { className: 'sidebar-header', textContent: 'Sections & Exercises' }),
    el('nav', { id: 'sidebar-nav' }, navGroups),
    el('div', { className: 'sidebar-filter' }, [
      el('label', { className: 'filter-label', for: 'section-filter', textContent: 'Filter view:' }),
      filterSelect
    ])
  ]);

  if (main && main.parentNode) {
    const layout = el('div', { className: 'layout' });
    main.parentNode.insertBefore(topbar, main);
    main.parentNode.insertBefore(layout, main);
    layout.append(sidebar, main);
    if (!main.querySelector('.page-footer')) {
      main.append(
        el('footer', { className: 'page-footer' }, [
          el('p', null, [
            'Standalone companion exercises for MIT 6.004 ',
            el('em', { textContent: 'Computation Structures' }),
            ` \u2014 ${title}.`
          ])
        ])
      );
    }
  }

  const progress = createChapterProgress(chapterId, exerciseIds, ({ data, doneCount, total }) => {
    exerciseIds.forEach((id) => {
      const isDone = Boolean(data[id]);
      const badge = document.getElementById(`badge-${id}`);
      if (badge) {
        badge.textContent = isDone ? 'Completed' : 'In Progress';
        badge.classList.toggle('done', isDone);
      }
      const navStatus = document.getElementById(`nav-status-${id}`);
      if (navStatus) navStatus.classList.toggle('done', isDone);
    });
    progressText.textContent = `${doneCount} / ${total} completed`;
    progressFill.style.width = `${total > 0 ? Math.round((doneCount / total) * 100) : 0}%`;
  });

  resetBtn.addEventListener('click', progress.reset);
  progress.refresh();

  return { chapterId, progress, markDone: progress.markDone };
}
