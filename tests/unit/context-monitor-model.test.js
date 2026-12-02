/**
 * Unit tests for Context Monitor pure view-model (thresholds, math, categories, missing data).
 */
import { buildContextMonitorModel, getContextWarningState, CONTEXT_WARNING_THRESHOLDS } from '../../src/ui/widget/context-monitor-model.js';

export function runContextMonitorModelTests() {
  console.log('--- Running Context Monitor Model Tests ---');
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

  // Threshold boundaries
  assert('Thresholds export expected defaults',
    CONTEXT_WARNING_THRESHOLDS.approaching === 70 &&
    CONTEXT_WARNING_THRESHOLDS.critical === 85 &&
    CONTEXT_WARNING_THRESHOLDS.veryCritical === 95);

  assert('0% and 69% are healthy',
    getContextWarningState(0, true).level === 'healthy' &&
    getContextWarningState(69, true).level === 'healthy');

  assert('70% and 84% are approaching',
    getContextWarningState(70, true).level === 'approaching' &&
    getContextWarningState(84, true).level === 'approaching');

  assert('85% and 94% are critical',
    getContextWarningState(85, true).level === 'critical' &&
    getContextWarningState(94, true).level === 'critical');

  assert('95% and 100% are very_critical',
    getContextWarningState(95, true).level === 'very_critical' &&
    getContextWarningState(100, true).level === 'very_critical');

  assert('Unreliable capacity returns unknown warning state',
    getContextWarningState(null, false).level === 'unknown' &&
    getContextWarningState(50, false).level === 'unknown');

  // Math consistency and no invented Hidden category
  const model = buildContextMonitorModel({
    provider: 'Claude',
    model: 'Sonnet 5',
    context: { used: 69800, limit: 200000, source: 'estimated' },
    breakdown: { user: 12000, assistant: 20000, system: 37800 }
  });

  assert('Computes used, limit, remaining, and percentage consistently',
    model.used === 69800 &&
    model.limit === 200000 &&
    model.remaining === 130200 &&
    model.percent === 35 &&
    model.remainingPercent === 65 &&
    model.isApprox === true &&
    model.warning.level === 'healthy');

  assert('Exposes only supported categories (System, You, Claude) with no Hidden category',
    model.categories.length === 3 &&
    model.categories.map(c => c.key).join(',') === 'system,user,assistant' &&
    !model.categories.some(c => c.key === 'hidden'));

  const barSum = model.categories.reduce((s, c) => s + c.barPercent, 0) + model.availableBarPercent;
  assert('Segmented bar percentages plus available capacity sum to 100%',
    Math.abs(barSum - 100) < 0.001);

  // Missing / unknown capacity & zero usage
  const unknownModel = buildContextMonitorModel({
    provider: 'Claude',
    context: { used: 5000, limit: null },
    breakdown: { user: 2000, assistant: 3000 }
  });
  assert('Missing limit produces null percent/remaining and unknown warning',
    unknownModel.hasReliableCapacity === false &&
    unknownModel.percent === null &&
    unknownModel.remaining === null &&
    unknownModel.warning.level === 'unknown');

  const zeroModel = buildContextMonitorModel({
    provider: 'Claude',
    context: { used: 0, limit: 200000, source: 'estimated' },
    breakdown: { user: 0, assistant: 0, system: 0 }
  });
  assert('Zero usage computes 0% used, 100% remaining, and healthy',
    zeroModel.percent === 0 &&
    zeroModel.remainingPercent === 100 &&
    zeroModel.remaining === 200000 &&
    zeroModel.warning.level === 'healthy');

  return { passed, failed };
}
