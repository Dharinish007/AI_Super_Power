/**
 * Message Navigation Rail - Shadow DOM Controller & Renderer
 *
 * Adds a 5-line numbered navigation rail on the left edge of claude.ai
 * for jumping between user prompts in long conversations.
 */

import { detectClaudeUserMessages, formatRailPreview } from './claude-user-detector.js';
import { computeRailWindow, reconcileRailMessages, RAIL_WINDOW_SIZE } from './nav-rail-state.js';
import { RAIL_STYLES, RAIL_TARGET_HIGHLIGHT_CSS, NARROW_RAIL_BREAKPOINT } from './nav-rail-styles.js';

const HOVER_DELAY_MS = 150;
const LONG_PRESS_MS = 400;
const MUTATION_DEBOUNCE_MS = 250;
const HIGHLIGHT_MS = 1000;

export class ClaudeNavRail {
  constructor(options = {}) {
    this.doc = options.document || (typeof document !== 'undefined' ? document : null);
    this.win = options.window || (typeof window !== 'undefined' ? window : null);
    this.selectors = Array.isArray(options.selectors) ? options.selectors : null;
    this.detector = options.detector || ((doc) => detectClaudeUserMessages(doc, this.selectors));

    this.host = null;
    this.shadow = null;
    this.root = null;
    this.topOverflow = null;
    this.listEl = null;
    this.bottomOverflow = null;
    this.statusEl = null;
    this.fallbackEl = null;
    this.previewEl = null;
    this.previewTextEl = null;
    this.previewTimeEl = null;

    this.messages = [];
    this.activeId = null;
    this.activeIndex = 0;
    this.currentChatIndex = 0;
    this.detectionError = false;
    this._apiMessages = null;
    this._routeVisible = true;
    this._suppressHoverUntilMove = false;
    this._seqRef = { nextSeq: 1 };

    this._hoverTimer = null;
    this._pressTimer = null;
    this._mutationTimer = null;
    this._scrollRaf = null;
    this._highlightTimer = null;
    this._highlightedEl = null;
    this._observer = null;
    this._themeObserver = null;
    this._intersectionObserver = null;

    this._onScroll = this._onScroll.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onThemeChange = this._onThemeChange.bind(this);
    this._onOutsidePointer = this._onOutsidePointer.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
  }

  mount() {
    if (!this.doc || this.host) return;

    this._ensureHighlightStyle();

    this.doc.getElementById('ext-claude-nav-rail')?.remove();
    const host = this.doc.createElement('div');
    host.id = 'ext-claude-nav-rail';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = this.doc.createElement('style');
    style.textContent = RAIL_STYLES;
    shadow.appendChild(style);

    const root = this.doc.createElement('nav');
    root.className = 'ext-rail-root';
    root.setAttribute('aria-label', 'User message navigation');
    shadow.appendChild(root);

    this.listEl = this.doc.createElement('ol');
    this.listEl.className = 'ext-rail-list';
    root.appendChild(this.listEl);

    this.statusEl = this.doc.createElement('div');
    this.statusEl.className = 'ext-rail-status';
    root.appendChild(this.statusEl);

    this.fallbackEl = this.doc.createElement('div');
    this.fallbackEl.className = 'ext-rail-fallback';
    this.fallbackEl.textContent = "Couldn't read this chat";
    this.fallbackEl.hidden = true;
    root.appendChild(this.fallbackEl);

    this.previewEl = this.doc.createElement('div');
    this.previewEl.className = 'ext-rail-preview';
    this.previewEl.setAttribute('role', 'tooltip');
    this.previewTextEl = this.doc.createElement('div');
    this.previewTextEl.className = 'ext-rail-preview-text';
    this.previewTimeEl = this.doc.createElement('div');
    this.previewTimeEl.className = 'ext-rail-preview-time';
    this.previewEl.appendChild(this.previewTextEl);
    this.previewEl.appendChild(this.previewTimeEl);
    root.appendChild(this.previewEl);

    this.listEl.addEventListener('keydown', (e) => this._handleKeyDown(e));
    root.addEventListener('wheel', (e) => this._handleWheel(e), { passive: false });
    host.addEventListener('wheel', (e) => this._handleWheel(e), { passive: false });

    (this.doc.body || this.doc.documentElement)?.appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.root = root;

    this._syncTheme();
    this._onResize();
    this._bindObservers();
    this.refresh();
  }

