/**
 * Context Monitor - DOM Block Parser
 *
 * Traverses on-page DOM elements to produce normalized Block[] structures.
 * Strips UI chrome and maps semantic tags (headings, code, tables, lists, quotes)
 * while preserving unrecognized elements as UnknownBlock.
 */

import {
  createParagraphBlock,
  createHeadingBlock,
  createCodeBlock,
  createTableBlock,
  createListBlock,
  createBlockquoteBlock,
  createAttachmentBlock,
  createImageBlock,
  createFootnoteBlock,
  createArtifactBlock,
  createMathBlock,
  createUnknownBlock,
  createMessage,
  createConversationExportData
} from '../../engine/export/types.js';

/**
 * Selectors for UI chrome that should be ignored during parsing.
 */
const UI_CHROME_SELECTORS = [
  'button',
  '.sr-only',
  '.cdk-visually-hidden',
  '.screen-reader-only',
  '[aria-hidden="true"]',
  '[data-testid*="copy"]',
  '[data-testid*="edit"]',
  '[data-testid*="thumbs"]',
  '[data-testid*="regenerate"]',
  '[data-testid*="good-response"]',
  '[data-testid*="bad-response"]',
  '[data-testid*="feedback"]',
  '[data-test-id*="copy"]',
  '[data-test-id*="thumb"]',
  '[data-test-id*="feedback"]',
  '[aria-label*="Copy"]',
  '[aria-label*="Regenerate"]',
  '[aria-label*="Good response"]',
  '[aria-label*="Bad response"]',
  '.text-xs',
  'div[class*="toolbar"]',
  'div[class*="feedback"]',
  'div[class*="speech"]',
  '.response-footer',
  '.message-actions',
  'model-thoughts',
  'mat-icon'
];

const CITATION_SELECTORS = [
  'a[data-testid*="citation"]',
  'a[class*="citation"]',
  '[data-testid*="citation"] a[href]',
  '[class*="citation"] a[href]',
  'sup a[href]',
  'a.source-chip',
  '.source-chip a[href]',
  '.source-link[href]',
  'source-footnote a[href]',
  'source-footnote',
  '[data-source-url]',
  'button[data-citation-url]'
];

