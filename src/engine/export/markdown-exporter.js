/**
 * Context Monitor - Markdown Exporter
 *
 * Converts normalized ConversationExportData into GitHub Flavored Markdown (GFM).
 * Features:
 * - Dynamic code fence scaling for code blocks containing backticks.
 * - Table normalization: escapes pipe characters, replaces newlines with <br>, and pads jagged rows.
 * - Visible warning blockquotes for unsupported blocks (never dropped).
 * - Comprehensive conversation header with title, provider, model, timestamp, and message count.
 * - 100% pure, headless, and DOM-free.
 */

import { resolveExportMeta } from './types.js';
import { escapeMarkdownCell, matrixToMarkdown } from './table-matrix.js';

/**
 * Escapes table cell contents for Markdown compatibility.
 * Replaces newlines with <br> and escapes pipe characters.
 * @param {string} text
 * @returns {string}
 */
export function escapeTableCell(text) {
  return escapeMarkdownCell(text);
}

/**
 * Recursively formats list items (flat strings or nested item objects) into Markdown.
 * @param {Array<import('./types.js').ListItem>} items
 * @param {boolean} ordered
 * @param {number} [indent=0]
 * @returns {string[]}
 */
function formatListItems(items, ordered, indent = 0) {
  const lines = [];
  const pad = '  '.repeat(indent);
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const prefix = ordered ? `${idx + 1}.` : '-';
    if (typeof item === 'string' || typeof item === 'number') {
      lines.push(`${pad}${prefix} ${String(item).trim()}`);
    } else if (item && typeof item === 'object') {
      const text = String(item.text || '').trim();
      lines.push(text ? `${pad}${prefix} ${text}` : `${pad}${prefix}`);
      const subItems = Array.isArray(item.items) ? item.items : (Array.isArray(item.children) ? item.children : []);
      if (subItems.length > 0) {
        const subOrdered = item.ordered !== undefined ? Boolean(item.ordered) : ordered;
        lines.push(...formatListItems(subItems, subOrdered, indent + 1));
      }
    }
  }
  return lines;
}

/**
 * Calculates a fence string (``` or ```` etc.) that cannot collide with backticks in code.
 * @param {string} code
 * @returns {string}
 */
