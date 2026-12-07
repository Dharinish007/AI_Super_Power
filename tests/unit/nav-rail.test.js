/**
 * Unit tests for Claude Message Navigation Rail
 * Covers: window calculation, index/ID stability, fallback, preview trimming, and UI rendering.
 */

import { formatRailPreview, detectClaudeUserMessages } from '../../src/features/nav-rail/claude-user-detector.js';
import { computeRailWindow, reconcileRailMessages } from '../../src/features/nav-rail/nav-rail-state.js';
import { ClaudeNavRail } from '../../src/features/nav-rail/nav-rail.js';

function createMockElement(tagName = 'div', attrs = {}, children = []) {
  const classes = new Set();
  const listeners = new Map();
  const el = {
    tagName: tagName.toUpperCase(),
    id: attrs.id || '',
    textContent: attrs.textContent || '',
    innerText: attrs.innerText || attrs.textContent || '',
    hidden: false,
    isConnected: true,
    parentElement: null,
    children: [],
    dataset: {},
    style: {},
    _attrs: { ...attrs },
    classList: {
      add: (...cls) => cls.forEach((c) => classes.add(c)),
      remove: (...cls) => cls.forEach((c) => classes.delete(c)),
      toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
      contains: (c) => classes.has(c)
    },
    setAttribute: (k, v) => { el._attrs[k] = String(v); if (k === 'id') el.id = String(v); },
    getAttribute: (k) => (k in el._attrs ? el._attrs[k] : null),
    appendChild: (child) => {
      child.parentElement = el;
      el.children.push(child);
      return child;
    },
    remove: () => { el.isConnected = false; },
    attachShadow: () => {
      const shadow = createMockElement('shadow-root');
      shadow.mode = 'open';
      el.shadowRoot = shadow;
      return shadow;
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: (evt) => {
      (listeners.get(evt.type) || []).forEach((fn) => fn(evt));
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const out = [];
      const selectors = sel.split(',').map((s) => s.trim());
      const matchesOne = (node, s) => {
        if (/^[a-z][a-z0-9-]*$/i.test(s)) {
          return node.tagName.toLowerCase() === s.toLowerCase();
        }
        const attrMatch = s.match(/^\[([^=\]]+)="([^"]+)"\]$/);
        if (attrMatch) return node.getAttribute(attrMatch[1]) === attrMatch[2];
        const railMatch = s.match(/^\[data-rail-index="([^"]+)"\]$/);
        if (railMatch) return node.dataset?.railIndex === railMatch[1];
        return false;
      };
      const walk = (node) => {
        for (const child of node.children) {
          if (selectors.some((s) => matchesOne(child, s))) out.push(child);
          walk(child);
        }
      };
      walk(el);
      return out;
    },
    closest: () => null,
    cloneNode: () => el,
    getBoundingClientRect: () => ({ top: 100, bottom: 140, height: 40 })
  };
  for (const child of children) el.appendChild(child);
  return el;
}

