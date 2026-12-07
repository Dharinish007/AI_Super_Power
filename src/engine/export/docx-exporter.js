/**
 * Context Monitor - DOCX Exporter
 *
 * Converts normalized ConversationExportData into a Microsoft Word (.docx)
 * document using the `docx` library passed in by the caller.
 * 100% pure, headless, and DOM-free.
 */

import { resolveExportMeta } from './types.js';
import { buildTableMatrix } from './table-matrix.js';

/**
 * Splits a string into TextRuns, handling basic inline **bold** and `code` spans.
 * @param {string} text
 * @param {object} docxLib
 * @returns {Array<object>}
 */
function parseInlineRuns(text, docxLib) {
  const { TextRun } = docxLib;
  const str = String(text || '');
  if (!str) return [new TextRun('')];

  const runs = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match;

  while ((match = tokenRe.exec(str)) !== null) {
    if (match.index > lastIdx) {
      runs.push(new TextRun(str.slice(lastIdx, match.index)));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(new TextRun({ text: token.slice(2, -2), bold: true }));
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(new TextRun({ text: token.slice(1, -1), font: 'Courier New', size: 20 }));
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < str.length) {
    runs.push(new TextRun(str.slice(lastIdx)));
  }

  return runs.length > 0 ? runs : [new TextRun('')];
}

/**
 * Recursively converts nested ListItem[] into docx Paragraph[] with indentation.
 * @param {Array<import('./types.js').ListItem>} items
 * @param {boolean} ordered
 * @param {number} level
 * @param {object} docxLib
 * @returns {Array<object>}
 */
function buildListParagraphs(items, ordered, level, docxLib) {
  const { Paragraph, TextRun } = docxLib;
  const out = [];
  const indentTwips = (level + 1) * 360;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const prefix = ordered ? `${i + 1}. ` : '• ';

    if (typeof item === 'string' || typeof item === 'number') {
      out.push(new Paragraph({
        indent: { left: indentTwips },
        spacing: { after: 60 },
        children: [
          new TextRun({ text: prefix, bold: ordered }),
          ...parseInlineRuns(String(item).trim(), docxLib)
        ]
      }));
    } else if (item && typeof item === 'object') {
      const text = String(item.text || '').trim();
      out.push(new Paragraph({
        indent: { left: indentTwips },
        spacing: { after: 60 },
        children: [
          new TextRun({ text: prefix, bold: ordered }),
          ...parseInlineRuns(text, docxLib)
        ]
      }));
      const subItems = Array.isArray(item.items)
        ? item.items
        : (Array.isArray(item.children) ? item.children : []);
      if (subItems.length > 0) {
        const subOrdered = item.ordered !== undefined ? Boolean(item.ordered) : ordered;
        out.push(...buildListParagraphs(subItems, subOrdered, level + 1, docxLib));
      }
    }
  }

  return out;
}

/**
 * Converts a single Block into docx Paragraph/Table children.
 * @param {import('./types.js').Block} block
 * @param {object} docxLib
 * @returns {Array<object>}
 */
