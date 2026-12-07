/**
 * Unit & Snapshot Tests for Markdown Exporter (Phase P2)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  toMarkdown,
  formatBlockToMarkdown,
  calculateCodeFence,
  escapeTableCell
} from '../../src/engine/export/markdown-exporter.js';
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
} from '../../src/engine/export/types.js';
import { formatExportFilename, sanitizeFilenameSlug } from '../../src/engine/export/filename.js';
import { buildTableMatrix, matrixToMarkdown, matrixToCsv } from '../../src/engine/export/table-matrix.js';
import { ClaudeMessageParser } from '../../src/providers/claude/claude-message-parser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturesDir = path.resolve(__dirname, '../fixtures/export');

export async function runMarkdownExporterTests() {
  console.log('--- Running Markdown Exporter Tests ---');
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
  // 1. Helper Functions (escapeTableCell & calculateCodeFence)
  // =========================================================================
  {
    assert('escapeTableCell escapes pipes and newlines',
      escapeTableCell('Hello | World\nNext line') === 'Hello \\| World<br>Next line');
    assert('escapeTableCell handles null and numbers',
      escapeTableCell(null) === '' && escapeTableCell(123) === '123');

    assert('calculateCodeFence defaults to 3 backticks for plain code',
      calculateCodeFence('const x = 1;') === '```');
    assert('calculateCodeFence expands to 4 backticks if code contains 3 backticks',
      calculateCodeFence('Here is a fence:\n```\nfoo\n```') === '````');
    assert('calculateCodeFence expands to 5 backticks if code contains 4 backticks',
      calculateCodeFence('````markdown\nsome code\n````') === '`````');
  }

  // =========================================================================
  // 2. Block Formatting Tests
  // =========================================================================
  {
    // Heading
    const h2 = createHeadingBlock(2, 'Subheading');
    assert('formatBlockToMarkdown formats heading', formatBlockToMarkdown(h2) === '## Subheading\n\n');

    // Code with dynamic fence
    const codeWithBackticks = createCodeBlock('```\ninner code\n```', 'markdown');
    const mdCode = formatBlockToMarkdown(codeWithBackticks);
    assert('formatBlockToMarkdown applies dynamic fence for nested backticks',
      mdCode.startsWith('````markdown\n') && mdCode.endsWith('````\n\n'));

    // Table with pipes, newlines, and jagged rows
    const table = createTableBlock(
      ['Header 1', 'Header 2', 'Header 3'],
      [
        ['Val A', 'Val | B', 'Val C\nMulti'],
        ['Short row'] // jagged row with 1 cell instead of 3
      ],
      'Test Table'
    );
    const mdTable = formatBlockToMarkdown(table);
    assert('formatBlockToMarkdown escapes pipes and <br> in tables',
      mdTable.includes('Val \\| B') && mdTable.includes('Val C<br>Multi'));
    assert('formatBlockToMarkdown pads jagged table rows to match header count',
      mdTable.includes('| Short row |  |  |'));
    assert('formatBlockToMarkdown includes table caption',
      mdTable.includes('*Table: Test Table*'));

    // List
    const ul = createListBlock(['Alpha', 'Beta'], false);
    const ol = createListBlock(['First', 'Second'], true);
    assert('formatBlockToMarkdown formats unordered list with dashes',
      formatBlockToMarkdown(ul) === '- Alpha\n- Beta\n\n');
    assert('formatBlockToMarkdown formats ordered list with numbers',
      formatBlockToMarkdown(ol) === '1. First\n2. Second\n\n');

    // Blockquote
    const bq = createBlockquoteBlock('Line 1\nLine 2');
    assert('formatBlockToMarkdown prefixes each blockquote line with >',
      formatBlockToMarkdown(bq) === '> Line 1\n> Line 2\n\n');

    // Attachment
    const att = createAttachmentBlock('data.json', '{"key": "value"}');
    const mdAtt = formatBlockToMarkdown(att);
    assert('formatBlockToMarkdown formats attachment with extracted content',
      mdAtt.includes('📎 **Attachment:** `data.json`') && mdAtt.includes('> {"key": "value"}'));

    // Unknown block
    const unk = createUnknownBlock('Interactive Canvas Graph', 'canvas', '<canvas/>');
    const mdUnk = formatBlockToMarkdown(unk);
    assert('formatBlockToMarkdown produces visible warning blockquote for unknown blocks',
      mdUnk.includes('> ⚠️ **[Unsupported block: Interactive Canvas Graph]**') && mdUnk.includes('<canvas/>'));

    // Nested list
    const nestedUl = createListBlock([
      { text: 'Parent A', items: ['Child A1', { text: 'Child A2', ordered: true, items: ['Grandchild 1', 'Grandchild 2'] }] },
      'Parent B'
    ], false);
    const mdNestedUl = formatBlockToMarkdown(nestedUl);
    assert('formatBlockToMarkdown formats nested list items with indentation',
      mdNestedUl === '- Parent A\n  - Child A1\n  - Child A2\n    1. Grandchild 1\n    2. Grandchild 2\n- Parent B\n\n');

    // Image block
    const img = createImageBlock('https://example.com/chart.png', 'Architecture Diagram');
    assert('formatBlockToMarkdown formats image block',
      formatBlockToMarkdown(img) === '![Architecture Diagram](https://example.com/chart.png)\n\n');

    // Math block (display & inline)
    const mathDisplay = createMathBlock('E = mc^2', true);
    const mathInline = createMathBlock('a^2 + b^2 = c^2', false);
    assert('formatBlockToMarkdown formats display and inline math blocks',
      formatBlockToMarkdown(mathDisplay) === '$$\nE = mc^2\n$$\n\n' &&
      formatBlockToMarkdown(mathInline) === '$a^2 + b^2 = c^2$\n\n');

    // Footnote block
    const fn1 = createFootnoteBlock(1, 'Chrome Docs', 'https://developer.chrome.com');
    const fn2 = createFootnoteBlock(2, 'Local Reference', '');
    assert('formatBlockToMarkdown formats footnotes as numbered references',
      formatBlockToMarkdown(fn1) === '[^1]: [Chrome Docs](https://developer.chrome.com)\n\n' &&
      formatBlockToMarkdown(fn2) === '[^2]: Local Reference\n\n');

    // Artifact placeholder
    const artFull = createArtifactBlock('Sales Dashboard', 'https://claude.ai/artifacts/123');
    const artEmpty = createArtifactBlock('', '');
    assert('formatBlockToMarkdown formats artifact placeholders',
      formatBlockToMarkdown(artFull).includes('Artifact: Sales Dashboard (https://claude.ai/artifacts/123)') &&
      formatBlockToMarkdown(artEmpty).includes('Artifact (details unavailable)'));
  }

  // =========================================================================
  // 2b. Filename Sanitizer & Table Matrix Tests
  // =========================================================================
  {
    const ts = Date.UTC(2026, 11, 7, 8, 19); // 2026-12-07_0819
    const fn = formatExportFilename({
      provider: 'ChatGPT',
      title: 'My <Test>: "File" / Name\\With?*   Spaces',
      exportedAt: ts,
      ext: '.md'
    });
    assert('formatExportFilename strips forbidden chars, collapses whitespace, lowercases slug',
      fn === 'chatgpt_my-test-file-namewith-spaces_2026-12-07_0819.md');

    const longFn = formatExportFilename({
      provider: 'Claude',
      title: 'This is an extraordinarily long conversation title that definitely exceeds the eighty character limit for filenames',
      exportedAt: ts,
      ext: 'xlsx'
    });
    assert('formatExportFilename caps total filename at 80 chars',
      longFn.length <= 80 && longFn.startsWith('claude_') && longFn.endsWith('_2026-12-07_0819.xlsx'));

    assert('sanitizeFilenameSlug handles empty/punctuation-only titles',
      sanitizeFilenameSlug('???***') === 'export');

    // Table matrix with multi-row headers (colSpan + rowSpan) and body rowSpan/colSpan
    const spannedTable = createTableBlock(
      ['Metric', 'Q1 - Jan', 'Q1 - Feb'],
      [
        [{ text: 'Latency', rowSpan: 2 }, '12ms', '10ms'],
        ['15ms', '11ms'],
        [{ text: 'Summary', colSpan: 2 }, 'OK']
      ],
      'Quarterly Metrics',
      {
        headerRows: [
          [{ text: 'Metric', rowSpan: 2 }, { text: 'Q1', colSpan: 2 }],
          ['Jan', 'Feb']
        ]
      }
    );
    const matrix = buildTableMatrix(spannedTable);
    assert('buildTableMatrix flattens multi-row headers as Group - Column without repeating rowSpan',
      matrix.headers[0] === 'Metric' &&
      matrix.headers[1] === 'Q1 - Jan' &&
      matrix.headers[2] === 'Q1 - Feb');
    assert('buildTableMatrix repeats rowSpan and colSpan values into covered positions',
      matrix.rows[0][0] === 'Latency' &&
      matrix.rows[1][0] === 'Latency' &&
      matrix.rows[1][1] === '15ms' &&
      matrix.rows[2][0] === 'Summary' &&
      matrix.rows[2][1] === 'Summary' &&
      matrix.rows[2][2] === 'OK');

    const mdMatrix = matrixToMarkdown(spannedTable);
    assert('matrixToMarkdown renders flattened headers and expanded rows',
      mdMatrix.includes('| Metric | Q1 - Jan | Q1 - Feb |') &&
      mdMatrix.includes('| Latency | 15ms | 11ms |'));

    const csvMatrix = matrixToCsv(spannedTable);
    assert('matrixToCsv renders CSV from the same matrix',
      csvMatrix.startsWith('Metric,Q1 - Jan,Q1 - Feb\nLatency,12ms,10ms\nLatency,15ms,11ms\nSummary,Summary,OK'));

    const mdFromBlock = formatBlockToMarkdown(spannedTable);
    assert('formatBlockToMarkdown uses table-matrix for spanned tables',
      mdFromBlock.includes('| Metric | Q1 - Jan | Q1 - Feb |'));
  }

  // =========================================================================
  // 3. Document-Level Tests (toMarkdown)
  // =========================================================================
  {
    // Empty conversation
    const emptyData = createConversationExportData({
      title: 'Empty Chat',
      provider: 'Claude',
      messages: []
    });
    const emptyMd = toMarkdown(emptyData);
    assert('toMarkdown with 0 messages displays header and no-messages note',
      emptyMd.includes('# Chat Export: Empty Chat') && emptyMd.includes('*(No messages in this conversation)*'));

    // Options: omit header
    const sampleMsg = createMessage({
      id: 'm1',
      role: 'user',
      blocks: [createParagraphBlock('Just text')],
      createdAt: 1700000000000
    });
    const sampleData = createConversationExportData({
      title: 'Single Message',
      messages: [sampleMsg]
    });
    const noHeaderMd = toMarkdown(sampleData, { includeHeader: false });
    assert('toMarkdown with includeHeader: false omits conversation title banner',
      !noHeaderMd.includes('# Chat Export:') && noHeaderMd.includes('### 👤 User'));

    const estMd = toMarkdown({
      title: 'Evidence Check',
      provider: 'Gemini',
      model: 'gemini-2.5-pro',
      source: 'dom',
      evidenceType: 'ESTIMATED',
      messages: [sampleMsg]
    });
    assert('toMarkdown includes unified Source and Evidence labels',
      estMd.includes('- **Provider:** Gemini') &&
      estMd.includes('- **Source:** Page Text (DOM Fallback)') &&
      estMd.includes('- **Evidence:** ESTIMATED'));
  }

  // =========================================================================
  // 4. Snapshot Tests on All Fixtures
  // =========================================================================
  {
    // A. Short Chat Snapshot
    const shortRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'short-chat.json'), 'utf8'));
    const shortExport = ClaudeMessageParser.parseFromApi(shortRaw);
    const shortMd = toMarkdown(shortExport, { includeTimestamps: false });

    assert('short-chat snapshot contains title and 2 turns',
      shortMd.includes('# Chat Export: Quick Greeting') &&
      shortMd.includes('### 👤 User') &&
      shortMd.includes('Hello Claude, can you confirm you are online?') &&
      shortMd.includes('### 🤖 Assistant') &&
      shortMd.includes('Hello! Yes, I am fully online and ready to assist you.'));

    // B. Rich Chat Snapshot
    const richRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'rich-chat.json'), 'utf8'));
    const richExport = ClaudeMessageParser.parseFromApi(richRaw);
    const richMd = toMarkdown(richExport, { includeTimestamps: false });

    assert('rich-chat snapshot includes header with model',
      richMd.includes('# Chat Export: Performance Review and Benchmark') &&
      richMd.includes('- **Model:** claude-3-5-sonnet-20241022') &&
      richMd.includes('- **Messages:** 4'));

    assert('rich-chat snapshot includes attachment block in turn 1',
      richMd.includes('📎 **Attachment:** `benchmarks.csv`') &&
      richMd.includes('> metric,baseline,optimized'));

    assert('rich-chat snapshot formats GFM table with speedup column',
      richMd.includes('| Metric | Baseline | Optimized | Speedup |') &&
      richMd.includes('| Page Load | 2.4s | 0.8s | 3.0x |'));

    assert('rich-chat snapshot formats python code block',
      richMd.includes('```python\ndef calculate_speedup(baseline, current):\n    return baseline / current\n```'));

    assert('rich-chat snapshot includes visible placeholder for interactive_canvas',
      richMd.includes('> ⚠️ **[Unsupported block: Unsupported block type: interactive_canvas]**'));

    assert('rich-chat snapshot excludes abandoned message text',
      !richMd.includes('abandoned regeneration'));

    assert('rich-chat snapshot includes ordered next-steps list in turn 4',
      richMd.includes('1. Enable asset preloading') &&
      richMd.includes('2. Compress bundle chunks'));

    // C. Long Chat Snapshot (52 messages)
    const longRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'long-chat-50.json'), 'utf8'));
    const longExport = ClaudeMessageParser.parseFromApi(longRaw);
    const longMd = toMarkdown(longExport, { includeTimestamps: false });

    assert('long-chat snapshot exports all 52 turns',
      (longMd.match(/### (?:👤 User|🤖 Assistant)/g) || []).length === 52);
    assert('long-chat snapshot exports all 5 tables',
      (longMd.match(/\| Option \| Read Latency \|/g) || []).length === 1 &&
      (longMd.match(/\| Broker \| Language \|/g) || []).length === 1 &&
      (longMd.match(/\| Strategy \| Storage \|/g) || []).length === 1 &&
      (longMd.match(/\| Partition Key \| Ordering \|/g) || []).length === 1 &&
      (longMd.match(/\| Component \| Count \|/g) || []).length === 1);
  }

  return { passed, failed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runMarkdownExporterTests().then(({ passed, failed }) => {
    console.log(`\nMarkdown Exporter Tests: ${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  });
}
