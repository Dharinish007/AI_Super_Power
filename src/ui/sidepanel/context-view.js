/**
 * Context Monitor - Simplified Context view
 *
 * Answers two questions:
 * 1. Can I keep going in this chat?
 * 2. When do I hit the limit, and when does it reset?
 *
 * Structure:
 * - Header: "Context 96K / 200K · est." + small model caption + Gear button
 * - Stacked bar with legend: You 4% | Claude & tools 55% | System & memory 41%
 *   Tooltip on "System & memory": system prompt, memory, tool definitions
 * - "Biggest item: <name> · <tokens>" row (shown only when data exists)
 * - Usage section with exactly two rows:
 *   Session 67% · resets 7:20 PM
 *   Weekly 7% · resets in 1d 8h
 * - Dev view (growth sparkline, diagnostics, exact raw numbers; hidden by default, toggled by gear)
 * - Footer: Copy diagnostics & Refresh buttons (confidence score removed)
 */

import { alertLevel } from '../widget/widget-state.js';
import { h, RowList, textButton, iconButton, ICONS, setText, show, fmtK, fmtInt } from '../shared/dom.js';
import { formatTokens, formatReset, formatClockReset, usageState } from '../shared/formatters.js';

const SP_RING_R = 58;
const SP_RING_C = 2 * Math.PI * SP_RING_R;

/**
 * Builds a scrolling `.body` and a `.foot` under `parent`.
 * @param {HTMLElement} parent
 * @param {{ actions: { refresh: () => any, copyDiagnostics: () => any, exportChat: (format: string) => any, saveAsCapsule: () => any },
 *   settings: { display: { compact: boolean } } }} opts
 * @returns {{ el: HTMLElement, foot: HTMLElement, update: (vm: Object) => void, setSettings: (s: Object) => void }}
 */
