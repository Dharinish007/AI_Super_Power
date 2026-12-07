/**
 * Context Monitor - Coordinator for provider adapters (Claude, Gemini)
 *
 * Same pipeline and widget as ChatGPT, fed by a provider adapter (content/providers.js):
 *   saved conversation (adapter API, when it has one) or the page  ->  live page turns merged in
 *   ->  model / plan evidence reconciled  ->  published context window  ->  tokens (ESTIMATED)
 *   ->  confidence + context intelligence  ->  widget + toolbar badge
 * ChatGPT keeps its own coordinator (content-main.js); nothing here runs on ChatGPT.
 */

import { Tokenizer } from '../../engine/tokenizer.js';
import { ContextCalculator } from '../../engine/context-calculator.js';
import { EvidenceMerger, EvidenceType } from '../../engine/evidence-merger.js';
import { Widgets } from '../../ui/widget/widgets.js';
import { toWidgetState } from '../../ui/widget/widget-state.js';
import { servePanel } from '../../core/panel-channel.js';
import { mergeLiveTurns } from './turn-merger.js';
import { ChatGPTDOMObserver } from '../chatgpt/chatgpt-dom.js';
import { invalidateText, trustTextCache } from './providers.js';
import { conversationRef, diagnosticsSnapshot, limitEvidence, addIntelligence } from './coordinator-common.js';
import { checkSelectorHealth } from './selector-health.js';
import { ExportDialog } from '../../ui/widget/export-dialog.js';
import { ClaudeMessageParser } from '../claude/claude-message-parser.js';
import { DOMBlockParser } from '../claude/dom-block-parser.js';
import { ClaudeNavRail } from '../../features/nav-rail/nav-rail.js';

const API_TTL_MS = 60000; // Saved copy stays fresh for a minute; a reply finishing re-reads it at once
const EMPTY_RETRY_MS = 3000; // A saved copy with no turns yet (brand-new chat) is read again this soon
const API_BACKOFF_MS = 15000; // After a failed read, wait before trying again (Refresh skips this)

/**
 * Page turns newer than the saved copy (just sent, or a reply still being written), so they count at
 * once instead of after the next saved-copy read (up to API_TTL_MS later).
 * Counting turns only works when the page shows the whole chat (Claude). Gemini renders just the turns
 * scrolled into view, so the page is also aligned on the last saved user message: everything after it,
 * past the saved turns that follow it, is new. The larger of the two answers wins.
 * @param {Array<{ role: string, text: string }>} savedMessages
 * @param {Array<{ role: string, text: string }>} dom Page turns, in order
 * @returns {Array<Object>}
 */
export function unsavedPageTurns(savedMessages, dom) {
  const saved = savedMessages.filter(m => m.role !== 'tool');
  const byCount = dom.length > saved.length ? dom.slice(saved.length) : [];
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  let lastUser = -1;
  for (let i = saved.length - 1; i >= 0; i--) if (saved[i].role === 'user') { lastUser = i; break; }
  if (lastUser === -1) return byCount;
  const text = norm(saved[lastUser].text);
  let onPage = -1;
  for (let i = dom.length - 1; i >= 0; i--) if (dom[i].role === 'user' && norm(dom[i].text) === text) { onPage = i; break; }
  const byText = onPage === -1 ? [] : dom.slice(onPage + 1 + (saved.length - 1 - lastUser));
  return byText.length > byCount.length ? byText : byCount;
}

export class ProviderCoordinator {
  /** @param {Object} provider Adapter from content/providers.js */
  constructor(provider) {
    this.provider = provider;
    this.tokenizer = new Tokenizer();
    this.overlayUI = new Widgets({
      provider: provider.name,
      findInput: () => provider.findInput(document),
      replySelector: provider.replySelector,
      userSelector: provider.userSelector,
      // Same count as the context: the site's own tokenizer once loaded, else o200k scaled to it (Claude counts more)
      countTokens: (text) => {
        const { encoding, scale } = this._counting();
        return Math.round(this.tokenizer.countTokens(text, encoding) * scale);
      },
      onExportClick: () => this.openExportDialog(),
      onRefresh: () => this.refresh()
    });
    this.domObserver = null;
    this.latestState = null;
    this.activeConversationId = null;
    this._runSeq = 0;
    this._api = null; // { conversationId, result, at } last successful saved-conversation read
    this._apiFailure = null; // { conversationId, error, at }
    this._apiInFlight = null;
    this._wasStreaming = false;
    this._sessionStartTokens = new Map();
    this._sendBadge = () => {}; // Toolbar badges removed per design simplification
    this._activeOrgId = undefined;
    this._streamLimits = null;
    this._accountLimits = null;
    this._accountLimitsAt = 0;
    this._accountLimitsState = provider.fetchUsage ? 'loading' : 'idle';
    this._accountLimitsError = null;
    this._storedWindow = null;
    this._lastTurnRefs = [];
    this._jumpTimer = null;
    this._ensurePanel();
  }

