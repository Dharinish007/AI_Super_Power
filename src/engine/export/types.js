/**
 * Context Monitor - Chat Export Types and Contracts
 *
 * Defines the canonical normalized data model for conversation exports.
 * Completely headless, DOM-free, and platform-agnostic.
 *
 * @typedef {'user'|'assistant'|'system'|'tool'} MessageRole
 *
 * @typedef {'paragraph'|'heading'|'code'|'table'|'list'|'blockquote'|'attachment'|'image'|'footnote'|'artifact'|'math'|'unknown'} BlockType
 *
 * @typedef {Object} ParagraphBlock
 * @property {'paragraph'} type
 * @property {string} text
 *
 * @typedef {Object} HeadingBlock
 * @property {'heading'} type
 * @property {1|2|3|4|5|6} level
 * @property {string} text
 *
 * @typedef {Object} CodeBlock
 * @property {'code'} type
 * @property {string} code
 * @property {string} [language]
 * @property {string} [filename]
 *
 * @typedef {Object} TableCell
 * @property {string} text
 * @property {number} [rowSpan]
 * @property {number} [colSpan]
 *
 * @typedef {Object} TableMatrix
 * @property {string[]} headers
 * @property {string[][]} [headerRows]
 * @property {string[][]} rows
 * @property {number} colCount
 * @property {string|null} [caption]
 *
 * @typedef {Object} TableBlock
 * @property {'table'} type
 * @property {string[]} headers
 * @property {string[][]} rows
 * @property {Array<Array<string|TableCell>>} [headerRows]
 * @property {Array<Array<string|TableCell>>} [rawRows]
 * @property {TableMatrix} [matrix]
 * @property {string} [caption]
 *
 * @typedef {Object} NestedListItem
 * @property {string} text
 * @property {boolean} [ordered]
 * @property {ListItem[]} [items]
 *
 * @typedef {string|NestedListItem} ListItem
 *
 * @typedef {Object} ListBlock
 * @property {'list'} type
 * @property {boolean} ordered
 * @property {ListItem[]} items
 *
 * @typedef {Object} BlockquoteBlock
 * @property {'blockquote'} type
 * @property {string} text
 *
 * @typedef {Object} AttachmentBlock
 * @property {'attachment'} type
 * @property {string} name
 * @property {string} [mimeType]
 * @property {string} [extractedText]
 * @property {boolean} [hasUnknownContent]
 *
 * @typedef {Object} ImageBlock
 * @property {'image'} type
 * @property {string} alt
 * @property {string} src
 *
 * @typedef {Object} FootnoteBlock
 * @property {'footnote'} type
 * @property {number} number
 * @property {string} title
 * @property {string} url
 *
 * @typedef {Object} ArtifactBlock
 * @property {'artifact'} type
 * @property {string} title
 * @property {string} url
 *
 * @typedef {Object} MathBlock
 * @property {'math'} type
 * @property {string} tex
 * @property {boolean} [display]
 *
 * @typedef {Object} UnknownBlock
 * @property {'unknown'} type
 * @property {string} [rawType]
 * @property {string} summary
 * @property {string} [rawSnippet]
 *
 * @typedef {ParagraphBlock|HeadingBlock|CodeBlock|TableBlock|ListBlock|BlockquoteBlock|AttachmentBlock|ImageBlock|FootnoteBlock|ArtifactBlock|MathBlock|UnknownBlock} Block
 *
 * @typedef {Object} Message
 * @property {string} id
 * @property {MessageRole} role
 * @property {number|null} createdAt
 * @property {string|null} [model]
 * @property {Block[]} blocks
 * @property {boolean} [isStreaming]
 *
 * @typedef {Object} ConversationExportData
 * @property {string|null} conversationId
 * @property {string} title
 * @property {'Claude'|'Gemini'|'ChatGPT'} provider
 * @property {string|null} model
 * @property {'api'|'dom'} source
 * @property {number} exportedAt
 * @property {Message[]} messages
 */

/**
 * Creates a ParagraphBlock.
 * @param {string} text
 * @returns {ParagraphBlock}
 */
export function createParagraphBlock(text) {
  return {
    type: 'paragraph',
    text: String(text || '')
  };
}

/**
 * Creates a HeadingBlock.
 * @param {number} level
 * @param {string} text
 * @returns {HeadingBlock}
 */
