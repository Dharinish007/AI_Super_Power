/**
 * AI Context Monitor - Selector Health Check
 *
 * Defines required and optional DOM selectors per provider and evaluates
 * whether the current page structure matches expectations.
 * Statuses: OK | DEGRADED | BROKEN.
 */

export const PROVIDER_SELECTORS = Object.freeze({
  ChatGPT: [
    {
      name: 'composer',
      selector: '#prompt-textarea, [data-testid="prompt-textarea"], div#prompt-textarea, div[contenteditable="true"][id*="prompt"], div[contenteditable="true"][role="textbox"], form [contenteditable="true"], form textarea, textarea[placeholder*="message" i], textarea[placeholder*="ChatGPT" i], textarea[data-id], [data-id="root"] textarea, [data-id="root"] [contenteditable="true"]',
      purpose: 'Locate chat input box',
      required: true
    },
    {
      name: 'message_turns',
      selector: "[data-message-author-role='user'], [data-message-author-role='assistant'], [data-testid^='conversation-turn-']",
      purpose: 'Read conversation messages',
      required: false,
      requiredOnChat: true
    },
    {
      name: 'model_switcher',
      selector: "button[data-testid='model-switcher-dropdown'], button[aria-haspopup='menu'][data-testid*='model'], [data-testid='model-selector']",
      purpose: 'Detect active model',
      required: false
    }
  ],
  Claude: [
    {
      name: 'composer',
      selector: 'div.ProseMirror[contenteditable="true"], [data-testid="chat-input"], fieldset [contenteditable="true"]',
      purpose: 'Locate chat input box',
      required: true
    },
    {
      name: 'message_turns',
      selector: '[data-testid="user-message"], .font-claude-response, .font-claude-message',
      purpose: 'Read conversation messages',
      required: false,
      requiredOnChat: true
    },
    {
      name: 'model_switcher',
      selector: '[data-testid="model-selector-dropdown"], button[aria-haspopup="menu"]',
      purpose: 'Detect active model',
      required: false
    }
  ],
  Gemini: [
    {
      name: 'composer',
      selector: 'rich-textarea [contenteditable="true"], div.ql-editor[contenteditable="true"], [aria-label*="prompt" i], textarea',
      purpose: 'Locate chat input box',
      required: true
    },
    {
      name: 'message_turns',
      selector: 'user-query, model-response',
      purpose: 'Read conversation messages',
      required: false,
      requiredOnChat: true
    },
    {
      name: 'model_switcher',
      selector: 'bard-mode-switcher button, [data-test-id="bard-mode-menu-button"]',
      purpose: 'Detect active model',
      required: false
    }
  ]
});

/**
 * Checks DOM selector health for a provider.
 * @param {string} providerName
 * @param {Document|Element|null} doc
 * @param {{ hasConversation?: boolean, hasAuthoritativeData?: boolean, hasMessages?: boolean, awaitingData?: boolean }} [opts]
 * @returns {{
 *   status: 'OK'|'DEGRADED'|'BROKEN',
 *   provider: string,
 *   checkedAt: string,
 *   missingRequired: string[],
 *   missingOptional: string[],
 *   results: Array<{ name: string, purpose: string, required: boolean, found: boolean }>
 * }}
 */
export function checkSelectorHealth(providerName, doc, { hasConversation = false, hasAuthoritativeData = false, hasMessages = false, awaitingData = false } = {}) {
  const checkedAt = new Date().toISOString();
  const defs = PROVIDER_SELECTORS[providerName] || [];
  if (!doc || typeof doc.querySelector !== 'function' || defs.length === 0) {
    return {
      status: (hasMessages || hasAuthoritativeData || awaitingData) ? 'DEGRADED' : 'BROKEN',
      provider: String(providerName || 'Unknown'),
      checkedAt,
      missingRequired: defs.filter(d => d.required || (d.requiredOnChat && hasConversation && !hasAuthoritativeData && !hasMessages)).map(d => d.name),
      missingOptional: [],
      results: []
    };
  }

  const missingRequired = [];
  const missingOptional = [];
  const results = [];

  for (const def of defs) {
    const isRequired = Boolean(def.required || (def.requiredOnChat && hasConversation && !hasAuthoritativeData && !hasMessages));
    let found;
    try {
      found = Boolean(doc.querySelector(def.selector));
    } catch (_) {
      found = false;
    }
    results.push({ name: def.name, purpose: def.purpose, required: isRequired, found });
    if (!found) {
      if (isRequired) missingRequired.push(def.name);
      else missingOptional.push(def.name);
    }
  }

  const status = (missingRequired.length > 0 && !hasMessages && !hasAuthoritativeData && !awaitingData)
    ? 'BROKEN'
    : ((missingRequired.length > 0 || missingOptional.length > 0) ? 'DEGRADED' : 'OK');

  return {
    status,
    provider: String(providerName),
    checkedAt,
    missingRequired,
    missingOptional,
    results
  };
}
