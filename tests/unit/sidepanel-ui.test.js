/**
 * Unit tests for Side Panel Context View pure model helpers.
 */
import {
  SIDEBAR_THRESHOLDS,
  RECENT_PACE_TURNS,
  thresholdBandFor,
  formatPct,
  computeTurnForecast,
  buildBreakdownSegments,
  buildTopConsumers,
  formatCountdown,
  getActionBarState
} from '../../src/ui/sidepanel/context-panel-model.js';
import { ContextView } from '../../src/ui/sidepanel/context-view.js';
import { CapsulePanel } from '../../src/ui/sidepanel/capsule-panel.js';

function createDomEnv() {
  class MockClassList {
    constructor(node) {
      this._node = node;
      this._set = new Set();
    }
    _sync() { this._node._className = [...this._set].join(' '); }
    add(...cls) { for (const c of cls) if (c) this._set.add(c); this._sync(); }
    remove(...cls) { for (const c of cls) this._set.delete(c); this._sync(); }
    toggle(c, force) {
      const has = this._set.has(c);
      const next = typeof force === 'boolean' ? force : !has;
      if (next) this._set.add(c);
      else this._set.delete(c);
      this._sync();
      return next;
    }
    contains(c) { return this._set.has(c); }
  }

  class MockEl {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.children = this.childNodes;
      this.parentElement = null;
      this._attrs = {};
      this.style = {};
      this.dataset = {};
      this._text = '';
      this.value = '';
      this.hidden = false;
      this.disabled = false;
      this.type = '';
      this.tabIndex = 0;
      this._listeners = {};
      this._className = '';
      this.classList = new MockClassList(this);
    }
    get className() { return this._className; }
    set className(val) {
      this._className = String(val || '');
      this.classList._set = new Set(this._className.split(/\s+/).filter(Boolean));
    }
    get textContent() {
      if (this.childNodes.length === 0) return this._text;
      return this._text + this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(val) {
      this.childNodes.length = 0;
      this._text = val === null || val === undefined ? '' : String(val);
    }
    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    }
    setAttribute(k, v) {
      const str = String(v);
      this._attrs[k] = str;
      if (k === 'class') this.className = str;
    }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
    addEventListener(evt, fn) {
      (this._listeners[evt] ||= []).push(fn);
    }
    dispatchEvent(evtObj) {
      const list = this._listeners[evtObj.type] || [];
      for (const fn of list) fn(evtObj);
    }
    click() {
      this.dispatchEvent({ type: 'click', preventDefault() {} });
    }
    querySelectorAll(cls) {
      const target = cls.startsWith('.') ? cls.slice(1) : cls;
      const out = [];
      const walk = (node) => {
        for (const c of node.childNodes) {
          if (c.classList.contains(target)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(cls) { return this.querySelectorAll(cls)[0] || null; }
  }

  return {
    createElement: (tag) => new MockEl(tag),
    createElementNS: (_ns, tag) => new MockEl(tag),
    newRoot: () => new MockEl('div')
  };
}

export async function runSidepanelUiTests() {
  console.log('--- Running Sidepanel UI Model Tests ---');
  let passed = 0;
  let failed = 0;

  const assert = (name, cond) => {
    if (cond) {
      console.log(`  [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${name}`);
      failed++;
    }
  };

  // Constants
  assert('Exports expected SIDEBAR_THRESHOLDS and RECENT_PACE_TURNS',
    SIDEBAR_THRESHOLDS.warn === 60 &&
    SIDEBAR_THRESHOLDS.danger === 80 &&
    RECENT_PACE_TURNS === 5);

  // 1. thresholdBandFor
  assert('thresholdBandFor maps 0 and 59.9 to healthy',
    thresholdBandFor(0).status === 'healthy' &&
    thresholdBandFor(0).label === 'Healthy' &&
    thresholdBandFor(0).colorToken === 'good' &&
    thresholdBandFor(59.9).status === 'healthy');

  assert('thresholdBandFor maps 60 and 79.9 to getting_full',
    thresholdBandFor(60).status === 'getting_full' &&
    thresholdBandFor(60).label === 'Getting full' &&
    thresholdBandFor(60).colorToken === 'warn' &&
    thresholdBandFor(79.9).status === 'getting_full');

  assert('thresholdBandFor maps 80, 95, and 100 to near_limit',
    thresholdBandFor(80).status === 'near_limit' &&
    thresholdBandFor(80).label === 'Near limit' &&
    thresholdBandFor(80).colorToken === 'danger' &&
    thresholdBandFor(95).status === 'near_limit' &&
    thresholdBandFor(100).status === 'near_limit');

  assert('thresholdBandFor maps null, undefined, and non-finite to unknown',
    thresholdBandFor(null).status === 'unknown' &&
    thresholdBandFor(null).label === 'UNKNOWN' &&
    thresholdBandFor(null).colorToken === 'muted' &&
    thresholdBandFor(undefined).status === 'unknown' &&
    thresholdBandFor(NaN).status === 'unknown' &&
    thresholdBandFor(Infinity).status === 'unknown');

  // 2. formatPct
  assert('formatPct formats 0, sub-10 decimals, >= 10 whole numbers, and null',
    formatPct(0) === '0%' &&
    formatPct(-5) === '0%' &&
    formatPct(0.1) === '0.1%' &&
    formatPct(4.3) === '4.3%' &&
    formatPct(9.9) === '9.9%' &&
    formatPct(10) === '10%' &&
    formatPct(79.6) === '80%' &&
    formatPct(100) === '100%' &&
    formatPct(null) === null &&
    formatPct(undefined) === null &&
    formatPct(NaN) === null);

  // 3. computeTurnForecast
  const paceMessages = [
    { role: 'user', tokens: 9000 }, // excluded: older than last 5 completed
    { role: 'user', tokens: 100 },
    { role: 'assistant', tokens: 300 },
    { role: 'user', tokens: 200 },
    { role: 'assistant', tokens: 400 },
    { role: 'user', tokens: 500 },
    { role: 'assistant', tokens: 9999, isStreaming: true } // excluded: streaming
  ];
  // Last 5 completed: 100 + 300 + 200 + 400 + 500 = 1500, avg = 300. 1000 / 300 = floor(3.33) = 3
  const forecastNormal = computeTurnForecast(paceMessages, 1000, true);
  assert('computeTurnForecast uses last 5 completed turns with floor math',
    forecastNormal.turns === 3 &&
    forecastNormal.tag === 'ESTIMATED' &&
    forecastNormal.text === 'About 3 turns left at your recent pace.');

  const forecastOneTurn = computeTurnForecast(
    [{ role: 'user', tokens: 200 }, { role: 'assistant', tokens: 200 }],
    300,
    true
  );
  assert('computeTurnForecast uses singular turn when turns === 1',
    forecastOneTurn.turns === 1 &&
    forecastOneTurn.text === 'About 1 turn left at your recent pace.');

  const forecastTooFew = computeTurnForecast([{ role: 'user', tokens: 100 }], 5000, true);
  assert('computeTurnForecast handles fewer than 2 completed turns',
    forecastTooFew.turns === null &&
    forecastTooFew.tag === 'ESTIMATED' &&
    forecastTooFew.text === 'Not enough turns to estimate.');

  const forecastZeroAvg = computeTurnForecast(
    [{ role: 'user', tokens: 0 }, { role: 'assistant', tokens: 0 }],
    5000,
    true
  );
  assert('computeTurnForecast returns UNKNOWN on zero average',
    forecastZeroAvg.turns === null &&
    forecastZeroAvg.tag === null &&
    forecastZeroAvg.text === 'UNKNOWN');

  assert('computeTurnForecast returns UNKNOWN on missing data',
    computeTurnForecast(paceMessages, 1000, false).text === 'UNKNOWN' &&
    computeTurnForecast(paceMessages, null, true).text === 'UNKNOWN' &&
    computeTurnForecast(null, 1000, true).text === 'UNKNOWN');

  const forecastZeroRem = computeTurnForecast([{ role: 'user', tokens: 100 }], 0, true);
  assert('computeTurnForecast returns 0 turns left when remainingTokens <= 0',
    forecastZeroRem.turns === 0 &&
    forecastZeroRem.tag === 'ESTIMATED' &&
    forecastZeroRem.text === '0 turns left');

  // 4. buildBreakdownSegments
  const bd = buildBreakdownSegments({
    contextLimit: 10000,
    usedTokens: 5000,
    stats: { user: 1200, assistant: 2000, hidden: 1000 },
    hiddenItems: [
      { label: 'System prompt', tokens: 600, note: 'estimate' },
      { label: 'User memory', tokens: 200, note: null },
      { label: 'MCP tools', tokens: 200, note: 'estimate' },
      { label: 'Unused profile', tokens: 999, note: 'not counted' }
    ],
    messages: [
      { role: 'user', tokens: 1200 },
      { role: 'assistant', tokens: 1500 },
      { role: 'tool', tokens: 500 }
    ],
    attachmentFiles: [
      { name: 'spec.pdf', tokens: 300 },
      { name: 'img.png', tokens: null }
    ],
    breakdown: [
      { label: 'You', value: '1,200', tag: 'EXACT' },
      { label: 'ChatGPT + tools', value: '2,000', tag: 'EXACT' },
      { label: 'Attachments', value: '2 · 300 est.', tag: 'ESTIMATED' }
    ]
  });

  // Expected segments:
  // system: 600
  // memory: 200
  // tools: 200 (hidden) + 500 (tool message) = 700
  // user: 1200
  // assistant (Replies and tools): 2000 - 500 = 1500
  // attachments: 300
  // sum = 600 + 200 + 700 + 1200 + 1500 + 300 = 4500; usedTokens = 5000 -> unattributed = 500
  assert('buildBreakdownSegments orders segments and omits unmeasured items without duplicating',
    bd.segments.length === 7 &&
    bd.segments.map(s => s.key).join(',') === 'system,memory,tools,user,assistant,attachments,unattributed' &&
    bd.segments[0].label === 'System Prompt' &&
    bd.segments[0].tokens === 600 &&
    bd.segments[1].tokens === 200 &&
    bd.segments[2].tokens === 700 &&
    bd.segments[3].label === 'Your Messages' &&
    bd.segments[3].tokens === 1200 &&
    bd.segments[4].label === 'Replies & Tools' &&
    bd.segments[4].tokens === 1500 &&
    bd.segments[5].tokens === 300);

  assert('buildBreakdownSegments reconciles forced gap into Not visible to extension',
    bd.hasGap === true &&
    bd.segments[6].label === 'Not visible to extension' &&
    bd.segments[6].tokens === 500 &&
    bd.segments[6].tag === 'ESTIMATED' &&
    bd.totalSum === 5000);

  assert('buildBreakdownSegments totalLabel accurately describes measured context (never message tokens)',
    !bd.totalLabel.toLowerCase().includes('message tokens') &&
    bd.totalLabel.toLowerCase().includes('tools'));

  const bdExactMatch = buildBreakdownSegments({
    contextLimit: 10000,
    usedTokens: 3200,
    stats: { user: 1200, assistant: 2000, hidden: 0 },
    hiddenItems: [],
    attachmentFiles: [{ name: 'pic.png', tokens: null }]
  });
  assert('buildBreakdownSegments omits zero/unmeasured segments and skips unattributed when sum matches',
    bdExactMatch.hasGap === false &&
    bdExactMatch.segments.map(s => s.key).join(',') === 'user,assistant' &&
    !bdExactMatch.totalLabel.toLowerCase().includes('message tokens'));

  // 5. buildTopConsumers
  const top = buildTopConsumers({
    messages: [
      { id: 'm1', role: 'user', tokens: 400, turn: 1 },
      { id: 'm2', role: 'assistant', tokens: 2400, turn: 2 },
      { id: 'm3', role: 'tool', tokens: 1200, turn: 3 },
      { id: 'm4', role: 'user', tokens: 800, turn: 4 },
      { id: 'm5', role: 'assistant', tokens: 0, turn: 5 }
    ],
    breakdown: [{ label: 'You', tag: 'EXACT' }]
  });
  assert('buildTopConsumers returns max 3 ranked big messages labeled Message N with no You/Reply/# and keeps id',
    top.length === 3 &&
    top[0].rank === 1 && top[0].tokens === 2400 && top[0].ratio === 1 && top[0].id === 'm2' &&
    top[0].label === 'Message 2' &&
    top[1].rank === 2 && top[1].tokens === 1200 && top[1].ratio === 0.5 && top[1].label === 'Message 3' &&
    top[2].rank === 3 && top[2].tokens === 800 && top[2].label === 'Message 4' &&
    top.every(item => !item.label.includes('#') && !/you|reply/i.test(item.label)));

  const topFromBiggest = buildTopConsumers({
    messages: [],
    biggest: [{ id: 'b2', role: 'assistant', turn: 2, label: 'Assistant (#2)', tokens: 1500 }]
  });
  assert('buildTopConsumers falls back to vm.biggest using Message N without You/Reply/#',
    topFromBiggest.length === 1 &&
    topFromBiggest[0].label === 'Message 2' &&
    !topFromBiggest[0].label.includes('#') &&
    !/you|reply/i.test(topFromBiggest[0].label));

  assert('buildTopConsumers returns empty array when no per-message data exists',
    buildTopConsumers({}).length === 0 &&
    buildTopConsumers({ messages: [{ role: 'user', tokens: 0 }] }).length === 0);

  // 6. formatCountdown
  const now = 1_700_000_000_000;
  assert('formatCountdown handles 0s and past timestamps',
    formatCountdown(now, now) === 'Resetting now.' &&
    formatCountdown(now - 1000, now) === 'Resetting now.');

  assert('formatCountdown formats under 1m, 59m, and 2h 41m',
    formatCountdown(now + 30 * 1000, now) === 'Resets in under 1m' &&
    formatCountdown(now + 59 * 60 * 1000, now) === 'Resets in 59m' &&
    formatCountdown(now + (2 * 60 + 41) * 60 * 1000, now) === 'Resets in 2h 41m');

  assert('formatCountdown parses epoch seconds and ISO date strings',
    formatCountdown(Math.floor((now + 15 * 60 * 1000) / 1000), now) === 'Resets in 15m' &&
    formatCountdown(new Date(now + 90 * 60 * 1000).toISOString(), now) === 'Resets in 1h 30m');

  assert('formatCountdown returns Reset time UNKNOWN for missing or invalid values',
    formatCountdown(null, now) === 'Reset time UNKNOWN' &&
    formatCountdown(undefined, now) === 'Reset time UNKNOWN' &&
    formatCountdown('not-a-date', now) === 'Reset time UNKNOWN');

  // 7. getActionBarState
  assert('getActionBarState enforces thresholds and limit guard',
    getActionBarState(null, true) === 'hidden' &&
    getActionBarState(85, false) === 'hidden' &&
    getActionBarState(59.9, true) === 'hidden' &&
    getActionBarState(60, true) === 'summarize' &&
    getActionBarState(79.9, true) === 'summarize' &&
    getActionBarState(80, true) === 'handoff');

  // 8. ContextView DOM / snapshot integration checks (no duplicate values, no # labels, UNKNOWN limit, accordion, states)
  const prevDoc = globalThis.document;
  try {
    const dom = createDomEnv();
    globalThis.document = dom;
    const host = dom.newRoot();
    let handoffTriggered = false;
    let summarizeTriggered = false;
    let refreshTriggered = false;
    let jumpedPayload = null;
    const view = ContextView(host, {
      actions: {
        refresh: async () => { refreshTriggered = true; },
        copyDiagnostics: async () => {},
        exportChat: async () => {},
        saveAsCapsule: () => { summarizeTriggered = true; },
        startHandoff: () => { handoffTriggered = true; },
        scrollToMessage: async (target) => { jumpedPayload = target; return true; }
      }
    });

    const baseVm = {
      provider: 'Claude',
      model: 'Claude Haiku 5.5',
      plan: 'Pro',
      usedTokens: 16000,
      contextLimit: 200000,
      remainingTokens: 184000,
      percentage: 8,
      limitStatus: 'VERIFIED',
      limitEvidenceType: 'OBSERVED',
      stats: { user: 4000, assistant: 11000, hidden: 1000 },
      hiddenItems: [{ label: 'System prompt', tokens: 1000, text: 'SECRET_SYSTEM_PROMPT_CONTENT', note: 'estimate' }],
      messages: [
        { id: 'u1', role: 'user', tokens: 1500, turn: 1 },
        { id: 'a2', role: 'assistant', tokens: 6500, turn: 2 },
        { id: 'u3', role: 'user', tokens: 2500, turn: 3 },
        { id: 'a4', role: 'assistant', tokens: 4500, turn: 4 }
      ],
      biggest: [{ id: 'a2', role: 'assistant', turn: 2, label: 'Assistant (#2)', tokens: 6500 }],
      breakdown: [{ label: 'You', value: '4,000', tag: 'ESTIMATED' }],
      limits: [
        { id: '5h', label: 'Session', percent: 12, resetsAt: Date.now() + 90 * 60000 },
        { id: 'weekly', label: 'Weekly', percent: 34, resetsAt: Date.now() + 86400000 }
      ],
      limitsStatus: 'ready',
      turns: 4,
      source: 'Full conversation (API)',
      ready: true
    };

    view.update(baseVm);

    const segLabels = view.el.querySelectorAll('.sp-seg-label').map(n => n.textContent);
    const consumerLabels = view.el.querySelectorAll('.sp-consumer-label').map(n => n.textContent);
    const consumerBtns = view.el.querySelectorAll('.sp-consumer-btn');
    const statusEl = view.el.querySelector('.sp-status-word');
    const collectTexts = (n) => [n._text, ...n.childNodes.flatMap(collectTexts)].filter(Boolean);
    const visibleText = collectTexts(view.el).concat(collectTexts(view.foot)).join(' ');

    assert('DOM contains no # labels, uses Message N without You/Reply in Top Consumers',
      !visibleText.includes('#') &&
      consumerLabels.length === 3 &&
      consumerLabels[0] === 'Message 2' &&
      consumerLabels.every(l => /^Message \d+$/.test(l)));

    consumerBtns[0]?.click();
    assert('DOM Top Consumer click invokes scrollToMessage with stable id',
      jumpedPayload?.id === 'a2' && jumpedPayload?.turn === 2);

    assert('DOM omits Source/Full conversation and never exposes raw System Prompt text',
      !visibleText.includes('Full conversation') &&
      !visibleText.includes('SECRET_SYSTEM_PROMPT_CONTENT') &&
      Boolean(view.el.querySelector('.sp-usage-sec')) &&
      Boolean(view.el.querySelector('.sp-weekly-sec')) &&
      view.el.querySelector('.sp-meta-strip')?.textContent.includes('Model') &&
      view.el.querySelector('.sp-meta-strip')?.textContent.includes('Plan') &&
      view.el.querySelector('.sp-meta-strip')?.textContent.includes('Turns'));

    assert('DOM breakdown labels contain no duplicate categories and no Context Monitor footer text',
      new Set(segLabels).size === segLabels.length &&
      !visibleText.includes('Context Monitor') &&
      view.el.querySelectorAll('.sp-header').length === 0);

    assert('DOM Hero applies Healthy status with aria-live="polite" and Update footer prefix',
      statusEl?.getAttribute('aria-live') === 'polite' &&
      statusEl?.textContent === 'Healthy' &&
      view.foot.querySelector('.sp-updated')?.textContent.startsWith('Updated '));

    // Accordion keyboard Space/Enter check (one expanded at a time)
    const segRows = view.el.querySelectorAll('.sp-seg-row');
    const segDetails = view.el.querySelectorAll('.sp-seg-detail');
    segRows[0].dispatchEvent({ type: 'keydown', key: ' ', preventDefault() {} });
    const openFirst = segDetails.filter(d => !d.hidden).length === 1 && !segDetails[0].hidden;
    segRows[1].dispatchEvent({ type: 'keydown', key: 'Enter', preventDefault() {} });
    const openSecondOnly = segDetails.filter(d => !d.hidden).length === 1 && segDetails[0].hidden && !segDetails[1].hidden;
    assert('DOM breakdown accordion toggles via Space/Enter and allows one expanded segment at a time',
      openFirst && openSecondOnly);

    // Threshold action bar 60% -> Summarize, 80% -> Handoff
    view.update({ ...baseVm, percentage: 65, usedTokens: 130000, remainingTokens: 70000 });
    const actionBtnsMid = view.el.querySelectorAll('.sp-action-btn').filter(b => !b.classList.contains('hide'));
    actionBtnsMid[0]?.click();
    view.update({ ...baseVm, percentage: 85, usedTokens: 170000, remainingTokens: 30000 });
    const actionBtnsHigh = view.el.querySelectorAll('.sp-action-btn').filter(b => !b.classList.contains('hide'));
    actionBtnsHigh[0]?.click();
    assert('DOM action bar switches from Summarize (65%) to Start a handoff (85%)',
      actionBtnsMid.length === 1 && actionBtnsMid[0].textContent === 'Summarize into a Capsule' && summarizeTriggered &&
      actionBtnsHigh.length === 1 && actionBtnsHigh[0].textContent === 'Start a handoff' && handoffTriggered);

    // Estimate cue check on percent pill: ESTIMATED shows "~" and "est.", EXACT does not
    view.update({ ...baseVm, usageEvidenceType: 'ESTIMATED', percentage: 42 });
    const estPill = view.el.querySelector('.sp-pct-pill')?.textContent || '';
    view.update({ ...baseVm, usageEvidenceType: 'EXACT', breakdown: [{ label: 'You', value: '4,000', tag: 'EXACT' }], percentage: 42 });
    const exactPill = view.el.querySelector('.sp-pct-pill')?.textContent || '';
    assert('Side panel percent pill shows "~" and "est." for ESTIMATED and omits both for EXACT',
      estPill.includes('~') && estPill.includes('est.') && !exactPill.includes('~') && !exactPill.includes('est.') && exactPill === '42% used');

    // Unknown model/limit check (must ignore vm.context.limit = 200000)
    view.update({
      ...baseVm,
      model: 'Unknown model',
      contextLimit: null,
      remainingTokens: null,
      percentage: null,
      context: { used: 16000, limit: 200000 }
    });
    assert('DOM shows Limit UNKNOWN and disables forecast + color when contextLimit is null',
      view.el.querySelector('.sp-ring-primary')?.textContent === 'Limit UNKNOWN' &&
      view.el.querySelector('.sp-pct-pill')?.textContent === 'UNKNOWN' &&
      view.el.querySelector('.sp-ring-arc')?.classList.contains('muted') &&
      view.el.querySelector('.sp-forecast')?.classList.contains('hide'));

    // Empty, loading, and error states (strips stack trace, Retry calls refresh)
    view.setPanelState('empty');
    const emptyOk = !view.el.querySelector('.sp-empty')?.classList.contains('hide') &&
      view.el.querySelector('.sp-empty')?.textContent === 'Start a chat to see usage.';
    view.setPanelState('error', 'Network error at foo (file.js:10:2)\n  at bar (baz.js:1:1)');
    const errNode = view.el.querySelector('.sp-error-text');
    const errOk = errNode?.textContent === 'Network error';
    view.el.querySelector('.sp-error-retry')?.click();
    await Promise.resolve();
    view.destroy();
    assert('DOM panel states render empty/error cleanly without stack traces and retry invokes refresh',
      emptyOk && errOk && refreshTriggered);

    // 9. CapsulePanel shows warning before Insert when vm.selectorHealth reports composer missing, keeping Copy visible
    const capHost = dom.newRoot();
    const capStoreData = {
      capsules: [{ id: 'c1', title: 'Auth Plan', body: '## Goal\nJWT', source: 'Claude', tags: [], project: null, pinned: false, createdAt: 1, updatedAt: 1 }]
    };
    const capStorage = {
      async get(k) { return k in capStoreData ? { [k]: structuredClone(capStoreData[k]) } : {}; },
      async set(o) { Object.assign(capStoreData, structuredClone(o)); }
    };
    const capPanel = CapsulePanel(capHost, {
      kind: 'capsule',
      storage: capStorage,
      page: {
        provider: 'Claude',
        countTokens: async () => [10],
        takeSelection: async () => '',
        hasConversation: async () => true,
        fill: async () => false
      },
      toast: () => {},
      reveal: () => {}
    });
    await capPanel.refresh();
    capPanel.setView({ selectorHealth: { status: 'BROKEN', missingRequired: ['composer'] } });
    const warnCard = capPanel.view.querySelector('.composer-warn');
    const buttons = capPanel.view.querySelectorAll('.btn');
    const copyBtn = buttons.find(b => b.textContent === 'Copy');
    const warnVisible = Boolean(warnCard && !warnCard.classList.contains('hide') && warnCard.textContent.includes('Chat input box not detected'));
    const copyVisible = Boolean(copyBtn && !copyBtn.classList.contains('hide'));

    capPanel.setView({ selectorHealth: { status: 'OK', missingRequired: [] } });
    const warnCleared = Boolean(warnCard && warnCard.classList.contains('hide'));
    assert('CapsulePanel shows pre-Insert warning when composer missing and keeps Copy visible',
      warnVisible && copyVisible && warnCleared);
  } finally {
    globalThis.document = prevDoc;
  }

  return { passed, failed };
}