export function createHeadingBlock(level, text) {
  const lvl = Math.max(1, Math.min(6, Math.round(Number(level) || 1)));
  return {
    type: 'heading',
    level: /** @type {1|2|3|4|5|6} */ (lvl),
    text: String(text || '').trim()
  };
}

/**
 * Creates a CodeBlock.
 * @param {string} code
 * @param {string} [language]
 * @param {string} [filename]
 * @returns {CodeBlock}
 */
export function createCodeBlock(code, language = '', filename = '') {
  return {
    type: 'code',
    code: String(code || ''),
    language: language ? String(language).toLowerCase().trim() : undefined,
    filename: filename ? String(filename).trim() : undefined
  };
}

/**
 * Normalizes a table cell value or cell object to plain text.
 * @param {string|number|TableCell|null|undefined} cell
 * @returns {string}
 */
function cellToText(cell) {
  if (cell && typeof cell === 'object') {
    return String(cell.text ?? cell.value ?? '').trim();
  }
  return String(cell ?? '').trim();
}

/**
 * Checks whether any row contains span-aware cell objects.
 * @param {Array<Array<unknown>>} rows
 * @returns {boolean}
 */
function hasSpanCells(rows) {
  return Array.isArray(rows) && rows.some(
    row => Array.isArray(row) && row.some(c => c && typeof c === 'object')
  );
}

/**
 * Creates a TableBlock.
 * @param {Array<string|TableCell>} headers
 * @param {Array<Array<string|TableCell>>} rows
 * @param {string} [caption]
 * @param {Object} [options]
 * @param {Array<Array<string|TableCell>>} [options.headerRows]
 * @param {Array<Array<string|TableCell>>} [options.rawRows]
 * @param {TableMatrix} [options.matrix]
 * @returns {TableBlock}
 */
export function createTableBlock(headers = [], rows = [], caption = '', options = {}) {
  const normHeaders = Array.isArray(headers) ? headers.map(cellToText) : [];
  const normRows = Array.isArray(rows)
    ? rows.map(r => (Array.isArray(r) ? r.map(cellToText) : []))
    : [];
  const block = {
    type: 'table',
    headers: normHeaders,
    rows: normRows,
    caption: caption ? String(caption).trim() : undefined
  };

  if (Array.isArray(options?.headerRows)) {
    block.headerRows = options.headerRows;
  } else if (Array.isArray(headers) && headers.some(h => h && typeof h === 'object')) {
    block.headerRows = [headers];
  }

  if (Array.isArray(options?.rawRows)) {
    block.rawRows = options.rawRows;
  } else if (hasSpanCells(rows)) {
    block.rawRows = rows;
  }

  if (options?.matrix && typeof options.matrix === 'object') {
    block.matrix = options.matrix;
  }

  return block;
}

/**
 * Recursively normalizes list items (strings or nested item objects).
 * @param {Array<ListItem>} items
 * @returns {ListItem[]}
 */
function normalizeListItems(items) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    if (typeof item === 'string' || typeof item === 'number') {
      out.push(String(item).trim());
    } else if (item && typeof item === 'object') {
      const subItems = normalizeListItems(item.items || item.children);
      const normalized = {
        text: String(item.text || '').trim()
      };
      if (item.ordered !== undefined) {
        normalized.ordered = Boolean(item.ordered);
      }
      if (subItems.length > 0) {
        normalized.items = subItems;
      }
      out.push(normalized);
    }
  }
  return out;
}

/**
 * Creates a ListBlock.
 * @param {ListItem[]} items
 * @param {boolean} [ordered=false]
 * @returns {ListBlock}
 */
export function createListBlock(items = [], ordered = false) {
  return {
    type: 'list',
    ordered: Boolean(ordered),
    items: normalizeListItems(items)
  };
}

/**
 * Creates a BlockquoteBlock.
 * @param {string} text
 * @returns {BlockquoteBlock}
 */
export function createBlockquoteBlock(text) {
  return {
    type: 'blockquote',
    text: String(text || '').trim()
  };
}

/**
 * Creates an AttachmentBlock.
 * @param {string} name
 * @param {string} [extractedText]
 * @param {string} [mimeType]
 * @param {boolean} [hasUnknownContent=false]
 * @returns {AttachmentBlock}
 */
