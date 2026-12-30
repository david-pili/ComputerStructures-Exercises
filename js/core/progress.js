/* Chapter-agnostic localStorage progress store */

export function storageKeyFor(chapterId) {
  return `cs_${chapterId}_progress_v1`;
}

export function getChapterSummary(chapterId, totalCount) {
  try {
    const raw = localStorage.getItem(storageKeyFor(chapterId));
    const data = raw ? JSON.parse(raw) : {};
    const done = Object.values(data).filter(Boolean).length;
    return { done, total: totalCount, data };
  } catch (e) {
    return { done: 0, total: totalCount, data: {} };
  }
}

export function createChapterProgress(chapterId, exerciseIds, onChange) {
  const key = storageKeyFor(chapterId);

  function load() {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function save(data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      // ignore storage quota errors
    }
  }

  function refresh() {
    const data = load();
    let doneCount = 0;
    exerciseIds.forEach((id) => {
      if (data[id]) doneCount += 1;
    });
    if (onChange) onChange({ data, doneCount, total: exerciseIds.length });
  }

  function markDone(exId) {
    const data = load();
    if (!data[exId]) {
      data[exId] = true;
      save(data);
      refresh();
    }
  }

  function reset() {
    save({});
    refresh();
  }

  return { load, refresh, markDone, reset };
}
