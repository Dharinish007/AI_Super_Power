/**
 * Context Monitor - Table Extractor for Excel Export
 *
 * Pure, headless module that extracts and normalizes all tabular data
 * from ConversationExportData into structured worksheet datasets.
 *
 * Rules:
 * - Pure JavaScript, DOM-free.
 * - Extracts all TableBlocks across conversation messages in chronological order.
 * - Sheet name resolution:
 *   1. Nearest prior heading in the same message or table caption.
 *   2. Default: "Table 1", "Table 2", etc.
 * - Sheet name sanitization:
 *   - Max 31 characters.
 *   - Strips Excel-forbidden characters: \\ / ? * [ ] :
 *   - Strips leading and trailing single quotes and spaces.
 *   - Deduplicates case-insensitively with suffix " 2", " 3", etc.
 */

import { buildTableMatrix } from './table-matrix.js';

/**
 * Strips forbidden characters and normalizes candidate sheet names for Excel.
 * @param {string} raw
 * @param {number} fallbackIndex
 * @returns {string}
 */
export function sanitizeSheetName(raw, fallbackIndex = 1) {
  if (!raw || typeof raw !== 'string') {
    return `Table ${fallbackIndex}`;
  }

  // Remove forbidden Excel characters: \ / ? * [ ] :
  let cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim();

  // Excel disallows sheet names starting or ending with single quote (')
  cleaned = cleaned.replace(/^'+|'+$/g, '').trim();

  if (!cleaned) {
    return `Table ${fallbackIndex}`;
  }

  // Max 31 characters, then strip any trailing quote exposed by truncation
  if (cleaned.length > 31) {
    cleaned = cleaned.slice(0, 31).trim();
  }
  cleaned = cleaned.replace(/^'+|'+$/g, '').trim();

  return cleaned || `Table ${fallbackIndex}`;
}

/**
 * Deduplicates sheet names against an existing set, respecting the 31-char limit.
 * @param {string} baseName
 * @param {Set<string>} usedNamesLower
 * @returns {string}
 */
export function deduplicateSheetName(baseName, usedNamesLower) {
  let candidate = baseName;
  if (!usedNamesLower.has(candidate.toLowerCase())) {
    usedNamesLower.add(candidate.toLowerCase());
    return candidate;
  }

  let counter = 2;
  while (true) {
    const suffix = ` ${counter}`;
    const maxBaseLen = 31 - suffix.length;
    const truncatedBase = baseName.length > maxBaseLen ? baseName.slice(0, maxBaseLen).trim() : baseName;
    candidate = `${truncatedBase}${suffix}`;

    if (!usedNamesLower.has(candidate.toLowerCase())) {
      usedNamesLower.add(candidate.toLowerCase());
      return candidate;
    }
    counter++;
  }
}

/**
 * Extracts all tables from a conversation export dataset.
 *
 * @param {import('./types.js').ConversationExportData} data
 * @returns {Array<{ sheetName: string, headers: string[], rows: (string|number)[][], sourceMessageIndex: number, caption: string|null }>}
 */
export function toTables(data) {
  const safeData = data || {};
  const messages = Array.isArray(safeData.messages) ? safeData.messages : [];
  const extracted = [];
  const usedNamesLower = new Set();
  let tableCount = 0;

  messages.forEach((msg, msgIdx) => {
    if (!msg || !Array.isArray(msg.blocks)) return;

    let nearestHeading = null;

    msg.blocks.forEach((block) => {
      if (!block || typeof block !== 'object') return;

      if (block.type === 'heading' && block.text) {
        nearestHeading = block.text.trim();
      } else if (block.type === 'table') {
        tableCount++;
        const matrix = buildTableMatrix(block);
        const normHeaders = matrix.headers.length > 0 ? matrix.headers : ['Column 1'];
        const normRows = matrix.rows;

        // Resolve sheet name
        const rawName = block.caption || matrix.caption || nearestHeading || `Table ${tableCount}`;
        const sanitized = sanitizeSheetName(rawName, tableCount);
        const sheetName = deduplicateSheetName(sanitized, usedNamesLower);

        extracted.push({
          sheetName,
          headers: normHeaders,
          rows: normRows,
          sourceMessageIndex: msgIdx,
          caption: block.caption || matrix.caption || null
        });
      }
    });
  });

  return extracted;
}
