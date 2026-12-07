/**
 * Context Monitor - PDF Exporter
 *
 * Converts normalized ConversationExportData into a PDF document using `pdfmake`
 * (default Roboto font) passed in by the caller.
 * 100% pure, headless, and DOM-free.
 */

import { resolveExportMeta } from './types.js';
import { buildTableMatrix } from './table-matrix.js';

const SUPPORTED_PUNCTUATION = new Set([
  '\u201C', // “
  '\u201D', // ”
  '\u2018', // ‘
  '\u2019', // ’
  '\u2014', // —
  '\u2013', // –
  '\u2022', // •
  '\u2026', // …
  '\u00B0', // °
  '\u00B1', // ±
  '\u00D7', // ×
  '\u00F7', // ÷
  '\u20AC', // €
  '\u00A3', // £
  '\u00A5'  // ¥
]);

/**
 * Replaces characters outside Roboto's supported Latin/punctuation range with `?`
 * and increments `counter.count` for each replaced code point.
 *
 * @param {*} text
 * @param {{ count: number }} counter
 * @returns {string}
 */
export function sanitizePdfText(text, counter = { count: 0 }) {
  if (text === null || text === undefined) return '';
  const str = String(text);
  let out = '';

  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (
      cp === 0x09 ||
      cp === 0x0a ||
      cp === 0x0d ||
      (cp >= 0x20 && cp <= 0x024f) ||
      SUPPORTED_PUNCTUATION.has(ch)
    ) {
      out += ch;
    } else {
      out += '?';
      counter.count++;
    }
  }

  return out;
}

/**
 * Recursively builds pdfmake list structures (`ul` / `ol`) supporting nested items.
 * @param {Array<import('./types.js').ListItem>} items
 * @param {boolean} ordered
 * @param {{ count: number }} counter
 * @returns {object}
 */
function buildPdfList(items, ordered, counter) {
  const key = ordered ? 'ol' : 'ul';
  const entries = [];

  for (const item of items) {
    if (typeof item === 'string' || typeof item === 'number') {
      entries.push(sanitizePdfText(String(item).trim(), counter));
    } else if (item && typeof item === 'object') {
      const text = sanitizePdfText(String(item.text || '').trim(), counter);
      const subItems = Array.isArray(item.items)
        ? item.items
        : (Array.isArray(item.children) ? item.children : []);
      if (subItems.length > 0) {
        const subOrdered = item.ordered !== undefined ? Boolean(item.ordered) : ordered;
        entries.push({
          stack: [
            text || ' ',
            buildPdfList(subItems, subOrdered, counter)
          ]
        });
      } else {
        entries.push(text);
      }
    }
  }

  return {
    [key]: entries,
    margin: [0, 2, 0, 6]
  };
}

/**
 * Formats a single Block into pdfmake content node(s).
 * @param {import('./types.js').Block} block
 * @param {{ count: number }} counter
 * @returns {Array<object>}
 */
