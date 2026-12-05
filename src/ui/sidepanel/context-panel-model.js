/**
 * Side Panel Context View - Pure View-Model Helpers
 *
 * DOM-free, platform-agnostic helpers that derive threshold bands,
 * percentage formatting, turn-pace forecasts, breakdown segments,
 * top consumers, countdown strings, and action-bar states from
 * a sidepanel view-model (`vm`).
 */

export const SIDEBAR_THRESHOLDS = Object.freeze({ warn: 60, danger: 80 });
export const RECENT_PACE_TURNS = 5;

const VALID_EVIDENCE_TAGS = new Set(['EXACT', 'OBSERVED', 'ESTIMATED', 'UNKNOWN']);

function normalizeTag(tag, fallback = 'ESTIMATED') {
  return typeof tag === 'string' && VALID_EVIDENCE_TAGS.has(tag) ? tag : fallback;
}

function getConversationTag(vm) {
  const rows = Array.isArray(vm?.breakdown) ? vm.breakdown : [];
  for (const row of rows) {
    if (!row || typeof row.label !== 'string') continue;
    if (row.label === 'You' || row.label.includes('+ tools') || row.label.includes('& tools')) {
      if (VALID_EVIDENCE_TAGS.has(row.tag)) return row.tag;
    }
  }
  return 'ESTIMATED';
}

function getAttachmentsTag(vm) {
  const rows = Array.isArray(vm?.breakdown) ? vm.breakdown : [];
  for (const row of rows) {
    if (row && row.label === 'Attachments' && VALID_EVIDENCE_TAGS.has(row.tag)) {
      return row.tag;
    }
  }
  return 'ESTIMATED';
}

function segmentTagFromHidden(items, fallback = 'ESTIMATED') {
  if (!items.length) return fallback;
  const anyEstimated = items.some(i => i.note === 'estimate');
  if (anyEstimated) return 'ESTIMATED';
  return 'OBSERVED';
}

export function isUsageEstimated(vm) {
  if (!vm || typeof vm !== 'object') return true;
  const ev = vm.usageEvidenceType || vm.tokenEvidenceType || vm.evidenceType;
  if (ev === 'EXACT') return false;
  if (ev === 'ESTIMATED') return true;
  const rows = Array.isArray(vm.breakdown) ? vm.breakdown : [];
  for (const row of rows) {
    if (!row || typeof row.label !== 'string') continue;
    if (row.label === 'You' || row.label.includes('+ tools') || row.label.includes('& tools')) {
      if (row.tag === 'EXACT') return false;
      if (row.tag === 'ESTIMATED') return true;
    }
  }
  if (vm.context?.confidence === 'exact' || vm.context?.source === 'exact') return false;
  return true;
}

/**
 * Maps a usage percentage to a sidebar threshold band.
 * - null / undefined / non-finite -> unknown
 * - < 60 -> healthy
 * - 60 to < 80 -> getting_full
 * - >= 80 -> near_limit
 * @param {number|null|undefined} pct
 * @returns {{ status: 'unknown'|'healthy'|'getting_full'|'near_limit', label: string, colorToken: 'muted'|'good'|'warn'|'danger' }}
 */
export function thresholdBandFor(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return { status: 'unknown', label: 'UNKNOWN', colorToken: 'muted' };
  }
  if (pct < SIDEBAR_THRESHOLDS.warn) {
    return { status: 'healthy', label: 'Healthy', colorToken: 'good' };
  }
  if (pct < SIDEBAR_THRESHOLDS.danger) {
    return { status: 'getting_full', label: 'Getting full', colorToken: 'warn' };
  }
  return { status: 'near_limit', label: 'Near limit', colorToken: 'danger' };
}

/**
 * Formats a usage percentage for sidebar display:
 * - null / undefined / non-finite -> null
 * - negative values clamped to 0
 * - 0 -> '0%'
 * - (0, 10) -> one decimal place (e.g. '0.1%', '4.3%', '9.9%'), promoting to '10%' if rounding hits 10
 * - >= 10 -> rounded whole number (e.g. '10%', '80%', '100%')
 * @param {number|null|undefined} pct
 * @returns {string|null}
 */
export function formatPct(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return null;
  }
  const v = Math.max(0, pct);
  if (v === 0) return '0%';
  if (v < 10) {
    const rounded = Math.round(v * 10) / 10;
    if (rounded >= 10) return '10%';
    return `${rounded.toFixed(1)}%`;
  }
  return `${Math.round(v)}%`;
}