  _ensurePanel() {
    if (this.panel) return;
    if (typeof chrome !== 'undefined' && chrome.runtime?.onConnect) {
      this.panel = servePanel({
        runtime: chrome.runtime,
        page: this.overlayUI.page,
        getState: () => this._lastViewState || toWidgetState(null, { provider: this.provider.name }),
        actions: { refresh: () => this.refresh(), diagnostics: () => this.getDiagnostics(), scrollToMessage: (target) => this.scrollToMessage(target) }
      });
    }
  }

  _isChatRoute() {
    if (typeof this.provider.isChatRoute !== 'function') return true;
    const href = typeof location !== 'undefined' ? location.href : '';
    return this.provider.isChatRoute(href);
  }

  _syncRouteVisibility() {
    const visible = this._isChatRoute();
    this.overlayUI.setRouteVisible?.(visible);
    this.navRail?.setVisible?.(visible);
    return visible;
  }

  init() {
    this.overlayUI.mount();
    if (this.provider.name === 'Claude' || this.provider.name === 'Gemini') {
      const selectors = this.provider.name === 'Gemini'
        ? ['user-query']
        : ['[data-testid="user-message"]'];
      this.navRail = new ClaudeNavRail({ selectors });
      this.navRail.mount();
    }
    this._syncRouteVisibility();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('popstate', () => this._syncRouteVisibility());
      window.addEventListener('hashchange', () => this._syncRouteVisibility());
    }
    this.domObserver = new ChatGPTDOMObserver({
      onChange: (event) => this.handleDOMChange(event),
      composerSelector: this.provider.inputSelector,
      // Changed elements drop their cached text; unchanged messages are reused without re-reading
      onMutations: (records) => { for (const r of records) invalidateText(r.target); }
    });
    trustTextCache(true);
    this.domObserver.start();
    this.tokenizer.warm(); // Build the BPE tables while the first read is in flight
    this._loadSiteTokenizer();
    this._listenForLimits();
    this._fetchAccountLimits();
    // The side panel reads this tab through one port: view state is pushed, Page calls come back
    this._ensurePanel();
  }

  /**
   * The site's own tokenizer (adapter `tokenizer`, e.g. Gemma 4 on Gemini), loaded from the extension
   * package once and built in ~8 ms slices; o200k counts until it is ready, then the chat is recounted.
   */
  async _loadSiteTokenizer() {
    const t = this.provider.tokenizer;
    if (!t || typeof chrome === 'undefined' || !chrome.runtime?.getURL) return;
    try {
      const buffer = await (await fetch(chrome.runtime.getURL(t.file))).arrayBuffer();
      const counter = t.create(buffer);
      while (!counter.build(8)) await new Promise(resolve => setTimeout(resolve, 0));
      this.tokenizer.useCounter(t.name, counter);
      this.handleDOMChange();
    } catch (err) {
      console.warn(`[Context Monitor] ${this.provider.name} tokenizer unavailable, counting with o200k:`, err);
    }
  }

  /** Encoding to count with, its correction factor, and whether it is the model's own tokenizer. */
  _counting(modelRaw = null) {
    const t = this.provider.tokenizer;
    if (t && this.tokenizer.resolveEncoding(t.name) === t.name) {
      return { encoding: t.name, scale: 1, exact: t.exactFor ? t.exactFor(modelRaw) : true };
    }
    return { encoding: 'o200k_base', scale: this.provider.tokenScale || 1, exact: false };
  }

  /** Same-origin JSON GET with the page's cookies; throws on HTTP errors. */
  async _fetchJson(path) {
    const res = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return res.json();
  }

  /**
   * Saved conversation through the adapter's API: cached per conversation, one read at a time,
   * backed off after a failure. Returns { result, error, fromCache }.
   */
  async _readApi(conversationId, force = false) {
    if (!this.provider.hasApi || !conversationId) return { result: null, error: null };
    const fresh = this._api && this._api.conversationId === conversationId && Date.now() - this._api.at < API_TTL_MS;
    if (!force && fresh) return { result: this._api.result, error: null, fromCache: true };
    const failed = this._apiFailure && this._apiFailure.conversationId === conversationId && Date.now() - this._apiFailure.at < API_BACKOFF_MS;
    if (!force && failed) return { result: this._keptCopy(conversationId), error: this._apiFailure.error };
    if (!force && this._apiInFlight?.conversationId === conversationId) return this._apiInFlight.promise;

    const promise = (async () => {
      try {
        const result = await this.provider.fetchConversation(conversationId, (p) => this._fetchJson(p));
        if (!result) throw new Error('Conversation API unavailable');
        // A just-created chat is read before its first turns are saved: an empty copy is retried after
        // EMPTY_RETRY_MS instead of being served as fresh for the whole TTL
        const at = result.messages.length ? Date.now() : Date.now() - API_TTL_MS + EMPTY_RETRY_MS;
        this._api = { conversationId, result, at };
        this._apiFailure = null;
        if (!result.messages.length) this._retryLater(conversationId, EMPTY_RETRY_MS);
        return { result, error: null };
      } catch (err) {
        const tries = this._apiFailure?.conversationId === conversationId ? this._apiFailure.tries + 1 : 1;
        this._apiFailure = { conversationId, error: err.message || 'Conversation API failed', at: Date.now(), tries };
        // Re-read without waiting for a page change (a quiet page would otherwise keep the failure):
        // 15 s, 30 s, 60 s … up to 2 minutes
        this._retryLater(conversationId, Math.min(API_BACKOFF_MS * 2 ** (tries - 1), 120000));
        return { result: this._keptCopy(conversationId), error: this._apiFailure.error };
      } finally {
        if (this._apiInFlight?.promise === promise) this._apiInFlight = null;
      }
    })();
    this._apiInFlight = { conversationId, promise };
    return promise;
  }

  /** One pending re-read per tab, dropped if the user has moved to another conversation. */
  _retryLater(conversationId, ms) {
    clearTimeout(this._retryTimer);
    this._retryTimer = setTimeout(() => {
      if (globalThis.location && this.provider.conversationId(location.href) === conversationId) this.handleDOMChange();
    }, ms);
    this._retryTimer?.unref?.(); // Node (tests) only: a pending retry never keeps the process alive
  }

  /** Last good copy of this conversation (used when a later read fails). */
  _keptCopy(conversationId) {
    return this._api && this._api.conversationId === conversationId ? this._api.result : null;
  }

  async refresh() {
    await this._fetchAccountLimits(true);
    await this.handleDOMChange({ isRefresh: true, forceApi: true });
  }

  /**
   * Smoothly scrolls the active conversation to a message identified by stable id (or turn fallback)
   * and highlights it briefly without submitting or navigating.
   * @param {{ id?: string|null, turn?: number|null }|string} target
   */
  async scrollToMessage(target = {}) {
    if (typeof document === 'undefined') return false;
    const rawId = typeof target === 'string' ? target : (target?.id ?? null);
    const id = rawId ? String(rawId).replace(/-tool$/, '') : null;
    const turnHint = typeof target === 'object' && typeof target?.turn === 'number' ? target.turn : null;
    const reduced = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const behavior = reduced ? 'auto' : 'smooth';

    // 1. Direct stable id attribute match
    let el = null;
    if (id && /^[a-zA-Z0-9_-]+$/.test(id)) {
      el = document.querySelector(`[data-message-id="${id}"], [data-testid="${id}"], [id="${id}"]`);
    }

    // 2. Nav rail fast path for user messages (handles long virtualized Claude threads)
    if (!el && id && this.navRail && Array.isArray(this.navRail.messages)) {
      const railIdx = this.navRail.messages.findIndex(m => m && m.id === id);
      if (railIdx >= 0 && typeof this.navRail.jumpToIndex === 'function') {
        await this.navRail.jumpToIndex(railIdx);
        return true;
      }
    }

    // 3. Authoritative non-tool turn alignment against rendered conversation DOM turns
    const combinedSel = [this.provider?.userSelector, this.provider?.replySelector].filter(Boolean).join(', ');
    const queryTurns = () => {
      if (!combinedSel) return [];
      const rawNodes = Array.from(document.querySelectorAll(combinedSel));
      const set = new Set(rawNodes);
      return rawNodes.filter(n => {
        for (let p = n.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
        return true;
      });
    };

    if (!el) {
      const domRefs = (this._lastTurnRefs || []).filter(t => t && t.role !== 'tool');
      let targetIdx = id ? domRefs.findIndex(t => t.id === id) : -1;
      if (targetIdx < 0 && turnHint !== null) {
        targetIdx = domRefs.findIndex(t => t.turn === turnHint);
        if (targetIdx < 0 && turnHint > 0) targetIdx = turnHint - 1;
      }
      if (targetIdx >= 0) {
        let domNodes = queryTurns();
        el = domNodes[targetIdx] || null;
        if ((!el || el.isConnected === false) && domRefs.length > 1) {
          const scroller = this.navRail?._findScrollContainer?.() || document.scrollingElement || document.documentElement;
          const ratio = Math.min(1, Math.max(0, targetIdx / (domRefs.length - 1)));
          for (let attempt = 0; attempt < 3 && !el; attempt++) {
            if (scroller && typeof scroller.scrollTo === 'function') {
              const top = Math.round(ratio * Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0)));
              scroller.scrollTo({ top, behavior: 'auto' });
            }
            await new Promise(r => setTimeout(r, 180));
            domNodes = queryTurns();
            el = domNodes[targetIdx] || null;
          }
        }
      }
    }

    if (!el || el.isConnected === false || typeof el.scrollIntoView !== 'function') return false;
    el.scrollIntoView({ behavior, block: 'center' });
    if (this.navRail && typeof this.navRail._highlightTarget === 'function') {
      this.navRail._highlightTarget(el);
    } else if (el.style) {
      clearTimeout(this._jumpTimer);
      const prevOutline = el.style.outline;
      const prevOffset = el.style.outlineOffset;
      el.style.outline = '2px solid rgba(34, 197, 94, 0.85)';
      el.style.outlineOffset = '4px';
      this._jumpTimer = setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.outlineOffset = prevOffset;
      }, 1400);
    }
    return true;
  }

  _conversationRef(id) {
    return conversationRef(this.tokenizer, id);
  }

  getDiagnostics() {
    const currentRef = this._conversationRef(this.provider.conversationId(location.href));
    return diagnosticsSnapshot(this.latestState, currentRef, { provider: this.provider.name });
  }

  buildExportData() {
    let exportData = null;
    if (this.provider.name === 'Claude') {
      const raw = this._api?.result?.rawConversation || this.latestState?.rawConversation;
      if (raw && Array.isArray(raw.chat_messages)) {
        exportData = ClaudeMessageParser.parseFromApi(raw, {
          model: this.latestState?.modelRaw || raw.model,
          title: raw.name || (typeof document !== 'undefined' ? document.title : '')
        });
        exportData.authoritativeTurnCount = this._api?.result?.visibleTurns ?? exportData.messages.length;
      } else if (typeof document !== 'undefined') {
        exportData = ClaudeMessageParser.parseFromDom(document, {
          model: this.latestState?.modelRaw || null
        });
        exportData.isPartial = true;
        exportData.authoritativeTurnCount = this._api?.result?.visibleTurns ?? null;
      }
    } else if ((this.provider.name === 'ChatGPT' || this.provider.name === 'Gemini') && typeof document !== 'undefined') {
      const domExport = DOMBlockParser.parseConversationDom(document, {
        provider: this.provider.name,
        model: this._lastViewState?.model || this.latestState?.modelRaw || 'Unknown',
        title: document.title || `${this.provider.name} Conversation`,
        source: this._api?.result ? 'api' : 'dom',
        isPartial: !this._api?.result
      });
      if (domExport.messages.length > 0) {
        exportData = domExport;
      }
    }
    if (!exportData) {
      const rawMsgs = Array.isArray(this._lastViewState?.messages)
        ? this._lastViewState.messages
        : (Array.isArray(this.latestState?.tokens?.contextMessages) ? this.latestState.tokens.contextMessages : []);
      exportData = {
        title: (typeof document !== 'undefined' ? document.title : '') || `${this.provider.name} Conversation`,
        provider: this.provider.name,
        model: this._lastViewState?.model || this.latestState?.modelRaw || 'Unknown',
        source: this._api?.result ? 'api' : 'dom',
        isPartial: !this._api?.result,
        evidenceType: this._lastViewState?.usageEvidenceType || 'OBSERVED',
        exportedAt: Date.now(),
        messages: rawMsgs.map((m, i) => ({
          id: m.id || `msg-${i}`,
          role: m.role || 'user',
          text: String(m.text || ''),
          blocks: m.text ? [{ type: 'paragraph', text: String(m.text) }] : []
        }))
      };
    }
    if (exportData && !exportData.evidenceType) {
      exportData.evidenceType = this._lastViewState?.usageEvidenceType || 'OBSERVED';
    }
    return exportData;
  }

  openExportDialog() {
    try {
      const exportData = this.buildExportData();
      const dialog = new ExportDialog({
        data: exportData,
        provider: this.provider?.name
      });
      dialog.open();
    } catch (err) {
      console.warn('[AI Context Monitor] Failed to open export dialog:', err);
    }
  }

  _getOrgScope() {
    const p = this.provider;
    return typeof p.getOrgId === 'function' ? p.getOrgId() : null;
  }

  _limitKey(suffix = '') {
    const p = this.provider;
    const org = this._getOrgScope();
    const base = org ? `limits:${p.name}:${org}` : `limits:${p.name}`;
    return suffix ? `${base}:${suffix}` : base;
  }

  _loadStoredLimits() {
    const p = this.provider;
    const store = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
    if (!store) return;

    if (p.name === 'Claude' || p.name === 'Gemini') {
      const winKey = this._limitKey('window');
      store.get(winKey).then(r => {
        if (r?.[winKey] && !this._storedWindow) this._storedWindow = r[winKey];
      }).catch(() => {});
    }

    if (!p.limitStreamSource) return;
    const key = this._limitKey();
    const accountKey = this._limitKey('account');
    const org = this._getOrgScope();
    const keysToRead = org ? [key, accountKey] : [key, accountKey, `limits:${p.name}`, `limits:${p.name}:account`];

    store.get(keysToRead).then(r => {
      const streamData = r?.[key] || (!org ? r?.[`limits:${p.name}`] : null);
      if (streamData && (!this._streamLimits || (streamData.at || 0) >= (this._streamLimits.at || 0))) {
        this._streamLimits = streamData;
      }
      const accountData = r?.[accountKey] || (!org ? r?.[`limits:${p.name}:account`] : null);
      if (accountData && (!this._accountLimits || (accountData.at || 0) >= (this._accountLimitsAt || 0))) {
        this._accountLimits = accountData.limits;
        this._accountLimitsAt = accountData.at;
      }
      if (streamData || accountData) this.handleDOMChange();
    }).catch(() => {});
  }

  /**
   * Fetches account-wide usage limits from /api/organizations/{org}/usage.
   * Scoped to the current organization and cached locally.
   */
  async _fetchAccountLimits(force = false) {
    if (!this.provider.fetchUsage || typeof this.provider.fetchUsage !== 'function') return;
    const now = Date.now();
    if (!force && this._accountLimitsAt && (now - this._accountLimitsAt < API_TTL_MS)) return;
    this._accountLimitsState = 'loading';
    this._accountLimitsError = null;
    try {
      const limits = await this.provider.fetchUsage((p) => this._fetchJson(p));
      if (Array.isArray(limits) && limits.length > 0) {
        this._accountLimits = limits;
        this._accountLimitsAt = now;
        this._accountLimitsState = 'ready';
        const key = this._limitKey('account');
        const fallbackKey = `limits:${this.provider.name}:account`;
        const store = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
        store?.set({ [key]: { limits, at: now }, [fallbackKey]: { limits, at: now } }).catch(() => {});
        if (typeof location !== 'undefined') this.handleDOMChange();
      } else {
        this._accountLimitsState = 'unavailable';
        if (typeof location !== 'undefined') this.handleDOMChange();
      }
    } catch (err) {
      this._accountLimitsState = 'error';
      this._accountLimitsError = err?.message || 'Usage API failed';
      if (typeof location !== 'undefined') this.handleDOMChange();
    }
  }

  /**
   * Plan limits streamed with each reply (adapters with `limitStreamSource`, i.e. Claude). The last
   * value (percent + reset time only) is kept in extension storage scoped to account/org so other chats and reloads show it.
   */
  _listenForLimits() {
    const p = this.provider;
    if (typeof window === 'undefined') return;
    const store = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
    this._loadStoredLimits();
    if (!p.limitStreamSource || typeof p.parseMessageLimit !== 'function') return;
    this._onLimitMessage = (e) => {
      if (e.source && e.source !== window) return;
      if (e.origin && typeof location !== 'undefined' && e.origin !== location.origin) return;
      const data = e.data;
      if (!data || typeof data !== 'object') return;
      const isOurWatcher = data.source === p.limitStreamSource || data.source === 'CONTEXT_MONITOR_CLAUDE_LIMIT';
      const isClaudeMonitor = data.source === 'claude-usage-monitor';
      if (!isOurWatcher && !isClaudeMonitor) return;

      const rawLimits = data.messageLimit || data.limits;
      const limits = p.parseMessageLimit(rawLimits);
      if (!limits || !limits.length) return;
      this._streamLimits = { limits, at: Date.now() };
      const key = this._limitKey();
      const org = this._getOrgScope();
      const payload = org ? { [key]: this._streamLimits } : { [key]: this._streamLimits, [`limits:${p.name}`]: this._streamLimits };
      store?.set(payload).catch(() => {});
      this.handleDOMChange();
    };
    window.addEventListener('message', this._onLimitMessage);
  }

  /**
   * Limits to show: the newer of /usage and the last streamed value. A limit
   * past its reset time shows as 0%. Pure API / stream authoritative model with zero synthetic math.
   */
  _currentLimits(apiLimits = [], plan = null, messages = [], model = null) {
    const streamed = this._streamLimits;
    const serverLimits = apiLimits.length ? apiLimits : (this._accountLimits || []);
    const useStream = Boolean(streamed && (!serverLimits.length || (streamed.at || 0) >= (this._accountLimitsAt || this._api?.at || 0)));
    const now = Date.now();
    const rawLimits = (() => {
      const byKey = new Map();
      const baseList = useStream ? serverLimits : (streamed?.limits || []);
      const topList = useStream ? (streamed?.limits || []) : serverLimits;
      for (const item of baseList) {
        const k = item?.id || item?.key;
        if (k) byKey.set(k, item);
      }
      for (const item of topList) {
        const k = item?.id || item?.key;
        if (k) byKey.set(k, item);
      }
      return Array.from(byKey.values());
    })();
    const limits = rawLimits
      .map(l => (l.resetsAt && l.resetsAt <= now ? { ...l, percent: 0, resetsAt: null } : l));

    // Check if an authoritative 5h session limit with an active reset time exists
    const hasAuthoritativeSession = limits.some(l => (l.id === '5h' || l.key === '5h' || l.key === 'session') && typeof (l.used ?? l.percent) === 'number' && !l.estimated && l.resetsAt);

    const hasUserMessages = Array.isArray(messages) && messages.some(m => m.role === 'user');
    const hasActiveStoredWindow = Boolean(this._storedWindow?.startedAt && (now - this._storedWindow.startedAt < 5 * 3600 * 1000));

    // If no authoritative session with reset time exists, estimate rolling 5h window when messages or stored window exist
    if ((this.provider.name === 'Claude' || this.provider.name === 'Gemini') &&
        !hasAuthoritativeSession &&
        (hasUserMessages || hasActiveStoredWindow) &&
        typeof this.provider.resolveSessionWindow === 'function') {
      const { limit: sessionLimit, window } = this.provider.resolveSessionWindow(messages, model, now, this._storedWindow);
      if (window && typeof chrome !== 'undefined' && chrome.storage?.local) {
        this._storedWindow = window;
        const winKey = this._limitKey('window');
        chrome.storage.local.set({ [winKey]: window }).catch(() => {});
      }
      const existingSessionIdx = limits.findIndex(l => l.id === '5h' || l.key === '5h' || l.key === 'session');
      if (existingSessionIdx >= 0) {
        const existing = limits[existingSessionIdx];
        limits[existingSessionIdx] = {
          ...sessionLimit,
          percent: existing.percent > 0 ? Math.max(existing.percent, sessionLimit.percent) : sessionLimit.percent,
          used: existing.used > 0 ? Math.max(existing.used, sessionLimit.used) : sessionLimit.used
        };
      } else {
        limits.unshift(sessionLimit);
      }
      return limits;
    }

    if (limits.length) return limits;

    if (this.provider.name === 'Claude') {
      if (String(plan).toLowerCase() === 'free') {
        return [{ id: '5h', key: '5h', label: '5h', used: 0, total: 100, note: 'Available · Dynamic limit', source: 'api' }];
      }
      return [{ id: '5h', key: '5h', label: '5h', used: 0, total: 100, percent: null, resetsAt: null, source: 'api' }];
    }

    if (!limits.length && this.provider.limitStreamSource) {
      if (String(plan).toLowerCase() === 'free') {
        return [{ id: '5h', key: '5h', label: '5h', used: 0, total: 100, note: 'Available · Dynamic limit', source: 'api' }];
      }
      return [{ id: '5h', key: '5h', label: '5h', used: 0, total: 100, percent: null, resetsAt: null, source: 'api' }];
    }
    return limits;
  }

  async handleDOMChange(event = {}) {
    const runSeq = ++this._runSeq;
    const p = this.provider;
    try {
      const currentOrg = this._getOrgScope();
      if (this._activeOrgId !== undefined && currentOrg && this._activeOrgId !== currentOrg) {
        this._activeOrgId = currentOrg;
        this._streamLimits = null;
        this._accountLimits = null;
        this._accountLimitsAt = 0;
        this._storedWindow = null;
        this._api = null;
        this._apiFailure = null;
        this._loadStoredLimits();
        this._fetchAccountLimits(true);
      } else if (this._activeOrgId === undefined && currentOrg) {
        this._activeOrgId = currentOrg;
      }

      const conversationId = p.conversationId(location.href);
      if (conversationId !== this.activeConversationId) {
        // Another saved conversation: show loading, never the previous one's numbers
        if (conversationId) this.showState(toWidgetState(null, { provider: p.name }));
        this.activeConversationId = conversationId;
        this._wasStreaming = false;
      }

      // Page (one read per pass)
      const dom = p.extractMessages(document);
      const domModelRaw = p.detectModel(document);
      const domPlan = p.detectPlan(document);
      const streaming = dom.some(m => m.isStreaming);
      // A reply just finished: the saved copy is now behind, read it again
      const forceApi = Boolean(event.forceApi) || (this._wasStreaming && !streaming);
      this._wasStreaming = streaming;

      // Saved conversation (Claude API) when available
      const api = await this._readApi(conversationId, forceApi);
      if (runSeq !== this._runSeq) return;
      const saved = api.result && (!api.result.conversationId || api.result.conversationId === conversationId) ? api.result : null;

      let messages;
      let dataSource;
      let completenessSource;
      if (saved && saved.messages.length > 0) {
        dataSource = 'authoritative';
        completenessSource = 'authoritative_api';
        // Turns on the page beyond the saved ones are live (just sent / still streaming)
        messages = mergeLiveTurns(saved.messages, unsavedPageTurns(saved.messages, dom), { conversationId, baseIsFinal: true });
      } else {
        // Saved copy read fine but holds no turns yet (brand-new chat): the page has the whole chat.
        // Saved turns that normalize to nothing (format change) stay a fallback, flagged as partial.
        const unsaved = Boolean(saved) && !saved.rawMessages;
        dataSource = !(conversationId && p.hasApi) ? 'dom' : unsaved ? 'dom_unsaved' : 'dom_fallback';
        messages = dom;
        // A saved chat read only from the page may miss turns (API failed, or lazy-loaded history)
        completenessSource = !unsaved && conversationId && p.hasApi ? 'dom_partial' : 'dom_complete';
      }
      const complete = completenessSource !== 'dom_partial';
      const awaitingData = Boolean(conversationId) && messages.length === 0;

      // Model and plan evidence
      const modelCandidates = [];
      if (saved?.model) modelCandidates.push({ value: saved.model, compareKey: p.modelKey(saved.model), source: 'conversation_api', evidenceType: EvidenceType.EXACT });
      if (domModelRaw) modelCandidates.push({ value: domModelRaw, compareKey: p.modelKey(domModelRaw), source: 'dom', evidenceType: EvidenceType.OBSERVED });
      const planCandidates = [];
      if (saved?.plan) planCandidates.push({ value: saved.plan.value, source: 'account_api', evidenceType: saved.plan.evidenceType });
      if (domPlan) planCandidates.push(domPlan);
      const turnCandidates = [];
      if (saved) turnCandidates.push({ value: saved.visibleTurns, source: 'conversation_api', evidenceType: EvidenceType.EXACT });
      if (dom.length && (!saved || dom.length >= saved.visibleTurns)) turnCandidates.push({ value: dom.length, source: 'dom', evidenceType: EvidenceType.OBSERVED });

      const completeness = {
        conversationComplete: complete,
        domIsPartial: !complete,
        renderedTurnCount: dom.length,
        authoritativeTurnCount: saved ? saved.visibleTurns : null,
        virtualizationGap: 0,
        completenessSource
      };
      const reconciled = EvidenceMerger.reconcileState({ modelCandidates, planCandidates, turnCandidates, completeness, networkHealth: { networkAvailable: false } });
      const ev = reconciled.evidence;
      const modelRaw = ev.model?.value || null;
      const plan = ev.plan?.value || 'unknown';
      const limit = p.resolveLimit(modelRaw, plan);

      // Tokens: the site's own tokenizer when it is public and loaded (Gemini); otherwise o200k BPE as
      // an estimate, scaled by the adapter's correction factor (fixed-cost estimates are already in tokens)
      const { encoding, scale, exact } = this._counting(modelRaw);
      const scaled = (n) => Math.round(n * scale);
      const tokenized = messages.map(m => {
        const r = this.tokenizer.countMessagePartsTokens(m.id, m.parts || [{ type: 'text', text: m.text }], encoding);
        return {
          id: m.id,
          role: m.role,
          tokens: scaled(r.tokens),
          hasNonTextParts: r.hasNonTextParts,
          nonTextParts: r.nonTextParts,
          createdAt: m.createdAt || null,
          isStreaming: Boolean(m.isStreaming),
          preview: String(m.text || '').slice(0, 80)
        };
      });
      const attachments = saved?.attachments || p.pageAttachments?.(document, modelRaw) || { count: 0, estimatedTokens: 0, hasUnknown: false };
      // Hidden context from the adapter (Claude): text items are counted here, fixed-cost items carry tokens.
      // Only once the chat has a message: nothing is sent before that.
      const hidden = messages.length ? (saved?.hidden || p.pageHiddenContext?.(modelRaw) || []).map(i => (i.tokens !== undefined ? i
        : { ...i, tokens: scaled(this.tokenizer.countMessageTokens(`hidden:${i.kind}`, i.text, encoding)) })) : [];

      const state = ContextCalculator.calculate({
        messages: tokenized,
        model: {
          // The window may be known from the plan alone (Gemini), so the id is the provider's app
          id: limit.recognized || limit.contextWindow ? (p.modelKey(modelRaw) || `${p.name.toLowerCase()}-app`) : 'unknown',
          displayName: p.displayName(modelRaw) || `${p.name} (model not detected)`,
          contextWindow: limit.contextWindow,
          limitStatus: limit.status,
          limitSource: limit.source,
          recognized: limit.recognized,
          encoding
        },
        plan: ev.plan,
        attachments,
        hidden,
        dropStaleTools: Boolean(p.dropsOldToolResults),
        tools: { observed: tokenized.some(m => m.role === 'tool'), list: [] },
        completeness,
        isPartial: !complete,
        evidence: ev,
        conflicts: reconciled.conflicts,
        agreements: reconciled.agreements,
        networkHealth: { networkAvailable: false },
        tokenizerExact: exact
      });

      state.observables.dataSource = dataSource;
      state.observables.conversationId = conversationId;
      state.observables.awaitingData = awaitingData;
      // Plan usage limits as the site reports them (Claude only); read with the conversation
      state.limits = this._currentLimits(saved?.limits || [], plan, tokenized, modelRaw);
      // Sites that only show a notice once a limit is hit (Claude / Gemini)
      const reached = p.detectLimitReached?.(document);
      if (reached) {
        const idx = state.limits.findIndex(l => (l.id && reached.id && l.id === reached.id) || l.key === reached.key);
        if (idx >= 0) state.limits[idx] = reached;
        else state.limits.push(reached);
      }
      if (p.longChatNoteAt && state.utilization.percentage >= p.longChatNoteAt) {
        state.limits.push({ key: 'long_chat', label: 'Long chat', note: `each message uses more of your ${p.name} limit; a new chat is lighter` });
      }
      if (api.error) state.observables.apiError = saved ? `Conversation API failed (${api.error}); using the last good copy` : `Conversation API failed (${api.error}); reading the page`;
      state.completeness.isLowerBound = !complete;
      state.completeness.hiddenContextMeasured = false;
      ev.limit = limitEvidence(state, limit.source);
      ev.tokens = { total: { value: state.tokens.totalMeasurable, source: 'tokenizer', evidenceType: EvidenceType.ESTIMATED, approximate: !exact || hidden.some(i => i.estimated) } };

      addIntelligence(state, { conversationId, awaitingData, attachments, isLowerBound: !complete, sessionStart: this._sessionStartTokens });

      // Structure only: no message text, no raw conversation id
      state.diagnostics = {
        provider: p.name,
        generatedAt: new Date().toISOString(),
        conversation: {
          ref: this._conversationRef(conversationId), loading: awaitingData, dataSource, apiError: api.error || null,
          turns: { api: saved ? saved.visibleTurns : null, apiRaw: saved ? (saved.rawMessages ?? null) : null, apiCounted: saved ? saved.messages.length : null, page: dom.length, counted: messages.length }, completeness: { source: completenessSource, lowerBound: !complete },
          hiddenContext: hidden.map(i => `${i.kind}:${i.tokens}`) // Kinds and counts only, never the text
        },
        candidates: { model: modelCandidates.map(c => `${c.source}:${c.value}`), plan: planCandidates.map(c => `${c.source}:${c.value}`) },
        conflicts: reconciled.conflicts.map(c => ({ field: c.field, winning: `${c.winning.source}:${c.winning.value}`, discarded: `${c.discarded.source}:${c.discarded.value}` })),
        agreements: reconciled.agreements,
        resolved: { model: modelRaw, plan, limit: state.model.contextWindow, limitStatus: ev.limit.status, limitReference: ev.limit.reference },
        tokens: { used: state.tokens.totalMeasurable, remaining: state.tokens.remaining, percentage: state.utilization.percentage, tokenizer: exact ? `${encoding} (the model's own tokenizer)` : `${encoding} x${scale} (approximate for this provider)` },
        limits: state.limits.map(l => `${l.key}:${typeof l.percent === 'number' ? `${l.percent}%` : l.remaining ?? (l.note ? 'note' : 'pending')}`),
        confidence: { level: state.confidence.level, percentage: state.confidence.percentage, highBlockers: state.confidence.highBlockers || [] },
        intelligence: { health: state.intelligence.health.level, advice: state.intelligence.advice.title }
      };
      this.latestState = state;
      this._lastTurnRefs = messages.map((m, i) => ({
        id: m.id || null,
        role: m.role,
        turn: i + 1
      }));
      if (!this._syncRouteVisibility()) return;
      if (this.navRail) {
        const userMsgs = messages.filter(m => m.role === 'user').map((m, i) => ({
          id: m.id,
          index: i + 1,
          text: m.text || ''
        }));
        this.navRail.setAuthoritativeMessages(userMsgs);
      }
      const nowMs = Date.now();
      let selectorHealth = this._lastSelectorHealth;
      if (!selectorHealth || selectorHealth.status !== 'OK' || (nowMs - (this._lastSelectorHealthAt || 0) >= 2000)) {
        selectorHealth = checkSelectorHealth(p.name, document, {
          hasConversation: Boolean(conversationId),
          hasAuthoritativeData: Boolean(this._api?.result),
          hasMessages: messages.length > 0,
          awaitingData: Boolean(state.observables?.awaitingData)
        });
        this._lastSelectorHealth = selectorHealth;
        this._lastSelectorHealthAt = nowMs;
      }
      state.diagnostics.selectorHealth = selectorHealth;
      const limitsStatus = state.limits.some(l => typeof l.percent === 'number' || typeof l.remaining === 'number' || l.note)
        ? 'ready'
        : this._accountLimitsState;
      this.showState(toWidgetState(state, {
        provider: p.name,
        selectorHealth,
        limitsStatus,
        limitsError: this._accountLimitsError,
        siteDark: this.overlayUI?._isDarkMode?.()
      }));
      this.syncState(state);
    } catch (err) {
      console.error(`[Context Monitor] ${p.name} extraction error:`, err);
    }
  }

  /** Shows the view state in the in-page widget and pushes it to an open side panel. */
  showState(viewState) {
    this._lastViewState = viewState;
    this.overlayUI.update(viewState);
    this.panel?.push(viewState);
  }

  /** Toolbar badge (service worker); see badgeSender. */
  syncState(state) {
    this._sendBadge(state);
  }
}
