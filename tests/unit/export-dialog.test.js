/**
 * Context Monitor - Export Dialog & UI Wiring Test Suite
 */

import { slugifyTitle, ExportDialog } from '../../src/ui/widget/export-dialog.js';
import { StripComponent } from '../../src/ui/widget/strip-component.js';
import { createParagraphBlock, createUnknownBlock } from '../../src/engine/export/types.js';
import { renderPendingExport, EXPORT_STORAGE_KEY } from '../../export/export.js';

// Minimal Mock DOM Node for headless testing of UI Dialog & StripComponent
class MockElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this._attrs = {};
    this.style = {};
    this.dataset = {};
    this.title = '';
    this._textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.type = '';
    this.classList = {
      _classes: new Set(),
      add: (...cls) => { for (const c of cls) if (c) this.classList._classes.add(c); },
      remove: (...cls) => { for (const c of cls) this.classList._classes.delete(c); },
      contains: (c) => this.classList._classes.has(c)
    };
    this._listeners = {};
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      child.parentElement = null;
    }
    return child;
  }

  setAttribute(name, val) {
    this._attrs[name] = String(val);
  }

  getAttribute(name) {
    return this._attrs[name] ?? null;
  }

  removeAttribute(name) {
    delete this._attrs[name];
  }

  addEventListener(type, fn) {
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push(fn);
  }

  removeEventListener(type, fn) {
    if (this._listeners[type]) {
      this._listeners[type] = this._listeners[type].filter(f => f !== fn);
    }
  }

  dispatchEvent(evt) {
    const list = this._listeners[evt.type] || [];
    for (const fn of list) fn(evt);
  }

  click() {
    this.dispatchEvent({ type: 'click' });
  }

  get textContent() {
    if (this._textContent) return this._textContent;
    return this.children.map(c => c.textContent).join(' ');
  }

  set textContent(val) {
    this._textContent = String(val ?? '');
    this.children = [];
  }

  set innerHTML(html) {
    this._textContent = html;
  }

  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }

  querySelectorAll(sel) {
    const results = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1);
          if (child.className && child.className.includes(cls)) results.push(child);
          else if (child.classList?.contains(cls)) results.push(child);
        } else if (sel.startsWith('#')) {
          if (child.id === sel.slice(1)) results.push(child);
        } else if (child.tagName.toLowerCase() === sel.toLowerCase()) {
          results.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return results;
  }
}