/**
 * Estimates remaining turns at the user's recent pace over the last RECENT_PACE_TURNS completed turns.
 * @param {Array<{ tokens?: number, isStreaming?: boolean }>|null|undefined} messages
 * @param {number|null|undefined} remainingTokens
 * @param {boolean} hasLimit
 * @returns {{ text: string, turns: number|null, tag: 'ESTIMATED'|null }}
 */
export function computeTurnForecast(messages, remainingTokens, hasLimit) {
  if (
    !hasLimit ||
    remainingTokens === null ||
    remainingTokens === undefined ||
    !Number.isFinite(remainingTokens) ||
    !Array.isArray(messages)
  ) {
    return { text: 'UNKNOWN', turns: null, tag: null };
  }

  const completed = messages.filter(m => m && m.isStreaming !== true);

  if (remainingTokens <= 0) {
    return { text: '0 turns left', turns: 0, tag: 'ESTIMATED' };
  }

  if (completed.length < 2) {
    return { text: 'Not enough turns to estimate.', turns: null, tag: 'ESTIMATED' };
  }

  const recent = completed.slice(-RECENT_PACE_TURNS);
  let sum = 0;
  for (const turn of recent) {
    if (typeof turn.tokens !== 'number' || !Number.isFinite(turn.tokens) || turn.tokens < 0) {
      return { text: 'UNKNOWN', turns: null, tag: null };
    }
    sum += turn.tokens;
  }

  if (sum <= 0) {
    return { text: 'UNKNOWN', turns: null, tag: null };
  }

  const avg = sum / recent.length;
  if (avg <= 0) {
    return { text: 'UNKNOWN', turns: null, tag: null };
  }

  const turns = Math.floor(remainingTokens / avg);
  return {
    text: `About ${turns} ${turns === 1 ? 'turn' : 'turns'} left at your recent pace.`,
    turns,
    tag: 'ESTIMATED'
  };
}

/**
 * Builds ordered, non-duplicated context breakdown segments from measured values only,
 * reconciling any gap against `vm.usedTokens` as `Not visible to extension`.
 * @param {Object} [vm]
 * @returns {{
 *   segments: Array<{ key: string, label: string, tokens: number, percent: number|null, formattedPct: string|null, tag: string, detail: string, colorVar: string }>,
 *   totalSum: number,
 *   totalLabel: string,
 *   hasGap: boolean
 * }}
 */
