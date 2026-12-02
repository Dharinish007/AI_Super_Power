/**
 * Unit tests for Feature 2: Selector health check
 */

import { checkSelectorHealth, PROVIDER_SELECTORS } from '../../src/providers/common/selector-health.js';
import { toWidgetState } from '../../src/ui/widget/widget-state.js';

function makeMockDoc(matchingSelectors) {
  const set = new Set(matchingSelectors);
  return {
    querySelector(sel) {
      return set.has(sel) ? { tagName: 'DIV' } : null;
    }
  };
}

export async function runSelectorHealthTests() {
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

  console.log('--- Running Selector Health Tests ---');

  for (const provider of ['ChatGPT', 'Claude', 'Gemini']) {
    const defs = PROVIDER_SELECTORS[provider];
    const allSels = defs.map(d => d.selector);
    const okRes = checkSelectorHealth(provider, makeMockDoc(allSels), { hasConversation: true });
    assert(`${provider}: all selectors present -> OK`, okRes.status === 'OK' && okRes.missingRequired.length === 0 && okRes.missingOptional.length === 0);

    const requiredOnly = defs.filter(d => d.required || d.requiredOnChat).map(d => d.selector);
    const degradedRes = checkSelectorHealth(provider, makeMockDoc(requiredOnly), { hasConversation: true });
    assert(`${provider}: optional selector missing -> DEGRADED`, degradedRes.status === 'DEGRADED' && degradedRes.missingRequired.length === 0 && degradedRes.missingOptional.length > 0);

    const optionalOnly = defs.filter(d => !d.required && !d.requiredOnChat).map(d => d.selector);
    const brokenRes = checkSelectorHealth(provider, makeMockDoc(optionalOnly), { hasConversation: true });
    assert(`${provider}: required selector missing -> BROKEN`, brokenRes.status === 'BROKEN' && brokenRes.missingRequired.length > 0);

    const composerOnly = defs.filter(d => d.name === 'composer').map(d => d.selector);
    const newChatRes = checkSelectorHealth(provider, makeMockDoc(composerOnly), { hasConversation: false });
    assert(`${provider}: new chat without message turns is not BROKEN`, newChatRes.status !== 'BROKEN');

    const authChatRes = checkSelectorHealth(provider, makeMockDoc(composerOnly), { hasConversation: true, hasAuthoritativeData: true });
    assert(`${provider}: chat with authoritative API data is DEGRADED (not BROKEN) when DOM turns missing`, authChatRes.status === 'DEGRADED');

    const msgChatRes = checkSelectorHealth(provider, makeMockDoc([]), { hasConversation: true, hasMessages: true });
    assert(`${provider}: chat with extracted messages is DEGRADED (not BROKEN) even if composer missing`, msgChatRes.status === 'DEGRADED');

    const loadingChatRes = checkSelectorHealth(provider, makeMockDoc([]), { hasConversation: true, awaitingData: true });
    assert(`${provider}: loading chat (awaitingData) is DEGRADED (not BROKEN)`, loadingChatRes.status === 'DEGRADED');
  }

  // Verify BROKEN selectorHealth forces UNKNOWN in toWidgetState when no messages/tokens were extracted
  const brokenState = toWidgetState({
    model: { id: 'gpt-5', displayName: 'GPT-5', contextWindow: 200000, limitStatus: 'VERIFIED' },
    tokens: { totalMeasurable: 0, user: 0, assistant: 0, hidden: 0, contextMessages: [] },
    utilization: { percentage: null },
    observables: { dataSource: 'dom' },
    accuracy: {},
    confidence: { percentage: 0, level: 'LOW', factors: [] }
  }, {
    provider: 'ChatGPT',
    selectorHealth: { status: 'BROKEN', missingRequired: ['composer'] }
  });
  assert('toWidgetState sets limitStatus UNKNOWN and nulls percentage when BROKEN with 0 tokens',
    brokenState.limitStatus === 'UNKNOWN' &&
    brokenState.percentage === null &&
    brokenState.usedTokens === null &&
    brokenState.contextLimit === null &&
    brokenState.selectorHealth?.status === 'BROKEN'
  );

  // Verify toWidgetState preserves context when tokens were extracted even if selectorHealth is BROKEN
  const preservedState = toWidgetState({
    model: { id: 'gpt-5', displayName: 'GPT-5', contextWindow: 200000, limitStatus: 'VERIFIED' },
    tokens: { totalMeasurable: 50000, user: 20000, assistant: 30000, hidden: 0, contextMessages: [] },
    utilization: { percentage: 25 },
    observables: { dataSource: 'dom' },
    accuracy: {},
    confidence: { percentage: 80, level: 'HIGH', factors: [] }
  }, {
    provider: 'ChatGPT',
    selectorHealth: { status: 'BROKEN', missingRequired: ['composer'] }
  });
  assert('toWidgetState preserves contextLimit and percentage when tokens > 0',
    preservedState.limitStatus === 'VERIFIED' &&
    preservedState.percentage === 25 &&
    preservedState.usedTokens === 50000 &&
    preservedState.contextLimit === 200000
  );

  console.log(`  Selector Health Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
