/**
 * Context Monitor - Table Matrix Engine
 *
 * Pure, headless 2D grid builder for HTML/API tables with rowSpan and colSpan.
 * - Expands rowSpan and colSpan into a rectangular 2D matrix, repeating spanned values.
 * - Flattens multi-row headers as "Group - Column" (deduplicating row-spanned labels).
 * - Exports both GitHub Flavored Markdown pipe tables and RFC 4180 CSV from the same matrix.
 * - 100% DOM-free.
 */

/**
 * Escapes table cell contents for Markdown pipe-table compatibility.
 * Replaces newlines with <br> and escapes pipe characters.
 * @param {*} text
 * @returns {string}
 */
export function escapeMarkdownCell(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/\r\n|\r|\n/g, '<br>')
    .replace(/\|/g, '\\|')
    .trim();
}

/**
 * Escapes a cell value for RFC 4180 CSV output.
 * @param {*} value
 * @returns {string}
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Normalizes a raw cell into { text, rowSpan, colSpan }.
 * @param {*} cell
 * @returns {{ text: string, rowSpan: number, colSpan: number }}
 */
function normalizeCell(cell) {
  if (cell && typeof cell === 'object') {
    const rawText = cell.text ?? cell.value ?? '';
    const rowSpan = Math.max(1, parseInt(cell.rowSpan, 10) || 1);
    const colSpan = Math.max(1, parseInt(cell.colSpan, 10) || 1);
    return {
      text: rawText === null || rawText === undefined ? '' : String(rawText).trim(),
      rowSpan,
      colSpan
    };
  }
  return {
    text: cell === null || cell === undefined ? '' : String(cell).trim(),
    rowSpan: 1,
    colSpan: 1
  };
}

/**
 * Expands raw rows (with optional rowSpan/colSpan cells) into a rectangular 2D string grid.
 * Spanned values are repeated into every covered position.
 *
 * @param {Array<Array<*>>} rawRows
 * @returns {{ grid: string[][], colCount: number }}
 */
export function expandRowsToGrid(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { grid: [], colCount: 0 };
  }

  const grid = [];
  const occupied = [];
  let maxCols = 0;

  for (let r = 0; r < rawRows.length; r++) {
    const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
    if (!grid[r]) grid[r] = [];
    if (!occupied[r]) occupied[r] = [];

    let col = 0;
    for (let i = 0; i < row.length; i++) {
      while (occupied[r][col]) {
        col++;
      }

      const cell = normalizeCell(row[i]);
      for (let dr = 0; dr < cell.rowSpan; dr++) {
        const targetRow = r + dr;
        if (!grid[targetRow]) grid[targetRow] = [];
        if (!occupied[targetRow]) occupied[targetRow] = [];

        for (let dc = 0; dc < cell.colSpan; dc++) {
          const targetCol = col + dc;
          grid[targetRow][targetCol] = cell.text;
          occupied[targetRow][targetCol] = true;
          if (targetCol + 1 > maxCols) {
            maxCols = targetCol + 1;
          }
        }
      }

      col += cell.colSpan;
    }

    if (grid[r].length > maxCols) {
      maxCols = grid[r].length;
    }
  }

  const normalized = grid.map((row) => {
    const padded = [];
    for (let c = 0; c < maxCols; c++) {
      padded.push(row[c] !== undefined ? row[c] : '');
    }
    return padded;
  });

  return { grid: normalized, colCount: maxCols };
}

/**
 * Flattens one or more header rows into single column labels ("Group - Column").
 * Consecutive duplicate labels (e.g. from rowSpan) are collapsed.
 *
 * @param {string[][]} headerGrid
 * @param {number} colCount
 * @returns {string[]}
 */
export function flattenHeaderRows(headerGrid, colCount) {
  const count = Math.max(colCount, 1);
  const headers = [];

  for (let c = 0; c < count; c++) {
    const parts = [];
    for (let r = 0; r < headerGrid.length; r++) {
      const val = String(headerGrid[r]?.[c] ?? '').trim();
      if (!val) continue;
      if (parts.length === 0 || parts[parts.length - 1] !== val) {
        parts.push(val);
      }
    }
    headers.push(parts.length > 0 ? parts.join(' - ') : `Column ${c + 1}`);
  }

  return headers;
}

/**
 * Builds a normalized 2D table matrix from a TableBlock or raw table input.
 *
 * @param {import('./types.js').TableBlock|import('./types.js').TableMatrix} table
 * @returns {import('./types.js').TableMatrix}
 */
