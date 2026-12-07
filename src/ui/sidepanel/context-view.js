/**
 * Context Monitor - Side Panel Context View
 *
 * 3-card (+ optional Top Consumers) dashboard layout:
 * 1. Context Window + SVG ring gauge + status word + turn pace forecast
 * 2. Breakdown segmented stacked bar + interactive accordion legend
 * 3. Top Consumers (hidden when empty)
 * 4. Usage & Info (Session/Weekly quotas, Model/Plan/Source/Turns grid, Dev diagnostics)
 */

import { h, RowList, textButton, iconButton, ICONS, setText, setClass, setAttr, show } from '../shared/dom.js';
import { formatTokens } from '../shared/formatters.js';
import { thresholdBandFor, formatPct, isUsageEstimated, computeTurnForecast, buildBreakdownSegments, buildTopConsumers, formatCountdown, getActionBarState } from './context-panel-model.js';
import { shouldShowHandoffSuggestion, dismissHandoffSuggestion, reconcileHandoffDismissal } from '../../features/handoff/handoff-suggestion.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_SIZE = 140;
const RING_CENTER = 70;
const RING_RADIUS = 58;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function toneClassForBand(band) {
  if (!band) return 'muted';
  if (band.colorToken === 'good') return 'ok';
  if (band.colorToken === 'warn') return 'warn';
  if (band.colorToken === 'danger') return 'danger';
  return 'muted';
}

/**
 * Builds a scrolling `.body` and a `.foot` under `parent`.
 * @param {HTMLElement} parent
 * @param {{ actions: { refresh: () => any, copyDiagnostics: () => any, exportChat: (format: string) => any, saveAsCapsule: () => any, startHandoff?: () => any },
 *   settings?: Object, storage?: Object }} opts
 * @returns {{ el: HTMLElement, foot: HTMLElement, update: (vm: Object) => void, setSettings: (s: Object) => void, setPanelState: (state?: string, errMsg?: string) => void, destroy: () => void }}
 */
