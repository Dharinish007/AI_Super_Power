/**
 * Claude User Message Detector
 *
 * Single module responsible for locating user-sent messages in claude.ai's DOM
 * using stable attributes and structural selectors (no hashed/generated class names).
 */

const USER_MESSAGE_SELECTORS = [
  '[data-testid="user-message"]',
  '[data-message-author-role="user"]',
  'article[data-author="user"]'
];

const PREVIEW_MAX_CHARS = 40;
const LABEL_MAX_CHARS = 24;

/**
 * Formats raw message text and optional DOM element into rail & hover previews.
 * @param {string} rawText
 * @param {Element|null} [el]
 * @returns {{ label: string, preview40: string, kind: 'text'|'code'|'attachment' }}
 */
export function formatRailPreview(rawText, el = null) {
  const normalized = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    if (el && typeof el.querySelector === 'function') {
      const hasCode = Boolean(el.querySelector('pre, code'));
      const hasAttachment = Boolean(
        el.querySelector('img, [data-testid*="attachment"], [data-testid*="file"], [aria-label*="attachment" i], svg, canvas')
      );
      if (hasCode && !hasAttachment) {
        return { label: 'Code snippet.', preview40: 'Code snippet.', kind: 'code' };
      }
    }
    return { label: 'Attachment', preview40: 'Attachment', kind: 'attachment' };
  }

  const preview40 = normalized.length > PREVIEW_MAX_CHARS
    ? `${normalized.slice(0, PREVIEW_MAX_CHARS).trimEnd()}…`
    : normalized;
  const label = normalized.length > LABEL_MAX_CHARS
    ? `${normalized.slice(0, LABEL_MAX_CHARS).trimEnd()}…`
    : normalized;

  return { label, preview40, kind: 'text' };
}

/**
 * Extracts a timestamp string from a message element or its turn wrapper if exposed.
 * @param {Element} el
 * @returns {string|null}
 */
function extractTimestamp(el) {
  if (!el || typeof el.querySelector !== 'function') return null;
  const scope = (typeof el.closest === 'function' && el.closest('[data-test-render-count], article, [role="listitem"]')) || el.parentElement || el;
  const timeEl = el.querySelector('time') || scope?.querySelector?.('time');
  if (timeEl) {
    const dt = timeEl.getAttribute?.('datetime');
    const text = (timeEl.textContent || '').trim();
    if (text) return text;
    if (dt) {
      const parsed = new Date(dt);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
    }
  }
  const attrTs = el.getAttribute?.('data-timestamp') || scope?.getAttribute?.('data-timestamp');
  return attrTs ? String(attrTs).trim() : null;
}

/**
 * Extracts clean text from a user message element without UI chrome.
 * @param {Element} el
 * @returns {string}
 */
function extractVisibleText(el) {
  if (!el) return '';
  if (typeof el.cloneNode === 'function' && typeof el.querySelectorAll === 'function') {
    try {
      const clone = el.cloneNode(true);
      clone.querySelectorAll?.('button, .sr-only, [aria-hidden="true"]')?.forEach((n) => n.remove());
      return (clone.innerText || clone.textContent || '').trim();
    } catch (_) {}
  }
  return (el.innerText || el.textContent || '').trim();
}

/**
 * Filters out nested matches so each user turn is counted once.
 * @param {Element[]} nodes
 * @returns {Element[]}
 */
function filterTopLevel(nodes) {
  const set = new Set(nodes);
  return nodes.filter((node) => {
    for (let p = node.parentElement; p; p = p.parentElement) {
      if (set.has(p)) return false;
    }
    return true;
  });
}

/**
 * Detects user-sent messages in document order using stable selectors.
 * Never throws; returns `{ ok: false, messages: [], error }` on failure.
 * @param {Document} doc
 * @param {string[]} [customSelectors]
 * @returns {{ ok: boolean, messages: Array<{ keyHint: string|null, text: string, label: string, preview40: string, timestamp: string|null, element: Element }>, error?: string }}
 */
export function detectClaudeUserMessages(doc, customSelectors = null) {
  try {
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return { ok: false, messages: [], error: 'Document unavailable' };
    }

    const selectors = Array.isArray(customSelectors) && customSelectors.length > 0
      ? customSelectors
      : USER_MESSAGE_SELECTORS;

    let matched = [];
    for (const selector of selectors) {
      const found = Array.from(doc.querySelectorAll(selector));
      if (found.length > 0) {
        matched = filterTopLevel(found);
        break;
      }
    }

    if (matched.length === 0) {
      return { ok: true, messages: [] };
    }

    const messages = matched.map((el) => {
      const text = extractVisibleText(el);
      const { label, preview40 } = formatRailPreview(text, el);
      const timestamp = extractTimestamp(el);
      const wrapper = typeof el.closest === 'function' ? el.closest('[data-message-id]') : null;
      const keyHint = el.getAttribute?.('data-message-id') ||
                      wrapper?.getAttribute?.('data-message-id') ||
                      el.id ||
                      null;
      return {
        keyHint,
        text,
        label,
        preview40,
        timestamp,
        element: el
      };
    });

    return { ok: true, messages };
  } catch (err) {
    return {
      ok: false,
      messages: [],
      error: err?.message || 'Failed to detect messages'
    };
  }
}
