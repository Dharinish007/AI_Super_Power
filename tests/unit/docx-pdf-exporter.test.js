/**
 * Unit Tests for DOCX & PDF Exporters + Filename Sanitizer (Stage 4)
 */

import path from 'path';
import { fileURLToPath } from 'url';
import * as docxLib from 'docx';
import pdfMakeModule from 'pdfmake/build/pdfmake.js';
import vfsFontsModule from 'pdfmake/build/vfs_fonts.js';

import { toDocx } from '../../src/engine/export/docx-exporter.js';
import { toPdf, sanitizePdfText } from '../../src/engine/export/pdf-exporter.js';
import { formatExportFilename } from '../../src/engine/export/filename.js';
import {
  createConversationExportData,
  createMessage,
  createHeadingBlock,
  createParagraphBlock,
  createListBlock,
  createCodeBlock,
  createTableBlock,
  createMathBlock,
  createFootnoteBlock,
  createArtifactBlock,
  createImageBlock,
  createBlockquoteBlock,
  createAttachmentBlock,
  createUnknownBlock
} from '../../src/engine/export/types.js';

const __filename = fileURLToPath(import.meta.url);

export async function runDocxPdfExporterTests() {
  console.log('--- Running DOCX & PDF Exporter Tests ---');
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

  // 1. Filename sanitizer (Windows-illegal chars + 80-char cap)
  {
    const ts = Date.UTC(2026, 11, 7, 8, 30);
    const fn = formatExportFilename({
      provider: 'Claude',
      title: 'Q4 <Report>: "Sales" / Revenue\\2026?*|',
      exportedAt: ts,
      ext: 'docx'
    });
    assert('formatExportFilename strips all Windows-illegal characters',
      fn === 'claude_q4-report-sales-revenue2026_2026-12-07_0830.docx');

    const capped = formatExportFilename({
      provider: 'ChatGPT',
      title: 'A'.repeat(120),
      exportedAt: ts,
      ext: 'pdf'
    });
    assert('formatExportFilename caps total length at 80 chars',
      capped.length === 80 && capped.endsWith('_2026-12-07_0830.pdf'));
  }

  // 2. Build rich ConversationExportData covering all block types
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

  const richData = createConversationExportData({
    conversationId: 'conv-stage4',
    title: 'Stage 4 Export Verification',
    provider: 'ChatGPT',
    model: 'gpt-4o',
    source: 'api',
    exportedAt: Date.UTC(2026, 11, 7, 8, 30),
    messages: [
      createMessage({
        id: 'm1',
        role: 'user',
        createdAt: Date.UTC(2026, 11, 7, 8, 29),
        blocks: [
          createParagraphBlock('Show me **metrics** and `code` with emoji 🚀 and CJK 世界.')
        ]
      }),
      createMessage({
        id: 'm2',
        role: 'assistant',
        createdAt: Date.UTC(2026, 11, 7, 8, 30),
        blocks: [
          createHeadingBlock(2, 'Results Overview'),
          createListBlock([
            { text: 'Primary', items: ['Sub-item A', { text: 'Sub-item B', ordered: true, items: ['Step 1', 'Step 2'] }] },
            'Secondary'
          ], false),
          createCodeBlock('def greet():\n    return "hi"', 'python'),
          spannedTable,
          createMathBlock('E = mc^2', true),
          createMathBlock('x + y = z', false),
          createBlockquoteBlock('Quoted insight.'),
          createAttachmentBlock('notes.txt', 'Attached text content'),
          createImageBlock('https://example.com/plot.png', 'Loss Curve'),
          createArtifactBlock('Interactive Chart', 'https://claude.ai/artifacts/42'),
          createArtifactBlock('', ''),
          createFootnoteBlock(1, 'Chrome Docs', 'https://developer.chrome.com'),
          createUnknownBlock('Custom Widget', 'widget', '<widget/>')
        ]
      })
    ]
  });

  // 3. DOCX export verification
  {
    const docxBytes = await toDocx(richData, docxLib);
    assert('toDocx returns a non-empty Uint8Array',
      docxBytes instanceof Uint8Array && docxBytes.length > 1000);
    assert('toDocx output starts with PKZIP signature (PK\\x03\\x04)',
      docxBytes[0] === 0x50 && docxBytes[1] === 0x4b && docxBytes[2] === 0x03 && docxBytes[3] === 0x04);
    assert('toDocx archive contains word/document.xml',
      Buffer.from(docxBytes).indexOf('word/document.xml') !== -1);

    const emptyDocx = await toDocx(createConversationExportData({ title: 'Empty', messages: [] }), docxLib);
    assert('toDocx handles 0 messages cleanly',
      emptyDocx instanceof Uint8Array && emptyDocx[0] === 0x50 && emptyDocx[1] === 0x4b);
  }

  // 4. PDF export verification + character sanitization
  {
    const counter = { count: 0 };
    const sanitized = sanitizePdfText('“Hello” — €10 ± 2° 🚀 世界', counter);
    assert('sanitizePdfText preserves supported Latin & punctuation and replaces non-Latin/emoji with ?',
      sanitized === '“Hello” — €10 ± 2° ? ??' && counter.count === 3);

    const pdfMake = pdfMakeModule?.default || pdfMakeModule;
    const vfsFonts = vfsFontsModule?.default || vfsFontsModule;

    const { bytes: pdfBytes, replacedChars } = await toPdf(richData, { pdfMake, vfsFonts });
    assert('toPdf returns non-empty Uint8Array starting with %PDF-',
      pdfBytes instanceof Uint8Array &&
      pdfBytes.length > 1000 &&
      Buffer.from(pdfBytes.slice(0, 5)).toString('ascii') === '%PDF-');
    assert('toPdf reports exact replacedChars count for unsupported characters (🚀 + 世界 = 3)',
      replacedChars === 3);

    const cleanLatinData = createConversationExportData({
      title: 'Clean Latin — “Quotes” & €100',
      provider: 'Claude',
      model: 'claude-3-5-sonnet',
      source: 'api',
      exportedAt: Date.UTC(2026, 11, 7, 8, 30),
      messages: [
        createMessage({
          id: 'm-clean',
          role: 'user',
          blocks: [createParagraphBlock('Temperature: 22°C ± 1°, price £50 / ¥500.')]
        })
      ]
    });
    const cleanPdf = await toPdf(cleanLatinData, { pdfMake, vfsFonts });
    assert('toPdf reports replacedChars === 0 for supported Latin + punctuation',
      cleanPdf.replacedChars === 0 &&
      Buffer.from(cleanPdf.bytes.slice(0, 5)).toString('ascii') === '%PDF-');
  }

  return { passed, failed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runDocxPdfExporterTests().then(({ passed, failed }) => {
    console.log(`\nDOCX & PDF Exporter Tests: ${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  });
}