function formatBlockToPdf(block, counter) {
  if (!block || typeof block !== 'object') return [];
  const s = (val) => sanitizePdfText(val, counter);

  switch (block.type) {
    case 'paragraph': {
      const txt = s(String(block.text || '').trim());
      return txt ? [{ text: txt, margin: [0, 0, 0, 6] }] : [];
    }

    case 'heading': {
      const lvl = Math.max(1, Math.min(6, Math.round(Number(block.level) || 1)));
      const sizes = [16, 14, 12.5, 11.5, 10.5, 10];
      const txt = s(String(block.text || '').trim());
      return [{
        text: txt,
        fontSize: sizes[lvl - 1] || 11,
        bold: true,
        margin: [0, 8, 0, 4]
      }];
    }

    case 'code': {
      const code = s(String(block.code || ''));
      const lang = s(String(block.language || '').trim());
      const out = [];
      if (lang) {
        out.push({ text: lang, fontSize: 8.5, bold: true, color: '#475569', margin: [0, 4, 0, 2] });
      }
      out.push({
        table: {
          widths: ['*'],
          body: [[{ text: code || ' ', fontSize: 8.5, color: '#0F172A', margin: [6, 5, 6, 5] }]]
        },
        layout: {
          fillColor: () => '#F1F5F9',
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1'
        },
        margin: [0, 0, 0, 8]
      });
      return out;
    }

    case 'table': {
      const matrix = buildTableMatrix(block);
      if (matrix.headers.length === 0 && matrix.rows.length === 0) return [];

      const out = [];
      if (matrix.caption) {
        out.push({
          text: s(`Table: ${matrix.caption}`),
          italics: true,
          fontSize: 9,
          color: '#475569',
          margin: [0, 4, 0, 2]
        });
      }

      const headerCells = matrix.headers.map(h => ({
        text: s(h),
        bold: true,
        fontSize: 9,
        fillColor: '#E2E8F0'
      }));
      const bodyRows = matrix.rows.map(row =>
        row.map(cell => ({ text: s(cell), fontSize: 9 }))
      );

      out.push({
        table: {
          headerRows: 1,
          widths: matrix.headers.map(() => '*'),
          body: [headerCells, ...bodyRows]
        },
        layout: 'lightHorizontalLines',
        margin: [0, 2, 0, 8]
      });
      return out;
    }

    case 'list': {
      const items = Array.isArray(block.items) ? block.items : [];
      if (items.length === 0) return [];
      return [buildPdfList(items, Boolean(block.ordered), counter)];
    }

    case 'blockquote': {
      const txt = s(String(block.text || '').trim());
      if (!txt) return [];
      return [{
        text: txt,
        italics: true,
        color: '#475569',
        margin: [12, 2, 0, 6]
      }];
    }

    case 'attachment': {
      const name = s(String(block.name || 'Attachment').trim());
      const out = [{
        text: `Attachment: ${name}`,
        bold: true,
        fontSize: 9.5,
        margin: [0, 2, 0, 2]
      }];
      if (block.extractedText && block.extractedText.trim()) {
        out.push({
          text: s(block.extractedText.trim()),
          fontSize: 9,
          color: '#475569',
          margin: [12, 0, 0, 6]
        });
      }
      return out;
    }

    case 'image': {
      const alt = s(String(block.alt || '').trim());
      const src = s(String(block.src || '').trim());
      const label = src ? `[Image: ${alt || src}] (${src})` : `[Image: ${alt || 'unavailable'}]`;
      return [{ text: label, italics: true, color: '#475569', margin: [0, 2, 0, 6] }];
    }

    case 'math': {
      const tex = s(String(block.tex || '').trim());
      if (!tex) return [];
      const formatted = block.display === false ? `$${tex}$` : `$$${tex}$$`;
      return [{ text: formatted, fontSize: 9.5, color: '#1E293B', margin: [0, 2, 0, 6] }];
    }

    case 'footnote': {
      const num = Math.max(1, Math.round(Number(block.number) || 1));
      const title = s(String(block.title || '').trim());
      const url = s(String(block.url || '').trim());
      let refText = '';
      if (title && url) refText = `[${num}] ${title} (${url})`;
      else if (url) refText = `[${num}] ${url}`;
      else if (title) refText = `[${num}] ${title}`;
      return refText ? [{ text: refText, fontSize: 8.5, color: '#475569', margin: [0, 1, 0, 3] }] : [];
    }

    case 'artifact': {
      const title = s(String(block.title || '').trim());
      const url = s(String(block.url || '').trim());
      let text = 'Artifact (details unavailable)';
      if (title && url) text = `Artifact: ${title} (${url})`;
      else if (title) text = `Artifact: ${title}`;
      else if (url) text = `Artifact: ${url}`;
      return [{ text, italics: true, color: '#334155', margin: [8, 2, 0, 6] }];
    }

    case 'unknown': {
      const summary = s(block.summary || block.rawType || 'Unsupported content block');
      const out = [{
        text: `[Unsupported block: ${summary}]`,
        bold: true,
        color: '#B45309',
        margin: [0, 2, 0, 4]
      }];
      if (block.rawSnippet) {
        out.push({
          text: s(String(block.rawSnippet)),
          fontSize: 8.5,
          margin: [8, 0, 0, 6]
        });
      }
      return out;
    }

    default:
      return [];
  }
}

