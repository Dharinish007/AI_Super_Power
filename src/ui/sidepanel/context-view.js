/**
 * Context Monitor - Side Panel Context View
 *
 * 3-card dashboard layout:
 * 1. Context Window + growth sparkline + remaining / used tokens & pace
 * 2. Breakdown bar graphs (System & memory, You, Provider & tools) + Biggest item + Hidden context
 * 3. Usage & Info (Session/Weekly quotas, Model/Plan/Source/Turns grid, Save Capsule, Dev diagnostics)
 */

import { h, RowList, textButton, iconButton, ICONS, setText, show, fmtK, fmtInt } from '../shared/dom.js';
import { formatTokens, formatReset, formatClockReset, usageState } from '../shared/formatters.js';
import { shouldShowHandoffSuggestion, dismissHandoffSuggestion, reconcileHandoffDismissal } from '../../features/handoff/handoff-suggestion.js';

/**
 * Builds a scrolling `.body` and a `.foot` under `parent`.
 * @param {HTMLElement} parent
 * @param {{ actions: { refresh: () => any, copyDiagnostics: () => any, exportChat: (format: string) => any, saveAsCapsule: () => any },
 *   settings?: Object, storage?: Object }} opts
 * @returns {{ el: HTMLElement, foot: HTMLElement, update: (vm: Object) => void, setSettings: (s: Object) => void }}
 */