export function createAttachmentBlock(name, extractedText = '', mimeType = '', hasUnknownContent = false) {
  return {
    type: 'attachment',
    name: String(name || 'attachment'),
    mimeType: mimeType ? String(mimeType) : undefined,
    extractedText: extractedText ? String(extractedText) : undefined,
    hasUnknownContent: Boolean(hasUnknownContent)
  };
}

/**
 * Creates an ImageBlock.
 * @param {string|{ src?: string, alt?: string }} src
 * @param {string} [alt='']
 * @returns {ImageBlock}
 */
export function createImageBlock(src, alt = '') {
  if (src && typeof src === 'object') {
    return {
      type: 'image',
      alt: String(src.alt || '').trim(),
      src: String(src.src || '').trim()
    };
  }
  return {
    type: 'image',
    alt: String(alt || '').trim(),
    src: String(src || '').trim()
  };
}

/**
 * Creates a FootnoteBlock.
 * @param {number|{ number?: number, title?: string, url?: string }} number
 * @param {string} [title='']
 * @param {string} [url='']
 * @returns {FootnoteBlock}
 */
export function createFootnoteBlock(number, title = '', url = '') {
  if (number && typeof number === 'object') {
    return {
      type: 'footnote',
      number: Math.max(1, Math.round(Number(number.number) || 1)),
      title: String(number.title || '').trim(),
      url: String(number.url || '').trim()
    };
  }
  return {
    type: 'footnote',
    number: Math.max(1, Math.round(Number(number) || 1)),
    title: String(title || '').trim(),
    url: String(url || '').trim()
  };
}

/**
 * Creates an ArtifactBlock placeholder.
 * @param {string|{ title?: string, url?: string }} [title='']
 * @param {string} [url='']
 * @returns {ArtifactBlock}
 */
export function createArtifactBlock(title = '', url = '') {
  if (title && typeof title === 'object') {
    return {
      type: 'artifact',
      title: String(title.title || '').trim(),
      url: String(title.url || '').trim()
    };
  }
  return {
    type: 'artifact',
    title: String(title || '').trim(),
    url: String(url || '').trim()
  };
}

/**
 * Creates a MathBlock.
 * @param {string|{ tex?: string, display?: boolean }} tex
 * @param {boolean} [display=true]
 * @returns {MathBlock}
 */
export function createMathBlock(tex, display = true) {
  if (tex && typeof tex === 'object') {
    return {
      type: 'math',
      tex: String(tex.tex || '').trim(),
      display: tex.display !== false
    };
  }
  return {
    type: 'math',
    tex: String(tex || '').trim(),
    display: Boolean(display)
  };
}

/**
 * Creates an UnknownBlock. Ensures content is NEVER silently dropped.
 * @param {string} summary Human-readable description
 * @param {string} [rawType] Original raw tag or discriminator
 * @param {string} [rawSnippet] Truncated sample text/code
 * @returns {UnknownBlock}
 */
export function createUnknownBlock(summary, rawType = 'unknown', rawSnippet = '') {
  return {
    type: 'unknown',
    summary: String(summary || 'Unsupported content block'),
    rawType: rawType ? String(rawType) : 'unknown',
    rawSnippet: rawSnippet ? String(rawSnippet).slice(0, 500) : undefined
  };
}

/**
 * Creates a normalized Message.
 * @param {Object} options
 * @param {string} options.id
 * @param {MessageRole} options.role
 * @param {Block[]} [options.blocks]
 * @param {number|null} [options.createdAt]
 * @param {string|null} [options.model]
 * @param {boolean} [options.isStreaming]
 * @returns {Message}
 */