function stripOuterMathDelimiters(tex) {
  let s = String(tex || '').trim();
  if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function replaceNodeWithText(el, text) {
  if (!el) return;
  if (typeof el.replaceWith === 'function' && el.ownerDocument?.createTextNode) {
    el.replaceWith(el.ownerDocument.createTextNode(text));
    return;
  }
  if (typeof document !== 'undefined' && typeof el.replaceWith === 'function' && typeof el.nodeType === 'number') {
    el.replaceWith(document.createTextNode(text));
    return;
  }
  el.textContent = text;
  if (Array.isArray(el.children)) el.children.length = 0;
  if (Array.isArray(el.childNodes)) el.childNodes.length = 0;
}

function isProtectedFromChromeRemoval(el) {
  const tag = el.tagName ? el.tagName.toLowerCase() : '';
  const testId = el.getAttribute?.('data-testid') || '';
  const cls = typeof el.className === 'string' ? el.className : '';
  if (tag === 'button') {
    if (
      testId.includes('attachment') ||
      testId.includes('artifact') ||
      testId.includes('citation') ||
      cls.includes('artifact') ||
      cls.includes('citation') ||
      el.hasAttribute?.('data-citation-url') ||
      el.hasAttribute?.('data-source-url')
    ) {
      return true;
    }
  }
  if (el.getAttribute?.('aria-hidden') === 'true') {
    if (
      cls.includes('katex-mathml') ||
      el.classList?.contains?.('katex') ||
      tag === 'mjx-container' ||
      el.hasAttribute?.('data-tex') ||
      el.hasAttribute?.('data-latex') ||
      Boolean(el.querySelector?.('annotation[encoding="application/x-tex"], [data-tex], [data-latex]'))
    ) {
      return true;
    }
  }
  return false;
}

export class DOMBlockParser {
  /**
   * Cleans a cloned node by removing UI chrome while preserving math, citations, attachments, and artifacts.
   * @param {Element} element
   * @returns {Element} Cloned and cleaned element
   */
  static cleanElement(element) {
    if (!element || typeof element.cloneNode !== 'function') return element;
    const clone = element.cloneNode(true);
    for (const sel of UI_CHROME_SELECTORS) {
      if (typeof clone.querySelectorAll === 'function') {
        let matches;
        try {
          matches = Array.from(clone.querySelectorAll(sel) || []);
        } catch (_) {
          matches = [];
        }
        for (const m of matches) {
          if (isProtectedFromChromeRemoval(m)) {
            continue;
          }
          m.remove?.();
        }
      }
    }
    return clone;
  }

  /**
   * Extracts LaTeX math from KaTeX (`annotation[encoding="application/x-tex"]`) and
   * MathJax (`data-tex` / `data-latex`), replacing nodes with `$...$` or `$$...$$`.
   * @param {Element} root
   */
  static normalizeMathNodes(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;

    // 1. KaTeX display blocks first so inner .katex is not processed twice
    const katexDisplays = Array.from(root.querySelectorAll('.katex-display') || []);
    for (const el of katexDisplays) {
      const ann = el.querySelector?.('annotation[encoding="application/x-tex"]');
      const tex = stripOuterMathDelimiters(ann?.textContent || '');
      if (tex) {
        replaceNodeWithText(el, `$$${tex}$$`);
      }
    }

    // 2. Remaining KaTeX inline nodes
    const katexNodes = Array.from(root.querySelectorAll('.katex') || []);
    for (const el of katexNodes) {
      const ann = el.querySelector?.('annotation[encoding="application/x-tex"]');
      const tex = stripOuterMathDelimiters(ann?.textContent || '');
      if (!tex) continue;
      const isDisplay = el.getAttribute?.('data-display') === 'true' ||
        el.getAttribute?.('display') === 'true' ||
        Boolean(el.querySelector?.('math[display="block"]'));
      replaceNodeWithText(el, isDisplay ? `$$${tex}$$` : `$${tex}$`);
    }

    // 3. MathJax / data-tex / data-latex nodes
    const mathJaxNodes = Array.from(root.querySelectorAll('[data-tex], [data-latex], mjx-container') || []);
    for (const el of mathJaxNodes) {
      const rawTex = el.getAttribute?.('data-tex') ||
        el.getAttribute?.('data-latex') ||
        el.querySelector?.('[data-tex]')?.getAttribute?.('data-tex') ||
        el.querySelector?.('[data-latex]')?.getAttribute?.('data-latex') ||
        el.querySelector?.('annotation[encoding="application/x-tex"]')?.textContent ||
        '';
      const tex = stripOuterMathDelimiters(rawTex);
      if (!tex) continue;
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const cls = typeof el.className === 'string' ? el.className : '';
      const isDisplay = el.getAttribute?.('display') === 'true' ||
        el.getAttribute?.('data-display') === 'true' ||
        cls.includes('math-block') ||
        cls.includes('math-display') ||
        cls.includes('display-math') ||
        (tag === 'div' && (el.hasAttribute?.('data-tex') || el.hasAttribute?.('data-latex')));
      replaceNodeWithText(el, isDisplay ? `$$${tex}$$` : `$${tex}$`);
    }
  }

  /**
   * Extracts citation chips/links, replaces them inline with `[^N]`, and appends to `citations`.
   * @param {Element} root
   * @param {Array<{ number: number, title: string, url: string }>} citations
   */
  static extractCitations(root, citations) {
    if (!root || typeof root.querySelectorAll !== 'function' || !Array.isArray(citations)) return;
    const seen = new Set();
    const byKey = new Map();
    for (const existing of citations) {
      byKey.set(existing.url || existing.title, existing);
    }

    for (const sel of CITATION_SELECTORS) {
      let matches;
      try {
        matches = Array.from(root.querySelectorAll(sel) || []);
      } catch (_) {
        matches = [];
      }
      for (const el of matches) {
        if (seen.has(el)) continue;
        if (el.closest?.('pre, code')) continue;
        // Skip wrapper if a child anchor is also matched
        if (el.tagName?.toLowerCase() !== 'a' && el.querySelector?.('a[href]')) continue;
        seen.add(el);

        const url = (
          el.getAttribute?.('href') ||
          el.getAttribute?.('data-source-url') ||
          el.getAttribute?.('data-citation-url') ||
          el.getAttribute?.('data-url') ||
          ''
        ).trim();
        const title = (
          el.getAttribute?.('title') ||
          el.getAttribute?.('aria-label') ||
          el.textContent ||
          ''
        ).trim();

        if (!url && !title) continue;
        const key = url || title;
        let entry = byKey.get(key);
        if (!entry) {
          entry = {
            number: citations.length + 1,
            title: title || url,
            url
          };
          citations.push(entry);
          byKey.set(key, entry);
        }
        replaceNodeWithText(el, `[^${entry.number}]`);
      }
    }
  }

  /**
   * Extracts language from pre/code class (e.g. "language-python" -> "python").
   * @param {Element} pre
   * @param {Element|null} code
   * @returns {string}
   */
  static extractLanguage(pre, code) {
    const cls = `${pre?.className || ''} ${code?.className || ''}`;
    const m = cls.match(/\b(?:language|lang)-([a-zA-Z0-9_-]+)\b/i);
    if (m) return m[1].toLowerCase();
    const dataLang = code?.getAttribute?.('data-language') || pre?.getAttribute?.('data-language');
    if (dataLang) return String(dataLang).toLowerCase();
    return '';
  }

  /**
   * Parses an HTML table element into TableBlock, preserving rowSpan/colSpan and multi-row headers.
   * @param {Element} tableEl
   * @param {string} [caption]
   * @returns {import('../../engine/export/types.js').TableBlock}
   */
  static parseTable(tableEl, caption = '') {
    const rawHeaderRows = [];
    const rawBodyRows = [];

    const trs = tableEl.querySelectorAll ? Array.from(tableEl.querySelectorAll('tr')) : [];

    for (let idx = 0; idx < trs.length; idx++) {
      const tr = trs[idx];
      const cellNodes = Array.from(tr.children || []).filter(c => {
        const t = c.tagName ? c.tagName.toLowerCase() : '';
        return t === 'th' || t === 'td';
      });
      const fallbackNodes = cellNodes.length > 0
        ? cellNodes
        : (tr.querySelectorAll ? Array.from(tr.querySelectorAll('th, td')) : []);

      if (fallbackNodes.length === 0) continue;

      const rawCells = fallbackNodes.map(cell => {
        const text = (cell.textContent || '').trim();
        const rowSpan = Math.max(1, parseInt(cell.rowSpan || cell.getAttribute?.('rowspan') || '1', 10) || 1);
        const colSpan = Math.max(1, parseInt(cell.colSpan || cell.getAttribute?.('colspan') || '1', 10) || 1);
        return { text, rowSpan, colSpan };
      });

      const inThead = tr.parentElement?.tagName?.toLowerCase() === 'thead';
      const allTh = fallbackNodes.every(c => c.tagName?.toLowerCase() === 'th');

      if (inThead || (allTh && rawBodyRows.length === 0)) {
        rawHeaderRows.push(rawCells);
      } else {
        rawBodyRows.push(rawCells);
      }
    }

    // If still no headers but rows exist, promote first row to headers
    if (rawHeaderRows.length === 0 && rawBodyRows.length > 0) {
      rawHeaderRows.push(rawBodyRows.shift());
    }

    const flatHeaders = rawHeaderRows.length > 0
      ? rawHeaderRows[rawHeaderRows.length - 1].map(c => c.text)
      : [];
    const flatRows = rawBodyRows.map(r => r.map(c => c.text));

    const hasSpans = rawHeaderRows.length > 1 ||
      rawHeaderRows.some(r => r.some(c => c.rowSpan > 1 || c.colSpan > 1)) ||
      rawBodyRows.some(r => r.some(c => c.rowSpan > 1 || c.colSpan > 1));

    const tableCaption = caption || (tableEl.querySelector && tableEl.querySelector('caption')?.textContent?.trim()) || '';

    if (hasSpans) {
      return createTableBlock(flatHeaders, flatRows, tableCaption, {
        headerRows: rawHeaderRows,
        rawRows: rawBodyRows
      });
    }
    return createTableBlock(flatHeaders, flatRows, tableCaption);
  }

  /**
   * Parses an HTML list element into ListBlock, preserving nested sub-lists.
   * @param {Element} listEl
   * @returns {import('../../engine/export/types.js').ListBlock}
   */
  static parseList(listEl) {
    const isOrdered = listEl.tagName.toLowerCase() === 'ol';
    const items = [];

    let lis = Array.from(listEl.children || []).filter(c => c.tagName?.toLowerCase() === 'li');
    if (lis.length === 0 && typeof listEl.querySelectorAll === 'function') {
      try {
        lis = Array.from(listEl.querySelectorAll(':scope > li') || []);
      } catch (_) {
        lis = Array.from(listEl.querySelectorAll('li') || []);
      }
    }

    for (const li of lis) {
      const subLists = Array.from(li.children || []).filter(c => {
        const t = c.tagName ? c.tagName.toLowerCase() : '';
        return t === 'ul' || t === 'ol';
      });

      if (subLists.length === 0) {
        const txt = (li.textContent || '').trim();
        if (txt) items.push(txt);
        continue;
      }

      // Extract own text without nested sublist text
      let ownText;
      if (typeof li.cloneNode === 'function') {
        const liClone = li.cloneNode(true);
        const cloneSubLists = Array.from(liClone.children || []).filter(c => {
          const t = c.tagName ? c.tagName.toLowerCase() : '';
          return t === 'ul' || t === 'ol';
        });
        for (const sl of cloneSubLists) {
          sl.remove?.();
        }
        ownText = (liClone.textContent || '').trim();
        // Fallback for simple mocks where clone.textContent is static and remove() didn't subtract child text
        const fullText = (li.textContent || '').trim();
        if (ownText === fullText && subLists.length > 0) {
          let stripped = fullText;
          for (const sl of subLists) {
            const subTxt = (sl.textContent || '').trim();
            if (subTxt) stripped = stripped.replace(subTxt, '').trim();
          }
          ownText = stripped;
        }
      } else {
        ownText = (li.textContent || '').trim();
      }

      const parsedSubs = subLists.map(sl => this.parseList(sl)).filter(s => s.items.length > 0);
      if (parsedSubs.length === 1) {
        items.push({
          text: ownText,
          ordered: parsedSubs[0].ordered,
          items: parsedSubs[0].items
        });
      } else if (parsedSubs.length > 1) {
        const merged = [];
        for (const sub of parsedSubs) {
          merged.push(...sub.items);
        }
        items.push({
          text: ownText,
          ordered: parsedSubs[0].ordered,
          items: merged
        });
      } else if (ownText) {
        items.push(ownText);
      }
    }

    return createListBlock(items, isOrdered);
  }

  /**
   * Extracts artifact title and URL from an artifact DOM node.
   * @param {Element} el
   * @returns {import('../../engine/export/types.js').ArtifactBlock}
   */
  static parseArtifact(el) {
    const titleEl = el.querySelector?.('[data-testid*="artifact-title"], [class*="artifact-title"], h1, h2, h3, h4, .font-medium, .font-semibold, strong');
    const title = (
      el.getAttribute?.('data-artifact-title') ||
      el.getAttribute?.('aria-label') ||
      titleEl?.textContent ||
      ''
    ).trim();
    const linkEl = el.tagName?.toLowerCase() === 'a' ? el : el.querySelector?.('a[href]');
    const url = (
      el.getAttribute?.('data-artifact-url') ||
      el.getAttribute?.('data-url') ||
      linkEl?.getAttribute?.('href') ||
      ''
    ).trim();
    return createArtifactBlock(title, url);
  }

  /**
   * Parses an element into an array of structured Block objects.
   * @param {Element} rootElement
   * @param {Object} [options]
   * @returns {import('../../engine/export/types.js').Block[]}
   */
  static parseElement(rootElement, options = {}) {
    if (!rootElement) return [];
    const isRoot = !options._isCleaned;
    const citations = options._citations || [];
    const cleaned = isRoot ? this.cleanElement(rootElement) : rootElement;
    if (isRoot) {
      this.extractCitations(cleaned, citations);
      this.normalizeMathNodes(cleaned);
    }

    const blocks = [];
    let lastHeading = '';

    // Walk direct or meaningful child nodes
    const children = cleaned.children && cleaned.children.length > 0
      ? Array.from(cleaned.children)
      : [cleaned];

    for (const child of children) {
      const tag = child.tagName ? child.tagName.toLowerCase() : '';
      const testId = child.getAttribute?.('data-testid') || '';
      const cls = typeof child.className === 'string' ? child.className : '';

      // 1. Headings (H1 to H6)
      if (/^h[1-6]$/.test(tag)) {
        const level = parseInt(tag[1], 10);
        const text = (child.textContent || '').trim();
        if (text) {
          lastHeading = text;
          blocks.push(createHeadingBlock(level, text));
        }
        continue;
      }

      // 2. Code blocks (<pre>)
      if (tag === 'pre') {
        const codeEl = child.querySelector?.('code') || null;
        const lang = this.extractLanguage(child, codeEl);
        const codeText = (codeEl || child).textContent || '';
        blocks.push(createCodeBlock(codeText, lang));
        continue;
      }

      // 3. Tables (<table>)
      if (tag === 'table') {
        blocks.push(this.parseTable(child, lastHeading));
        continue;
      }

      // 4. Lists (<ol>, <ul>)
      if (tag === 'ol' || tag === 'ul') {
        blocks.push(this.parseList(child));
        continue;
      }

      // 5. Blockquotes (<blockquote>)
      if (tag === 'blockquote') {
        const text = (child.textContent || '').trim();
        if (text) blocks.push(createBlockquoteBlock(text));
        continue;
      }

      // 6. Images (<img>)
      if (tag === 'img') {
        const src = child.getAttribute?.('src') || '';
        const alt = child.getAttribute?.('alt') || '';
        if (src || alt) {
          blocks.push(createImageBlock(src, alt));
        }
        continue;
      }

      // 7. Attachments & Files
      if (testId.includes('attachment') || child.classList?.contains?.('attachment')) {
        const name = (child.textContent || '').trim() || 'Attachment';
        blocks.push(createAttachmentBlock(name));
        continue;
      }

      // 8. Claude Artifacts
      if (testId.includes('artifact') || cls.includes('artifact')) {
        blocks.push(this.parseArtifact(child));
        continue;
      }

      // 9. Unknown / Unsupported Custom Widgets (Canvas, iframe, explicit unsupported)
      if (
        tag === 'canvas' ||
        tag === 'iframe' ||
        child.querySelector?.('canvas, iframe') ||
        cls.includes('unsupported')
      ) {
        const summary = testId || cls || tag || 'Interactive widget';
        blocks.push(createUnknownBlock(`Interactive widget: ${summary}`, tag, (child.textContent || '').slice(0, 200)));
        continue;
      }

      // 10. Generic containers or paragraphs (<p>, <div>, <span>, <section>, <article>)
      if (tag === 'p' || tag === 'div' || tag === 'span' || tag === 'section' || tag === 'article') {
        if (child !== cleaned && child.querySelector?.('pre, table, ol, ul, blockquote, h1, h2, h3, h4, h5, h6, img, [data-testid*="artifact"], [class*="artifact"]')) {
          blocks.push(...this.parseElement(child, { _isCleaned: true, _citations: citations }));
        } else {
          const text = (child.textContent || '').trim();
          if (text) {
            const displayMatch = text.match(/^\$\$([\s\S]+)\$\$$/);
            if (displayMatch) {
              blocks.push(createMathBlock(displayMatch[1].trim(), true));
            } else {
              blocks.push(createParagraphBlock(text));
            }
          }
        }
        continue;
      }

      // Fallback for any other node with text
      const fallbackText = (child.textContent || '').trim();
      if (fallbackText) {
        const displayMatch = fallbackText.match(/^\$\$([\s\S]+)\$\$$/);
        if (displayMatch) {
          blocks.push(createMathBlock(displayMatch[1].trim(), true));
        } else {
          blocks.push(createParagraphBlock(fallbackText));
        }
      }
    }

    if (isRoot && citations.length > 0) {
      for (const c of citations) {
        blocks.push(createFootnoteBlock(c.number, c.title, c.url));
      }
    }

    return blocks;
  }

  /**
   * Extracts a full structured ConversationExportData from ChatGPT, Gemini, or Claude DOM.
   * @param {Document|Element} doc
   * @param {Object} [options]
   * @param {'ChatGPT'|'Gemini'|'Claude'} [options.provider]
   * @param {string|null} [options.model]
   * @param {string} [options.title]
   * @param {'api'|'dom'} [options.source='dom']
   * @param {boolean} [options.isPartial]
   * @param {string|null} [options.conversationId]
   * @returns {import('../../engine/export/types.js').ConversationExportData & { isPartial?: boolean }}
   */
  static parseConversationDom(doc, options = {}) {
    const provider = options.provider || 'ChatGPT';
    const messages = [];

    if (doc && typeof doc.querySelectorAll === 'function') {
      if (provider === 'Gemini') {
        const nodes = Array.from(doc.querySelectorAll('user-query, model-response') || []);
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          const role = String(el.tagName).toLowerCase() === 'user-query' ? 'user' : 'assistant';
          const contentEl = role === 'user'
            ? (el.querySelector?.('.query-text') || el)
            : (el.querySelector?.('message-content') || el.querySelector?.('.model-response-text') || el.querySelector?.('.message-content') || el);
          const blocks = this.parseElement(contentEl);
          if (blocks.length > 0) {
            messages.push(createMessage({
              id: `gemini-dom-${i}-${role}`,
              role,
              createdAt: null,
              blocks,
              isStreaming: false
            }));
          }
        }
      } else if (provider === 'ChatGPT') {
        const strategies = [
          "[data-message-author-role='user'], [data-message-author-role='assistant']",
          "[data-testid^='conversation-turn-']",
          'article',
          '.conversation-turn'
        ];
        let bestTurns = [];
        for (const sel of strategies) {
          let found;
          try {
            found = Array.from(doc.querySelectorAll(sel) || []);
          } catch (_) {
            found = [];
          }
          const matchedSet = new Set(found);
          const top = found.filter(el => {
            let p = el.parentElement;
            while (p && p !== doc) {
              if (matchedSet.has(p)) return false;
              p = p.parentElement;
            }
            return true;
          });
          if (top.length > bestTurns.length) {
            bestTurns = top;
          }
        }

        for (let i = 0; i < bestTurns.length; i++) {
          const turnEl = bestTurns[i];
          const innerRoleEl = turnEl.querySelector?.('[data-message-author-role]');
          const roleAttr = turnEl.getAttribute?.('data-message-author-role') ||
            turnEl.getAttribute?.('data-turn') ||
            innerRoleEl?.getAttribute?.('data-message-author-role');
          const role = (roleAttr === 'user' || roleAttr === 'assistant')
            ? roleAttr
            : (turnEl.querySelector?.('[data-testid="user-message"]') ? 'user' : 'assistant');

          const contentEl = turnEl.querySelector?.('.markdown') ||
            turnEl.querySelector?.('.whitespace-pre-wrap') ||
            turnEl.querySelector?.('div[class*="prose"]') ||
            turnEl;

          const blocks = this.parseElement(contentEl);
          if (blocks.length === 0) continue;

          const idEl = turnEl.getAttribute?.('data-message-id') ? turnEl : turnEl.querySelector?.('[data-message-id]');
          const id = idEl?.getAttribute?.('data-message-id') ||
            turnEl.getAttribute?.('data-testid') ||
            turnEl.getAttribute?.('id') ||
            `chatgpt-dom-${i}-${role}`;
          const isStreaming = Boolean(
            turnEl.classList?.contains?.('result-streaming') ||
            turnEl.querySelector?.('.result-streaming')
          );

          messages.push(createMessage({
            id,
            role,
            createdAt: null,
            blocks,
            isStreaming
          }));
        }
      }
    }

    const result = createConversationExportData({
      conversationId: options.conversationId || null,
      title: options.title || `${provider} Conversation`,
      provider,
      model: options.model || null,
      source: options.source === 'api' ? 'api' : 'dom',
      exportedAt: Date.now(),
      messages
    });

    if (typeof options.isPartial === 'boolean') {
      result.isPartial = options.isPartial;
    }
    return result;
  }
}
