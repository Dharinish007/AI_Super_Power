/**
 * Message Navigation Rail - Pure State & Windowing Logic
 *
 * Manages the 5-line sliding window and stable message IDs across edits,
 * regenerations, new messages, and off-screen DOM unmounting.
 */

export const RAIL_WINDOW_SIZE = 5;

/**
 * Computes the visible 5-line window slice and overflow indicators.
 * Pure function: does not mutate inputs.
 *
 * @param {number} totalCount Total number of indexed user messages
 * @param {number} activeIndex 0-based active message index
 * @param {number} [windowSize=5] Maximum visible lines
 * @returns {{ start: number, end: number, count: number, hasAbove: boolean, hasBelow: boolean }}
 */
export function computeRailWindow(totalCount, activeIndex, windowSize = RAIL_WINDOW_SIZE) {
  const total = Math.max(0, Math.floor(Number(totalCount) || 0));
  const size = Math.max(1, Math.floor(Number(windowSize) || RAIL_WINDOW_SIZE));

  if (total === 0) {
    return { start: 0, end: 0, count: 0, hasAbove: false, hasBelow: false };
  }

  const clampedActive = Math.max(0, Math.min(Math.floor(Number(activeIndex) || 0), total - 1));

  if (total <= size) {
    return { start: 0, end: total, count: total, hasAbove: false, hasBelow: false };
  }

  const half = Math.floor(size / 2);
  const start = Math.max(0, Math.min(clampedActive - half, total - size));
  const end = start + size;

  return {
    start,
    end,
    count: end - start,
    hasAbove: start > 0,
    hasBelow: end < total
  };
}

/**
 * Reconciles newly detected DOM messages with the existing index so that
 * message IDs remain stable across edits, regenerations, and new messages.
 *
 * @param {Array<Object>} prevMessages Previously indexed messages
 * @param {Array<Object>} detectedMessages Newly detected messages from DOM
 * @param {string|null} prevActiveId Currently active message ID
 * @param {{ nextSeq?: number }} [seqRef] Mutable counter ref for generating unique IDs
 * @returns {{ messages: Array<Object>, activeId: string|null, activeIndex: number }}
 */
export function reconcileRailMessages(prevMessages = [], detectedMessages = [], prevActiveId = null, seqRef = null) {
  const prev = Array.isArray(prevMessages) ? prevMessages : [];
  const detected = Array.isArray(detectedMessages) ? detectedMessages : [];
  const counter = seqRef || { nextSeq: prev.length + 1 };
  if (typeof counter.nextSeq !== 'number' || counter.nextSeq < 1) {
    counter.nextSeq = prev.length + 1;
  }

  const usedPrevIds = new Set();
  const prevByKeyHint = new Map();
  const prevByElement = new Map();
  for (const item of prev) {
    if (item.keyHint) prevByKeyHint.set(item.keyHint, item);
    if (item.element) prevByElement.set(item.element, item);
  }

  const nextMessages = detected.map((det, idx) => {
    let matched = null;

    // 1. Exact DOM element reference match (survives text edits in-place)
    if (det.element && prevByElement.has(det.element)) {
      const candidate = prevByElement.get(det.element);
      if (!usedPrevIds.has(candidate.id)) matched = candidate;
    }

    // 2. Stable attribute keyHint match (e.g. data-message-id)
    if (!matched && det.keyHint && prevByKeyHint.has(det.keyHint)) {
      const candidate = prevByKeyHint.get(det.keyHint);
      if (!usedPrevIds.has(candidate.id)) matched = candidate;
    }

    // 3. Same index match (preserves ID on edit or regeneration at the same turn)
    if (!matched && idx < prev.length && !usedPrevIds.has(prev[idx].id)) {
      matched = prev[idx];
    }

    const id = matched ? matched.id : `rail-msg-${counter.nextSeq++}`;
    usedPrevIds.add(id);

    return {
      id,
      index: idx + 1,
      keyHint: det.keyHint || null,
      text: det.text || '',
      label: det.label || '📎 Attachment',
      preview40: det.preview40 || det.label || '📎 Attachment',
      timestamp: det.timestamp || null,
      element: det.element || null
    };
  });

  if (nextMessages.length === 0) {
    return { messages: [], activeId: null, activeIndex: 0 };
  }

  let activeIndex = nextMessages.findIndex((m) => m.id === prevActiveId);
  if (activeIndex === -1) {
    const prevIdx = prev.findIndex((m) => m.id === prevActiveId);
    activeIndex = prevIdx >= 0 ? Math.min(prevIdx, nextMessages.length - 1) : 0;
  }

  return {
    messages: nextMessages,
    activeId: nextMessages[activeIndex].id,
    activeIndex
  };
}