  destroy() {
    clearTimeout(this._hoverTimer);
    clearTimeout(this._pressTimer);
    clearTimeout(this._mutationTimer);
    clearTimeout(this._highlightTimer);
    if (this._scrollRaf) {
      if (this._scrollRafIsTimeout) clearTimeout(this._scrollRaf);
      else this.win?.cancelAnimationFrame?.(this._scrollRaf);
      this._scrollRaf = null;
    }
    this._mql?.removeEventListener?.('change', this._onThemeChange);
    this._mql = null;
    this._observer?.disconnect();
    this._themeObserver?.disconnect();
    this._intersectionObserver?.disconnect();
    this.win?.removeEventListener('scroll', this._onScroll, true);
    this.win?.removeEventListener('resize', this._onResize);
    this.doc?.removeEventListener('pointerdown', this._onOutsidePointer, true);
    this.doc?.removeEventListener('pointermove', this._onPointerMove, true);
    this.host?.remove();
    this.host = null;
  }

  _ensureHighlightStyle() {
    if (!this.doc || this.doc.getElementById('ext-claude-nav-rail-page-style')) return;
    const style = this.doc.createElement('style');
    style.id = 'ext-claude-nav-rail-page-style';
    style.textContent = RAIL_TARGET_HIGHLIGHT_CSS;
    (this.doc.head || this.doc.documentElement)?.appendChild(style);
  }