export function ContextView(parent, { actions }) {
  let devOpen = false;
  let pinned = false;

  const el = h('div', 'body', parent);

  // --- Side Panel Header ("Context", Back arrow in breakdown, Pin, Close) ---
  const spHeader = h('div', 'sp-header', el);
  const spHeadLeft = h('div', 'sp-header-left', spHeader);
  const backBtn = h('button', 'ib hide', spHeadLeft, '←');
  backBtn.type = 'button';
  backBtn.setAttribute('aria-label', 'Back to Context ring');
  const spTitle = h('span', 'sp-header-title', spHeadLeft, 'Context');

  const spHeadActions = h('div', 'sp-header-actions', spHeader);
  const pinBtn = h('button', 'ib', spHeadActions, '📌');
  pinBtn.type = 'button';
  pinBtn.title = 'Pin view';
  pinBtn.setAttribute('aria-label', 'Pin panel');
  pinBtn.setAttribute('aria-pressed', 'false');
  pinBtn.addEventListener('click', () => {
    pinned = !pinned;
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.style.opacity = pinned ? '1' : '0.6';
  });

  const closeBtn = h('button', 'ib', spHeadActions, '✕');
  closeBtn.type = 'button';
  closeBtn.title = 'Close panel';
  closeBtn.setAttribute('aria-label', 'Close panel');
  closeBtn.addEventListener('click', () => {
    try { window.close(); } catch (_) {}
  });

  // --- Default View: Circular Progress Ring ---
  const ringView = h('div', 'sp-ring-view', el);
  const ringBtn = h('button', 'sp-ring-btn', ringView);
  ringBtn.type = 'button';
  ringBtn.setAttribute('aria-label', 'Context usage ring: click for breakdown');

  const NS = 'http://www.w3.org/2000/svg';
  const spSvg = document.createElementNS(NS, 'svg');
  spSvg.setAttribute('class', 'sp-ring-svg');
  spSvg.setAttribute('viewBox', '0 0 144 144');
  spSvg.setAttribute('aria-hidden', 'true');
  const spTrack = document.createElementNS(NS, 'circle');
  spTrack.setAttribute('class', 'sp-ring-track');
  spTrack.setAttribute('cx', '72');
  spTrack.setAttribute('cy', '72');
  spTrack.setAttribute('r', String(SP_RING_R));
  spSvg.appendChild(spTrack);

  const spArc = document.createElementNS(NS, 'circle');
  spArc.setAttribute('class', 'sp-ring-arc ok');
  spArc.setAttribute('cx', '72');
  spArc.setAttribute('cy', '72');
  spArc.setAttribute('r', String(SP_RING_R));
  spArc.setAttribute('stroke-dasharray', String(SP_RING_C));
  spArc.setAttribute('stroke-dashoffset', String(SP_RING_C));
  spSvg.appendChild(spArc);
  ringBtn.appendChild(spSvg);

  const ringCenter = h('span', 'sp-ring-center', ringBtn, '0%');
  const ringPrimary = h('div', 'sp-ring-primary', ringView, 'Not available');
  const ringSecondary = h('div', 'sp-ring-secondary', ringView, '0% used');
  const ringFreshNote = h('div', 'strip-fresh-note hide', ringView, 'Usage will be calculated after your next message.');

  // --- Breakdown View (opened by clicking the ring) ---
  const breakdownWrap = h('div', 'hide', el);
  const hero = h('div', 'hero', breakdownWrap);

  const topRow = h('div', 'drawer-header', hero);
  const titleBox = h('div', 'top', topRow);
  const titleEl = h('span', 'drawer-title', titleBox, 'Context —');
  const modelCaption = h('span', 'model-caption', titleBox);
  const gearBtn = iconButton(topRow, ICONS.gear, 'Developer diagnostics');
  gearBtn.b.classList.add('drawer-gear');
  gearBtn.b.setAttribute('aria-expanded', 'false');

  const bdHero = h('div', 'sp-breakdown-hero', hero);
  const bdPct = h('span', 'sp-breakdown-pct', bdHero, '0%');
  const bdLeft = h('span', 'sp-breakdown-left', bdHero, 'Not available');

  // Save card when chat is full (>= 85%)
  const saveCard = h('div', 'card warn hide', hero);
  const saveText = h('div', 't', saveCard);
  h('div', 'm', saveCard, 'Save it as a Capsule, then insert it in a new chat to keep going.');
  textButton(h('div', 'btns', saveCard), 'Save as Capsule', () => actions.saveAsCapsule());

  // One stacked bar (no circles in this view)
  const stackBar = h('div', 'stack-bar', hero);
  stackBar.setAttribute('role', 'progressbar');
  stackBar.setAttribute('aria-label', 'Context distribution');
  const segUser = h('span', 'seg seg-user', stackBar);
  const segAsst = h('span', 'seg seg-asst', stackBar);
  const segSys = h('span', 'seg seg-sys', stackBar);

  // Three rows: colored dot + label + raw token count + percentage
  const bdList = h('div', 'sp-breakdown-list', hero);

  // Compatibility legend refs
  const legend = h('div', 'drawer-legend hide', hero);
  const legUser = h('span', null, legend);
  h('span', 'sep', legend, '|');
  const legAsst = h('span', null, legend);
  h('span', 'sep', legend, '|');
  const legSys = h('span', null, legend);
  const sysTip = 'System prompt, memory, tool definitions';
  legSys.dataset.tip = sysTip;
  legSys.title = sysTip;

  const warnLine = h('div', 'line warn hide', hero);
  warnLine.setAttribute('role', 'status');

  // --- Main Content: Biggest Item & Usage ---
  const mainSec = h('div', 'drawer-main', breakdownWrap);
  mainSec.style.cssText = 'padding: 0 16px 12px;';

  // "Biggest item: <name> · <tokens>" row (shown only when data exists)
  const bigRow = h('div', 'drawer-row biggest-row hide', mainSec);
  h('span', 'k', bigRow, 'Biggest item:');
  const bigVal = h('span', 'v', bigRow);

  // Usage section with two separate rows (Session & Weekly)
  const usageSec = h('div', 'drawer-usage hide', mainSec);
  const sessionRow = h('div', 'drawer-row usage-row hide', usageSec);
  const weeklyRow = h('div', 'drawer-row usage-row hide', usageSec);

  const updatedFooter = h('div', 'sp-footer-updated', breakdownWrap, 'Updated —');

  const setBreakdownMode = (open) => {
    show(ringView, !open);
    show(breakdownWrap, open);
    show(backBtn, open);
    setText(spTitle, open ? 'Context breakdown' : 'Context');
  };
  ringBtn.addEventListener('click', () => setBreakdownMode(true));
  backBtn.addEventListener('click', () => setBreakdownMode(false));

  // --- Developer View (Hidden by default, opened by gear icon) ---
  const devView = h('div', 'dev-view hide', mainSec);
  h('div', 'sec-title', devView, 'Developer Diagnostics & Growth');

  // Growth sparkline
  const spark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  spark.setAttribute('viewBox', '0 0 200 40');
  spark.setAttribute('preserveAspectRatio', 'none');
  spark.setAttribute('class', 'spark');
  spark.setAttribute('role', 'img');
  const sparkLine = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  spark.appendChild(sparkLine);
  devView.appendChild(spark);
  const growthText = h('div', 'fine', devView);

  // Raw numbers
  h('div', 'sec-title', devView, 'Exact Raw Counts');
  const rawRows = RowList(devView);

  // Export chat buttons
  h('div', 'sec-title', devView, 'Export Chat');
  const exportBtns = h('div', 'btns', devView);
  for (const [label, format] of [['📄 Markdown', 'md'], ['📝 Text', 'txt'], ['🧾 JSON', 'json']]) {
    textButton(exportBtns, label).addEventListener('click', () => actions.exportChat(format));
  }

  // Diagnostics metadata
  h('div', 'sec-title', devView, 'Diagnostics');
  const diagRows = RowList(devView);
  const evidence = h('ul', 'evidence', devView);

  // Toggle Dev View
  gearBtn.b.addEventListener('click', () => {
    devOpen = !devOpen;
    show(devView, devOpen);
    gearBtn.b.setAttribute('aria-expanded', String(devOpen));
  });

  // --- Footer ---
  const foot = h('div', 'foot', parent);
  const footNote = h('span', 'fine', foot, 'Context Monitor');
  footNote.style.flex = '1';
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
    const ready = Boolean(vm) && vm.ready !== false;

    // 1. Header: "Context 96K / 200K · est."
    const used = ready ? formatTokens(vm.usedTokens) : null;
    const limit = ready ? formatTokens(vm.contextLimit) : null;
    const est = ready && vm.limitStatus !== 'VERIFIED' ? ' · est.' : '';
    const titleStr = ready && used
      ? (limit ? `Context ${used} / ${limit}${est}` : `Context ${used}${est}`)
      : 'Context —';
    setText(titleEl, titleStr);

    // Small model caption
    const modelStr = [vm.model, vm.modelFamily].filter(Boolean).join(' · ');
    setText(modelCaption, modelStr ? `(${modelStr})` : '');

    // Warning
    if (vm.warning) {
      setText(warnLine, vm.warning);
      show(warnLine, true);
    } else {
      show(warnLine, false);
    }

    // Save Capsule card at >= 80%
    const full = ready && vm.percentage !== null && alertLevel(vm.percentage) >= 80;
    show(saveCard, full);
    if (full) setText(saveText, `💡 This chat is ${vm.percentage}% full`);

    // 1b. Update Default Ring View & Breakdown View header
    const pctNum = ready && typeof vm.percentage === 'number' && Number.isFinite(vm.percentage)
      ? Math.round(vm.percentage)
      : 0;
    const isFreshChat = !ready || ((vm.usedTokens || 0) === 0 && (vm.turns || 0) === 0);
    const remTokens = ready && typeof vm.remainingTokens === 'number' ? formatTokens(vm.remainingTokens) : null;
    const stBand = usageState(pctNum);
    const arcClass = stBand === 'green' ? 'ok' : stBand === 'amber' ? 'warn' : 'danger';

    setText(ringCenter, `${pctNum}%`);
    spArc.setAttribute('stroke-dashoffset', String(SP_RING_C * (1 - Math.min(100, Math.max(0, pctNum)) / 100)));
    spArc.className.baseVal = `sp-ring-arc ${arcClass}`;

    if (isFreshChat) {
      setText(ringPrimary, remTokens ? `${remTokens} tokens left` : 'Ready');
      setText(ringSecondary, '0% used');
      show(ringFreshNote, true);
    } else {
      const remLabel = remTokens ? `${remTokens} tokens left` : 'Not available';
      const paceStr = typeof vm.exchangesLeft === 'number' && Number.isFinite(vm.exchangesLeft)
        ? ` · About ${vm.exchangesLeft} messages left at this pace`
        : '';
      setText(ringPrimary, remLabel);
      setText(ringSecondary, `${pctNum}% used${paceStr}`);
      show(ringFreshNote, false);
    }

    setText(bdPct, `${pctNum}%`);
    setText(bdLeft, remTokens ? `${remTokens} tokens left` : 'Not available');
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setText(updatedFooter, `Updated ${nowTime}`);

    // 2. Stacked Bar, Breakdown Rows & Legend
    const st = vm.stats || { user: 0, assistant: 0, hidden: 0 };
    const totalLimit = vm.contextLimit || 200000;
    const youPct = totalLimit > 0 ? Math.round(((st.user || 0) / totalLimit) * 100) : 0;
    const asstPct = totalLimit > 0 ? Math.round(((st.assistant || 0) / totalLimit) * 100) : 0;
    const sysPct = totalLimit > 0 ? Math.round(((st.hidden || 0) / totalLimit) * 100) : 0;

    segUser.style.width = `${youPct}%`;
    segAsst.style.width = `${asstPct}%`;
    segSys.style.width = `${sysPct}%`;

    setText(legUser, `You ${youPct}%`);
    setText(legAsst, `${vm.provider || 'Assistant'} & tools ${asstPct}%`);
    setText(legSys, `System & memory ${sysPct}%`);

    bdList.textContent = '';
    const bdRowsData = [
      { label: 'You', tokens: st.user, pct: youPct, seg: 'seg-user' },
      { label: `${vm.provider || 'Assistant'} & tools`, tokens: st.assistant, pct: asstPct, seg: 'seg-asst' },
      { label: 'System & memory', tokens: st.hidden, pct: sysPct, seg: 'seg-sys' }
    ];
    for (const row of bdRowsData) {
      const item = h('div', 'sp-breakdown-item', bdList);
      const nameWrap = h('span', 'sp-breakdown-name', item);
      h('span', `strip-dot ${row.seg}`, nameWrap);
      h('span', null, nameWrap, row.label);
      const tokStr = typeof row.tokens === 'number' ? `${row.tokens.toLocaleString()} tokens` : 'Not available';
      h('span', 'sp-breakdown-val', item, `${tokStr} · ${row.pct}%`);
    }

    // 3. Biggest item row (shown only when data exists)
    const big = vm.biggest?.[0];
    if (ready && big && big.tokens > 0) {
      const role = big.role === 'user' ? 'You' : (vm.provider || 'Assistant');
      const name = `${role} (#${big.turn})`;
      setText(bigVal, `${name} · ${formatTokens(big.tokens)}`);
      show(bigRow, true);
    } else {
      show(bigRow, false);
    }

    // 4. Usage section with two separate rows (Session & Weekly)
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
      const resetStr = formatClockReset(limitObj.resetsAt) || formatReset(limitObj.resetsAt) || (limitObj.resetIn ? `resets in ${limitObj.resetIn}` : null);
      if (pct === null && !resetStr) {
        show(rowEl, false);
        return;
      }
      h('span', 'u-label', rowEl, labelText);
      if (pct !== null) {
        const track = h('div', 'u-bar-track', rowEl);
        const fill = h('div', 'u-bar-fill', track);
        fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
        const b = usageState(pct);
        const cls = b === 'green' ? 'ok' : b === 'amber' ? 'warn' : 'danger';
        fill.classList.add(`solid-${cls}`);
        h('span', `u-pct ${cls}`, rowEl, `${pct}%`);
      } else {
        h('span', 'u-pct neutral', rowEl, 'Not available');
      }
      if (resetStr) {
        h('span', 'u-reset', rowEl, resetStr);
      }
      show(rowEl, true);
      hasUsage = true;
    };

    renderUsageBarRow(sessionRow, 'Session', session);
    renderUsageBarRow(weeklyRow, 'Weekly', weekly);

    show(usageSec, hasUsage);

    // 5. Dev View details (growth, exact raw numbers, diagnostics)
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

  return { el, foot, update, setSettings(_s) {} };
}