export function calculateCodeFence(code) {
  const matches = String(code || '').match(/`+/g);
  if (!matches) return '```';
  const maxLen = matches.reduce((max, m) => Math.max(max, m.length), 0);
  return '`'.repeat(Math.max(3, maxLen + 1));
}

/**
 * Formats a single Block into Markdown.
 * @param {import('./types.js').Block} block
 * @returns {string}
 */
export function formatBlockToMarkdown(block) {
  if (!block || typeof block !== 'object') return '';

  switch (block.type) {
    case 'paragraph': {
      const txt = String(block.text || '').trim();
      return txt ? `${txt}\n\n` : '';
    }

    case 'heading': {
      const lvl = Math.max(1, Math.min(6, Math.round(Number(block.level) || 1)));
      const hashes = '#'.repeat(lvl);
      const txt = String(block.text || '').trim();
      return `${hashes} ${txt}\n\n`;
    }

    case 'code': {
      const code = String(block.code || '');
      const fence = calculateCodeFence(code);
      const lang = (block.language || '').trim();
      return `${fence}${lang}\n${code}\n${fence}\n\n`;
    }

    case 'table': {
      return matrixToMarkdown(block);
    }

    case 'list': {
      const items = Array.isArray(block.items) ? block.items : [];
      if (items.length === 0) return '';
      const lines = formatListItems(items, Boolean(block.ordered), 0);
      return lines.length > 0 ? `${lines.join('\n')}\n\n` : '';
    }

    case 'blockquote': {
      const txt = String(block.text || '').trim();
      if (!txt) return '';
      const lines = txt.split('\n').map(l => `> ${l}`);
      return `${lines.join('\n')}\n\n`;
    }

    case 'attachment': {
      const name = String(block.name || 'Attachment').trim();
      let res = `📎 **Attachment:** \`${name}\`\n`;
      if (block.extractedText && block.extractedText.trim()) {
        const quoteLines = block.extractedText.trim().split('\n').map(l => `> ${l}`);
        res += `> *Extracted Content:*\n${quoteLines.join('\n')}\n`;
      }
      return `${res}\n`;
    }

    case 'image': {
      const alt = String(block.alt || '').trim();
      const src = String(block.src || '').trim();
      if (!src) return alt ? `*[Image: ${alt}]*\n\n` : '';
      return `![${alt}](${src})\n\n`;
    }

    case 'math': {
      const tex = String(block.tex || '').trim();
      if (!tex) return '';
      if (block.display === false) {
        return `$${tex}$\n\n`;
      }
      return `$$\n${tex}\n$$\n\n`;
    }

    case 'footnote': {
      const num = Math.max(1, Math.round(Number(block.number) || 1));
      const title = String(block.title || '').trim();
      const url = String(block.url || '').trim();
      if (title && url) {
        return `[^${num}]: [${title}](${url})\n\n`;
      }
      if (url) {
        return `[^${num}]: ${url}\n\n`;
      }
      if (title) {
        return `[^${num}]: ${title}\n\n`;
      }
      return '';
    }

    case 'artifact': {
      const title = String(block.title || '').trim();
      const url = String(block.url || '').trim();
      if (title && url) {
        return `> Artifact: ${title} (${url})\n\n`;
      }
      if (title) {
        return `> Artifact: ${title}\n\n`;
      }
      if (url) {
        return `> Artifact: ${url}\n\n`;
      }
      return `> Artifact (details unavailable)\n\n`;
    }

    case 'unknown': {
      const summary = block.summary || block.rawType || 'Unsupported content block';
      const snippet = block.rawSnippet ? `\n> \`\`\`\n> ${block.rawSnippet.replace(/\n/g, '\n> ')}\n> \`\`\`` : '';
      return `> ⚠️ **[Unsupported block: ${summary}]**${snippet}\n\n`;
    }

    default:
      return '';
  }
}

/**
 * Converts a normalized ConversationExportData container into a Markdown string.
 * @param {import('./types.js').ConversationExportData} data
 * @param {Object} [options]
 * @param {boolean} [options.includeHeader=true] Whether to include the conversation metadata header
 * @param {boolean} [options.includeTimestamps=true] Whether to show turn timestamps if present
 * @returns {string} GitHub Flavored Markdown document
 */
export function toMarkdown(data, options = {}) {
  const includeHeader = options.includeHeader !== false;
  const includeTimestamps = options.includeTimestamps !== false;

  const messages = Array.isArray(data?.messages) ? data.messages : [];
  const parts = [];

  // 1. Conversation Header
  if (includeHeader) {
    const title = data?.title || 'Conversation Export';
    const meta = resolveExportMeta(data);
    const parsedExportDate = data?.exportedAt ? new Date(data.exportedAt) : new Date();
    const dateStr = (Number.isFinite(parsedExportDate.getTime()) ? parsedExportDate : new Date()).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

    parts.push(`# Chat Export: ${title}`);
    parts.push(`- **Provider:** ${meta.provider}`);
    parts.push(`- **Model:** ${meta.model}`);
    parts.push(`- **Exported:** ${dateStr}`);
    parts.push(`- **Messages:** ${messages.length}`);
    parts.push(`- **Source:** ${meta.sourceLabel}`);
    parts.push(`- **Evidence:** ${meta.evidenceType}`);
    parts.push('\n---\n');
  }

  // 2. Empty Chat Check
  if (messages.length === 0) {
    parts.push('*(No messages in this conversation)*\n');
    return parts.join('\n');
  }

  // 3. Messages Sequence
  for (let idx = 0; idx < messages.length; idx++) {
    const msg = messages[idx];
    const role = msg.role || 'assistant';
    let roleLabel = '🤖 Assistant';
    if (role === 'user') roleLabel = '👤 User';
    else if (role === 'system') roleLabel = '⚙️ System';
    else if (role === 'tool') roleLabel = '🔧 Tool Output';

    let timeLabel = '';
    if (includeTimestamps && typeof msg.createdAt === 'number' && Number.isFinite(msg.createdAt)) {
      const msgDate = new Date(msg.createdAt);
      if (Number.isFinite(msgDate.getTime())) {
        timeLabel = ` · *${msgDate.toISOString().replace('T', ' ').slice(0, 19)} UTC*`;
      }
    }

    parts.push(`### ${roleLabel}${timeLabel}\n`);

    const blocks = Array.isArray(msg.blocks) ? msg.blocks : [];
    for (const block of blocks) {
      parts.push(formatBlockToMarkdown(block));
    }

    // Divider between messages (except the last one)
    if (idx < messages.length - 1) {
      parts.push('---\n');
    }
  }

  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