export function ContextView(parent, { settings = null, storage = null, actions }) {
  let devOpen = false;
  let currentSettings = settings;
  let currentChatId = null;
  let handoffSeq = 0;

  const el = h('div', 'body', parent);

  // --- Side Panel Header ("Context", Close) ---
  const spHeader = h('div', 'sp-header', el);
  const spHeadLeft = h('div', 'sp-header-left', spHeader);
  h('span', 'sp-header-title', spHeadLeft, 'Context');
  const modelCaption = h('span', 'model-caption', spHeadLeft);

  const spHeadActions = h('div', 'sp-header-actions', spHeader);
  const closeBtn = h('button', 'ib', spHeadActions, '✕');
  closeBtn.type = 'button';
  closeBtn.title = 'Close panel';
  closeBtn.setAttribute('aria-label', 'Close panel');
  closeBtn.addEventListener('click', () => {
    try { window.close(); } catch (_) {}
  });

  const cardsWrap = h('div', 'sp-cards', el);

  // Smart handoff card at >= 80% on EXACT/OBSERVED limits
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

  // --- Card 1: Context Window + Growth Chart ---
  const cardCtx = h('div', 'sp-card', cardsWrap);
  const ctxHead = h('div', 'sp-card-head', cardCtx);
  h('span', 'sp-card-label', ctxHead, 'Context Window');
  const pctPill = h('span', 'sp-pct-pill', ctxHead, '0% used');
  const heroRow = h('div', 'sp-hero-row', cardCtx);
  const heroLeft = h('div', 'sp-hero-left', heroRow, 'Not available');

  const chartBox = h('div', 'sp-chart-box', cardCtx);
  const spark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spark.setAttribute('viewBox', '0 0 200 40');
  spark.setAttribute('preserveAspectRatio', 'none');
  spark.setAttribute('class', 'spark');
  spark.setAttribute('role', 'img');
  const sparkLine = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  spark.appendChild(sparkLine);
  chartBox.appendChild(spark);
  const growthText = h('div', 'fine', chartBox, 'Appears after a few messages.');

  const ctxFoot = h('div', 'sp-card-foot', cardCtx);
  const tokensFoot = h('span', null, ctxFoot, '0 tokens');
  const msgsFoot = h('span', 'ok', ctxFoot, '');
  const ringFreshNote = h('div', 'fine hide', cardCtx, 'Usage will be calculated after your next message.');
  const warnLine = h('div', 'line warn hide', cardCtx);
  warnLine.setAttribute('role', 'status');

  // --- Card 2: Breakdown (Bar graphs + Biggest item + Hidden context) ---
  const cardBd = h('div', 'sp-card', cardsWrap);
  const bdHead = h('div', 'sp-card-head', cardBd);
  h('span', 'sp-card-label', bdHead, 'Breakdown');
  const shareSub = h('span', 'sp-card-sub', bdHead, 'Share of window');
  const bdList = h('div', 'sp-bar-list', cardBd);

  const bigRow = h('div', 'drawer-row biggest-row hide', cardBd);
  h('span', 'k', bigRow, 'Biggest item');
  const bigVal = h('span', 'v', bigRow);

  const hiddenRow = h('div', 'drawer-row hide', cardBd);
  h('span', 'k', hiddenRow, 'Hidden context');
  const hiddenVal = h('span', 'v', hiddenRow);

  // --- Card 3: Usage & Info + Diagnostics ---
  const cardInfo = h('div', 'sp-card', cardsWrap);
  const infoHead = h('div', 'sp-card-head', cardInfo);
  h('span', 'sp-card-label', infoHead, 'Usage & Info');
  const gearBtn = iconButton(infoHead, ICONS.gear, 'Developer diagnostics');
  gearBtn.b.classList.add('drawer-gear');
  gearBtn.b.setAttribute('aria-expanded', 'false');

  const usageSec = h('div', 'drawer-usage hide', cardInfo);
  usageSec.style.cssText = 'border-top:0;padding-top:0;margin-top:0;';
  const sessionRow = h('div', 'drawer-row usage-row hide', usageSec);
  const weeklyRow = h('div', 'drawer-row usage-row hide', usageSec);

  const infoGrid = h('div', 'sp-info-grid', cardInfo);
  const mkCell = (label) => {
    const c = h('div', 'sp-info-cell', infoGrid);
    h('span', 'k', c, label);
    return h('span', 'v', c, '—');
  };
  const cellModel = mkCell('Model');
  const cellPlan = mkCell('Plan');
  const cellSource = mkCell('Source');
  const cellTurns = mkCell('Turns');

  textButton(cardInfo, 'Save Capsule', () => actions.saveAsCapsule(), 'btn primary');

  // --- Developer View (Hidden by default, opened by gear icon) ---
  const devView = h('div', 'dev-view hide', cardInfo);
  h('div', 'sec-title', devView, 'Exact Raw Counts');
  const rawRows = RowList(devView);

  h('div', 'sec-title', devView, 'Export Chat');
  const exportBtns = h('div', 'btns', devView);
  for (const [label, format] of [['📄 Markdown', 'md'], ['📝 Text', 'txt'], ['🧾 JSON', 'json']]) {
    textButton(exportBtns, label).addEventListener('click', () => actions.exportChat(format));
  }

  h('div', 'sec-title', devView, 'Diagnostics');
  const diagRows = RowList(devView);
  const evidence = h('ul', 'evidence', devView);

  gearBtn.b.addEventListener('click', () => {
    devOpen = !devOpen;
    show(devView, devOpen);
    gearBtn.b.setAttribute('aria-expanded', String(devOpen));
  });

  // --- Footer ---
  const foot = h('div', 'foot', parent);
  const footNote = h('span', 'fine', foot, 'Context Monitor');
  footNote.style.flex = '1';
  const updatedFooter = h('span', 'fine', foot, '');
  updatedFooter.style.marginRight = '4px';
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

  /** Tokens by turn sparkline */
  function renderSpark(vm, ready) {
    const g = ready ? vm.growth : null;
    if (!g || g.points.length < 2) {
      sparkLine.setAttribute('points', '');
      setText(growthText, 'Appears after a few messages.');
      return;
    }
    const topV = Math.max(vm.contextLimit || 0, g.total) || 1;
    const pts = g.points.map((v, i) => `${((i / (g.points.length - 1)) * 200).toFixed(1)},${(38 - (v / topV) * 36).toFixed(1)}`).join(' ');
    if (sparkLine.getAttribute('points') !== pts) sparkLine.setAttribute('points', pts);
    spark.setAttribute('aria-label', `Message tokens by turn: ${fmtInt(g.total)} over ${g.turns} turns`);
    setText(growthText, `${g.turns} turns · ${fmtInt(g.total)} message tokens${vm.contextLimit ? ` of ${fmtK(vm.contextLimit)}` : ''}`);
  }

  /** Update view with latest view state */
  function update(vm) {
    if (vm?.selectorHealth?.status === 'BROKEN') {
      setText(heroLeft, 'Reading failed');
      setText(pctPill, 'UNKNOWN');
      pctPill.className = 'sp-pct-pill warn';
      setText(tokensFoot, 'Refresh the page to retry.');
      setText(msgsFoot, '');
      show(ringFreshNote, false);
      setText(warnLine, 'Reading failed. Refresh the page to retry.');
      show(warnLine, true);
      show(saveCard, false);
      return;
    }

    const ready = Boolean(vm) && vm.ready !== false;
    const used = ready ? formatTokens(vm.usedTokens) : null;
    const limit = ready ? formatTokens(vm.contextLimit) : null;
    const modelStr = [vm.model, vm.modelFamily].filter(Boolean).join(' · ');
    setText(modelCaption, modelStr ? `(${modelStr})` : '');

    if (vm.warning) {
      setText(warnLine, vm.warning);
      show(warnLine, true);
    } else {
      show(warnLine, false);
    }

    // Smart handoff suggestion at >= 80% on EXACT/OBSERVED limits
    currentChatId = vm.conversationId || null;
    const seq = ++handoffSeq;
    const handoffEnabled = currentSettings?.features?.handoffSuggestion !== false;
    const syncHandoffCard = (dismissed) => {
      if (seq !== handoffSeq) return;
      const showCard = ready && shouldShowHandoffSuggestion({
        percentage: vm.percentage,
        limitEvidenceType: vm.limitEvidenceType,
        enabled: handoffEnabled,
        dismissed
      });
      show(saveCard, showCard);
      if (showCard) setText(saveText, `This chat is ${Math.round(vm.percentage)}% full`);
    };
    if (ready && currentChatId && storage) {
      reconcileHandoffDismissal(storage, currentChatId, vm.percentage)
        .then((dismissed) => syncHandoffCard(dismissed))
        .catch(() => syncHandoffCard(false));
    } else {
      syncHandoffCard(false);
    }

    const hasPct = ready && typeof vm.percentage === 'number' && Number.isFinite(vm.percentage);
    const pctNum = hasPct ? Math.round(vm.percentage) : null;
    const isFreshChat = !ready || ((vm.usedTokens || 0) === 0 && (vm.turns || 0) === 0);
    const remTokens = ready && typeof vm.remainingTokens === 'number' ? formatTokens(vm.remainingTokens) : null;
    const stBand = pctNum !== null ? usageState(pctNum) : 'green';
    const pillTone = stBand === 'green' ? '' : stBand === 'amber' ? ' warn' : ' danger';

    setText(pctPill, pctNum !== null ? `${pctNum}% used` : 'UNKNOWN');
    pctPill.className = `sp-pct-pill${pillTone}`;

    if (isFreshChat) {
      setText(heroLeft, remTokens ? `${remTokens} left` : 'Ready');
      setText(tokensFoot, limit ? `0 / ${limit} tokens` : '0 tokens');
      setText(msgsFoot, '');
      show(ringFreshNote, true);
    } else {
      setText(heroLeft, remTokens ? `${remTokens} left` : (used ? `${used} used` : 'Not available'));
      setText(tokensFoot, used ? (limit ? `${used} / ${limit} tokens` : `${used} tokens · est.`) : 'Not available');
      const paceStr = typeof vm.exchangesLeft === 'number' && Number.isFinite(vm.exchangesLeft)
        ? `~${vm.exchangesLeft} msgs left`
        : '';
      setText(msgsFoot, paceStr);
      show(ringFreshNote, false);
    }

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setText(updatedFooter, nowTime);

    // Card 2: Breakdown bars
    const st = vm.stats || { user: 0, assistant: 0, hidden: 0 };
    const totalLimit = (typeof vm.contextLimit === 'number' && Number.isFinite(vm.contextLimit) && vm.contextLimit > 0) ? vm.contextLimit : null;
    setText(shareSub, totalLimit ? `Share of ${formatTokens(totalLimit)}` : 'Token share');

    const youPct = totalLimit ? Math.round(((st.user || 0) / totalLimit) * 100) : null;
    const asstPct = totalLimit ? Math.round(((st.assistant || 0) / totalLimit) * 100) : null;
    const sysPct = totalLimit ? Math.round(((st.hidden || 0) / totalLimit) * 100) : null;

    bdList.textContent = '';
    const bdRowsData = [
      { label: 'System & memory', tokens: st.hidden, pct: sysPct, seg: 'seg-sys' },
      { label: 'You', tokens: st.user, pct: youPct, seg: 'seg-user' },
      { label: `${vm.provider || 'Assistant'} & tools`, tokens: st.assistant, pct: asstPct, seg: 'seg-asst' }
    ];
    for (const row of bdRowsData) {
      const item = h('div', 'sp-bar-item', bdList);
      const head = h('div', 'sp-bar-head', item);
      h('span', 'sp-bar-name', head, row.label);
      const tokStr = typeof row.tokens === 'number' ? formatTokens(row.tokens) : 'N/A';
      h('span', 'sp-bar-val', head, row.pct !== null ? `${row.pct}% · ${tokStr}` : tokStr);
      const track = h('div', 'sp-bar-track', item);
      const fill = h('div', `sp-bar-fill ${row.seg}`, track);
      fill.style.width = `${Math.min(100, Math.max(0, row.pct ?? 0))}%`;
    }

    // Biggest item row
    const big = vm.biggest?.[0];
    if (ready && big && big.tokens > 0) {
      const role = big.role === 'user' ? 'You' : (vm.provider || 'Assistant');
      setText(bigVal, `${role} (#${big.turn}) · ${formatTokens(big.tokens)}`);
      show(bigRow, true);
    } else {
      show(bigRow, false);
    }

    // Hidden context items summary
    const hiddenItems = Array.isArray(vm.hiddenItems) ? vm.hiddenItems : [];
    if (ready && hiddenItems.length > 0) {
      const counted = hiddenItems.filter(i => i.note !== 'not counted');
      const totalH = counted.reduce((s, i) => s + (i.tokens || 0), 0);
      setText(hiddenVal, `${hiddenItems.length} item(s) · ${formatTokens(totalH) || '0'}`);
      show(hiddenRow, true);
    } else {
      show(hiddenRow, false);
    }

    // Card 3: Usage & Info
    const limits = vm.limits || [];
    const session = limits.find(l => l.id === '5h' || l.key === '5h' || l.key === 'session' || l.label === '5h' || l.label?.toLowerCase().includes('session'));
    const weekly = limits.find(l => l.id === 'weekly' || l.key === 'weekly' || l.label?.toLowerCase().includes('weekly'));
    let hasUsage = false;

    const renderUsageBarRow = (rowEl, labelText, limitObj) => {
      rowEl.textContent = '';
      if (!limitObj) {
        show(rowEl, false);
        return;
      }
      const pct = typeof limitObj.percent === 'number' && Number.isFinite(limitObj.percent)
        ? Math.round(limitObj.percent)
        : null;

      h('span', 'k', rowEl, labelText);
      const right = h('span', 'v', rowEl);
      if (pct !== null) {
        const isEst = Boolean(limitObj.estimated);
        const resetStr = limitObj.resetsAt
          ? (labelText === 'Session' ? formatClockReset(limitObj.resetsAt) : formatReset(limitObj.resetsAt, Date.now(), { relative: true }))
          : null;
        const parts = [`${pct}%`, resetStr, isEst ? 'est.' : null].filter(Boolean);
        setText(right, parts.join(' · '));
      } else {
        setText(right, limitObj.note || 'Not available');
      }
      show(rowEl, true);
      hasUsage = true;
    };

    renderUsageBarRow(sessionRow, 'Session', session);
    renderUsageBarRow(weeklyRow, 'Weekly', weekly);
    show(usageSec, hasUsage);

    setText(cellModel, vm.model || 'Unknown');
    setText(cellPlan, vm.plan || 'Unknown');
    setText(cellSource, vm.source || '—');
    setText(cellTurns, ready ? String(vm.turns ?? 0) : '—');

    // Sparkline & Dev diagnostics
    renderSpark(vm, ready);

    const numExact = (n) => (n !== null && n !== undefined ? n.toLocaleString() : 'Unknown');
    rawRows.update([
      { label: 'Used tokens', value: numExact(vm.usedTokens) },
      { label: 'Remaining tokens', value: numExact(vm.remainingTokens) },
      { label: 'Window size', value: numExact(vm.contextLimit) },
      { label: 'You', value: numExact(st.user) },
      { label: 'Assistant + tools', value: numExact(st.assistant) },
      { label: 'System & hidden', value: numExact(st.hidden) }
    ]);

    diagRows.update([
      { label: 'Provider', value: vm.provider || '—' },
      { label: 'Model', value: modelStr || '—' },
      { label: 'Plan', value: vm.plan || 'Unknown' },
      { label: 'Source', value: vm.source || '—' },
      { label: 'Turns', value: ready ? String(vm.turns) : '—' }
    ]);

    const evSig = JSON.stringify(vm.evidence || []);
    if (evidence.dataset.sig !== evSig) {
      evidence.dataset.sig = evSig;
      evidence.textContent = '';
      for (const e of vm.evidence || []) {
        const li = h('li', null, evidence);
        h('span', e.ok ? 'y' : 'n', li, e.ok ? '✓' : '!');
        h('span', null, li, e.text);
      }
    }
  }

  return { el, foot, update, setSettings(s) { currentSettings = s; } };
}