function formatBlockToDocx(block, docxLib) {
  if (!block || typeof block !== 'object') return [];
  const {
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    ShadingType
  } = docxLib;

  const headingMap = [
    HeadingLevel.HEADING_1,
    HeadingLevel.HEADING_2,
    HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4,
    HeadingLevel.HEADING_5,
    HeadingLevel.HEADING_6
  ];

  switch (block.type) {
    case 'paragraph': {
      const txt = String(block.text || '').trim();
      if (!txt) return [];
      return [new Paragraph({
        spacing: { after: 120 },
        children: parseInlineRuns(txt, docxLib)
      })];
    }

    case 'heading': {
      const lvl = Math.max(1, Math.min(6, Math.round(Number(block.level) || 1)));
      const txt = String(block.text || '').trim();
      return [new Paragraph({
        heading: headingMap[lvl - 1] || HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 80 },
        children: [new TextRun(txt)]
      })];
    }

    case 'code': {
      const code = String(block.code || '');
      const lang = String(block.language || '').trim();
      const out = [];
      if (lang) {
        out.push(new Paragraph({
          spacing: { before: 80, after: 20 },
          children: [new TextRun({ text: lang, bold: true, size: 18, color: '475569' })]
        }));
      }
      const lines = code.split(/\r\n|\r|\n/);
      const runs = [];
      for (let i = 0; i < lines.length; i++) {
        runs.push(new TextRun({
          text: lines[i],
          font: 'Courier New',
          size: 19,
          break: i > 0 ? 1 : 0
        }));
      }
      out.push(new Paragraph({
        spacing: { after: 120 },
        shading: ShadingType ? { type: ShadingType.CLEAR, fill: 'F1F5F9' } : undefined,
        children: runs
      }));
      return out;
    }

    case 'table': {
      const matrix = buildTableMatrix(block);
      if (matrix.headers.length === 0 && matrix.rows.length === 0) return [];

      const out = [];
      if (matrix.caption) {
        out.push(new Paragraph({
          spacing: { after: 60 },
          children: [new TextRun({ text: `Table: ${matrix.caption}`, italics: true, color: '475569' })]
        }));
      }

      const headerRow = new TableRow({
        tableHeader: true,
        children: matrix.headers.map(h => new TableCell({
          shading: ShadingType ? { type: ShadingType.CLEAR, fill: 'E2E8F0' } : undefined,
          children: [new Paragraph({
            children: [new TextRun({ text: String(h || ''), bold: true, size: 20 })]
          })]
        }))
      });

      const bodyRows = matrix.rows.map(row => new TableRow({
        children: row.map(cell => new TableCell({
          children: [new Paragraph({
            children: [new TextRun({ text: String(cell ?? ''), size: 20 })]
          })]
        }))
      }));

      out.push(new Table({
        width: WidthType ? { size: 100, type: WidthType.PERCENTAGE } : undefined,
        rows: [headerRow, ...bodyRows]
      }));
      out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      return out;
    }

    case 'list': {
      const items = Array.isArray(block.items) ? block.items : [];
      if (items.length === 0) return [];
      const paragraphs = buildListParagraphs(items, Boolean(block.ordered), 0, docxLib);
      paragraphs.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
      return paragraphs;
    }

    case 'blockquote': {
      const txt = String(block.text || '').trim();
      if (!txt) return [];
      return [new Paragraph({
        indent: { left: 360 },
        border: BorderStyle ? {
          left: { color: '94A3B8', space: 8, style: BorderStyle.SINGLE, size: 12 }
        } : undefined,
        spacing: { after: 120 },
        children: [new TextRun({ text: txt, italics: true, color: '475569' })]
      })];
    }

    case 'attachment': {
      const name = String(block.name || 'Attachment').trim();
      const out = [new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({ text: 'Attachment: ', bold: true }),
          new TextRun({ text: name, font: 'Courier New', size: 20 })
        ]
      })];
      if (block.extractedText && block.extractedText.trim()) {
        out.push(new Paragraph({
          indent: { left: 360 },
          spacing: { after: 120 },
          children: [new TextRun({ text: block.extractedText.trim(), size: 20, color: '475569' })]
        }));
      }
      return out;
    }

    case 'image': {
      const alt = String(block.alt || '').trim();
      const src = String(block.src || '').trim();
      const label = src ? `[Image: ${alt || src}] (${src})` : `[Image: ${alt || 'unavailable'}]`;
      return [new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: label, italics: true, color: '475569' })]
      })];
    }

    case 'math': {
      const tex = String(block.tex || '').trim();
      if (!tex) return [];
      const formatted = block.display === false ? `$${tex}$` : `$$${tex}$$`;
      return [new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: formatted, font: 'Courier New', size: 20 })]
      })];
    }

    case 'footnote': {
      const num = Math.max(1, Math.round(Number(block.number) || 1));
      const title = String(block.title || '').trim();
      const url = String(block.url || '').trim();
      let refText = '';
      if (title && url) refText = `[${num}] ${title} (${url})`;
      else if (url) refText = `[${num}] ${url}`;
      else if (title) refText = `[${num}] ${title}`;
      if (!refText) return [];
      return [new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: refText, size: 18, color: '475569' })]
      })];
    }

    case 'artifact': {
      const title = String(block.title || '').trim();
      const url = String(block.url || '').trim();
      let text = 'Artifact (details unavailable)';
      if (title && url) text = `Artifact: ${title} (${url})`;
      else if (title) text = `Artifact: ${title}`;
      else if (url) text = `Artifact: ${url}`;
      return [new Paragraph({
        indent: { left: 240 },
        spacing: { after: 100 },
        children: [new TextRun({ text, italics: true, color: '334155' })]
      })];
    }

    case 'unknown': {
      const summary = block.summary || block.rawType || 'Unsupported content block';
      const out = [new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: `[Unsupported block: ${summary}]`, bold: true, color: 'B45309' })]
      })];
      if (block.rawSnippet) {
        out.push(new Paragraph({
          indent: { left: 240 },
          spacing: { after: 100 },
          children: [new TextRun({ text: String(block.rawSnippet), font: 'Courier New', size: 18 })]
        }));
      }
      return out;
    }

    default:
      return [];
  }
}

/**
 * Exports ConversationExportData to a Word (.docx) binary buffer.
 *
 * @param {import('./types.js').ConversationExportData} data
 * @param {object} docxLib Loaded `docx` module/global
 * @returns {Promise<Uint8Array>}
 */
export async function toDocx(data, docxLib) {
  if (!docxLib || !docxLib.Document || !docxLib.Packer) {
    throw new Error('toDocx requires a valid docx library instance');
  }

  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = docxLib;
  const messages = Array.isArray(data?.messages) ? data.messages : [];
  const title = data?.title || 'Conversation Export';
  const meta = resolveExportMeta(data);
  const parsedDate = data?.exportedAt ? new Date(data.exportedAt) : new Date();
  const dateStr = (Number.isFinite(parsedDate.getTime()) ? parsedDate : new Date())
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19) + ' UTC';

  const children = [
    new Paragraph({
      heading: HeadingLevel.TITLE || HeadingLevel.HEADING_1,
      spacing: { after: 120 },
      children: [new TextRun(`Chat Export: ${title}`)]
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun(`Provider: ${meta.provider} | Model: ${meta.model}`)]
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun(`Exported: ${dateStr} | Messages: ${messages.length}`)]
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [new TextRun(`Source: ${meta.sourceLabel} | Evidence: ${meta.evidenceType}`)]
    })
  ];

  if (messages.length === 0) {
    children.push(new Paragraph({
      children: [new TextRun({ text: '(No messages in this conversation)', italics: true })]
    }));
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
          timeLabel = ` · ${msgDate.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
        }
      }

      children.push(new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 100 },
        children: [new TextRun(`${roleLabel}${timeLabel}`)]
      }));

      const blocks = Array.isArray(msg.blocks) ? msg.blocks : [];
      for (const block of blocks) {
        children.push(...formatBlockToDocx(block, docxLib));
      }
    }
  }

  const doc = new Document({
    sections: [{ children }]
  });

  if (typeof Packer.toArrayBuffer === 'function') {
    const ab = await Packer.toArrayBuffer(doc);
    return new Uint8Array(ab);
  }
  const buf = await Packer.toBuffer(doc);
  return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
}
