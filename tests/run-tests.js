/**
 * Master Test Runner for ChatGPT Context Monitor
 */

import { runTokenizerTests } from './unit/tokenizer.test.js';
import { runContextEngineTests } from './unit/context-engine.test.js';
import { runConversationClientTests } from './unit/conversation-client.test.js';
import { runNetworkObserverTests } from './unit/network-observer.test.js';
import { runCompletenessTests } from './unit/completeness.test.js';
import { runDomExtractorTests } from './dom/extractor.test.js';
import { runEvidenceConfidenceTests } from './unit/evidence-confidence.test.js';
import { runModelPlanLimitsTests } from './unit/model-plan-limits.test.js';
import { runBundleIntegrityTests } from './unit/bundle-integrity.test.js';
import { runInterceptorTests } from './unit/interceptor.test.js';
import { runLiveSourcesTests } from './unit/live-sources.test.js';
import { runWidgetStateTests } from './unit/widget-state.test.js';
import { runReliabilityTests } from './unit/reliability.test.js';
import { runAccuracyTests } from './unit/accuracy.test.js';
import { runFinalFixesTests } from './unit/final-fixes.test.js';
import { runConfidenceDiagnosticsTests } from './unit/confidence-diagnostics.test.js';
import { runProvidersTests } from './unit/providers.test.js';
import { runPerformanceTests } from './unit/performance.test.js';
import { runCapsuleTests } from './unit/capsule.test.js';
import { runMemoryTests } from './unit/memory.test.js';
import { runGemmaTokenizerTests } from './unit/gemma-tokenizer.test.js';
import { runSettingsTests } from './unit/settings.test.js';
import { runPageActionsTests } from './unit/page-actions.test.js';
import { runPanelChannelTests } from './unit/panel-channel.test.js';
import { runFormattersTests } from './unit/formatters.test.js';
import { runStripComponentTests } from './unit/strip-component.test.js';
import { runStripAdaptersTests } from './unit/strip-adapters.test.js';
import { runAlertsTests } from './unit/alerts.test.js';
import { runBiggestItemAndCountdownTests } from './unit/biggest-item.test.js';
import { runHistoryTests } from './unit/history.test.js';
import { runPreSendTests } from './unit/pre-send.test.js';
import { runCheckpointExportTests } from './unit/checkpoint-export.test.js';
import { runContextMonitorModelTests } from './unit/context-monitor-model.test.js';
import { runDiagnosticsExportTests } from './unit/diagnostics-export.test.js';
import { runSelectorHealthTests } from './unit/selector-health.test.js';
import { runHandoffSuggestionTests } from './unit/handoff-suggestion.test.js';
import { runExportParserTests } from './unit/export-parser.test.js';
import { runMarkdownExporterTests } from './unit/markdown-exporter.test.js';
import { runTableExtractorTests } from './unit/table-extractor.test.js';
import { runExcelWriterTests } from './unit/excel-writer.test.js';
import { runDocxPdfExporterTests } from './unit/docx-pdf-exporter.test.js';
import { runExportDialogTests } from './unit/export-dialog.test.js';
import { runNavRailTests } from './unit/nav-rail.test.js';
import { runSidepanelUiTests } from './unit/sidepanel-ui.test.js';

const SUITES = [
  runTokenizerTests,
  runContextEngineTests,
  runConversationClientTests, // Group B
  runNetworkObserverTests, // Group C
  runCompletenessTests, // Group D: completeness & virtualization
  runDomExtractorTests,
  runEvidenceConfidenceTests, // Group E
  runModelPlanLimitsTests, // Group F
  runBundleIntegrityTests,
  runInterceptorTests, // MAIN-world network interceptor
  runLiveSourcesTests, // Session bearer, capture fallback, backoff
  runWidgetStateTests,
  runReliabilityTests,
  runAccuracyTests, // Context accuracy + model/plan intelligence
  runFinalFixesTests, // Load delay, loading state, refresh, triggers, popup removal
  runConfidenceDiagnosticsTests, // Confidence, evidence provenance, diagnostics
  runProvidersTests, // Claude + Gemini adapters
  runPerformanceTests, // Fast paths are exactly equivalent to the slow ones
  runCapsuleTests, // Prompt, reply parsing, local store, chat-box insertion
  runMemoryTests, // Secret guard, Learn prompt and reply parsing, inbox, approve-by-key, insert format
  runGemmaTokenizerTests, // Gemma 4 tokenizer (Gemini) == reference implementation
  runSettingsTests, // Settings defaults, normalize, read/write with repair
  runPageActionsTests, // The in-page Page: read the chat, fill the box, wait for a Capsule
  runPanelChannelTests, // Port protocol between the tab and the side panel
  runFormattersTests, // Pure UI formatters for glance, drawer, and panel
  runStripComponentTests, // In-page StripComponent UI tests
  runStripAdaptersTests, // Platform adapters for Claude, Gemini, ChatGPT
  runAlertsTests, // Threshold alerts with hysteresis
  runBiggestItemAndCountdownTests, // Reset countdown + biggest item ranking
  runHistoryTests, // Usage history sampling & sparkline
  runPreSendTests, // Pre-send draft token estimate
  runCheckpointExportTests, // Checkpoint Markdown export
  runDiagnosticsExportTests, // Diagnostics export (no chat content)
  runSelectorHealthTests, // Selector health check (OK / DEGRADED / BROKEN)
  runHandoffSuggestionTests, // Smart handoff suggestion at 80% usage
  runExportParserTests, // Chat Export types & message parsers (P1)
  runMarkdownExporterTests, // Chat Export toMarkdown exporter (P2)
  runTableExtractorTests, // Chat Export toTables extractor (P5)
  runExcelWriterTests, // Chat Export toExcel OpenXML writer (P5)
  runDocxPdfExporterTests, // Chat Export toDocx & toPdf renderers (Stage 4)
  runExportDialogTests, // Chat Export UI Dialog & Drawer wiring (P3)
  runContextMonitorModelTests, // Context Monitor pure view-model
  runNavRailTests, // Claude Message Navigation Rail
  runSidepanelUiTests // Sidepanel context model helpers
];

console.log('========================================================');
console.log('  ChatGPT Context Monitor - Production Test Suite');
console.log('========================================================\n');

let totalPassed = 0;
let totalFailed = 0;
const t0 = performance.now();
for (const suite of SUITES) {
  const r = await suite();
  totalPassed += r.passed;
  totalFailed += r.failed;
  console.log('');
}
const elapsed = (performance.now() - t0).toFixed(2);

console.log('========================================================');
console.log(`  Tests Completed in ${elapsed}ms`);
console.log(`  Total Passed: ${totalPassed}`);
console.log(`  Total Failed: ${totalFailed}`);
console.log('========================================================\n');

if (totalFailed > 0) {
  console.error(`💥 Test run failed with ${totalFailed} failure(s).`);
  process.exit(1);
} else {
  console.log('🎉 All test suites passed successfully!');
  process.exit(0);
}
