/**
 * Unit tests for Feature 3: Smart handoff suggestion at 80% usage
 */

import {
  shouldShowHandoffSuggestion,
  dismissHandoffSuggestion,
  reconcileHandoffDismissal,
  HANDOFF_DISMISS_KEY
} from '../../src/features/handoff/handoff-suggestion.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../../src/core/settings.js';

function makeMemoryStorage() {
  const store = {};
  return {
    async get(key) {
      return key in store ? { [key]: store[key] } : {};
    },
    async set(obj) {
      Object.assign(store, obj);
    }
  };
}

export async function runHandoffSuggestionTests() {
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

  console.log('--- Running Smart Handoff Suggestion Tests ---');

  assert('79% with OBSERVED limit -> does not trigger', !shouldShowHandoffSuggestion({ percentage: 79, limitEvidenceType: 'OBSERVED', enabled: true, dismissed: false }));
  assert('80% with OBSERVED limit -> triggers', shouldShowHandoffSuggestion({ percentage: 80, limitEvidenceType: 'OBSERVED', enabled: true, dismissed: false }));
  assert('80% with EXACT limit -> triggers', shouldShowHandoffSuggestion({ percentage: 80, limitEvidenceType: 'EXACT', enabled: true, dismissed: false }));
  assert('85% with UNKNOWN limit -> does not trigger', !shouldShowHandoffSuggestion({ percentage: 85, limitEvidenceType: 'UNKNOWN', enabled: true, dismissed: false }));
  assert('85% with ESTIMATED limit -> does not trigger', !shouldShowHandoffSuggestion({ percentage: 85, limitEvidenceType: 'ESTIMATED', enabled: true, dismissed: false }));
  assert('Setting off -> does not trigger even at 90% OBSERVED', !shouldShowHandoffSuggestion({ percentage: 90, limitEvidenceType: 'OBSERVED', enabled: false, dismissed: false }));
  assert('Dismissed -> does not trigger', !shouldShowHandoffSuggestion({ percentage: 85, limitEvidenceType: 'OBSERVED', enabled: true, dismissed: true }));

  // Per-chat dismiss and re-trigger lifecycle in storage
  const storage = makeMemoryStorage();
  const chatId = 'chat-abc-123';
  await dismissHandoffSuggestion(storage, chatId, 1000);
  const raw = await storage.get(HANDOFF_DISMISS_KEY);
  assert('Dismiss stores chatId in storage', Boolean(raw[HANDOFF_DISMISS_KEY]?.[chatId]));

  const stillDismissedAt85 = await reconcileHandoffDismissal(storage, chatId, 85);
  assert('At 85% after dismiss, stays dismissed', stillDismissedAt85 === true);

  const clearedAt75 = await reconcileHandoffDismissal(storage, chatId, 75);
  assert('Dropping below 80% clears dismissal', clearedAt75 === false);

  const retriggeredAt80 = await reconcileHandoffDismissal(storage, chatId, 80);
  assert('Rising to 80% after drop allows re-trigger', retriggeredAt80 === false &&
    shouldShowHandoffSuggestion({ percentage: 80, limitEvidenceType: 'OBSERVED', enabled: true, dismissed: retriggeredAt80 }));

  // Settings default
  assert('DEFAULT_SETTINGS.features.handoffSuggestion defaults to true', DEFAULT_SETTINGS.features.handoffSuggestion === true);
  assert('normalizeSettings({ features: { handoffSuggestion: false } }) respects false', normalizeSettings({ features: { handoffSuggestion: false } }).features.handoffSuggestion === false);

  console.log(`  Smart Handoff Suggestion Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
