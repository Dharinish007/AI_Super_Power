/**
 * Unit tests for Feature 1: Diagnostics export (no chat content)
 */

import { buildDiagnosticsReport, classifyRouteType, sanitizeDiagnosticsError, parseBrowserVersion } from '../../src/features/diagnostics/diagnostics-export.js';

export async function runDiagnosticsExportTests() {
  let passed = 0;
  let failed = 0;
  const assert = (name, cond) => {
    if (cond) {
      passed++;
      console.log(`  ✅ [PASS] ${name}`);
    } else {
      failed++;
      console.error(`  ❌ [FAIL] ${name}`);
    }
  };

  console.log('--- Running Diagnostics Export Tests ---');

  assert('parseBrowserVersion extracts Chrome version', parseBrowserVersion('Mozilla/5.0 Chrome/130.0.6723.91 Safari/537.36') === 'Chrome/130.0.6723.91');
  assert('classifyRouteType strips ChatGPT conversation ID and query', classifyRouteType('https://chatgpt.com/c/12345678-aaaa-bbbb-cccc-1234567890ab?model=gpt-5') === 'chat');
  assert('classifyRouteType detects Claude settings hash', classifyRouteType('https://claude.ai/new#settings') === 'settings');
  assert('classifyRouteType detects Gemini new_chat', classifyRouteType('https://gemini.google.com/app') === 'new_chat');

  const secretStrings = [
    'SECRET_USER_MESSAGE_ALPHA',
    'SECRET_ASSISTANT_REPLY_BETA',
    'SECRET_CAPSULE_BODY_GAMMA',
    'SECRET_SKILL_BODY_DELTA',
    'SECRET_CHAT_TITLE_EPSILON',
    'secret_attachment_file.pdf',
    'conv-99999999-aaaa-bbbb-cccc-1234567890ab',
    'token=supersecretquery'
  ];

  const errors = Array.from({ length: 25 }, (_, i) => ({
    code: `ERR_${i}`,
    source: 'network',
    message: `Error ${i} at https://chatgpt.com/c/conv-99999999-aaaa-bbbb-cccc-1234567890ab?token=supersecretquery`,
    at: '2026-12-01T00:00:00Z'
  }));

  const report = buildDiagnosticsReport({
    extensionVersion: '1.1.0',
    browserVersion: 'Mozilla/5.0 Chrome/130.0.0.0',
    provider: 'ChatGPT',
    url: 'https://chatgpt.com/c/conv-99999999-aaaa-bbbb-cccc-1234567890ab?token=supersecretquery',
    vm: {
      model: 'gpt-5',
      modelFamily: 'GPT-5',
      limitStatus: 'VERIFIED',
      // Deliberately inject sensitive fields into vm/diagnostics to verify exclusion
      title: 'SECRET_CHAT_TITLE_EPSILON',
      messages: [{ role: 'user', text: 'SECRET_USER_MESSAGE_ALPHA' }, { role: 'assistant', text: 'SECRET_ASSISTANT_REPLY_BETA' }],
      attachments: [{ name: 'secret_attachment_file.pdf' }]
    },
    diagnostics: {
      plan: { tier: 'plus' },
      limit: { evidenceType: 'OBSERVED' },
      capsules: [{ body: 'SECRET_CAPSULE_BODY_GAMMA' }],
      skills: [{ body: 'SECRET_SKILL_BODY_DELTA' }]
    },
    errors
  });

  const json = JSON.stringify(report);

  assert('Report includes note "Contains no chat content."', report.note === 'Contains no chat content.');
  assert('Report defaults selectorHealth to "not available"', report.selectorHealth === 'not available');
  assert('Report caps recentErrors to last 20 items', report.recentErrors.length === 20 && report.recentErrors[0].code === 'ERR_5' && report.recentErrors[19].code === 'ERR_24');
  assert('Report includes extensionVersion, browserVersion, provider, routeType, model, plan, limitSource',
    report.extensionVersion === '1.1.0' &&
    report.browserVersion === 'Chrome/130.0.0.0' &&
    report.provider === 'ChatGPT' &&
    report.routeType === 'chat' &&
    report.model.id === 'gpt-5' &&
    report.plan.tier === 'plus' &&
    report.limitSource === 'OBSERVED'
  );

  for (const secret of secretStrings) {
    assert(`Exported JSON excludes "${secret}"`, !json.includes(secret));
  }

  const sanitized = sanitizeDiagnosticsError('Failed on https://claude.ai/chat/12345678-1234-1234-1234-123456789012?foo=bar');
  assert('sanitizeDiagnosticsError strips URLs', !sanitized.message.includes('claude.ai') && sanitized.message.includes('[url]'));

  console.log(`  Diagnostics Export Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