function createMockDocument() {
  const head = createMockElement('head');
  const body = createMockElement('body');
  const docEl = createMockElement('html', {}, [head, body]);
  return {
    head,
    body,
    documentElement: docEl,
    createElement: (tag) => createMockElement(tag),
    getElementById: (id) => {
      const find = (node) => {
        if (node.id === id) return node;
        for (const c of node.children) {
          const hit = find(c);
          if (hit) return hit;
        }
        return null;
      };
      return find(docEl);
    },
    querySelectorAll: (sel) => docEl.querySelectorAll(sel),
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}

export async function runNavRailTests() {
  console.log('--- Running Message Navigation Rail Tests ---');
  let passed = 0;
  let failed = 0;

  function assert(name, condition) {
    if (condition) {
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${name}`);
      failed++;
    }
  }

  // 1. Window calculation tests
  const wLess = computeRailWindow(3, 1, 5);
  assert('Window with <5 messages shows all 3 without overflow', wLess.start === 0 && wLess.end === 3 && !wLess.hasAbove && !wLess.hasBelow);

  const wStart = computeRailWindow(12, 0, 5);
  assert('Window at start of 12-message list shows [0, 5) and hasBelow only', wStart.start === 0 && wStart.end === 5 && !wStart.hasAbove && wStart.hasBelow);

  const wMid = computeRailWindow(12, 6, 5);
  assert('Window in middle (active=6) centers [4, 9) with both overflow dots', wMid.start === 4 && wMid.end === 9 && wMid.hasAbove && wMid.hasBelow);

  const wEnd = computeRailWindow(12, 11, 5);
  assert('Window at end of 12-message list shows [7, 12) and hasAbove only', wEnd.start === 7 && wEnd.end === 12 && wEnd.hasAbove && !wEnd.hasBelow);

  // 2. Preview trimming tests
  const pEmpty = formatRailPreview('   \n\t  ');
  assert('Empty message without code falls back to attachment label', pEmpty.label === 'Attachment' && pEmpty.preview40 === 'Attachment');

  const codeEl = createMockElement('div', {}, [createMockElement('pre', { textContent: 'const x = 1;' })]);
  const pCode = formatRailPreview('', codeEl);
  assert('Empty text with <pre> element formats as Code snippet.', pCode.label === 'Code snippet.');

  const imgEl = createMockElement('div', {}, [createMockElement('img')]);
  const pImg = formatRailPreview('   ', imgEl);
  assert('Empty text with <img> element formats as attachment', pImg.label === 'Attachment');

  const longText = '   Explain   React   hooks   and   custom   effect   cleanup   patterns   in   detail   ';
  const pLong = formatRailPreview(longText);
  assert('Long preview trims whitespace and caps at 40 chars + ellipsis', pLong.preview40.length <= 41 && pLong.preview40.endsWith('…') && !pLong.preview40.includes('  '));

  // 3. Index and ID stability tests (new message, edit, regenerate)
  const seqRef = { nextSeq: 1 };
  const el1 = createMockElement('div', { 'data-testid': 'user-message', textContent: 'First prompt' });
  const el2 = createMockElement('div', { 'data-testid': 'user-message', textContent: 'Second prompt' });

  const step1 = reconcileRailMessages([], [
    { keyHint: null, text: 'First prompt', label: 'First prompt', preview40: 'First prompt', timestamp: null, element: el1 },
    { keyHint: null, text: 'Second prompt', label: 'Second prompt', preview40: 'Second prompt', timestamp: null, element: el2 }
  ], null, seqRef);
  assert('Initial reconciliation assigns sequential IDs and 1-based indexes', step1.messages.length === 2 && step1.messages[0].index === 1 && step1.messages[1].index === 2);

  // Edit second message in place
  const stepEdit = reconcileRailMessages(step1.messages, [
    { keyHint: null, text: 'First prompt', label: 'First prompt', preview40: 'First prompt', timestamp: null, element: el1 },
    { keyHint: null, text: 'Second prompt edited', label: 'Second prompt edited', preview40: 'Second prompt edited', timestamp: null, element: el2 }
  ], step1.messages[1].id, seqRef);
  assert('Editing a message preserves its stable ID and active selection', stepEdit.messages[1].id === step1.messages[1].id && stepEdit.activeId === step1.messages[1].id);

  // New third message appended
  const el3 = createMockElement('div', { 'data-testid': 'user-message', textContent: 'Third prompt' });
  const stepNew = reconcileRailMessages(stepEdit.messages, [
    { keyHint: null, text: 'First prompt', label: 'First prompt', preview40: 'First prompt', timestamp: null, element: el1 },
    { keyHint: null, text: 'Second prompt edited', label: 'Second prompt edited', preview40: 'Second prompt edited', timestamp: null, element: el2 },
    { keyHint: null, text: 'Third prompt', label: 'Third prompt', preview40: 'Third prompt', timestamp: null, element: el3 }
  ], stepEdit.activeId, seqRef);
  assert('Appending new message preserves earlier IDs and assigns new ID', stepNew.messages[0].id === step1.messages[0].id && stepNew.messages[2].id !== stepNew.messages[1].id);

  // Regenerate from turn 2 (turn 2 replaced, turn 3 removed)
  const el2Regen = createMockElement('div', { 'data-testid': 'user-message', textContent: 'Second prompt regenerated' });
  const stepRegen = reconcileRailMessages(stepNew.messages, [
    { keyHint: null, text: 'First prompt', label: 'First prompt', preview40: 'First prompt', timestamp: null, element: el1 },
    { keyHint: null, text: 'Second prompt regenerated', label: 'Second prompt regenerated', preview40: 'Second prompt regenerated', timestamp: null, element: el2Regen }
  ], stepNew.messages[1].id, seqRef);
  assert('Regeneration keeps turn 1 & turn 2 IDs stable without jumping active state', stepRegen.messages[0].id === step1.messages[0].id && stepRegen.messages[1].id === step1.messages[1].id && stepRegen.activeId === step1.messages[1].id);

  // 4. Detector & fallback tests
  const emptyDoc = createMockDocument();
  const emptyDet = detectClaudeUserMessages(emptyDoc);
  assert('Detector returns ok with empty list when no messages exist', emptyDet.ok === true && emptyDet.messages.length === 0);

  const brokenDet = detectClaudeUserMessages(null);
  assert('Detector safely returns ok: false on invalid document', brokenDet.ok === false && brokenDet.messages.length === 0);

  const rail = new ClaudeNavRail({
    document: emptyDoc,
    window: { innerWidth: 1280, addEventListener: () => {}, removeEventListener: () => {} }
  });
  rail.mount();
  assert('Rail renders fallback message when no user messages are detected', rail.fallbackEl.hidden === false && rail.fallbackEl.textContent === "Couldn't read this chat" && rail.statusEl.hidden === true);

  // Populate 6 messages and verify 5-line window & status label
  for (let i = 1; i <= 6; i++) {
    const msgEl = createMockElement('div', { 'data-testid': 'user-message', textContent: `Prompt ${i}` });
    emptyDoc.body.appendChild(msgEl);
  }
  rail.refresh();
  assert('Rail renders 5 bar-only items without numbers/labels/dots and "1 of 6" status',
    rail.listEl.children.length === 5 &&
    rail.statusEl.textContent === '1 of 6' &&
    !rail.topOverflow &&
    !rail.bottomOverflow &&
    rail.listEl.querySelectorAll('.ext-rail-num').length === 0 &&
    rail.listEl.querySelectorAll('.ext-rail-label').length === 0 &&
    String(rail.listEl.children[0].children[0].className || '').includes('ext-rail-current')
  );

  // Outside click snaps browsed index back to currentChatIndex
  rail.currentChatIndex = 3;
  rail.activeIndex = 0;
  rail._onOutsidePointer({ composedPath: () => [emptyDoc.body] });
  assert('Outside click snaps activeIndex back to currentChatIndex', rail.activeIndex === 3);

  // Clicking a bar sets hover suppression until pointermove
  rail.listEl.children[0].children[0].dispatchEvent({ type: 'click' });
  assert('Clicking rail bar suppresses hover popup until pointermove', rail._suppressHoverUntilMove === true);
  rail._onPointerMove();
  assert('pointermove clears hover suppression', rail._suppressHoverUntilMove === false);

  // 5. Authoritative API message count accuracy despite partial DOM
  const authMsgs = Array.from({ length: 20 }, (_, i) => ({ id: `api-u-${i + 1}`, text: `Prompt ${i + 1}` }));
  rail.setAuthoritativeMessages(authMsgs);
  assert('Rail shows complete API count "1 of 20" even with 6 DOM nodes', rail.statusEl.textContent === '1 of 20' && rail.messages.length === 20);

  // 6. Rightmost placement never overlaps left sidebar
  const sidebar = createMockElement('nav');
  sidebar.getBoundingClientRect = () => ({ left: 0, right: 260, width: 260, height: 800 });
  emptyDoc.body.appendChild(sidebar);
  rail._updatePosition();
  assert('Rail anchors at rightmost edge (right: 16px, left: auto)', rail.host.style.right === '16px' && rail.host.style.left === 'auto');

  // 7. ChatGPT & Gemini selector detection parity
  const multiDoc = createMockDocument();
  multiDoc.body.appendChild(createMockElement('div', { 'data-message-author-role': 'user', textContent: 'ChatGPT prompt 1' }));
  multiDoc.body.appendChild(createMockElement('user-query', { textContent: 'Gemini prompt 1' }));
  const gptDet = detectClaudeUserMessages(multiDoc, ['[data-message-author-role="user"]']);
  const gemDet = detectClaudeUserMessages(multiDoc, ['user-query']);
  assert('Detector supports ChatGPT and Gemini user-message selectors',
    gptDet.ok && gptDet.messages.length === 1 && gptDet.messages[0].label === 'ChatGPT prompt 1' &&
    gemDet.ok && gemDet.messages.length === 1 && gemDet.messages[0].label === 'Gemini prompt 1'
  );

  // 8. Empty /new route hides rail instead of showing fallback error
  const newWin = { innerWidth: 1280, innerHeight: 800, location: { pathname: '/new' }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) };
  const newRail = new ClaudeNavRail({ document: createMockDocument(), window: newWin });
  newRail.mount();
  assert('Empty /new route hides rail host and fallback error',
    newRail.host.style.display === 'none' && newRail.fallbackEl.hidden === true
  );
  newRail.destroy();

  // Regression: destroy() removes matchMedia listener
  {
    let mqlRemoved = false;
    const mql = {
      matches: false,
      addEventListener() {},
      removeEventListener() { mqlRemoved = true; }
    };
    const mqlWin = {
      innerWidth: 1280, innerHeight: 800,
      location: { pathname: '/chat/1' },
      addEventListener() {}, removeEventListener() {},
      matchMedia: () => mql
    };
    const mqlRail = new ClaudeNavRail({ document: createMockDocument(), window: mqlWin });
    mqlRail.mount();
    mqlRail.destroy();
    assert('destroy() removes matchMedia change listener', mqlRemoved === true);
  }

  rail.destroy();
  console.log(`  Message Navigation Rail Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
