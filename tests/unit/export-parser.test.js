/**
 * Unit Tests for Export Types and Message Parsers (Phase P1)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  createParagraphBlock,
  createHeadingBlock,
  createCodeBlock,
  createTableBlock,
  createListBlock,
  createBlockquoteBlock,
  createAttachmentBlock,
  createUnknownBlock,
  createMessage,
  createConversationExportData,
  isConversationExportData,
  summarizeExportData
} from '../../src/engine/export/types.js';
import { DOMBlockParser } from '../../src/providers/claude/dom-block-parser.js';
import { ClaudeMessageParser, parseMarkdownBlocks } from '../../src/providers/claude/claude-message-parser.js';
import { ProviderCoordinator } from '../../src/providers/common/provider-coordinator.js';
import { toMarkdown } from '../../src/engine/export/markdown-exporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturesDir = path.resolve(__dirname, '../fixtures/export');

export async function runExportParserTests() {
  console.log('--- Running Export Types and Parser Tests ---');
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

  // =========================================================================
  // 1. Types & Data Model Tests (engine/export/types.js)
  // =========================================================================
  {
    const p = createParagraphBlock('Hello world');
    assert('createParagraphBlock creates valid paragraph', p.type === 'paragraph' && p.text === 'Hello world');

    const h1 = createHeadingBlock(1, 'Title');
    const h0 = createHeadingBlock(0, 'Min clamped');
    const h9 = createHeadingBlock(9, 'Max clamped');
    assert('createHeadingBlock normalizes levels 1-6', h1.level === 1 && h0.level === 1 && h9.level === 6);

    const code = createCodeBlock('print("hi")', 'PYTHON');
    assert('createCodeBlock normalizes language to lowercase', code.type === 'code' && code.language === 'python' && code.code === 'print("hi")');

    const table = createTableBlock(['A', 'B'], [['1', '2']], 'Sample Table');
    assert('createTableBlock stores headers, rows, and caption', table.type === 'table' && table.headers.length === 2 && table.rows.length === 1 && table.caption === 'Sample Table');

    const listUl = createListBlock(['item 1', 'item 2'], false);
    const listOl = createListBlock(['step 1', 'step 2'], true);
    assert('createListBlock handles ordered and unordered lists', !listUl.ordered && listOl.ordered && listUl.items.length === 2);

    const bq = createBlockquoteBlock('Important quote');
    assert('createBlockquoteBlock creates quote', bq.type === 'blockquote' && bq.text === 'Important quote');

    const att = createAttachmentBlock('doc.pdf', 'extracted content', 'application/pdf');
    assert('createAttachmentBlock creates attachment with mime and text', att.type === 'attachment' && att.name === 'doc.pdf' && att.extractedText === 'extracted content');

    const unk = createUnknownBlock('Chart element', 'canvas_widget', '<canvas width="100"/>');
    assert('createUnknownBlock creates non-dropped placeholder', unk.type === 'unknown' && unk.summary === 'Chart element' && unk.rawType === 'canvas_widget');

    const msg = createMessage({
      id: 'm1',
      role: 'user',
      blocks: [p, code],
      createdAt: 1700000000000
    });
    assert('createMessage attaches blocks and properties', msg.id === 'm1' && msg.role === 'user' && msg.blocks.length === 2 && msg.createdAt === 1700000000000);

    const exportData = createConversationExportData({
      conversationId: 'c123',
      title: 'Test Chat',
      provider: 'Claude',
      source: 'api',
      messages: [msg]
    });
    assert('createConversationExportData creates valid container', isConversationExportData(exportData) && exportData.source === 'api');
    assert('isConversationExportData rejects invalid shapes', !isConversationExportData(null) && !isConversationExportData({}));

    const summary = summarizeExportData(exportData);
    assert('summarizeExportData accurately calculates block counts', summary.totalBlocks === 2 && summary.messageCount === 1 && summary.unknownBlocks === 0 && summary.tableCount === 0);
  }

  // =========================================================================
  // 2. Markdown Block Parser Tests (parseMarkdownBlocks)
  // =========================================================================
  {
    const md = [
      '# Main Heading',
      'This is an introductory paragraph.',
      '',
      '```javascript',
      'const a = 1;',
      '```',
      '',
      '| Header 1 | Header 2 |',
      '|---|---|',
      '| Cell A | Cell B |',
      '',
      '> A notable quote',
      '',
      '- Bullet one',
      '- Bullet two',
      '',
      '1. First item',
      '2. Second item'
    ].join('\n');

    const parsedBlocks = parseMarkdownBlocks(md);
    assert('parseMarkdownBlocks extracts 7 distinct blocks', parsedBlocks.length === 7);
    assert('Heading block extracted correctly', parsedBlocks[0].type === 'heading' && parsedBlocks[0].level === 1);
    assert('Paragraph block extracted correctly', parsedBlocks[1].type === 'paragraph' && parsedBlocks[1].text.includes('introductory'));
    assert('Code block extracted with language', parsedBlocks[2].type === 'code' && parsedBlocks[2].language === 'javascript' && parsedBlocks[2].code === 'const a = 1;');
    assert('Table block extracted with rows and headers', parsedBlocks[3].type === 'table' && parsedBlocks[3].headers[0] === 'Header 1' && parsedBlocks[3].rows[0][1] === 'Cell B');
    assert('Blockquote block extracted', parsedBlocks[4].type === 'blockquote' && parsedBlocks[4].text === 'A notable quote');
    assert('Unordered list block extracted', parsedBlocks[5].type === 'list' && !parsedBlocks[5].ordered && parsedBlocks[5].items.length === 2);
    assert('Ordered list block extracted', parsedBlocks[6].type === 'list' && parsedBlocks[6].ordered && parsedBlocks[6].items[0] === 'First item');
  }

  // =========================================================================
  // 3. Fixture Testing: Claude API Active Branch & Parser
  // =========================================================================
  {
    // A. Short Chat Fixture
    const shortRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'short-chat.json'), 'utf8'));
    const shortExport = ClaudeMessageParser.parseFromApi(shortRaw);
    assert('short-chat.json parses exactly 2 messages', shortExport.messages.length === 2);
    assert('short-chat user message role is user', shortExport.messages[0].role === 'user');
    assert('short-chat assistant message role is assistant', shortExport.messages[1].role === 'assistant');
    assert('short-chat source is api', shortExport.source === 'api');

    // B. Rich Chat Fixture
    const richRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'rich-chat.json'), 'utf8'));
    const richExport = ClaudeMessageParser.parseFromApi(richRaw);
    assert('rich-chat.json parses active branch of 4 messages (excluding abandoned regeneration)', richExport.messages.length === 4);

    // Verify abandoned message is excluded
    const allTexts = richExport.messages.map(m => JSON.stringify(m.blocks));
    assert('Abandoned regeneration branch is completely omitted', !allTexts.some(t => t.includes('abandoned regeneration')));

    // Verify Turn 1 attachment
    const t1 = richExport.messages[0];
    assert('Turn 1 user includes benchmarks.csv attachment block', t1.blocks.some(b => b.type === 'attachment' && b.name === 'benchmarks.csv'));

    // Verify Turn 2 rich blocks
    const t2 = richExport.messages[1];
    const hasHeading = t2.blocks.some(b => b.type === 'heading' && b.text === 'Performance Analysis');
    const hasTable = t2.blocks.some(b => b.type === 'table' && b.headers.includes('Speedup') && b.rows.length === 3);
    const hasCode = t2.blocks.some(b => b.type === 'code' && b.language === 'python');
    const hasQuote = t2.blocks.some(b => b.type === 'blockquote');
    assert('Turn 2 assistant contains heading, table, code block, and blockquote', hasHeading && hasTable && hasCode && hasQuote);

    // Verify Zero Silent Drops (interactive_canvas mapped to UnknownBlock)
    const hasUnknown = t2.blocks.some(b => b.type === 'unknown' && b.rawType === 'interactive_canvas');
    assert('Turn 2 interactive_canvas is preserved as UnknownBlock without dropping', hasUnknown);

    const summary = summarizeExportData(richExport);
    assert('Summary correctly records 1 table and 1 unknown block', summary.tableCount === 1 && summary.unknownBlocks === 1);

    // C. Long Chat Fixture (50+ Messages)
    const longRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'long-chat-50.json'), 'utf8'));
    const tStart = performance.now();
    const longExport = ClaudeMessageParser.parseFromApi(longRaw);
    const tDuration = performance.now() - tStart;
    assert('long-chat-50.json parses 52 messages in active chain', longExport.messages.length === 52);
    assert('long-chat-50.json extracts exactly 5 tables across conversation', summarizeExportData(longExport).tableCount === 5);
    assert(`long-chat-50.json parses in < 50ms (took ${tDuration.toFixed(2)}ms)`, tDuration < 50);
  }

  // =========================================================================
  // 4. DOM Fallback Parser Tests (DOMBlockParser & ClaudeMessageParser.parseFromDom)
  // =========================================================================
  {
    // Mock DOM elements for unit tests
    function makeEl(tag, text = '', attrs = {}, children = []) {
      const node = {
        tagName: tag.toUpperCase(),
        textContent: text,
        children: [...children],
        attributes: attrs,
        getAttribute(k) { return attrs[k] || null; },
        className: attrs['class'] || '',
        classList: {
          contains(c) { return (attrs['class'] || '').split(/\s+/).includes(c); }
        },
        cloneNode() {
          const clonedChildren = children.map(c => (c.cloneNode ? c.cloneNode() : c));
          const clone = makeEl(tag, text, attrs, clonedChildren);
          return clone;
        },
        querySelector(sel) {
          return children.find(c => c.tagName.toLowerCase() === sel.toLowerCase()) || null;
        },
        querySelectorAll(sel) {
          const results = [];
          const targets = sel.split(',').map(s => s.trim().toLowerCase());
          const check = (node) => {
            for (const child of node.children || []) {
              const tag = (child.tagName || '').toLowerCase();
              if (targets.includes(tag) || (targets.some(t => t.startsWith('.') && child.classList.contains(t.slice(1))))) {
                results.push(child);
              }
              check(child);
            }
          };
          check(this);
          return results;
        },
        remove() {
          // noop in mock
        },
        matches(sel) {
          if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
          if (sel.includes('data-testid="user-message"')) return attrs['data-testid'] === 'user-message';
          return this.tagName.toLowerCase() === sel.toLowerCase();
        },
        closest(sel) {
          return this.matches(sel) ? this : null;
        }
      };
      return node;
    }

    const headingEl = makeEl('h2', 'DOM Section Title');
    const pEl = makeEl('p', 'This is content from DOM.');
    const codeEl = makeEl('code', 'console.log("hello")', { class: 'language-javascript' });
    const preEl = makeEl('pre', '', {}, [codeEl]);

    // Table elements
    const th1 = makeEl('th', 'Col A');
    const th2 = makeEl('th', 'Col B');
    const trHead = makeEl('tr', '', {}, [th1, th2]);
    const thead = makeEl('thead', '', {}, [trHead]);
    const td1 = makeEl('td', 'Val 1');
    const td2 = makeEl('td', 'Val 2');
    const trBody = makeEl('tr', '', {}, [td1, td2]);
    const tbody = makeEl('tbody', '', {}, [trBody]);
    const tableEl = makeEl('table', '', {}, [thead, tbody]);

    // Unsupported element
    const unkEl = makeEl('canvas', '', { 'data-testid': 'custom-canvas' });

    const containerEl = makeEl('div', '', {}, [headingEl, pEl, preEl, tableEl, unkEl]);

    const domBlocks = DOMBlockParser.parseElement(containerEl);
    assert('DOMBlockParser parses heading block', domBlocks.some(b => b.type === 'heading' && b.text === 'DOM Section Title'));
    assert('DOMBlockParser parses paragraph block', domBlocks.some(b => b.type === 'paragraph' && b.text === 'This is content from DOM.'));
    assert('DOMBlockParser parses pre/code with language', domBlocks.some(b => b.type === 'code' && b.language === 'javascript'));
    assert('DOMBlockParser parses table with headers and rows', domBlocks.some(b => b.type === 'table' && b.headers[0] === 'Col A' && b.rows[0][1] === 'Val 2'));
    assert('DOMBlockParser preserves unsupported canvas as UnknownBlock', domBlocks.some(b => b.type === 'unknown'));

    // Test parseFromDom
    const userTurn = makeEl('div', 'User prompt text', { 'data-testid': 'user-message' });
    const asstTurn = makeEl('div', '', { class: 'font-claude-response' }, [pEl, tableEl]);
    const mockDoc = {
      title: 'Mock Page Title',
      querySelectorAll(sel) {
        if (sel.includes('user-message')) return [userTurn, asstTurn];
        return [];
      }
    };

    const domExport = ClaudeMessageParser.parseFromDom(mockDoc, { title: 'Mock Page Title' });
    assert('parseFromDom marks source as dom', domExport.source === 'dom');
    assert('parseFromDom extracts user and assistant turns', domExport.messages.length === 2 && domExport.messages[0].role === 'user' && domExport.messages[1].role === 'assistant');
  }

  // =========================================================================
  // 5. Lightweight HTML-to-DOM helper for Golden Fixture Tests
  // =========================================================================
  function parseHtmlToMockDoc(html) {
    const VOID_TAGS = new Set(['meta', 'br', 'hr', 'img', 'input', 'link']);
    function createNode(tag, attrs = {}, text = null) {
      const node = {
        tagName: tag ? tag.toUpperCase() : '#TEXT',
        _text: text,
        children: [],
        childNodes: [],
        attributes: { ...attrs },
        parentElement: null,
        get className() { return this.attributes.class || ''; },
        set className(v) { this.attributes.class = String(v || ''); },
        get rowSpan() { return parseInt(this.attributes.rowspan || '1', 10) || 1; },
        get colSpan() { return parseInt(this.attributes.colspan || '1', 10) || 1; },
        classList: {
          contains(c) { return (node.attributes.class || '').split(/\s+/).includes(c); }
        },
        getAttribute(k) {
          return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
        },
        hasAttribute(k) {
          return Object.prototype.hasOwnProperty.call(this.attributes, k);
        },
        get textContent() {
          if (this._text !== null && this.childNodes.length === 0) return this._text;
          return this.childNodes.map(c => (c.tagName === '#TEXT' ? (c._text || '') : c.textContent)).join('');
        },
        set textContent(v) {
          this._text = String(v ?? '');
          this.children = [];
          this.childNodes = [];
        },
        appendChild(child) {
          child.parentElement = this;
          this.childNodes.push(child);
          if (child.tagName !== '#TEXT') this.children.push(child);
          return child;
        },
        remove() {
          if (!this.parentElement) return;
          this.parentElement.children = this.parentElement.children.filter(c => c !== this);
          this.parentElement.childNodes = this.parentElement.childNodes.filter(c => c !== this);
          this.parentElement = null;
        },
        cloneNode(deep = true) {
          const cloned = createNode(tag, this.attributes, this._text);
          if (deep) {
            for (const c of this.childNodes) {
              cloned.appendChild(c.cloneNode(true));
            }
          }
          return cloned;
        },
        matches(selGroup) {
          if (!this.tagName || this.tagName === '#TEXT') return false;
          return selGroup.split(',').some(sel => matchSingle(this, sel.trim()));
        },
        closest(selGroup) {
          let cur = this;
          while (cur) {
            if (cur.matches && cur.matches(selGroup)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        querySelector(selGroup) {
          return this.querySelectorAll(selGroup)[0] || null;
        },
        querySelectorAll(selGroup) {
          const results = [];
          const walk = (n) => {
            for (const c of n.children || []) {
              if (c.matches(selGroup)) results.push(c);
              walk(c);
            }
          };
          walk(this);
          return results;
        }
      };
      return node;
    }

    function matchSingle(el, sel) {
      if (!sel) return false;
      // Handle descendant combinator (e.g. "sup a[href]")
      const parts = sel.split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        const last = parts[parts.length - 1];
        if (!matchSimple(el, last)) return false;
        let cur = el.parentElement;
        for (let i = parts.length - 2; i >= 0; i--) {
          while (cur && !matchSimple(cur, parts[i])) {
            cur = cur.parentElement;
          }
          if (!cur) return false;
          cur = cur.parentElement;
        }
        return true;
      }
      return matchSimple(el, parts[0]);
    }

    function matchSimple(el, sel) {
      let s = sel.replace(/^:scope\s*>\s*/, '');
      const tagMatch = s.match(/^[a-zA-Z0-9_-]+/);
      if (tagMatch) {
        if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
        s = s.slice(tagMatch[0].length);
      }
      const classMatches = [...s.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
      for (const cm of classMatches) {
        if (!el.classList.contains(cm[1])) return false;
      }
      const attrMatches = [...s.matchAll(/\[([^\]=*^$]+)(?:([*^$]?=)["']?([^"'\]]*)["']?)?\]/g)];
      for (const am of attrMatches) {
        const [, attr, op, val] = am;
        const actual = el.getAttribute(attr);
        if (!op) {
          if (actual === null) return false;
        } else if (op === '=') {
          if (actual !== val) return false;
        } else if (op === '*=') {
          if (!actual || !actual.toLowerCase().includes(val.toLowerCase())) return false;
        } else if (op === '^=') {
          if (!actual || !actual.startsWith(val)) return false;
        }
      }
      return true;
    }

    const root = createNode('document');
    const stack = [root];
    const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9_-]+)\s*>|<([a-zA-Z0-9_-]+)([^>]*)>|([^<]+)/g;
    let match;
    while ((match = tokenRe.exec(html)) !== null) {
      if (match[1]) {
        const closeTag = match[1].toUpperCase();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tagName === closeTag) {
            stack.length = i;
            break;
          }
        }
      } else if (match[2]) {
        const tag = match[2].toLowerCase();
        const attrStr = match[3] || '';
        const selfClose = attrStr.trim().endsWith('/') || VOID_TAGS.has(tag);
        const attrs = {};
        const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
        let am;
        while ((am = attrRe.exec(attrStr)) !== null) {
          if (am[1] === '/') continue;
          attrs[am[1].toLowerCase()] = am[2] ?? am[3] ?? am[4] ?? '';
        }
        const el = createNode(tag, attrs);
        stack[stack.length - 1].appendChild(el);
        if (!selfClose) stack.push(el);
      } else if (match[4]) {
        stack[stack.length - 1].appendChild(createNode(null, {}, match[4]));
      }
    }
    root.title = root.querySelector('title')?.textContent?.trim() || '';
    return root;
  }

  // =========================================================================
  // 6. Golden Fixture Tests: ChatGPT & Gemini Structured Export
  // =========================================================================
  {
    const chatgptHtml = fs.readFileSync(path.resolve(__dirname, '../fixtures/chatgpt.html'), 'utf8');
    const chatgptDoc = parseHtmlToMockDoc(chatgptHtml);
    const chatgptExport = DOMBlockParser.parseConversationDom(chatgptDoc, {
      provider: 'ChatGPT',
      model: 'gpt-4o',
      title: chatgptDoc.title
    });

    assert('ChatGPT golden fixture extracts 2 turns', chatgptExport.messages.length === 2);
    const asstBlocks = chatgptExport.messages[1].blocks;
    assert('ChatGPT assistant preserves heading block', asstBlocks.some(b => b.type === 'heading' && b.level === 2 && b.text === 'Manifest V3 Architecture'));
    assert('ChatGPT assistant preserves inline citation [^1] and KaTeX $O(n)$', asstBlocks.some(b => b.type === 'paragraph' && b.text.includes('[^1]')) && asstBlocks.some(b => b.type === 'paragraph' && b.text.includes('$O(n)$')));
    assert('ChatGPT assistant extracts KaTeX display math block', asstBlocks.some(b => b.type === 'math' && b.display === true && b.tex === 'T = t_0 + k n'));
    assert('ChatGPT assistant preserves nested list items', asstBlocks.some(b => b.type === 'list' && b.items.some(it => typeof it === 'object' && it.text === 'Event-driven lifecycle' && it.ordered === true && it.items.length === 2)));
    assert('ChatGPT assistant preserves code block with language', asstBlocks.some(b => b.type === 'code' && b.language === 'javascript' && b.code.includes('onInstalled')));
    const cgTable = asstBlocks.find(b => b.type === 'table');
    assert('ChatGPT assistant preserves table rowSpan/colSpan and multi-row headers', Boolean(cgTable && cgTable.headerRows?.length === 2 && cgTable.headerRows[0][0].colSpan === 2 && cgTable.rawRows?.[0]?.[0]?.rowSpan === 2));
    assert('ChatGPT assistant emits footnote block with title and url', asstBlocks.some(b => b.type === 'footnote' && b.number === 1 && b.title === 'Chrome MV3 Service Workers' && b.url.includes('developer.chrome.com')));
    const cgMd = toMarkdown(chatgptExport);
    assert('ChatGPT exported Markdown strips UI chrome (Copy/Regenerate/Thumbs up)', !cgMd.includes('Regenerate') && !cgMd.includes('Thumbs up'));

    const geminiHtml = fs.readFileSync(path.resolve(__dirname, '../fixtures/gemini.html'), 'utf8');
    const geminiDoc = parseHtmlToMockDoc(geminiHtml);
    const geminiExport = DOMBlockParser.parseConversationDom(geminiDoc, {
      provider: 'Gemini',
      model: 'gemini-3.5-flash',
      title: geminiDoc.title
    });

    assert('Gemini golden fixture extracts 2 turns', geminiExport.messages.length === 2);
    const gemBlocks = geminiExport.messages[1].blocks;
    assert('Gemini assistant preserves heading block', gemBlocks.some(b => b.type === 'heading' && b.level === 3 && b.text === 'Transport Comparison'));
    assert('Gemini assistant preserves MathJax data-tex inline math', gemBlocks.some(b => b.type === 'paragraph' && b.text.includes('$\\frac{B}{L}$')));
    assert('Gemini assistant preserves nested list', gemBlocks.some(b => b.type === 'list' && b.items.some(it => typeof it === 'object' && it.text === 'WebSockets' && it.items.length === 2)));
    assert('Gemini assistant preserves python code block', gemBlocks.some(b => b.type === 'code' && b.language === 'python' && b.code.includes('stream_events')));
    assert('Gemini assistant preserves table and footnote', gemBlocks.some(b => b.type === 'table') && gemBlocks.some(b => b.type === 'footnote' && b.number === 1 && b.title === 'WHATWG WebSockets Spec'));
    const gemMd = toMarkdown(geminiExport);
    assert('Gemini exported Markdown strips model-thoughts and footer chrome', !gemMd.includes('Internal chain of thought') && !gemMd.includes('Good response'));

    // Route test: ProviderCoordinator.buildExportData() uses DOMBlockParser for Gemini
    const origDoc = globalThis.document;
    try {
      globalThis.document = geminiDoc;
      const coordExport = ProviderCoordinator.prototype.buildExportData.call({
        provider: { name: 'Gemini' },
        _api: null,
        _lastViewState: { model: '3.5 Flash', usageEvidenceType: 'OBSERVED' },
        latestState: {}
      });
      assert('ProviderCoordinator.buildExportData routes Gemini through DOMBlockParser (not flat paragraph)', coordExport.messages[1].blocks.some(b => b.type === 'heading') && coordExport.messages[1].blocks.some(b => b.type === 'table'));
    } finally {
      globalThis.document = origDoc;
    }
  }

  // =========================================================================
  // 7. Unit Tests: MathJax data-latex, Claude Tool Filtering, Artifact Placeholder
  // =========================================================================
  {
    const mathContainer = parseHtmlToMockDoc(
      '<div><p>Inline <span data-latex="a^2 + b^2 = c^2">a^2+b^2=c^2</span></p><div class="math-block" data-latex="\\sum_{i=1}^n i">sum</div></div>'
    ).children[0];
    const mathBlocks = DOMBlockParser.parseElement(mathContainer);
    assert('MathJax data-latex extracts inline $...$ and display math block',
      mathBlocks.some(b => b.type === 'paragraph' && b.text.includes('$a^2 + b^2 = c^2$')) &&
      mathBlocks.some(b => b.type === 'math' && b.display === true && b.tex === '\\sum_{i=1}^n i'));

    const artifactContainer = parseHtmlToMockDoc(
      '<div><div data-testid="artifact-card" data-artifact-title="Sales Dashboard"><a href="https://claude.ai/artifacts/abc123">Open</a></div><div class="artifact-embed"></div></div>'
    ).children[0];
    const artifactBlocks = DOMBlockParser.parseElement(artifactContainer);
    assert('Claude artifact with title and link emits artifact block',
      artifactBlocks.some(b => b.type === 'artifact' && b.title === 'Sales Dashboard' && b.url === 'https://claude.ai/artifacts/abc123'));
    assert('Claude artifact without details renders "Artifact (details unavailable)"',
      toMarkdown({ title: 'T', provider: 'Claude', source: 'dom', exportedAt: 1, messages: [{ id: '1', role: 'assistant', blocks: [artifactBlocks[1]] }] })
        .includes('Artifact (details unavailable)'));

    const toolConv = {
      uuid: 'conv-tools',
      name: 'Tool Filter Test',
      current_leaf_message_uuid: 'm2',
      chat_messages: [
        { uuid: 'm1', sender: 'human', text: 'Check my memory', parent_message_uuid: null },
        {
          uuid: 'm2',
          sender: 'assistant',
          parent_message_uuid: 'm1',
          content: [
            { type: 'tool_use', name: 'memory_user_edits', input: { action: 'view' } },
            { type: 'tool_result', content: [{ type: 'text', text: 'SECRET_MEMORY_FILE_CONTENTS' }] },
            { type: 'memory', text: 'Private memory note' },
            { type: 'text', text: 'Here is your answer.' }
          ],
          attachments: [
            { file_name: 'memory.txt', file_type: 'memory', extracted_content: 'SHOULD_NOT_EXPORT' },
            { file_name: 'notes.md', file_type: 'text/markdown', extracted_content: 'Public note' }
          ]
        }
      ]
    };
    const filteredExport = ClaudeMessageParser.parseFromApi(toolConv);
    const serialized = JSON.stringify(filteredExport);
    assert('ClaudeMessageParser.parseFromApi drops tool_use, tool_result, and memory content',
      !serialized.includes('tool_use') &&
      !serialized.includes('SECRET_MEMORY_FILE_CONTENTS') &&
      !serialized.includes('Private memory note') &&
      !serialized.includes('SHOULD_NOT_EXPORT') &&
      serialized.includes('Here is your answer.') &&
      serialized.includes('notes.md'));
  }

  return { passed, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runExportParserTests().then(({ passed, failed }) => {
    console.log(`\nExport Parser Tests: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
}