export function ContextView(parent, { settings = null, storage = null, actions }) {
  let devOpen = false;
  let currentSettings = settings;
  let currentChatId = null;
  let handoffSeq = 0;
  let lastBandStatus = null;
  let expandedSegKey = null;
  let lastSegKeysSig = '';
  let segRowRefs = [];
  let lastTopSig = '';
  let countdownTimer = null;
  let countdownEntries = [];

  const el = h('div', 'body', parent);

  const emptyState = h('div', 'sp-empty hide', el, 'Start a chat to see usage.');
  emptyState.setAttribute('role', 'status');

  const loadingState = h('div', 'sp-loading hide', el);
  loadingState.setAttribute('aria-busy', 'true');
  loadingState.setAttribute('aria-label', 'Loading context usage');
  h('div', 'sp-skeleton sp-skeleton-hero', loadingState);
  h('div', 'sp-skeleton sp-skeleton-bd', loadingState);

  const errorState = h('div', 'sp-error hide', el);
  errorState.setAttribute('role', 'alert');
  const errorTextEl = h('div', 'sp-error-text', errorState, 'Unable to read this conversation.');
  const errorRetryBtn = textButton(errorState, 'Retry', async () => {
    if (errorRetryBtn.disabled) return;
    errorRetryBtn.disabled = true;
    try {
      await actions.refresh?.();
    } catch (_) {} finally {
      errorRetryBtn.disabled = false;
    }
  }, 'btn sp-error-retry');

  const cardsWrap = h('div', 'sp-cards', el);

  // --- Compact Top Metadata Strip: Model, Plan, Turns ---
  const metaStrip = h('div', 'sp-meta-strip', cardsWrap);
  const mkMetaCell = (label) => {
    const cell = h('div', 'sp-meta-cell', metaStrip);
    h('span', 'k', cell, label);
    return h('span', 'v', cell, '—');
  };
  const cellModel = mkMetaCell('Model');
  const cellPlan = mkMetaCell('Plan');
  const cellTurns = mkMetaCell('Turns');

  // --- Smart Handoff Card (Subagent 3 coordinates with threshold-driven Action Bar) ---
  const saveCard = h('div', 'card warn hide', cardsWrap);
  const saveText = h('div', 't', saveCard);
  h('div', 'm', saveCard, 'Save it as a Capsule, then insert it in a new chat to keep going.');
  const saveBtns = h('div', 'btns', saveCard);
  textButton(saveBtns, 'Make Capsule', () => actions.saveAsCapsule());
  textButton(saveBtns, 'Dismiss', async () => {
    show(saveCard, false);
    if (storage && currentChatId) {
      await dismissHandoffSuggestion(storage, currentChatId).catch(() => {});
    }
  });

  // --- Card 1: Context Window Hero (SVG Ring Gauge + Status Word + Turn Forecast) ---
  const cardCtx = h('div', 'sp-card', cardsWrap);
  const ctxHead = h('div', 'sp-card-head', cardCtx);
  h('span', 'sp-card-label', ctxHead, 'Context Window');
  const pctPill = h('span', 'sp-pct-pill muted', ctxHead, 'UNKNOWN');

  const ringWrap = h('div', 'sp-ring-wrap', cardCtx);
  const ringSvg = document.createElementNS(SVG_NS, 'svg');
  ringSvg.setAttribute('class', 'sp-ring-svg');
  ringSvg.setAttribute('viewBox', `0 0 ${RING_SIZE} ${RING_SIZE}`);
  ringSvg.setAttribute('role', 'img');
  ringSvg.setAttribute('aria-label', 'Context window usage unknown');

  const ringTrack = document.createElementNS(SVG_NS, 'circle');
  ringTrack.setAttribute('class', 'sp-ring-track');
  ringTrack.setAttribute('cx', String(RING_CENTER));
  ringTrack.setAttribute('cy', String(RING_CENTER));
  ringTrack.setAttribute('r', String(RING_RADIUS));

  const ringArc = document.createElementNS(SVG_NS, 'circle');
  ringArc.setAttribute('class', 'sp-ring-arc muted');
  ringArc.setAttribute('cx', String(RING_CENTER));
  ringArc.setAttribute('cy', String(RING_CENTER));
  ringArc.setAttribute('r', String(RING_RADIUS));
  ringArc.setAttribute('stroke-dasharray', RING_CIRCUMFERENCE.toFixed(2));
  ringArc.setAttribute('stroke-dashoffset', RING_CIRCUMFERENCE.toFixed(2));

  ringSvg.appendChild(ringTrack);
  ringSvg.appendChild(ringArc);
  ringWrap.appendChild(ringSvg);

  const ringCenter = h('div', 'sp-ring-center', ringWrap);
  const ringPrimary = h('div', 'sp-ring-primary', ringCenter, 'Limit UNKNOWN');
  const ringSecondary = h('div', 'sp-ring-secondary', ringCenter, '');

  const statusRow = h('div', 'sp-hero-status', cardCtx);
  const statusWord = h('span', 'sp-status-word muted', statusRow, '');
  statusWord.setAttribute('aria-live', 'polite');

  const forecastWrap = h('div', 'sp-forecast hide', cardCtx);
  const forecastText = h('span', 'sp-forecast-text', forecastWrap, '');
  const forecastTag = h('span', 'sp-tag hide', forecastWrap, 'ESTIMATED');

  const ctxFoot = h('div', 'sp-card-foot', cardCtx);
  const tokensFoot = h('span', null, ctxFoot, '0 tokens');
  const ringFreshNote = h('div', 'fine hide', cardCtx, 'Usage will be calculated after your next message.');
  const warnLine = h('div', 'line warn hide', cardCtx);
  warnLine.setAttribute('role', 'status');

  // --- Card 2: Breakdown (Segmented Stacked Bar + Interactive Accordion Legend) ---
  const cardBd = h('div', 'sp-card', cardsWrap);
  const bdHead = h('div', 'sp-card-head', cardBd);
  h('span', 'sp-card-label', bdHead, 'Breakdown');
  const shareSub = h('span', 'sp-card-sub', bdHead, '');
  const bdSummary = h('div', 'sp-bd-sub', cardBd, 'No measured context');

  const segBar = h('div', 'sp-segbar hide', cardBd);
  segBar.setAttribute('role', 'group');
  segBar.setAttribute('aria-label', 'Context breakdown segments');
  const segList = h('div', 'sp-seg-list hide', cardBd);

  // --- Card 3: Top Consumers (Hidden when empty) ---
  const cardTop = h('div', 'sp-card hide', cardsWrap);
  const topHead = h('div', 'sp-card-head', cardTop);
  h('span', 'sp-card-label', topHead, 'Top Consumers');
  const topList = h('div', 'sp-consumer-list', cardTop);

  // --- Card 4: Usage Information, Weekly Information & Diagnostics ---
  const cardInfo = h('div', 'sp-card', cardsWrap);
  const infoHead = h('div', 'sp-card-head', cardInfo);
  h('span', 'sp-card-label', infoHead, 'Limits');
  const diagBtn = textButton(infoHead, 'Diagnostics', () => {
    devOpen = !devOpen;
    show(devView, devOpen);
    diagBtn.setAttribute('aria-expanded', String(devOpen));
  }, 'btn sp-diag-btn');
  diagBtn.setAttribute('aria-expanded', 'false');

  // --- Two separate compact quota sections ---
  const usageSec = h('div', 'sp-usage-sec', cardInfo);
  h('div', 'sp-subsec-title', usageSec, 'Usage Information');
  const sessionRow = h('div', 'drawer-row usage-row', usageSec);

  const weeklySec = h('div', 'sp-weekly-sec', cardInfo);
  h('div', 'sp-subsec-title', weeklySec, 'Weekly Information');
  const weeklyRow = h('div', 'drawer-row usage-row', weeklySec);

  // --- Developer View (Hidden by default, toggled by Diagnostics button) ---
  const devView = h('div', 'dev-view hide', cardInfo);
  h('div', 'sec-title', devView, 'Exact Raw Counts');
  const rawRows = RowList(devView);

  h('div', 'sec-title', devView, 'Export Chat');
  const exportBtns = h('div', 'btns', devView);
  for (const [label, format] of [['Markdown', 'md'], ['Text', 'txt'], ['JSON', 'json']]) {
    textButton(exportBtns, label).addEventListener('click', () => actions.exportChat(format));
  }

  h('div', 'sec-title', devView, 'Diagnostics');
  const diagRows = RowList(devView);
  const evidence = h('ul', 'evidence', devView);

  // --- Action Bar (60-79% summarize, >=80% handoff) ---
  const actionBar = h('div', 'sp-actionbar hide', cardsWrap);
  const summarizeBtn = textButton(actionBar, 'Summarize into a Capsule', () => actions.saveAsCapsule?.(), 'btn sp-action-btn hide');
  const handoffActionBtn = textButton(
    actionBar,
    'Start a handoff',
    () => (actions.startHandoff ? actions.startHandoff() : actions.saveAsCapsule?.()),
    'btn primary sp-action-btn hide'
  );

  // --- Footer ---
  const foot = h('div', 'foot', parent);
  const updatedFooter = h('span', 'fine sp-updated', foot, '');
  const copyBtn = iconButton(foot, ICONS.copy, 'Copy diagnostics');
  const refreshBtn = iconButton(foot, ICONS.refresh, 'Refresh');

  copyBtn.b.addEventListener('click', () => actions.copyDiagnostics());
  refreshBtn.b.addEventListener('click', async () => {
    if (refreshBtn.b.disabled) return;
    refreshBtn.b.disabled = true;
    refreshBtn.b.classList.add('spin');
    try { await actions.refresh(); } catch (_) {} finally {
      refreshBtn.b.disabled = false;
      refreshBtn.b.classList.remove('spin');
    }
  });

  function applyStatusBand(band) {
    const tone = toneClassForBand(band);
    setAttr(ringArc, 'class', `sp-ring-arc ${tone}`);
    setClass(pctPill, `sp-pct-pill ${tone}`);
    if (band.status !== lastBandStatus) {
      lastBandStatus = band.status;
      setText(statusWord, band.label);
      setClass(statusWord, `sp-status-word ${tone}`);
    }
  }

  function syncSegmentExpansion() {
    for (const ref of segRowRefs) {
      const isOpen = expandedSegKey === ref.key;
      setAttr(ref.rowBtn, 'aria-expanded', String(isOpen));
      setAttr(ref.barBtn, 'aria-expanded', String(isOpen));
      ref.barBtn.classList.toggle('active', isOpen);
      ref.rowBtn.classList.toggle('active', isOpen);
      ref.detailEl.hidden = !isOpen;
      show(ref.detailEl, isOpen);
    }
  }

  function toggleSegment(key) {
    expandedSegKey = expandedSegKey === key ? null : key;
    syncSegmentExpansion();
  }

  function renderBreakdown(vm, ready, hasLimit) {
    const breakdown = buildBreakdownSegments(ready ? vm : {});
    const limitTokensStr = hasLimit ? formatTokens(vm.contextLimit) : null;
    setText(shareSub, limitTokensStr ? `Share of ${limitTokensStr}` : '');
    setText(bdSummary, breakdown.totalLabel);

    const segments = breakdown.segments;
    if (segments.length === 0) {
      expandedSegKey = null;
      lastSegKeysSig = '';
      segRowRefs = [];
      if (segBar.childNodes.length > 0) segBar.textContent = '';
      if (segList.childNodes.length > 0) segList.textContent = '';
      show(segBar, false);
      show(segList, false);
      return;
    }

    show(segBar, true);
    show(segList, true);

    if (expandedSegKey !== null && !segments.some(s => s.key === expandedSegKey)) {
      expandedSegKey = null;
    }

    const positiveSum = segments.reduce((sum, s) => sum + Math.max(0, s.tokens), 0);
    const barDenom = hasLimit ? Math.max(vm.contextLimit, positiveSum) : (positiveSum || 1);
    const keysSig = segments.map(s => s.key).join('|');

    if (keysSig === lastSegKeysSig && segRowRefs.length === segments.length) {
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const ref = segRowRefs[i];
        const tokText = formatTokens(seg.tokens) ?? String(seg.tokens);
        const widthPct = seg.tokens > 0 ? ((seg.tokens / barDenom) * 100).toFixed(2) : '0';
        show(ref.barBtn, seg.tokens > 0);
        ref.barBtn.style.width = `${widthPct}%`;
        ref.barBtn.style.background = seg.colorVar;
        setAttr(ref.barBtn, 'aria-label', `${seg.label}: ${tokText} tokens`);
        ref.barBtn.dataset.tip = `${seg.label}: ${tokText}${seg.formattedPct ? ` (${seg.formattedPct})` : ''}`;

        ref.swEl.style.background = seg.colorVar;
        setText(ref.labelEl, seg.label);
        setText(ref.tokEl, tokText);
        if (seg.formattedPct !== null) {
          setText(ref.pctEl, seg.formattedPct);
          show(ref.pctEl, true);
        } else {
          setText(ref.pctEl, '');
          show(ref.pctEl, false);
        }
        setText(ref.tagEl, seg.tag);
        setText(ref.detailEl, seg.detail);
        ref.rowBtn.dataset.tip = `${seg.label}: ${tokText}${seg.formattedPct ? ` (${seg.formattedPct})` : ''}`;
      }
      syncSegmentExpansion();
      return;
    }

    lastSegKeysSig = keysSig;
    segRowRefs = [];
    segBar.textContent = '';
    segList.textContent = '';

    for (const seg of segments) {
      const tokText = formatTokens(seg.tokens) ?? String(seg.tokens);
      const widthPct = seg.tokens > 0 ? ((seg.tokens / barDenom) * 100).toFixed(2) : '0';

      const barBtn = h('button', 'sp-segbar-seg', segBar);
      barBtn.type = 'button';
      barBtn.dataset.key = seg.key;
      barBtn.style.width = `${widthPct}%`;
      barBtn.style.background = seg.colorVar;
      barBtn.setAttribute('aria-label', `${seg.label}: ${tokText} tokens`);
      barBtn.dataset.tip = `${seg.label}: ${tokText}${seg.formattedPct ? ` (${seg.formattedPct})` : ''}`;
      show(barBtn, seg.tokens > 0);

      const itemWrap = h('div', 'sp-seg-item', segList);
      const rowBtn = h('button', 'sp-seg-row', itemWrap);
      rowBtn.type = 'button';
      rowBtn.tabIndex = 0;
      rowBtn.dataset.key = seg.key;
      rowBtn.dataset.tip = `${seg.label}: ${tokText}${seg.formattedPct ? ` (${seg.formattedPct})` : ''}`;

      const swEl = h('span', 'sp-seg-swatch', rowBtn);
      swEl.style.background = seg.colorVar;
      const labelEl = h('span', 'sp-seg-label', rowBtn, seg.label);
      const tokEl = h('span', 'sp-seg-tokens', rowBtn, tokText);
      const pctEl = h('span', 'sp-seg-pct', rowBtn, seg.formattedPct ?? '');
      show(pctEl, seg.formattedPct !== null);
      const tagEl = h('span', 'sp-tag', rowBtn, seg.tag);

      const detailEl = h('div', 'sp-seg-detail hide', itemWrap, seg.detail);
      detailEl.hidden = true;

      const bindActivate = (target) => {
        target.addEventListener('click', () => toggleSegment(seg.key));
        target.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleSegment(seg.key);
          }
        });
      };
      bindActivate(barBtn);
      bindActivate(rowBtn);

      segRowRefs.push({ key: seg.key, barBtn, rowBtn, swEl, labelEl, tokEl, pctEl, tagEl, detailEl });
    }

    syncSegmentExpansion();
  }

  function renderTopConsumers(vm, ready) {
    const consumers = ready ? buildTopConsumers(vm) : [];
    if (consumers.length === 0) {
      show(cardTop, false);
      if (topList.childNodes.length > 0) topList.textContent = '';
      lastTopSig = '';
      return;
    }

    show(cardTop, true);
    const topSig = JSON.stringify(consumers.map(c => [c.rank, c.id, c.turn, c.label, c.tokens, c.tag, c.ratio]));
    if (topSig === lastTopSig) return;
    lastTopSig = topSig;

    topList.textContent = '';
    for (const item of consumers) {
      const btn = h('button', 'sp-consumer-row sp-consumer-btn', topList);
      btn.type = 'button';
      btn.setAttribute('aria-label', `Jump to ${item.label}`);
      btn.dataset.messageId = item.id || '';
      const head = h('div', 'sp-consumer-head', btn);
      h('span', 'sp-consumer-label', head, item.label);
      h('span', 'sp-consumer-tokens', head, formatTokens(item.tokens) ?? String(item.tokens));
      h('span', 'sp-consumer-jump', head, 'Jump');
      const track = h('div', 'sp-consumer-bar-track', btn);
      const fill = h('div', 'sp-consumer-bar-fill', track);
      fill.style.width = `${(item.ratio * 100).toFixed(1)}%`;
      btn.addEventListener('click', () => {
        actions.scrollToMessage?.({ id: item.id, turn: item.turn, role: item.role });
      });
    }
  }

  /** Update view with latest view state */
  function update(vm) {
    if (vm?.selectorHealth?.status === 'BROKEN') {
      handoffSeq++;
      if (countdownTimer !== null) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      const brokenBand = thresholdBandFor(null);
      applyStatusBand(brokenBand);
      setAttr(ringArc, 'stroke-dashoffset', RING_CIRCUMFERENCE.toFixed(2));
      setAttr(ringSvg, 'aria-label', 'Reading failed');
      setText(ringPrimary, 'Reading failed');
      setText(ringSecondary, '');
      setText(pctPill, 'UNKNOWN');
      setText(forecastText, '');
      show(forecastTag, false);
      show(forecastWrap, false);
      setText(tokensFoot, 'Refresh the page to retry.');
      show(ringFreshNote, false);
      setText(warnLine, 'Reading failed. Refresh the page to retry.');
      show(warnLine, true);
      show(saveCard, false);
      show(cardTop, false);
      show(actionBar, false);
      show(summarizeBtn, false);
      show(handoffActionBtn, false);
      show(usageSec, false);
      show(weeklySec, false);
      setText(cellModel, 'Unknown');
      setText(cellPlan, 'Unknown');
      setText(cellTurns, '—');
      return;
    }

    const safeVm = vm || {};
    const ready = Boolean(vm) && safeVm.ready !== false;
    const hasLimit = ready && typeof safeVm.contextLimit === 'number' && Number.isFinite(safeVm.contextLimit) && safeVm.contextLimit > 0;
    const used = ready ? formatTokens(safeVm.usedTokens) : null;
    const limit = hasLimit ? formatTokens(safeVm.contextLimit) : null;
    const modelStr = [safeVm.model, safeVm.modelFamily].filter(Boolean).join(' · ');

    if (safeVm.warning) {
      setText(warnLine, safeVm.warning);
      show(warnLine, true);
    } else {
      show(warnLine, false);
    }

    // --- Smart Handoff Card (Subagent 3 coordinates with Action Bar) ---
    currentChatId = safeVm.conversationId || null;
    const seq = ++handoffSeq;
    const handoffEnabled = currentSettings?.features?.handoffSuggestion !== false;
    const syncHandoffCard = (dismissed) => {
      if (seq !== handoffSeq) return;
      const showCard = ready && shouldShowHandoffSuggestion({
        percentage: safeVm.percentage,
        limitEvidenceType: safeVm.limitEvidenceType,
        enabled: handoffEnabled,
        dismissed
      });
      show(saveCard, showCard);
      if (showCard) setText(saveText, `This chat is ${Math.round(safeVm.percentage)}% full`);
    };
    if (ready && currentChatId && storage) {
      reconcileHandoffDismissal(storage, currentChatId, safeVm.percentage)
        .then((dismissed) => syncHandoffCard(dismissed))
        .catch(() => syncHandoffCard(false));
    } else {
      syncHandoffCard(false);
    }

    // --- Hero Card ---
    const isFreshChat = !ready || ((safeVm.usedTokens || 0) === 0 && (safeVm.turns || 0) === 0);
    const pctStr = hasLimit ? formatPct(safeVm.percentage) : null;
    const isEst = isUsageEstimated(safeVm);
    const band = thresholdBandFor(hasLimit ? safeVm.percentage : null);
    applyStatusBand(band);

    if (hasLimit) {
      const rawPct = typeof safeVm.percentage === 'number' && Number.isFinite(safeVm.percentage) ? safeVm.percentage : 0;
      const clampedPct = Math.min(100, Math.max(0, rawPct));
      const offset = RING_CIRCUMFERENCE * (1 - clampedPct / 100);
      setAttr(ringArc, 'stroke-dashoffset', offset.toFixed(2));
      setAttr(ringSvg, 'aria-label', `Context window ${pctStr ? (isEst ? `~${pctStr} est.` : `${pctStr} used`) : '0% used'}`);

      const remNum = (typeof safeVm.remainingTokens === 'number' && Number.isFinite(safeVm.remainingTokens))
        ? Math.max(0, safeVm.remainingTokens)
        : (isFreshChat ? safeVm.contextLimit : null);
      const remStr = remNum !== null ? formatTokens(remNum) : null;
      setText(ringPrimary, remStr !== null ? `${remStr} left` : 'Limit UNKNOWN');
      setText(ringSecondary, pctStr ? (isEst ? `~${pctStr} est.` : `${pctStr} used`) : '');
      setText(pctPill, pctStr ? (isEst ? `~${pctStr} est.` : `${pctStr} used`) : 'UNKNOWN');
    } else {
      setAttr(ringArc, 'stroke-dashoffset', RING_CIRCUMFERENCE.toFixed(2));
      setAttr(ringSvg, 'aria-label', 'Context window limit unknown');
      setText(ringPrimary, 'Limit UNKNOWN');
      setText(ringSecondary, '');
      setText(pctPill, 'UNKNOWN');
    }

    const forecast = computeTurnForecast(safeVm.messages, safeVm.remainingTokens, hasLimit);
    if (hasLimit) {
      setText(forecastText, forecast.text);
      show(forecastTag, forecast.tag === 'ESTIMATED');
      show(forecastWrap, true);
    } else {
      setText(forecastText, '');
      show(forecastTag, false);
      show(forecastWrap, false);
    }

    if (isFreshChat) {
      setText(tokensFoot, limit ? `0 / ${limit} tokens` : '0 tokens');
      show(ringFreshNote, true);
    } else {
      setText(tokensFoot, used ? (limit ? `${isEst ? '~' : ''}${used} / ${limit} tokens${isEst ? ' est.' : ''}` : `${isEst ? '~' : ''}${used} tokens${isEst ? ' est.' : ''}`) : 'Not available');
      show(ringFreshNote, false);
    }

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    setText(updatedFooter, `Updated ${nowTime}`);

    const actionMode = ready ? getActionBarState(safeVm.percentage, hasLimit) : 'hidden';
    show(summarizeBtn, actionMode === 'summarize');
    show(handoffActionBtn, actionMode === 'handoff');
    show(actionBar, actionMode !== 'hidden');

    // --- Breakdown & Top Consumers ---
    renderBreakdown(safeVm, ready, hasLimit);
    renderTopConsumers(safeVm, ready);

    // --- Card 4: Usage Information & Weekly Information (separate compact sections) ---
    const limits = safeVm.limits || [];
    const limitsStatus = safeVm.limitsStatus || 'ready';
    const session = limits.find(l => l.id === '5h' || l.key === '5h' || l.key === 'session' || l.label === '5h' || l.label?.toLowerCase().includes('session'));
    const weekly = limits.find(l => l.id === 'weekly' || l.key === 'weekly' || l.label?.toLowerCase().includes('weekly'));
    countdownEntries = [];

    const formatUsageText = (entry, now = Date.now()) => {
      if (entry.pct !== null) {
        const resetStr = formatCountdown(entry.resetsAt, now);
        const parts = [`${entry.pct}%`, resetStr, entry.isEst ? 'est.' : null].filter(Boolean);
        return parts.join(' · ');
      }
      if (entry.status === 'loading') return 'Loading...';
      if (entry.status === 'error') return 'Unavailable (API error)';
      if (entry.note && entry.resetsAt) return `${entry.note} · ${formatCountdown(entry.resetsAt, now)}`;
      return entry.note || 'Unavailable';
    };

    const renderQuotaSection = (secEl, rowEl, labelText, limitObj) => {
      rowEl.textContent = '';
      const pct = (limitObj && typeof limitObj.percent === 'number' && Number.isFinite(limitObj.percent))
        ? Math.round(limitObj.percent)
        : null;
      const entry = {
        el: null,
        pct,
        status: limitsStatus,
        isEst: Boolean(limitObj?.estimated),
        note: limitObj?.note || null,
        resetsAt: limitObj?.resetsAt ?? null
      };
      h('span', 'k', rowEl, labelText);
      const right = h('span', 'v', rowEl);
      entry.el = right;
      setText(right, formatUsageText(entry));
      if (entry.resetsAt !== null && entry.resetsAt !== undefined && entry.resetsAt !== '') {
        countdownEntries.push(entry);
      }
      show(rowEl, true);
      show(secEl, true);
    };

    renderQuotaSection(usageSec, sessionRow, 'Session', session);
    renderQuotaSection(weeklySec, weeklyRow, 'Weekly', weekly);
    if (countdownEntries.length > 0 && countdownTimer === null) {
      countdownTimer = setInterval(() => {
        if (currentSettings?.features?.countdown === false) return;
        const now = Date.now();
        for (const entry of countdownEntries) {
          setText(entry.el, formatUsageText(entry, now));
        }
      }, 60000);
    } else if (countdownEntries.length === 0 && countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }

    setText(cellModel, safeVm.model || 'Unknown');
    setText(cellPlan, safeVm.plan || 'Unknown');
    setText(cellTurns, ready ? String(safeVm.turns ?? 0) : '—');

    // --- Developer Diagnostics ---
    const st = safeVm.stats || { user: 0, assistant: 0, hidden: 0 };
    const numExact = (n) => (n !== null && n !== undefined ? n.toLocaleString() : 'Unknown');
    rawRows.update([
      { label: 'Used tokens', value: numExact(safeVm.usedTokens) },
      { label: 'Remaining tokens', value: numExact(safeVm.remainingTokens) },
      { label: 'Window size', value: numExact(safeVm.contextLimit) },
      { label: 'You', value: numExact(st.user) },
      { label: 'Assistant + tools', value: numExact(st.assistant) },
      { label: 'System & hidden', value: numExact(st.hidden) }
    ]);

    diagRows.update([
      { label: 'Provider', value: safeVm.provider || '—' },
      { label: 'Model', value: modelStr || '—' },
      { label: 'Plan', value: safeVm.plan || 'Unknown' },
      { label: 'Turns', value: ready ? String(safeVm.turns ?? 0) : '—' }
    ]);

    const evSig = JSON.stringify(safeVm.evidence || []);
    if (evidence.dataset.sig !== evSig) {
      evidence.dataset.sig = evSig;
      evidence.textContent = '';
      for (const e of safeVm.evidence || []) {
        const li = h('li', null, evidence);
        h('span', e.ok ? 'y' : 'n', li, e.ok ? '✓' : '!');
        h('span', null, li, e.text);
      }
    }
  }

  function setPanelState(state = 'live', errMsg = '') {
    const mode = state === 'empty' || state === 'loading' || state === 'error' ? state : 'live';
    show(emptyState, mode === 'empty');
    if (mode === 'empty') {
      setText(emptyState, typeof errMsg === 'string' && errMsg.trim() ? errMsg.trim() : 'Start a chat to see usage.');
    }
    show(loadingState, mode === 'loading');
    show(errorState, mode === 'error');
    if (mode === 'error') {
      const firstLine = typeof errMsg === 'string'
        ? errMsg.split(/\r?\n/)[0].replace(/\s+at\s+.*$/, '').trim()
        : '';
      const safe = firstLine ? (firstLine.length > 140 ? `${firstLine.slice(0, 137)}...` : firstLine) : 'Unable to read this conversation.';
      setText(errorTextEl, safe);
    }
    show(cardsWrap, mode === 'live');
  }

  function destroy() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    countdownEntries = [];
  }

  return { el, foot, update, setSettings(s) { currentSettings = s; }, setPanelState, destroy };
}
