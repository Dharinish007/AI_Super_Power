/**
 * AI Context Monitor - Smart Handoff Suggestion (80%+ Usage)
 *
 * Suggests creating a Capsule when a chat reaches >= 80% of an EXACT or OBSERVED
 * context window. Dismissing hides the suggestion for that chat until usage drops
 * below 80% and rises again.
 */

export const HANDOFF_DISMISS_KEY = 'handoff_dismissed';
const MAX_DISMISSED_CHATS = 200;

/**
 * Pure predicate determining whether the handoff suggestion should be shown.
 * @param {{
 *   percentage: number|null|undefined,
 *   limitEvidenceType: string|null|undefined,
 *   enabled?: boolean,
 *   dismissed?: boolean
 * }} params
 * @returns {boolean}
 */
export function shouldShowHandoffSuggestion({ percentage, limitEvidenceType, enabled = true, dismissed = false } = {}) {
  if (!enabled || dismissed) return false;
  if (limitEvidenceType !== 'EXACT' && limitEvidenceType !== 'OBSERVED') return false;
  if (typeof percentage !== 'number' || !Number.isFinite(percentage)) return false;
  return percentage >= 80;
}

/**
 * Reads the dismissed-chats map from storage.
 * @param {{ get: Function }} area
 * @returns {Promise<Record<string, { dismissedAt: number }>>}
 */
export async function readDismissedHandoffs(area) {
  if (!area || typeof area.get !== 'function') return {};
  try {
    const res = await area.get(HANDOFF_DISMISS_KEY);
    const map = res?.[HANDOFF_DISMISS_KEY];
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch (_) {
    return {};
  }
}

/**
 * Records a dismissal for `chatId` in storage.
 * @param {{ get: Function, set: Function }} area
 * @param {string} chatId
 * @param {number} [now]
 */
export async function dismissHandoffSuggestion(area, chatId, now = Date.now()) {
  if (!area || typeof area.set !== 'function' || !chatId) return {};
  const map = await readDismissedHandoffs(area);
  const next = { ...map, [chatId]: { dismissedAt: now } };
  const keys = Object.keys(next);
  if (keys.length > MAX_DISMISSED_CHATS) {
    keys.sort((a, b) => (next[b]?.dismissedAt || 0) - (next[a]?.dismissedAt || 0));
    const trimmed = Object.fromEntries(keys.slice(0, MAX_DISMISSED_CHATS).map(k => [k, next[k]]));
    await area.set({ [HANDOFF_DISMISS_KEY]: trimmed });
    return trimmed;
  }
  await area.set({ [HANDOFF_DISMISS_KEY]: next });
  return next;
}

/**
 * Clears a chat's dismissal if usage drops strictly below 80%, allowing re-triggering later.
 * @param {{ get: Function, set: Function }} area
 * @param {string} chatId
 * @param {number|null|undefined} percentage
 * @returns {Promise<boolean>} true if currently dismissed, false otherwise
 */
export async function reconcileHandoffDismissal(area, chatId, percentage) {
  if (!chatId) return false;
  const map = await readDismissedHandoffs(area);
  if (!map[chatId]) return false;
  if (typeof percentage === 'number' && Number.isFinite(percentage) && percentage < 80) {
    const next = { ...map };
    delete next[chatId];
    if (area && typeof area.set === 'function') {
      await area.set({ [HANDOFF_DISMISS_KEY]: next }).catch(() => {});
    }
    return false;
  }
  return true;
}