export function createMessage(options) {
  return {
    id: String(options?.id || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    role: options?.role || 'assistant',
    createdAt: typeof options?.createdAt === 'number' ? options.createdAt : null,
    model: options?.model || null,
    blocks: Array.isArray(options?.blocks) ? options.blocks : [],
    isStreaming: Boolean(options?.isStreaming)
  };
}

/**
 * Creates a normalized ConversationExportData container.
 * @param {Object} options
 * @param {string|null} [options.conversationId]
 * @param {string} [options.title]
 * @param {'Claude'|'Gemini'|'ChatGPT'} [options.provider]
 * @param {string|null} [options.model]
 * @param {'api'|'dom'} [options.source]
 * @param {number} [options.exportedAt]
 * @param {Message[]} [options.messages]
 * @returns {ConversationExportData}
 */
export function createConversationExportData(options = {}) {
  return {
    conversationId: options.conversationId || null,
    title: String(options.title || 'Conversation Export').trim(),
    provider: options.provider || 'Claude',
    model: options.model || null,
    source: options.source === 'dom' ? 'dom' : 'api',
    exportedAt: typeof options.exportedAt === 'number' ? options.exportedAt : Date.now(),
    messages: Array.isArray(options.messages) ? options.messages : []
  };
}

/**
 * Validates that an object conforms to ConversationExportData shape.
 * @param {unknown} data
 * @returns {boolean}
 */
export function isConversationExportData(data) {
  if (!data || typeof data !== 'object') return false;
  const d = /** @type {ConversationExportData} */ (data);
  return (
    typeof d.title === 'string' &&
    typeof d.provider === 'string' &&
    (d.source === 'api' || d.source === 'dom') &&
    typeof d.exportedAt === 'number' &&
    Array.isArray(d.messages)
  );
}

const EXPORT_EVIDENCE_TYPES = new Set(['EXACT', 'OBSERVED', 'ESTIMATED', 'UNKNOWN']);

/**
 * Resolves consistent provider, model, source, and evidence labels across all export paths
 * (ExportDialog, side panel Export Chat, and checkpoint export).
 * @param {Object} [meta]
 * @returns {{
 *   provider: string,
 *   model: string,
 *   sourceType: 'api'|'dom'|'unknown',
 *   sourceLabel: string,
 *   evidenceType: 'EXACT'|'OBSERVED'|'ESTIMATED'|'UNKNOWN',
 *   usageEstimated: boolean
 * }}
 */
export function resolveExportMeta(meta = {}) {
  const provider = meta.provider || 'AI Assistant';
  const model = meta.model || 'Unknown';
  const rawSource = String(meta.source || '').toLowerCase();
  const isDom = rawSource === 'dom' || rawSource.startsWith('dom_') || rawSource.startsWith('page text') || meta.isPartial === true;
  const isApi = !isDom && (rawSource === 'api' || rawSource === 'authoritative' || rawSource.startsWith('full conversation'));
  const sourceType = isDom ? 'dom' : (isApi ? 'api' : 'unknown');
  const sourceLabel = sourceType === 'dom'
    ? 'Page Text (DOM Fallback)'
    : (sourceType === 'api' ? 'Authoritative API' : (meta.source ? String(meta.source) : 'Page Text (DOM Fallback)'));

  const explicitEv = EXPORT_EVIDENCE_TYPES.has(meta.evidenceType)
    ? meta.evidenceType
    : (EXPORT_EVIDENCE_TYPES.has(meta.usageEvidenceType) ? meta.usageEvidenceType : null);
  const defaultEv = meta.defaultEvidenceType && EXPORT_EVIDENCE_TYPES.has(meta.defaultEvidenceType)
    ? meta.defaultEvidenceType
    : (sourceType === 'api' || sourceType === 'dom' ? 'OBSERVED' : 'UNKNOWN');
  const evidenceType = explicitEv || defaultEv;

  return {
    provider,
    model,
    sourceType,
    sourceLabel,
    evidenceType,
    usageEstimated: evidenceType !== 'EXACT'
  };
}

/**
 * Counts total blocks and unsupported blocks in export data.
 * @param {ConversationExportData} data
 * @returns {{ totalBlocks: number, unknownBlocks: number, tableCount: number, messageCount: number }}
 */
export function summarizeExportData(data) {
  let totalBlocks = 0;
  let unknownBlocks = 0;
  let tableCount = 0;
  const messages = Array.isArray(data?.messages) ? data.messages : [];
  for (const m of messages) {
    const blocks = Array.isArray(m?.blocks) ? m.blocks : [];
    totalBlocks += blocks.length;
    for (const b of blocks) {
      if (b.type === 'unknown') unknownBlocks++;
      if (b.type === 'table') tableCount++;
    }
  }
  return {
    totalBlocks,
    unknownBlocks,
    tableCount,
    messageCount: messages.length
  };
}