export function buildBreakdownSegments(vm = {}) {
  const safeVm = vm && typeof vm === 'object' ? vm : {};
  const hasLimit = typeof safeVm.contextLimit === 'number' && Number.isFinite(safeVm.contextLimit) && safeVm.contextLimit > 0;
  const contextLimit = hasLimit ? safeVm.contextLimit : null;
  const convoTag = getConversationTag(safeVm);

  const hiddenItems = Array.isArray(safeVm.hiddenItems) ? safeVm.hiddenItems : [];
  const countedHidden = hiddenItems.filter(
    i => i && i.note !== 'not counted' && typeof i.tokens === 'number' && Number.isFinite(i.tokens) && i.tokens > 0
  );

  const systemHidden = [];
  const memoryHidden = [];
  const toolHidden = [];

  for (const item of countedHidden) {
    const label = typeof item.label === 'string' ? item.label : '';
    if (/system|instruction/i.test(label)) {
      systemHidden.push(item);
    } else if (/memor/i.test(label)) {
      memoryHidden.push(item);
    } else if (/tool/i.test(label)) {
      toolHidden.push(item);
    } else {
      // Unmapped counted hidden item goes to system prompt once without duplication
      systemHidden.push(item);
    }
  }

  const sumTokens = (arr) => arr.reduce((s, item) => s + item.tokens, 0);

  let systemTokens = sumTokens(systemHidden);
  let systemTag = systemHidden.length > 0 ? segmentTagFromHidden(systemHidden) : 'ESTIMATED';
  if (countedHidden.length === 0 && typeof safeVm.stats?.hidden === 'number' && Number.isFinite(safeVm.stats.hidden) && safeVm.stats.hidden > 0) {
    systemTokens = safeVm.stats.hidden;
    systemTag = 'ESTIMATED';
  }

  const memoryTokens = sumTokens(memoryHidden);
  const memoryTag = segmentTagFromHidden(memoryHidden);

  const messages = Array.isArray(safeVm.messages) ? safeVm.messages : [];
  let toolMessageTokens = 0;
  for (const m of messages) {
    if (m && m.role === 'tool' && typeof m.tokens === 'number' && Number.isFinite(m.tokens) && m.tokens > 0) {
      toolMessageTokens += m.tokens;
    }
  }

  const toolHiddenTokens = sumTokens(toolHidden);
  const toolsTokens = toolHiddenTokens + toolMessageTokens;
  const toolsTag = toolHidden.length > 0
    ? segmentTagFromHidden(toolHidden)
    : convoTag;

  const userTokens = (typeof safeVm.stats?.user === 'number' && Number.isFinite(safeVm.stats.user) && safeVm.stats.user > 0)
    ? safeVm.stats.user
    : 0;

  const rawAssistant = (typeof safeVm.stats?.assistant === 'number' && Number.isFinite(safeVm.stats.assistant) && safeVm.stats.assistant > 0)
    ? safeVm.stats.assistant
    : 0;
  const replyTokens = Math.max(0, rawAssistant - toolMessageTokens);

  const attachmentFiles = Array.isArray(safeVm.attachmentFiles) ? safeVm.attachmentFiles : [];
  let attachmentTokens = 0;
  for (const file of attachmentFiles) {
    if (file && typeof file.tokens === 'number' && Number.isFinite(file.tokens) && file.tokens > 0) {
      attachmentTokens += file.tokens;
    }
  }

  const mkSegment = (key, label, tokens, tag, detail, colorVar) => {
    const percent = hasLimit ? (tokens / contextLimit) * 100 : null;
    return {
      key,
      label,
      tokens,
      percent,
      formattedPct: formatPct(percent),
      tag: normalizeTag(tag),
      detail,
      colorVar
    };
  };

  const segments = [];
  if (systemTokens > 0) {
    const sysPct = hasLimit ? formatPct((systemTokens / contextLimit) * 100) : null;
    const sysDetail = `System prompt metadata only: ${systemTokens.toLocaleString()} tokens${sysPct ? ` (${sysPct})` : ''}`;
    segments.push(mkSegment('system', 'System Prompt', systemTokens, systemTag, sysDetail, 'var(--s1)'));
  }
  if (memoryTokens > 0) {
    segments.push(mkSegment('memory', 'Memory', memoryTokens, memoryTag, 'Saved memory context', 'var(--s2)'));
  }
  if (toolsTokens > 0) {
    segments.push(mkSegment('tools', 'Tools', toolsTokens, toolsTag, 'Tool schemas and tool outputs', 'var(--s3)'));
  }
  if (userTokens > 0) {
    segments.push(mkSegment('user', 'Your Messages', userTokens, convoTag, 'Your prompts and messages', 'var(--s4)'));
  }
  if (replyTokens > 0) {
    segments.push(mkSegment('assistant', 'Replies & Tools', replyTokens, convoTag, 'Model replies and inline tool calls', 'var(--s5)'));
  }
  if (attachmentTokens > 0) {
    segments.push(mkSegment('attachments', 'Attachments', attachmentTokens, getAttachmentsTag(safeVm), 'Measured attached files', 'var(--s6)'));
  }

  const segmentSum = segments.reduce((sum, seg) => sum + seg.tokens, 0);
  const usedTotal = (typeof safeVm.usedTokens === 'number' && Number.isFinite(safeVm.usedTokens))
    ? safeVm.usedTokens
    : null;
  const diff = usedTotal !== null ? usedTotal - segmentSum : 0;
  const hasGap = usedTotal !== null && diff !== 0;

  if (hasGap) {
    const percent = hasLimit ? (diff / contextLimit) * 100 : null;
    segments.push({
      key: 'unattributed',
      label: 'Not visible to extension',
      tokens: diff,
      percent,
      formattedPct: formatPct(percent),
      tag: 'ESTIMATED',
      detail: 'Difference between reported total and categorized segments.',
      colorVar: 'var(--muted)'
    });
  }

  const hasNonMessageSegments = segments.some(
    s => s.key === 'system' || s.key === 'memory' || s.key === 'tools' || s.key === 'attachments' || s.key === 'unattributed'
  );
  let totalLabel = 'No measured context';
  if (segments.length > 0) {
    totalLabel = hasNonMessageSegments
      ? 'Measured context, system, and tools'
      : 'Messages and inline tools';
  }

  return {
    segments,
    totalSum: usedTotal !== null ? usedTotal : segmentSum,
    totalLabel,
    hasGap
  };
}