export async function runExportDialogTests() {
  console.log('--- Running Export Dialog & UI Tests ---');
  let passed = 0;
  let failed = 0;
  const assert = (name, cond) => {
    if (cond) {
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${name}`);
      failed++;
    }
  };

  // 1. Slugify Title
  {
    assert('slugifyTitle handles normal title',
      slugifyTitle('Performance Review and Analysis') === 'performance-review-and-analysis');

    assert('slugifyTitle strips special punctuation and emojis',
      slugifyTitle('Claude 3.5: Speed & Latency (v2) 🚀') === 'claude-35-speed-latency-v2');

    assert('slugifyTitle falls back on empty string or null',
      slugifyTitle('') === 'chat-export' && slugifyTitle(null) === 'chat-export');

    assert('slugifyTitle clamps to 50 characters',
      slugifyTitle('a'.repeat(75)).length === 50);
  }

  // 2. Dialog Component in Mock DOM
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origUrl = globalThis.URL;

  try {
    const mockBody = new MockElement('body');
    const mockWinListeners = {};

    globalThis.document = {
      createElement: (tag) => new MockElement(tag),
      createElementNS: (_, tag) => new MockElement(tag),
      body: mockBody,
      getElementById: () => null
    };

    globalThis.window = {
      addEventListener: (type, fn) => {
        if (!mockWinListeners[type]) mockWinListeners[type] = [];
        mockWinListeners[type].push(fn);
      },
      removeEventListener: (type, fn) => {
        if (mockWinListeners[type]) {
          mockWinListeners[type] = mockWinListeners[type].filter(f => f !== fn);
        }
      },
      dispatchEvent: (evt) => {
        const list = mockWinListeners[evt.type] || [];
        for (const fn of list) fn(evt);
      },
      open: () => ({ document: { open() {}, write() {}, close() {} } })
    };

    globalThis.URL = {
      createObjectURL: () => 'blob:mock-url',
      revokeObjectURL: () => {}
    };

    // Test A: Chat without tables -> Excel disabled
    {
      const chatWithoutTables = {
        title: 'Plain Chat',
        provider: 'Claude',
        model: 'Claude 3.5 Sonnet',
        source: 'api',
        messages: [
          { role: 'user', blocks: [createParagraphBlock('Hello')] }
        ]
      };

      const dialog = new ExportDialog({ data: chatWithoutTables, tables: [] });
      dialog.open(mockBody);

      assert('dialog mounts host container to body', mockBody.children.length === 1);
      assert('dialog selects markdown format by default when no tables', dialog.selectedFormat === 'markdown');

      const card = mockBody.children[0];
      const excelOpt = card.querySelector('.asp-format-excel');
      assert('excel option container exists in dialog', Boolean(excelOpt));

      const excelRadio = excelOpt?.querySelector('input');
      assert('excel radio is disabled when 0 tables exist', excelRadio?.disabled === true);

      // Close dialog
      dialog.close();
      assert('dialog.close removes container from body', mockBody.children.length === 0);
    }

    // Test B: Chat with tables & unsupported items -> Excel enabled & warning rendered
    {
      const chatWithTables = {
        title: 'Benchmark Review',
        provider: 'Claude',
        model: 'Claude 3.5 Sonnet',
        source: 'dom',
        messages: [
          {
            role: 'assistant',
            blocks: [
              createParagraphBlock('Analysis'),
              createUnknownBlock('canvas_widget', { summary: 'Interactive Canvas' })
            ]
          }
        ]
      };
      const tables = [{ sheetName: 'Benchmarks', headers: ['Metric'], rows: [['Latency']] }];

      const dialog = new ExportDialog({ data: chatWithTables, tables, defaultFormat: 'excel' });
      dialog.open(mockBody);

      assert('dialog respects defaultFormat: excel when tables exist', dialog.selectedFormat === 'excel');

      const card = mockBody.children[0];
      const excelOpt = card.querySelector('.asp-format-excel');
      const excelRadio = excelOpt?.querySelector('input');
      assert('excel radio is enabled when tables exist', excelRadio?.disabled === false);

      const unkNotice = card.querySelector('.asp-unsupported-notice');
      assert('unsupported block notice is displayed', Boolean(unkNotice) && unkNotice.textContent.includes('1 unsupported item(s)'));
      assert('dialog summary displays unified source and evidence labels',
        card.textContent.includes('Page Text (DOM Fallback)') && card.textContent.includes('OBSERVED'));

      // Execution test
      let closed = false;
      dialog.onClose = () => { closed = true; };
      dialog.executeExport();
      assert('executeExport completes and invokes onClose callback', closed === true);
    }

    // Test C: StripComponent drawer Export button wiring
    {
      const shadowHost = new MockElement('div');
      let exportClicked = false;

      const comp = new StripComponent(shadowHost, {
        onExportClick: () => { exportClicked = true; }
      });

      assert('StripComponent creates dExport button in drawer header', Boolean(comp.dExport?.b));
      assert('dExport button has drawer-export class and aria-label',
        comp.dExport.b.classList.contains('drawer-export') &&
        comp.dExport.b.getAttribute('aria-label') === 'Export conversation');

      // Click event
      comp.dExport.b.dispatchEvent({ type: 'click', stopPropagation() {} });
      assert('clicking dExport button triggers onExportClick callback', exportClicked === true);
    }

    // Test D: Claude PDF handoff via chrome.storage.session + export/export.js
    {
      const sessionMap = new Map();
      const mockSessionStorage = {
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) sessionMap.set(k, v);
        },
        async get(key) {
          return { [key]: sessionMap.get(key) };
        },
        async remove(key) {
          sessionMap.delete(key);
        }
      };

      let sentMessage = null;
      const origChrome = globalThis.chrome;
      globalThis.chrome = {
        runtime: {
          sendMessage(msg, cb) {
            sentMessage = msg;
            mockSessionStorage.set({ [EXPORT_STORAGE_KEY]: { html: msg.payload.html, createdAt: Date.now() } })
              .then(() => cb?.({ success: true }));
          }
        }
      };

      const claudeData = {
        title: 'Claude Export Test',
        provider: 'Claude',
        model: 'claude-sonnet-5',
        source: 'api',
        messages: [{ role: 'user', blocks: [createParagraphBlock('Hello Claude')] }]
      };
      const claudeDialog = new ExportDialog({ data: claudeData, defaultFormat: 'pdf' });
      claudeDialog.executeExport();
      await new Promise((r) => setTimeout(r, 10));

      assert('Claude PDF export sends OPEN_EXPORT_TAB and stores HTML in session key',
        sentMessage?.type === 'OPEN_EXPORT_TAB' &&
        typeof sentMessage?.payload?.html === 'string' &&
        sentMessage.payload.html.includes('Hello Claude') &&
        !sentMessage.payload.html.includes('onclick="window.print()"') &&
        sessionMap.has(EXPORT_STORAGE_KEY)
      );

      let printed = false;
      const printBtn = new MockElement('button');
      printBtn.classList.add('print-button');
      const exportDoc = {
        title: '',
        head: new MockElement('head'),
        body: new MockElement('body'),
        getElementById: () => null,
        querySelector: (sel) => (sel === '.print-button' ? printBtn : null),
        importNode: (n) => n
      };
      const exportWin = {
        print() { printed = true; },
        DOMParser: class {
          parseFromString(_html) {
            return {
              title: 'Claude Export Test',
              head: { querySelectorAll: () => [new MockElement('style')] },
              body: { childNodes: [new MockElement('main')] }
            };
          }
        }
      };

      const renderRes = await renderPendingExport({
        storage: mockSessionStorage,
        doc: exportDoc,
        win: exportWin
      });
      printBtn.dispatchEvent({ type: 'click' });

      assert('export.js reads session key, renders HTML, clears key, and binds print button',
        renderRes.ok === true &&
        !sessionMap.has(EXPORT_STORAGE_KEY) &&
        exportDoc.title === 'Claude Export Test' &&
        printed === true
      );

      // Fallback to HTML download when chrome.runtime.sendMessage fails
      let downloaded = false;
      const prevCreate = globalThis.document.createElement;
      globalThis.document.createElement = (tag) => {
        const node = prevCreate(tag);
        if (tag === 'a') node.click = () => { downloaded = true; };
        return node;
      };
      globalThis.chrome = {
        runtime: {
          lastError: { message: 'tab blocked' },
          sendMessage(_msg, cb) { cb?.(null); }
        }
      };
      const fallbackDialog = new ExportDialog({ data: claudeData, defaultFormat: 'pdf' });
      fallbackDialog.executeExport();
      assert('Claude PDF export falls back to HTML download when tab handoff fails', downloaded === true);

      // Escape test on Claude Print HTML route
      sentMessage = null;
      globalThis.chrome = {
        runtime: {
          sendMessage(msg, cb) {
            sentMessage = msg;
            mockSessionStorage.set({ [EXPORT_STORAGE_KEY]: { html: msg.payload.html, createdAt: Date.now() } })
              .then(() => cb?.({ success: true }));
          }
        }
      };
      const claudeXssDialog = new ExportDialog({
        data: {
          title: '<script>alert("xss-title")</script>',
          provider: 'Claude',
          model: '<img src=x onerror=alert(1)>',
          source: 'api',
          messages: [{ role: 'user', blocks: [createParagraphBlock('"><svg onload=alert(2)>')] }]
        },
        defaultFormat: 'pdf'
      });
      claudeXssDialog.executeExport();
      await new Promise((r) => setTimeout(r, 10));
      const claudeHtml = sentMessage?.payload?.html || '';
      assert('Claude Print HTML route escapes XSS payloads in title, model, and message body',
        claudeHtml.includes('&lt;script&gt;alert(&quot;xss-title&quot;)&lt;/script&gt;') &&
        claudeHtml.includes('&lt;img src=x onerror=alert(1)&gt;') &&
        claudeHtml.includes('&quot;&gt;&lt;svg onload=alert(2)&gt;') &&
        !claudeHtml.includes('<script>alert(') &&
        !claudeHtml.includes('<img src=x') &&
        !claudeHtml.includes('<svg onload='));

      globalThis.chrome = origChrome;
    }

    // Test E: ChatGPT / Gemini Print HTML route escapes XSS payloads
    {
      const writtenHtml = [];
      const prevOpen = globalThis.window.open;
      globalThis.window.open = () => ({
        document: {
          open() {},
          write(html) { writtenHtml.push(html); },
          close() {}
        }
      });

      for (const provider of ['ChatGPT', 'Gemini']) {
        const dialog = new ExportDialog({
          data: {
            title: `<script>alert("${provider}")</script>`,
            provider,
            model: '<b onmouseover=alert(1)>Model</b>',
            source: 'dom',
            messages: [{ role: 'assistant', blocks: [createParagraphBlock('<img src=x onerror=alert(9)>')] }]
          },
          defaultFormat: 'pdf'
        });
        dialog.executeExport();
      }
      globalThis.window.open = prevOpen;

      assert('ChatGPT and Gemini Print HTML routes write escaped HTML without raw XSS tags',
        writtenHtml.length === 2 &&
        writtenHtml[0].includes('&lt;script&gt;alert(&quot;ChatGPT&quot;)&lt;/script&gt;') &&
        writtenHtml[1].includes('&lt;script&gt;alert(&quot;Gemini&quot;)&lt;/script&gt;') &&
        writtenHtml.every(h =>
          h.includes('&lt;b onmouseover=alert(1)&gt;Model&lt;/b&gt;') &&
          h.includes('&lt;img src=x onerror=alert(9)&gt;') &&
          !h.includes('<script>alert(') &&
          !h.includes('<img src=x')
        ));
    }

    // Test F: ChatGPT/Gemini PDF export uses OPEN_EXPORT_TAB when extension runtime is available + ?id= isolation
    {
      const sentMsgs = [];
      const origChrome = globalThis.chrome;
      globalThis.chrome = {
        runtime: {
          sendMessage(msg, cb) {
            sentMsgs.push(msg);
            cb?.({ success: true });
          }
        }
      };
      const cgDialog = new ExportDialog({
        data: { title: 'CG PDF', provider: 'ChatGPT', model: 'gpt-4o', source: 'api', messages: [{ role: 'user', blocks: [createParagraphBlock('Hi')] }] },
        defaultFormat: 'pdf'
      });
      cgDialog.executeExport();
      globalThis.chrome = origChrome;
      assert('ChatGPT PDF export uses OPEN_EXPORT_TAB when runtime is available',
        sentMsgs.length === 1 && sentMsgs[0].type === 'OPEN_EXPORT_TAB');

      // Per-id storage key isolation in export.js
      const isoMap = new Map([
        [`${EXPORT_STORAGE_KEY}:abc`, { html: '<html><body><p>One</p></body></html>', createdAt: Date.now() }],
        [`${EXPORT_STORAGE_KEY}:xyz`, { html: '<html><body><p>Two</p></body></html>', createdAt: Date.now() }]
      ]);
      const isoStorage = {
        async get(k) { return { [k]: isoMap.get(k) }; },
        async remove(k) { isoMap.delete(k); }
      };
      const isoDoc = {
        title: '', head: new MockElement('head'), body: new MockElement('body'),
        getElementById: () => null, querySelector: () => null, importNode: (n) => n
      };
      const isoWin = {
        location: { search: '?id=abc' },
        DOMParser: class {
          parseFromString() {
            return { title: 'Iso', head: { querySelectorAll: () => [] }, body: { childNodes: [new MockElement('p')] } };
          }
        }
      };
      const resIso = await renderPendingExport({ storage: isoStorage, doc: isoDoc, win: isoWin });
      assert('export.js isolates concurrent exports via ?id= query param',
        resIso.ok === true && !isoMap.has(`${EXPORT_STORAGE_KEY}:abc`) && isoMap.has(`${EXPORT_STORAGE_KEY}:xyz`));
    }

  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.URL = origUrl;
  }

  return { passed, failed };
}
