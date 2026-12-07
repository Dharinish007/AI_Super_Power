/**
 * AI Context Monitor - Side panel. Shows the active tab of this window: Context | Capsules | Skills |
 * Settings. The engine runs in the tab; this page renders its view state and calls back through the
 * panel channel. Capsules, Skills and Settings are read from chrome.storage.local directly.
 * Built into sidepanel/sidepanel.js by scripts/build.js (one IIFE: no top-level await, hence the wrapper).
 */

import { STYLES } from '../shared/styles.js';
import { h, textButton, iconButton, ICONS, show, setText, download } from '../shared/dom.js';
import { ContextView } from './context-view.js';
import { CapsulePanel } from './capsule-panel.js';
import { SettingsView } from './settings-view.js';
import { connectPanel, panelStatus, isSupportedUrl, PAGE_CALLS } from '../../core/panel-channel.js';
import { readSettings, SETTINGS_KEY } from '../../core/settings.js';
import { CAPSULES_KEY, CAPSULE_HANDOFF_KEY, SKILLS_KEY } from '../../core/capsule.js';
import { MEMORIES_KEY, MEMORY_INBOX_KEY } from '../../core/memory.js';
import { formatChatExport } from '../widget/widget-state.js';
import { buildDiagnosticsReport } from '../../features/diagnostics/diagnostics-export.js';