/**
 * Builds up to 3 ranked top token-consuming turns using plain labels (no '#').
 * Reads `vm.messages` and falls back to `vm.biggest` if `vm.messages` has no measured items.
 * @param {Object} [vm]
 * @returns {Array<{ rank: number, sourceLabel: string, label: string, tokens: number, tag: string, ratio: number, role: string, turn: number|null, id: string|null }>}
 */
export function buildTopConsumers(vm = {}) {
  const safeVm = vm && typeof vm === 'object' ? vm : {};
  const convoTag = getConversationTag(safeVm);

  const rawMessages = Array.isArray(safeVm.messages) ? safeVm.messages : [];
  const rawBiggest = Array.isArray(safeVm.biggest) ? safeVm.biggest : [];

  const validMessages = rawMessages.filter(
    m => m && typeof m.tokens === 'number' && Number.isFinite(m.tokens) && m.tokens > 0
  );

  const sourceList = validMessages.length > 0
    ? validMessages
    : rawBiggest.filter(b => b && typeof b.tokens === 'number' && Number.isFinite(b.tokens) && b.tokens > 0);

  const indexed = sourceList
    .map((item, idx) => ({ item, turnNum: (typeof item?.turn === 'number' && Number.isFinite(item.turn) && item.turn > 0) ? item.turn : (idx + 1) }))
    .filter(e => e.item && typeof e.item.tokens === 'number' && Number.isFinite(e.item.tokens) && e.item.tokens > 0);

  if (indexed.length === 0) return [];

  const sorted = [...indexed].sort((a, b) => b.item.tokens - a.item.tokens).slice(0, 3);
  const maxTokens = sorted[0].item.tokens;

  return sorted.map(({ item, turnNum }, idx) => {
    const role = typeof item.role === 'string' ? item.role : 'unknown';
    const label = `Message ${turnNum}`;
    const ratio = maxTokens > 0 ? Math.min(1, Math.max(0, item.tokens / maxTokens)) : 0;

    return {
      rank: idx + 1,
      sourceLabel: label,
      label,
      tokens: item.tokens,
      tag: normalizeTag(item.tag, convoTag),
      ratio,
      role,
      turn: turnNum,
      id: item.id ?? null
    };
  });
}

/**
 * Formats a quota reset timestamp for the side panel.
 * Accepts epoch seconds (< 1e12), epoch ms, or ISO date string.
 * @param {number|string|null|undefined} resetsAt
 * @param {number} [now]
 * @returns {string}
 */
export function formatCountdown(resetsAt, now = Date.now()) {
  if (resetsAt === null || resetsAt === undefined || resetsAt === '' || typeof resetsAt === 'boolean') {
    return 'Reset time UNKNOWN';
  }

  let ts;
  if (typeof resetsAt === 'number') {
    if (!Number.isFinite(resetsAt) || resetsAt <= 0) return 'Reset time UNKNOWN';
    ts = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  } else if (typeof resetsAt === 'string') {
    const parsed = Date.parse(resetsAt);
    if (!Number.isFinite(parsed)) return 'Reset time UNKNOWN';
    ts = parsed;
  } else {
    return 'Reset time UNKNOWN';
  }

  const refNow = (typeof now === 'number' && Number.isFinite(now)) ? now : Date.now();
  const diffMs = ts - refNow;

  if (diffMs <= 0) return 'Resetting now.';
  if (diffMs < 60000) return 'Resets in under 1m';

  const totalMin = Math.floor(diffMs / 60000);
  if (totalMin < 60) {
    return `Resets in ${totalMin}m`;
  }

  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `Resets in ${hrs}h ${mins}m`;
}

/**
 * Determines the footer action-bar state from usage percentage and limit presence.
 * - unknown / no limit / < 60 -> 'hidden'
 * - 60 to < 80 -> 'summarize'
 * - >= 80 -> 'handoff'
 * @param {number|null|undefined} pct
 * @param {boolean} hasLimit
 * @returns {'hidden'|'summarize'|'handoff'}
 */
export function getActionBarState(pct, hasLimit) {
  if (!hasLimit || pct === null || pct === undefined || !Number.isFinite(pct)) {
    return 'hidden';
  }
  if (pct < SIDEBAR_THRESHOLDS.warn) return 'hidden';
  if (pct < SIDEBAR_THRESHOLDS.danger) return 'summarize';
  return 'handoff';
}
