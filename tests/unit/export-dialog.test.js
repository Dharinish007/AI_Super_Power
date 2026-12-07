/**
 * Context Monitor - Export Dialog & UI Wiring Test Suite
 */

import { pathToFileURL } from 'url';
import * as docxLib from '../../assets/vendor/docx.mjs';
import pdfMakeModule from 'pdfmake/build/pdfmake.js';
import vfsFontsModule from 'pdfmake/build/vfs_fonts.js';
import { slugifyTitle, ExportDialog } from '../../src/ui/widget/export-dialog.js';
import { StripComponent } from '../../src/ui/widget/strip-component.js';
import { createParagraphBlock, createUnknownBlock } from '../../src/engine/export/types.js';

const pdfMake = pdfMakeModule?.default || pdfMakeModule;
const vfsFonts = vfsFontsModule?.default || vfsFontsModule;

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

    // Mock download capture
    const downloads = [];
    const origAppend = mockBody.appendChild.bind(mockBody);
    mockBody.appendChild = (child) => {
      if (child.tagName === 'A' && child.download) {
        downloads.push({ filename: child.download, href: child.href });
      }
      return origAppend(child);
    };

    // Test A: Chat without tables -> 4 formats rendered, Excel disabled
    {
      const chatWithoutTables = {
        title: 'Plain Chat',
        provider: 'Claude',
        model: 'Claude 3.5 Sonnet',
        source: 'api',
        exportedAt: Date.UTC(2026, 11, 7, 14, 5),
        messages: [
          { role: 'user', blocks: [createParagraphBlock('Hello')] }
        ]
      };

      const dialog = new ExportDialog({ data: chatWithoutTables, tables: [] });
      dialog.open(mockBody);

      assert('dialog mounts host container to body', mockBody.children.length === 1);
      assert('dialog selects markdown format by default when no tables', dialog.selectedFormat === 'markdown');

      const card = mockBody.children[0];
      assert('all 4 format options are rendered (md, docx, pdf, excel)',
        Boolean(card.querySelector('.asp-format-markdown')) &&
        Boolean(card.querySelector('.asp-format-docx')) &&
        Boolean(card.querySelector('.asp-format-pdf')) &&
        Boolean(card.querySelector('.asp-format-excel')));

      const excelOpt = card.querySelector('.asp-format-excel');
      const excelRadio = excelOpt?.querySelector('input');
      assert('excel radio is disabled when 0 tables exist', excelRadio?.disabled === true);

      // Close dialog
      dialog.close();
      assert('dialog.close removes container from body', mockBody.children.length === 0);
    }

    // Test B: Chat with tables & unsupported items -> Excel enabled & warning rendered + filename format
    {
      const chatWithTables = {
        title: 'Benchmark: Review (v2)?',
        provider: 'Claude',
        model: 'Claude 3.5 Sonnet',
        source: 'dom',
        exportedAt: Date.UTC(2026, 11, 7, 14, 5),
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
      const dlBefore = downloads.length;
      await dialog.executeExport();
      assert('executeExport completes and invokes onClose callback', closed === true);
      assert('excel export uses sanitized formatExportFilename',
        downloads.length === dlBefore + 1 &&
        downloads[downloads.length - 1].filename === 'claude_benchmark-review-(v2)_2026-12-07_1405.xlsx');
    }

    // Test B2: Markdown & DOCX export + filename format
    {
      const data = {
        title: 'My Chat Title',
        provider: 'ChatGPT',
        model: 'gpt-4o',
        source: 'api',
        exportedAt: Date.UTC(2026, 11, 7, 9, 30),
        messages: [
          { role: 'user', blocks: [createParagraphBlock('Hello world')] }
        ]
      };

      const mdDialog = new ExportDialog({ data, defaultFormat: 'markdown' });
      mdDialog.open(mockBody);
      await mdDialog.executeExport();
      assert('markdown export uses formatExportFilename',
        downloads[downloads.length - 1].filename === 'chatgpt_my-chat-title_2026-12-07_0930.md');

      const docxDialog = new ExportDialog({
        data,
        defaultFormat: 'docx',
        loadDocx: async () => docxLib
      });
      docxDialog.open(mockBody);
      await docxDialog.executeExport();
      assert('docx export uses formatExportFilename',
        downloads[downloads.length - 1].filename === 'chatgpt_my-chat-title_2026-12-07_0930.docx');
    }

    // Test B3: Selector-missing warning (export still proceeds)
    {
      const brokenData = {
        title: 'Broken Selectors Chat',
        provider: 'Gemini',
        model: 'gemini-2.5-pro',
        source: 'dom',
        exportedAt: Date.UTC(2026, 11, 7, 10, 0),
        selectorHealth: {
          status: 'BROKEN',
          missingRequired: ['turnContainer', 'userMessage']
        },
        messages: [
          { role: 'user', blocks: [createParagraphBlock('Fallback text')] }
        ]
      };

      const dialog = new ExportDialog({ data: brokenData, defaultFormat: 'markdown' });
      dialog.open(mockBody);
      const shWarning = dialog.container?.querySelector('.asp-selector-warning');
      assert('selector health warning banner is displayed when status is BROKEN',
        Boolean(shWarning) && shWarning.textContent.includes('turnContainer'));

      const dlBefore = downloads.length;
      await dialog.executeExport();
      assert('export still proceeds when selectorHealth is BROKEN',
        downloads.length === dlBefore + 1 &&
        downloads[downloads.length - 1].filename === 'gemini_broken-selectors-chat_2026-12-07_1000.md');
    }

    // Test B4: PDF export with replacedChars > 0 shows non-blocking warning
    {
      const emojiData = {
        title: 'Emoji PDF Chat',
        provider: 'Claude',
        model: 'claude-3-7-sonnet',
        source: 'api',
        exportedAt: Date.UTC(2026, 11, 7, 11, 15),
        messages: [
          { role: 'assistant', blocks: [createParagraphBlock('Status: 🚀🎉')] }
        ]
      };

      const dialog = new ExportDialog({
        data: emojiData,
        defaultFormat: 'pdf',
        loadPdfMake: async () => ({ pdfMake, vfsFonts })
      });
      dialog.open(mockBody);
      const dlBefore = downloads.length;
      await dialog.executeExport();

      const pdfWarning = dialog.container?.querySelector('.asp-pdf-char-warning');
      assert('pdf export downloads file even when replacedChars > 0',
        downloads.length === dlBefore + 1 &&
        downloads[downloads.length - 1].filename === 'claude_emoji-pdf-chat_2026-12-07_1115.pdf');
      assert('pdf replacedChars > 0 displays non-blocking warning note',
        Boolean(pdfWarning) && pdfWarning.style.display === 'block' && pdfWarning.textContent.includes('2 unsupported character(s)'));
      dialog.close();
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

  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
    globalThis.URL = origUrl;
  }

  return { passed, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runExportDialogTests().then(({ passed, failed }) => {
    console.log(`\nExport Dialog Tests: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
}
