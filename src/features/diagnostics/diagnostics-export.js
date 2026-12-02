/**
 * AI Context Monitor - Diagnostics Export (No Chat Content)
 *
 * Builds a sanitized JSON bug-report bundle containing runtime metadata,
 * model/plan/limit provenance, selector health, and the last 20 non-content errors.
 * Never includes message text, capsule/skill bodies, titles, file names, or URLs
 * with query strings or conversation IDs.
 */

const MAX_ERRORS = 20;

/**
 * Extracts a safe browser version string from a User-Agent without extra host details.
 * @param {string} [ua]
 * @returns {string}
 */
export function parseBrowserVersion(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const s = String(ua || '');
  const m = s.match(/(Edg|Chrome|Chromium|Firefox)\/([\d.]+)/);
  return m ? `${m[1]}/${m[2]}` : 'unknown';
}

/**
 * Classifies a page URL into a generic route type without exposing IDs or query strings.
 * @param {string} [url]
 * @returns {string}
 */
export function classifyRouteType(url) {
  if (!url || typeof url !== 'string') return 'unknown';
  let u;
  try {
    u = new URL(url);
  } catch (_) {
    return 'unknown';
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname || '/';
  const hash = u.hash || '';

  if (host === 'chatgpt.com' || host === 'chat.openai.com' || host.endsWith('.chatgpt.com')) {
    if (/^\/g\/[^/]+\/c\/[^/]+/i.test(path)) return 'custom_gpt_chat';
    if (/^\/g\/[^/]+/i.test(path)) return 'custom_gpt';
    if (/^\/c\/[^/]+/i.test(path)) return 'chat';
    if (path === '/' || path === '') return 'new_chat';
    return 'other';
  }

  if (host === 'claude.ai' || host.endsWith('.claude.ai')) {
    if (/^#settings/i.test(hash) || /^\/settings/i.test(path)) return 'settings';
    if (/^\/chat\/[^/]+/i.test(path)) return 'chat';
    if (/^\/new(?:\/|$)/i.test(path)) return 'new_chat';
    if (path === '/' || path === '') return 'home';
    return 'other';
  }

  if (host === 'gemini.google.com' || host.endsWith('.gemini.google.com')) {
    if (/^\/app\/[^/]+/i.test(path)) return 'chat';
    if (/^\/(?:app|u\/\d+\/app)(?:\/|$)/i.test(path)) return 'new_chat';
    if (path === '/' || path === '') return 'home';
    return 'other';
  }

  return 'unsupported';
}

/**
 * Strips URLs, query strings, and potential IDs from an error record.
 * @param {Object|string} err
 * @returns {{ code: string, source: string, message: string, at: string|null }}
 */
export function sanitizeDiagnosticsError(err) {
  if (!err) return { code: 'UNKNOWN', source: 'unknown', message: 'Unknown error', at: null };
  const raw = typeof err === 'string' ? { message: err } : err;
  const cleanMsg = String(raw.message || raw.code || 'Error')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\?[a-z0-9_=&%-]+/gi, '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '[id]')
    .slice(0, 160);
  return {
    code: String(raw.code || 'ERROR').slice(0, 48),
    source: String(raw.source || 'runtime').slice(0, 48),
    message: cleanMsg,
    at: raw.at ? String(raw.at) : null
  };
}

/**
 * Normalizes limit source to one of EXACT, OBSERVED, ESTIMATED, UNKNOWN.
 * @param {string|null|undefined} raw
 * @returns {'EXACT'|'OBSERVED'|'ESTIMATED'|'UNKNOWN'}
 */
function normalizeLimitSource(raw) {
  const up = String(raw || '').toUpperCase();
  if (up === 'EXACT' || up === 'OBSERVED' || up === 'ESTIMATED' || up === 'UNKNOWN') return up;
  return 'UNKNOWN';
}

/**
 * Builds a content-free diagnostics bundle suitable for JSON export.
 * @param {Object} [input]
 * @returns {Object}
 */
export function buildDiagnosticsReport(input = {}) {
  const diag = input.diagnostics || {};
  const vm = input.vm || {};
  const rawErrors = Array.isArray(input.errors)
    ? input.errors
    : (Array.isArray(diag.errors) ? diag.errors : []);

  const modelId = diag.model?.id || vm.model || 'Unknown';
  const modelFamily = diag.model?.family || vm.modelFamily || null;
  const planTier = diag.plan?.tier || vm.plan || 'unknown';
  const limitSource = normalizeLimitSource(
    input.limitSource ||
    diag.limit?.evidenceType ||
    diag.accuracy?.limit ||
    (vm.limitStatus === 'VERIFIED' || vm.limitStatus === 'OBSERVED' ? 'OBSERVED' : null)
  );

  return {
    schemaVersion: 1,
    note: 'Contains no chat content.',
    exportedAt: input.exportedAt || new Date().toISOString(),
    extensionVersion: String(input.extensionVersion || diag.version || '1.1.0'),
    browserVersion: parseBrowserVersion(input.browserVersion),
    provider: String(input.provider || diag.provider || vm.provider || 'Unknown'),
    routeType: input.routeType || classifyRouteType(input.url),
    model: {
      id: String(modelId),
      family: modelFamily ? String(modelFamily) : null
    },
    plan: {
      tier: String(planTier)
    },
    limitSource,
    selectorHealth: input.selectorHealth || diag.selectorHealth || 'not available',
    recentErrors: rawErrors.slice(-MAX_ERRORS).map(sanitizeDiagnosticsError)
  };
}
