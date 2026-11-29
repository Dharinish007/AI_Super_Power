/**
 * Claude Platform Adapter (Phase 1)
 *
 * Implements the unified platform adapter interface for claude.ai:
 * - getMessages()
 * - getUsage()
 * - getTheme()
 * - observe(callback)
 *
 * All Claude selectors live in claude-user-detector.js / providers.js.
 * Never invents numbers when data is unavailable (returns null).
 */

import { detectClaudeUserMessages } from '../../features/nav-rail/claude-user-detector.js';

export class ClaudeAdapter {
  constructor(options = {}) {
    this.doc = options.document || (typeof document !== 'undefined' ? document : null);
    this.win = options.window || (typeof window !== 'undefined' ? window : null);
    this._getViewState = options.getViewState || (() => null);
  }

  /**
   * Returns user messages in order with stable id, 1-based index, preview, and timestamp.
   * @returns {{ ok: boolean, messages: Array<Object>, error?: string }}
   */
  getMessages() {
    try {
      const res = detectClaudeUserMessages(this.doc);
      if (!res.ok) return { ok: false, messages: [], error: res.error };
      return {
        ok: true,
        messages: res.messages.map((m, i) => ({
          id: m.keyHint || `claude-user-${i + 1}`,
          index: i + 1,
          preview: m.label,
          preview40: m.preview40,
          timestamp: m.timestamp || null,
          element: m.element
        }))
      };
    } catch (err) {
      return { ok: false, messages: [], error: err?.message || 'Adapter error' };
    }
  }

  /**
   * Returns session/weekly limits and context breakdown (You, Claude & tools, System & memory)
   * with raw token counts, or null for any value the platform does not expose.
   */
  getUsage() {
    try {
      const vm = this._getViewState();
      if (!vm) {
        return { ok: false, session: null, weekly: null, breakdown: null, contextLimit: null, usedTokens: null };
      }

      const limits = Array.isArray(vm.limits) ? vm.limits : [];
      const findLimit = (pred) => limits.find(pred) || null;
      const sessionRaw = findLimit((l) => l.id === '5h' || l.key === '5h' || l.key === 'session' || /5h|session/i.test(l.label || ''));
      const weeklyRaw = findLimit((l) => l.key === 'weekly' || /weekly|7d/i.test(l.label || ''));

      const normLimit = (l) => (l && typeof l.percent === 'number' && Number.isFinite(l.percent))
        ? { percent: Math.round(l.percent), resetsAt: l.resetsAt || null, raw: l }
        : null;

      const stats = vm.stats || null;
      const breakdown = stats ? {
        you: typeof stats.user === 'number' ? stats.user : null,
        assistant: typeof stats.assistant === 'number' ? stats.assistant : null,
        system: typeof stats.hidden === 'number' ? stats.hidden : null
      } : null;

      return {
        ok: true,
        session: normLimit(sessionRaw),
        weekly: normLimit(weeklyRaw),
        breakdown,
        usedTokens: typeof vm.usedTokens === 'number' ? vm.usedTokens : null,
        contextLimit: typeof vm.contextLimit === 'number' ? vm.contextLimit : null,
        updatedAt: Date.now()
      };
    } catch (_) {
      return { ok: false, session: null, weekly: null, breakdown: null, contextLimit: null, usedTokens: null };
    }
  }

  /**
   * Reads Claude's current light or dark mode from the page, falling back to prefers-color-scheme.
   * @returns {'light'|'dark'}
   */
  getTheme() {
    const docEl = this.doc?.documentElement;
    const body = this.doc?.body;
    if (docEl?.classList?.contains('dark') || body?.classList?.contains('dark')) return 'dark';
    if (docEl?.classList?.contains('light') || body?.classList?.contains('light')) return 'light';

    const attr = docEl?.getAttribute?.('data-theme') ||
                 body?.getAttribute?.('data-theme') ||
                 docEl?.getAttribute?.('data-mode') ||
                 body?.getAttribute?.('data-mode');
    if (attr === 'dark' || attr === 'light') return attr;

    if (this.win?.getComputedStyle && body) {
      try {
        const bg = this.win.getComputedStyle(body)?.backgroundColor;
        const m = String(bg || '').match(/\d+/g);
        if (m && m.length >= 3) {
          const lum = (0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2])) / 255;
          const alpha = m.length >= 4 ? Number(m[3]) : 1;
          if (alpha > 0.1) {
            if (lum < 0.48) return 'dark';
            if (lum > 0.52) return 'light';
          }
        }
      } catch (_) {}
    }

    return this.win?.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  }

  /**
   * Debounced MutationObserver reporting conversation/theme changes.
   * @param {() => void} callback
   * @param {number} [debounceMs=250]
   * @returns {{ disconnect: () => void }}
   */
  observe(callback, debounceMs = 250) {
    if (typeof MutationObserver === 'undefined' || !this.doc) {
      return { disconnect: () => {} };
    }
    let timer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try { callback(); } catch (_) {}
      }, debounceMs);
    });
    const target = this.doc.body || this.doc.documentElement;
    if (target) {
      obs.observe(target, { childList: true, subtree: true });
    }
    return {
      disconnect: () => {
        clearTimeout(timer);
        obs.disconnect();
      }
    };
  }
}