  _bindObservers() {
    if (this.win) {
      this.win.addEventListener('scroll', this._onScroll, { passive: true, capture: true });
      this.win.addEventListener('resize', this._onResize, { passive: true });
      this._mql = this.win.matchMedia?.('(prefers-color-scheme: dark)') || null;
      this._mql?.addEventListener?.('change', this._onThemeChange);
    }
    this.doc?.addEventListener('pointerdown', this._onOutsidePointer, true);
    this.doc?.addEventListener('pointermove', this._onPointerMove, true);

    if (typeof MutationObserver !== 'undefined' && (this.doc.body || this.doc.documentElement)) {
      this._observer = new MutationObserver((records) => {
        if (records.every((r) => this.host && (r.target === this.host || this.host.contains(r.target)))) {
          return;
        }
        clearTimeout(this._mutationTimer);
        this._mutationTimer = setTimeout(() => this.refresh(), MUTATION_DEBOUNCE_MS);
      });
      this._observer.observe(this.doc.body || this.doc.documentElement, { childList: true, subtree: true });

      this._themeObserver = new MutationObserver(this._onThemeChange);
      if (this.doc.documentElement) {
        this._themeObserver.observe(this.doc.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'data-theme', 'data-mode', 'style']
        });
      }
      if (this.doc.body) {
        this._themeObserver.observe(this.doc.body, {
          attributes: true,
          attributeFilter: ['class', 'data-theme', 'data-mode', 'style']
        });
      }
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this._intersectionObserver = new IntersectionObserver(
        () => {
          this._scheduleScrollUpdate();
        },
        { threshold: [0, 0.25] }
      );
    }
  }

  _onResize() {
    if (!this.root || !this.win) return;
    const narrow = Number(this.win.innerWidth || 1280) < NARROW_RAIL_BREAKPOINT;
    this.root.classList.toggle('ext-rail-narrow', narrow);
  }

  _onThemeChange() {
    this._syncTheme();
  }

  _isDarkTheme() {
    const docEl = this.doc?.documentElement;
    const body = this.doc?.body;
    if (docEl?.classList?.contains('dark') || body?.classList?.contains('dark')) return true;
    if (docEl?.classList?.contains('light') || body?.classList?.contains('light')) return false;

    const attr = docEl?.getAttribute?.('data-theme') ||
                 body?.getAttribute?.('data-theme') ||
                 docEl?.getAttribute?.('data-mode') ||
                 body?.getAttribute?.('data-mode');
    if (attr === 'dark') return true;
    if (attr === 'light') return false;

    if (this.win?.getComputedStyle && body) {
      try {
        const bg = this.win.getComputedStyle(body)?.backgroundColor;
        const m = String(bg || '').match(/\d+/g);
        if (m && m.length >= 3) {
          const lum = (0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2])) / 255;
          const alpha = m.length >= 4 ? Number(m[3]) : 1;
          if (alpha > 0.1) {
            if (lum < 0.48) return true;
            if (lum > 0.52) return false;
          }
        }
      } catch (_) {}
    }

    return Boolean(this.win?.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  }

  _syncTheme() {
    if (!this.root) return;
    const dark = this._isDarkTheme();
    this.root.classList.toggle('ext-rail-light', !dark);
    this.root.classList.toggle('ext-rail-dark', dark);
    try {
      if (this.win?.getComputedStyle && this.doc) {
        const msgEl = this.doc.querySelector?.('[data-testid="user-message"], [data-message-author-role="user"], user-query, .font-claude-response, main, body');
        const col = msgEl ? this.win.getComputedStyle(msgEl)?.color : null;
        if (col && col !== 'rgba(0, 0, 0, 0)' && col !== 'transparent') {
          this.root.style.setProperty('--ext-rail-text', col);
          this.root.style.setProperty('--ext-rail-accent', col);
        }
      }
    } catch (_) {}
  }

  _onPointerMove() {
    if (this._suppressHoverUntilMove) {
      this._suppressHoverUntilMove = false;
    }
  }

  _onOutsidePointer(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.includes(this.host)) return;

    if (this.previewEl?.classList.contains('ext-rail-preview-open')) {
      this._hidePreview();
    }
    if (this.messages.length > 0 && this.activeIndex !== this.currentChatIndex) {
      this.activeIndex = this.currentChatIndex;
      this.activeId = this.messages[this.currentChatIndex]?.id || null;
      this._render();
    }
  }

  setVisible(visible) {
    this._routeVisible = Boolean(visible);
    if (this.host) {
      this.host.style.display = this._routeVisible ? '' : 'none';
    }
  }

  /**
   * Feeds the complete authoritative user-message list (API + unsaved live turns)
   * so Message X of Y stays accurate even when older messages are unmounted from DOM.
   * @param {Array<{ id?: string, text?: string }>} apiMessages
   */
  setAuthoritativeMessages(apiMessages) {
    const next = Array.isArray(apiMessages) && apiMessages.length > 0 ? apiMessages : null;
    const sig = next
      ? `${next.length}|${next[0]?.id || ''}|${next[next.length - 1]?.id || ''}|${(next[next.length - 1]?.text || '').length}`
      : '';
    this._apiMessages = next;
    if (sig === this._lastApiSig && (this.messages.length > 0 || !sig)) return;
    this._lastApiSig = sig;
    this.refresh();
  }

  /**
   * Positions the rail on the rightmost edge so it never overlaps the left sidebar or chat content.
   */
  _updatePosition() {
    if (!this.host) return;
    this.host.style.left = 'auto';
    this.host.style.right = '16px';
  }

  /**
   * Re-detects user messages in DOM, merges with authoritative API list if available,
   * preserves stable IDs, and re-renders the 5-line window.
   */
  refresh() {
    const result = this.detector(this.doc);
    const domMessages = result.ok ? result.messages : [];
    const apiList = this._apiMessages;

    let mergedInput = domMessages;
    if (Array.isArray(apiList) && apiList.length > 0 && apiList.length >= domMessages.length) {
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const usedDom = new Set();
      // 3-tier match: exact normalized text -> 30-char prefix -> tail-aligned fallback
      const matchedEls = new Array(apiList.length).fill(null);
      let domCursor = domMessages.length - 1;
      for (let i = apiList.length - 1; i >= 0 && domCursor >= 0; i--) {
        const apiText = norm(apiList[i].text);
        const apiPrefix = apiText.slice(0, 30);
        for (let j = domCursor; j >= 0; j--) {
          if (usedDom.has(j)) continue;
          const domText = norm(domMessages[j].text);
          if (!apiText || domText === apiText || (apiPrefix.length >= 8 && domText.startsWith(apiPrefix))) {
            matchedEls[i] = domMessages[j];
            usedDom.add(j);
            domCursor = j - 1;
            break;
          }
        }
      }
      // Tail-aligned fallback for any remaining DOM elements not matched by text
      let tailDom = domMessages.length - 1;
      for (let i = apiList.length - 1; i >= 0 && tailDom >= 0; i--) {
        if (matchedEls[i]) continue;
        while (tailDom >= 0 && usedDom.has(tailDom)) tailDom--;
        if (tailDom >= 0) {
          matchedEls[i] = domMessages[tailDom];
          usedDom.add(tailDom);
          tailDom--;
        }
      }
      mergedInput = apiList.map((m, i) => {
        const domHit = matchedEls[i];
        const fmt = formatRailPreview(m.text, domHit?.element || null);
        return {
          keyHint: m.id || domHit?.keyHint || null,
          text: m.text || domHit?.text || '',
          label: fmt.label,
          preview40: fmt.preview40,
          timestamp: domHit?.timestamp || null,
          element: domHit?.element || null
        };
      });
    }

    if ((!result.ok && !apiList) || mergedInput.length === 0) {
      this.detectionError = !result.ok || mergedInput.length === 0;
      this.messages = [];
      this.activeId = null;
      this.activeIndex = 0;
      this._render();
      return;
    }

    this.detectionError = false;
    const reconciled = reconcileRailMessages(this.messages, mergedInput, this.activeId, this._seqRef);
    this.messages = reconciled.messages;
    this.activeId = reconciled.activeId;
    this.activeIndex = reconciled.activeIndex;

    if (this._intersectionObserver) {
      this._intersectionObserver.disconnect();
      for (const msg of this.messages) {
        if (msg.element) this._intersectionObserver.observe(msg.element);
      }
    }

    this._updatePosition();
    this._updateActiveFromScroll();
    this._render();
  }

  _onScroll() {
    this._scheduleScrollUpdate();
  }

  _scheduleScrollUpdate() {
    if (this._scrollRaf || this.messages.length === 0) return;
    const hasRaf = typeof this.win?.requestAnimationFrame === 'function';
    this._scrollRafIsTimeout = !hasRaf;
    const raf = hasRaf ? this.win.requestAnimationFrame.bind(this.win) : ((fn) => setTimeout(fn, 16));
    this._scrollRaf = raf(() => {
      this._scrollRaf = null;
      const changed = this._updateActiveFromScroll();
      if (changed) this._render();
    });
  }

  /**
   * Picks the message nearest the top of the viewport using cached element refs
   * (zero DOM re-querying during scroll).
   * @returns {boolean} True if activeIndex changed
   */
  _handleWheel(e) {
    if (this.messages.length <= 1) return;
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    e.stopPropagation();
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = Math.max(0, Math.min(this.messages.length - 1, this.activeIndex + dir));
    if (next !== this.activeIndex) {
      this.activeIndex = next;
      this.activeId = this.messages[next].id;
      this._render();
    }
  }

  _updateActiveFromScroll() {
    if (this.messages.length === 0) return false;
    const vh = this.win?.innerHeight || 800;
    const scroller = this._findScrollContainer();
    const nearBottom = scroller && (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80);

    let bestIdx = -1;
    let bestDist = Infinity;
    let lastAboveIdx = -1;

    for (let i = 0; i < this.messages.length; i++) {
      const el = this.messages[i].element;
      if (!el || el.isConnected === false || typeof el.getBoundingClientRect !== 'function') continue;
      const rect = el.getBoundingClientRect();
      if (rect.top < vh) {
        lastAboveIdx = i;
      }
      if (rect.bottom <= 24 || rect.top >= vh) continue;
      const anchorY = nearBottom ? vh * 0.75 : 120;
      const dist = Math.abs(rect.top - anchorY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) {
      bestIdx = nearBottom ? this.messages.length - 1 : (lastAboveIdx !== -1 ? lastAboveIdx : this.messages.length - 1);
    }

    if (bestIdx !== -1) {
      this.currentChatIndex = bestIdx;
      if (bestIdx !== this.activeIndex) {
        this.activeIndex = bestIdx;
        this.activeId = this.messages[bestIdx].id;
        return true;
      }
    }
    return false;
  }

  _prefersReducedMotion() {
    return Boolean(this.win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  _findScrollContainer() {
    const firstEl = this.messages.find((m) => m.element && m.element.isConnected !== false)?.element
      || this.doc?.querySelector?.('[data-testid="user-message"], [data-message-author-role="user"], user-query, .font-claude-response, main');
    let cur = firstEl?.parentElement || firstEl;
    while (cur && cur !== this.doc.body && cur !== this.doc.documentElement) {
      if (this.win?.getComputedStyle) {
        const oy = this.win.getComputedStyle(cur)?.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && cur.scrollHeight > cur.clientHeight) {
          return cur;
        }
      }
      cur = cur.parentElement;
    }
    return this.doc.scrollingElement || this.doc.documentElement;
  }

  /**
   * Scrolls to the target message (scrolling unmounted long chats proportionally first)
   * and highlights it for ~1s.
   * @param {number} index 0-based index
   */
  async jumpToIndex(index) {
    const msg = this.messages[index];
    if (!msg) return;

    this.activeIndex = index;
    this.currentChatIndex = index;
    this.activeId = msg.id;
    this._render();

    const behavior = this._prefersReducedMotion() ? 'auto' : 'smooth';
    let targetEl = msg.element;

    if (!targetEl || targetEl.isConnected === false) {
      const scroller = this._findScrollContainer();
      if (scroller && this.messages.length > 1) {
        const ratio = index / (this.messages.length - 1);
        for (let attempt = 0; attempt < 3; attempt++) {
          const top = Math.round(ratio * Math.max(0, scroller.scrollHeight - scroller.clientHeight));
          scroller.scrollTo?.({ top, behavior: 'auto' });
          await new Promise((r) => setTimeout(r, 180));
          this.refresh();
          targetEl = this.messages[index]?.element;
          if (targetEl && targetEl.isConnected !== false) break;
        }
      }
    }

    if (targetEl && targetEl.isConnected !== false && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior, block: 'center' });
      this._highlightTarget(targetEl);
    }
  }

  _highlightTarget(el) {
    if (!el?.classList) return;
    clearTimeout(this._highlightTimer);
    if (this._highlightedEl && this._highlightedEl !== el) {
      this._highlightedEl.classList.remove('ext-rail-target-highlight');
    }
    el.classList.remove('ext-rail-target-highlight');
    void el.offsetWidth;
    el.classList.add('ext-rail-target-highlight');
    this._highlightedEl = el;
    this._highlightTimer = setTimeout(() => {
      el.classList.remove('ext-rail-target-highlight');
      if (this._highlightedEl === el) this._highlightedEl = null;
    }, HIGHLIGHT_MS);
  }

  _showPreview(msg, itemEl) {
    if (!this.previewEl || !msg) return;
    this.previewTextEl.textContent = msg.preview40;
    this.previewTimeEl.textContent = msg.timestamp || `Message ${msg.index}`;
    this.previewTimeEl.hidden = false;
    if (itemEl && typeof itemEl.offsetTop === 'number') {
      this.previewEl.style.top = `${itemEl.offsetTop}px`;
    }
    this.previewEl.classList.add('ext-rail-preview-open');
  }

  _hidePreview() {
    clearTimeout(this._hoverTimer);
    clearTimeout(this._pressTimer);
    this.previewEl?.classList.remove('ext-rail-preview-open');
  }

  _handleKeyDown(e) {
    if (this.messages.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(this.messages.length - 1, this.activeIndex + 1);
      this.activeIndex = next;
      this.activeId = this.messages[next].id;
      this._render();
      this._focusButtonForIndex(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = Math.max(0, this.activeIndex - 1);
      this.activeIndex = prev;
      this.activeId = this.messages[prev].id;
      this._render();
      this._focusButtonForIndex(prev);
    } else if (e.key === 'Enter') {
      const targetIdx = Number(e.target?.dataset?.railIndex);
      const idx = Number.isInteger(targetIdx) ? targetIdx : this.activeIndex;
      e.preventDefault();
      this.jumpToIndex(idx);
    } else if (e.key === 'Escape') {
      this._hidePreview();
    }
  }

  _focusButtonForIndex(idx) {
    const btn = this.listEl?.querySelector?.(`[data-rail-index="${idx}"]`);
    btn?.focus?.();
  }

  _render() {
    if (!this.root) return;

    if (this.detectionError || this.messages.length === 0) {
      const path = String(this.win?.location?.pathname || '');
      const isNewRoute = /^\/new(?:\/|$)/i.test(path);
      if (this.host) {
        this.host.style.display = this._routeVisible && !isNewRoute ? '' : 'none';
      }
      this.listEl.textContent = '';
      this.statusEl.hidden = true;
      this.fallbackEl.hidden = isNewRoute;
      this._hidePreview();
      return;
    }

    if (this.host && this._routeVisible) {
      this.host.style.display = '';
    }

    this.fallbackEl.hidden = true;
    this.statusEl.hidden = false;

    const win = computeRailWindow(this.messages.length, this.activeIndex, RAIL_WINDOW_SIZE);

    if (this._lastWinStart !== undefined && this._lastWinStart !== win.start) {
      const animClass = win.start > this._lastWinStart ? 'ext-rail-anim-down' : 'ext-rail-anim-up';
      this.listEl.classList.remove('ext-rail-anim-down', 'ext-rail-anim-up');
      void this.listEl.offsetWidth;
      this.listEl.classList.add(animClass);
    }
    this._lastWinStart = win.start;

    this.listEl.textContent = '';
    for (let i = win.start; i < win.end; i++) {
      const msg = this.messages[i];
      const isActive = i === this.activeIndex;
      const isCurrentChat = i === this.currentChatIndex;

      const li = this.doc.createElement('li');
      li.className = 'ext-rail-item';

      const btn = this.doc.createElement('button');
      btn.type = 'button';
      btn.className = `ext-rail-btn${isActive ? ' ext-rail-active' : ''}${isCurrentChat ? ' ext-rail-current' : ''}`;
      btn.dataset.railIndex = String(i);
      btn.setAttribute('aria-label', `Message ${msg.index}: ${msg.label}`);
      if (isActive) btn.setAttribute('aria-current', 'true');

      const bar = this.doc.createElement('span');
      bar.className = 'ext-rail-bar';
      bar.setAttribute('aria-hidden', 'true');

      btn.appendChild(bar);

      btn.addEventListener('click', () => {
        this._suppressHoverUntilMove = true;
        this._hidePreview();
        this.jumpToIndex(i);
      });

      btn.addEventListener('mouseenter', () => {
        if (this._suppressHoverUntilMove) return;
        clearTimeout(this._hoverTimer);
        this._hoverTimer = setTimeout(() => this._showPreview(msg, li), HOVER_DELAY_MS);
      });
      btn.addEventListener('mouseleave', () => this._hidePreview());
      btn.addEventListener('focus', () => {
        clearTimeout(this._hoverTimer);
        this._hoverTimer = setTimeout(() => this._showPreview(msg, li), HOVER_DELAY_MS);
      });
      btn.addEventListener('blur', () => this._hidePreview());

      // Touch support: long-press shows preview without blocking tap-to-jump
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        clearTimeout(this._pressTimer);
        this._pressTimer = setTimeout(() => this._showPreview(msg, li), LONG_PRESS_MS);
      });
      btn.addEventListener('pointerup', () => clearTimeout(this._pressTimer));
      btn.addEventListener('pointercancel', () => clearTimeout(this._pressTimer));

      li.appendChild(btn);
      this.listEl.appendChild(li);
    }

    const activeNum = this.messages[this.activeIndex]?.index || 1;
    this.statusEl.textContent = `${activeNum} of ${this.messages.length}`;
  }
}