/**
 * Exports ConversationExportData to a PDF binary buffer via pdfmake.
 *
 * @param {import('./types.js').ConversationExportData} data
 * @param {Object} libs
 * @param {object} libs.pdfMake Loaded `pdfmake` instance
 * @param {object} [libs.vfsFonts] Virtual filesystem font map (`Roboto-*.ttf`)
 * @returns {Promise<{ bytes: Uint8Array, replacedChars: number }>}
 */
export async function toPdf(data, { pdfMake, vfsFonts } = {}) {
  if (!pdfMake || typeof pdfMake.createPdf !== 'function') {
    throw new Error('toPdf requires a valid pdfMake instance');
  }

  if (vfsFonts) {
    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfsFonts);
    } else {
      pdfMake.vfs = vfsFonts;
    }
  }

  const counter = { count: 0 };
  const s = (val) => sanitizePdfText(val, counter);

  const messages = Array.isArray(data?.messages) ? data.messages : [];
  const title = s(data?.title || 'Conversation Export');
  const meta = resolveExportMeta(data);
  const parsedDate = data?.exportedAt ? new Date(data.exportedAt) : new Date();
  const dateStr = (Number.isFinite(parsedDate.getTime()) ? parsedDate : new Date())
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19) + ' UTC';

  const content = [
    { text: `Chat Export: ${title}`, fontSize: 18, bold: true, margin: [0, 0, 0, 6] },
    { text: s(`Provider: ${meta.provider} | Model: ${meta.model}`), fontSize: 9.5, color: '#475569', margin: [0, 0, 0, 2] },
    { text: s(`Exported: ${dateStr} | Messages: ${messages.length}`), fontSize: 9.5, color: '#475569', margin: [0, 0, 0, 2] },
    { text: s(`Source: ${meta.sourceLabel} | Evidence: ${meta.evidenceType}`), fontSize: 9.5, color: '#475569', margin: [0, 0, 0, 12] }
  ];

  if (messages.length === 0) {
    content.push({ text: '(No messages in this conversation)', italics: true, color: '#64748B' });
  } else {
    for (const msg of messages) {
      const role = msg.role || 'assistant';
      let roleLabel = 'Assistant';
      if (role === 'user') roleLabel = 'User';
      else if (role === 'system') roleLabel = 'System';
      else if (role === 'tool') roleLabel = 'Tool Output';

      let timeLabel = '';
      if (typeof msg.createdAt === 'number' && Number.isFinite(msg.createdAt)) {
        const msgDate = new Date(msg.createdAt);
        if (Number.isFinite(msgDate.getTime())) {
          timeLabel = ` - ${msgDate.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
        }
      }

      content.push({
        text: s(`${roleLabel}${timeLabel}`),
        fontSize: 12.5,
        bold: true,
        color: '#0F172A',
        margin: [0, 10, 0, 4]
      });

      const blocks = Array.isArray(msg.blocks) ? msg.blocks : [];
      for (const block of blocks) {
        content.push(...formatBlockToPdf(block, counter));
      }
    }
  }

  const docDefinition = {
    defaultStyle: {
      font: 'Roboto',
      fontSize: 10,
      lineHeight: 1.35
    },
    content
  };

  const pdfDoc = pdfMake.createPdf(docDefinition);
  const rawBuf = await pdfDoc.getBuffer();
  const bytes = rawBuf instanceof Uint8Array ? rawBuf : new Uint8Array(rawBuf);

  return {
    bytes,
    replacedChars: counter.count
  };
}