(async () => {
  const TABS = [ // Adding a feature = one entry here (+ a Settings section)
    { id: 'context', label: 'Context' },
    { id: 'brain', label: '🧠 Brain' }
  ];
  const BRAIN_TABS = [{ id: 'memory', label: 'Memory' }, { id: 'capsules', label: 'Capsules' }, { id: 'skills', label: 'Skills' }];
  const MESSAGES = {
    unsupported: 'Open ChatGPT, Claude or Gemini to see this chat\'s context.',
    reload: 'Reload this page to start.',
    reading: 'Reading the conversation…'
  };

  const storage = chrome.storage.local;
  document.head.appendChild(h('style', null, null, STYLES));
  const root = document.body;
  root.className = 'root panelpage';

  // The current tab's channel; replaced when the active tab changes
  let link = null;
  let tabInfo = { id: null, url: null, loading: false };
  let vm = null;
  let channelError = null;
  let settings = await readSettings(storage);
  let active = 'context';
  let brainTab = 'memory';
  let lastTab = 'context';
  const injectedTabs = new Set();
  let retryTimer = null;

  const toastEl = h('div', 'toast', root);
  toastEl.setAttribute('role', 'status');
  let toastTimer = null;
  const toast = (text, ms = 1500) => {
    setText(toastEl, text);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  };
  // The Page the Capsule panels use: always the current tab's; with no tab link every call rejects ("Page not reachable")
  const page = {
    get provider() { return link?.page.provider || 'AI'; },
    ...Object.fromEntries([...PAGE_CALLS, 'watchCapsule'].map(n => [n, (...args) => (link ? link.page[n](...args) : Promise.reject(new Error('No chat in this tab')))]))
  };

  const header = h('header', 'sp-header', root);
  const headLeft = h('div', 'sp-header-left', header);
  h('span', 'sp-header-title', headLeft, 'AI Supervisor');
  const modelChip = h('span', 'sp-model-chip hide', headLeft, '');
  const planBadge = h('span', 'sp-plan-badge hide', headLeft, '');
  const headActions = h('div', 'sp-header-actions', header);
  const settingsBtn = iconButton(headActions, ICONS.gear, 'Settings');
  settingsBtn.b.setAttribute('aria-pressed', 'false');
  settingsBtn.b.addEventListener('click', () => {
    select(active === 'settings' ? lastTab : 'settings');
  });
  const closeBtn = iconButton(headActions, 'M4 4l8 8M12 4l-8 8', 'Close panel');
  closeBtn.b.addEventListener('click', () => {
    try { window.close(); } catch (_) {}
  });

  const nav = h('div', 'tabs sp-tab-nav', root);
  nav.setAttribute('role', 'tablist');
  const tabBtns = Object.fromEntries(TABS.map(t => {
    const b = textButton(nav, t.label, () => select(t.id), 'tab');
    b.setAttribute('role', 'tab');
    if (t.title) { b.title = t.title; b.setAttribute('aria-label', t.title); }
    return [t.id, b];
  }));
  const subnav = h('div', 'tabs sub', root);
  subnav.setAttribute('role', 'tablist');
  subnav.setAttribute('aria-label', 'Brain');
  const subBtns = Object.fromEntries(BRAIN_TABS.map(t => {
    const b = textButton(subnav, t.label, () => select('brain', t.id), 'tab');
    b.setAttribute('role', 'tab');
    return [t.id, b];
  }));
  const empty = h('div', 'empty', root);
  const ctxView = ContextView(root, { settings, storage, actions: {
    refresh: async () => {
      channelError = null;
      if (link) {
        try {
          return await link.call('refresh');
        } catch (err) {
          channelError = err?.message || 'Unable to reach this tab.';
          render();
          throw err;
        }
      }
      const tab = await activeTab();
      if (tab) follow(tab);
      return null;
    },
    copyDiagnostics: async () => {
      if (!link) return toast('No active tab connected');
      try {
        await navigator.clipboard.writeText(JSON.stringify((await link.call('diagnostics')) || { note: 'no state yet' }, null, 2));
        toast('Diagnostics copied');
      } catch (_) { toast('Copy failed'); }
    },
    // Same as the widget: the chat as shown on the page
    exportChat: async (format) => {
      let msgs;
      try { msgs = await page.transcript(); } catch (_) { return toast('Page not reachable'); }
      if (!msgs.length) return toast('Open a conversation first');
      download(root, 'chat', format, formatChatExport(msgs, format, {
        provider: page.provider,
        model: vm?.model,
        source: vm?.source,
        isPartial: vm?.isLowerBound,
        evidenceType: vm?.usageEvidenceType
      }), format === 'json' ? 'application/json' : 'text/plain');
      toast(`Exported ${msgs.length} messages shown on the page`, 2500);
    },
    saveAsCapsule: () => { select('brain', 'capsules'); caps.capture(); },
    startHandoff: () => { select('brain', 'capsules'); caps.handoff(); },
    scrollToMessage: (target) => (link ? link.call('scrollToMessage', [target]).catch(() => false) : Promise.resolve(false))
  } });
  const memory = CapsulePanel(root, { kind: 'memory', storage, page, toast, reveal: () => select('brain', 'memory') });
  const caps = CapsulePanel(root, { kind: 'capsule', storage, page, toast, reveal: () => select('brain', 'capsules') });
  const skills = CapsulePanel(root, { kind: 'skill', storage, page, toast, reveal: () => select('brain', 'skills') });
  const settingsView = SettingsView(root, {
    storage,
    onExportDiagnostics: async () => {
      let diagnostics = null;
      try {
        if (link) diagnostics = await link.call('diagnostics');
      } catch (_) {}
      const report = buildDiagnosticsReport({
        extensionVersion: chrome?.runtime?.getManifest?.()?.version || '1.1.0',
        provider: link?.page?.provider || vm?.provider || 'Unknown',
        url: tabInfo.url,
        vm,
        diagnostics
      });
      download(root, 'ai-context-monitor-diagnostics', 'json', JSON.stringify(report, null, 2), 'application/json');
      toast('Diagnostics exported (no chat content)');
    }
  });

  render(); // Until the active tab is known

  // Tooltips: the native title, from data-tip (set by the shared components)
  const tipFor = (e) => { const t = e.target.closest?.('[data-tip]'); if (t && t.title !== t.dataset.tip) t.title = t.dataset.tip; };
  root.addEventListener('pointerover', tipFor);
  root.addEventListener('focusin', tipFor);

  function select(id, sub) {
    if (id !== 'settings') lastTab = id;
    active = id;
    if (sub) brainTab = sub;
    render();
  }

  function updateHeader() {
    const ready = Boolean(vm) && vm.ready !== false;
    const hasModelData = Boolean(
      ready &&
      vm.model &&
      vm.model !== 'Detecting…' &&
      (vm.model !== 'Model unknown' || vm.conversationId || (vm.turns || 0) > 0 || (vm.usedTokens || 0) > 0)
    );
    const modelStr = hasModelData ? [vm.model, vm.modelFamily].filter(Boolean).join(' · ') : '';
    setText(modelChip, modelStr);
    show(modelChip, Boolean(modelStr));

    const hasPlan = Boolean(ready && vm.plan && vm.plan !== 'Unknown' && vm.plan !== 'unknown');
    setText(planBadge, hasPlan ? vm.plan : '');
    show(planBadge, hasPlan);
  }

  function render() {
    updateHeader();
    const status = panelStatus({ url: tabInfo.url, connected: Boolean(link) || tabInfo.loading || Boolean(retryTimer), ready: Boolean(vm) && vm.ready !== false });

    if (active === 'context') {
      if (status === 'unsupported') {
        show(empty, true);
        setText(empty, MESSAGES.unsupported);
        show(ctxView.el, false);
        show(ctxView.foot, false);
      } else if (channelError) {
        show(empty, false);
        show(ctxView.el, true);
        ctxView.setPanelState('error', channelError);
        show(ctxView.foot, false);
      } else if (status === 'reload') {
        show(empty, true);
        setText(empty, MESSAGES.reload);
        show(ctxView.el, false);
        show(ctxView.foot, false);
      } else if (status === 'reading') {
        show(empty, false);
        show(ctxView.el, true);
        ctxView.setPanelState('loading');
        show(ctxView.foot, false);
      } else if (vm?.selectorHealth?.status === 'BROKEN') {
        show(empty, false);
        show(ctxView.el, true);
        ctxView.setPanelState('error', 'Unable to read this conversation. Refresh to retry.');
        show(ctxView.foot, false);
      } else if (!vm?.conversationId && !vm?.turns && !vm?.usedTokens) {
        show(empty, false);
        show(ctxView.el, true);
        ctxView.setPanelState('empty', 'Start a chat to see usage.');
        show(ctxView.foot, false);
      } else {
        show(empty, false);
        show(ctxView.el, true);
        ctxView.setPanelState('live');
        show(ctxView.foot, true);
      }
    } else {
      show(empty, false);
      show(ctxView.el, false);
      show(ctxView.foot, false);
    }

    show(subnav, active === 'brain');
    show(memory.view, active === 'brain' && brainTab === 'memory');
    show(caps.view, active === 'brain' && brainTab === 'capsules');
    show(skills.view, active === 'brain' && brainTab === 'skills');
    show(settingsView.el, active === 'settings');
    for (const [id, b] of Object.entries(tabBtns)) b.setAttribute('aria-selected', String(id === active));
    for (const [id, b] of Object.entries(subBtns)) b.setAttribute('aria-selected', String(id === brainTab));
    const isSettings = active === 'settings';
    settingsBtn.b.setAttribute('aria-pressed', String(isSettings));
    settingsBtn.b.classList.toggle('active', isSettings);
    const theme = settings.display.theme;
    const isLight = theme === 'light' || (theme === 'auto' && (typeof vm?.siteDark === 'boolean' ? !vm.siteDark : !matchMedia('(prefers-color-scheme: dark)').matches));
    root.classList.toggle('light', isLight);
  }

  // A Capsule / Memory wait belongs to the tab it started in: end it when that tab's link goes
  function endWaits() {
    const stopped = [caps.stop(), memory.stop()].some(Boolean);
    skills.stop();
    if (stopped) toast('Wait stopped: the tab changed');
  }

  function setState(s) {
    vm = s;
    if (s) {
      channelError = null;
      ctxView.update(s);
    }
    memory.setView(s);
    caps.setView(s);
    skills.setView(s);
    render();
  }

  async function autoInjectAndConnect(tab) {
    if (!tab || !chrome.scripting?.executeScript || injectedTabs.has(tab.id)) return false;
    injectedTabs.add(tab.id);
    try {
      const host = new URL(tab.url).hostname;
      if (host === 'chatgpt.com' || host === 'chat.openai.com' || host.endsWith('.chatgpt.com')) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/network-interceptor.js'], world: 'MAIN' });
      } else if (host === 'claude.ai' || host.endsWith('.claude.ai')) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/claude-limit-watcher.js'], world: 'MAIN' });
      }
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/content-script.js'] });
      return true;
    } catch (_) {
      return false;
    }
  }

  function follow(tab, retryCount = 0) {
    if (!tab) return;
    clearTimeout(retryTimer);
    retryTimer = null;
    channelError = null;
    const same = tab.id === tabInfo.id;
    tabInfo = { id: tab.id, url: tab.url, loading: tab.status === 'loading' };
    // Same tab, still linked: the content script follows its own in-page navigation (a full navigation drops the port)
    if (same && link) return render();
    if (link) endWaits();
    link?.disconnect();
    link = null;
    vm = null;
    // A loading page's content script is not listening yet ("Reading…" until then): connect at 'complete'
    if (!tabInfo.loading && isSupportedUrl(tab.url)) {
      try {
        let receivedState = false;
        const l = connectPanel({ tabs: chrome.tabs, tabId: tab.id, onState: (s) => { receivedState = true; if (link === l) setState(s); },
          onDisconnect: () => {
            void chrome.runtime.lastError;
            if (link !== l) return;
            link = null;
            endWaits();
            // If disconnected before receiving state, auto-inject content script into pre-existing tab or retry
            if (!receivedState && retryCount < 3) {
              setState(null);
              if (retryCount === 0) {
                autoInjectAndConnect(tab).then((ok) => {
                  if (tabInfo.id === tab.id && tabInfo.url === tab.url) {
                    retryTimer = setTimeout(() => follow(tab, retryCount + 1), ok ? 150 : 400);
                  }
                });
              } else {
                retryTimer = setTimeout(() => {
                  if (tabInfo.id === tab.id && tabInfo.url === tab.url) follow(tab, retryCount + 1);
                }, 400 * retryCount);
              }
              return;
            }
            if (!receivedState && retryCount >= 3) {
              channelError = 'Unable to connect to this tab. Retry to reconnect.';
            }
            setState(null);
          } });
        link = l;
      } catch (err) {
        link = null;
        channelError = err?.message || 'Unable to connect to this tab.';
      }
    }
    setState(vm);
  }

  const win = await chrome.windows.getCurrent();
  const activeTab = async () => (await chrome.tabs.query({ active: true, windowId: win.id }))[0];
  chrome.tabs.onActivated.addListener(({ windowId }) => { if (windowId === win.id) activeTab().then(follow); });
  chrome.tabs.onUpdated.addListener((id, info, tab) => {
    if (info.status === 'loading') injectedTabs.delete(id);
    if (tab.active && tab.windowId === win.id && (info.url || info.status)) follow(tab);
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch[SETTINGS_KEY]) {
      readSettings(storage).then(s => {
        settings = s;
        settingsView.update(s);
        ctxView.setSettings(s);
        if (vm) ctxView.update(vm); // compact numbers apply now
        render();
      });
    }
    if (ch[CAPSULES_KEY] || ch[CAPSULE_HANDOFF_KEY]) caps.refresh();
    if (ch[SKILLS_KEY]) skills.refresh();
    if (ch[MEMORIES_KEY] || ch[MEMORY_INBOX_KEY]) memory.refresh();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
  window.addEventListener('unload', () => ctxView.destroy());

  settingsView.update(settings);
  memory.refresh();
  caps.refresh();
  skills.refresh();
  follow(await activeTab());
})().catch((e) => console.error('[Context Monitor] Side panel failed to start:', e));