export function buildTableMatrix(table) {
  if (!table || typeof table !== 'object') {
    return { headers: [], headerRows: [], rows: [], colCount: 0, caption: null };
  }

  // If prebuilt matrix is already attached, normalize its shape
  if (table.matrix && Array.isArray(table.matrix.headers) && Array.isArray(table.matrix.rows)) {
    const colCount = Math.max(
      table.matrix.headers.length,
      ...table.matrix.rows.map(r => (Array.isArray(r) ? r.length : 0)),
      table.matrix.colCount || 0
    );
    if (colCount === 0) {
      return { headers: [], headerRows: [], rows: [], colCount: 0, caption: table.caption || null };
    }
    const headers = [];
    for (let c = 0; c < colCount; c++) {
      const h = table.matrix.headers[c];
      headers.push(h !== undefined && h !== null && String(h).trim() !== '' ? String(h).trim() : `Column ${c + 1}`);
    }
    const rows = table.matrix.rows.map((r) => {
      const padded = [];
      for (let c = 0; c < colCount; c++) {
        const val = Array.isArray(r) ? r[c] : '';
        padded.push(val !== undefined && val !== null ? String(val).trim() : '');
      }
      return padded;
    });
    return {
      headers,
      headerRows: Array.isArray(table.matrix.headerRows) ? table.matrix.headerRows : [headers],
      rows,
      colCount,
      caption: table.caption || table.matrix.caption || null
    };
  }

  const rawHeaderRows = Array.isArray(table.headerRows) && table.headerRows.length > 0
    ? table.headerRows
    : (Array.isArray(table.headers) && table.headers.length > 0 ? [table.headers] : []);
  const rawBodyRows = Array.isArray(table.rawRows) && table.rawRows.length > 0
    ? table.rawRows
    : (Array.isArray(table.rows) ? table.rows : []);

  if (rawHeaderRows.length === 0 && rawBodyRows.length === 0) {
    return { headers: [], headerRows: [], rows: [], colCount: 0, caption: table.caption || null };
  }

  const expandedHeaders = expandRowsToGrid(rawHeaderRows);
  const expandedBody = expandRowsToGrid(rawBodyRows);
  const colCount = Math.max(expandedHeaders.colCount, expandedBody.colCount, 1);

  const paddedHeaderGrid = expandedHeaders.grid.map((row) => {
    const out = row.slice();
    while (out.length < colCount) out.push('');
    return out;
  });

  const paddedBodyGrid = expandedBody.grid.map((row) => {
    const out = row.slice();
    while (out.length < colCount) out.push('');
    return out;
  });

  const headers = flattenHeaderRows(paddedHeaderGrid, colCount);

  return {
    headers,
    headerRows: paddedHeaderGrid,
    rows: paddedBodyGrid,
    colCount,
    caption: table.caption || null
  };
}

/**
 * Renders a TableBlock or TableMatrix as a GitHub Flavored Markdown pipe table.
 * @param {import('./types.js').TableBlock|import('./types.js').TableMatrix} table
 * @returns {string}
 */
export function matrixToMarkdown(table) {
  const matrix = buildTableMatrix(table);
  if (matrix.headers.length === 0 && matrix.rows.length === 0) {
    return '';
  }

  const normHeaders = matrix.headers.map(h => escapeMarkdownCell(h));
  const out = [];

  if (matrix.caption) {
    out.push(`*Table: ${escapeMarkdownCell(matrix.caption)}*\n`);
  }

  out.push(`| ${normHeaders.join(' | ')} |`);
  out.push(`| ${normHeaders.map(() => '---').join(' | ')} |`);

  for (const row of matrix.rows) {
    const cells = row.map(c => escapeMarkdownCell(c));
    out.push(`| ${cells.join(' | ')} |`);
  }

  return `${out.join('\n')}\n\n`;
}

/**
 * Renders a TableBlock or TableMatrix as RFC 4180 CSV.
 * @param {import('./types.js').TableBlock|import('./types.js').TableMatrix} table
 * @param {Object} [options]
 * @param {string} [options.lineEnding='\n']
 * @returns {string}
 */
export function matrixToCsv(table, options = {}) {
  const matrix = buildTableMatrix(table);
  if (matrix.headers.length === 0 && matrix.rows.length === 0) {
    return '';
  }

  const eol = options.lineEnding || '\n';
  const lines = [
    matrix.headers.map(h => escapeCsvCell(h)).join(','),
    ...matrix.rows.map(row => row.map(c => escapeCsvCell(c)).join(','))
  ];

  return lines.join(eol);
}
