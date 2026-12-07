/**
 * AI Context Monitor - Background Service Worker
 *
 * Ephemeral Manifest V3 Service Worker, stateless.
 * - Manages the toolbar badge (utilization percentage and alert color) per tab.
 * - The toolbar icon opens the side panel.
 * Content scripts send only the badge numbers; nothing is stored here.
 */

// Colors for action badge based on context utilization
const BADGE_COLORS = {
  NORMAL: '#10a37f', // Green
  WARNING: '#f59e0b', // Amber (65-85%)
  CRITICAL: '#ef4444' // Red (>85%)
};

/**
 * Updates the extension toolbar badge for a specific tab.
 * @param {number|undefined} tabId
 * @param {number|null|undefined} percent Utilization; blank badge when null / undefined
 */
async function updateActionBadge(tabId, percent, estimated = false) {
  if (!chrome.action) return;

  try {
    if (percent === null || percent === undefined || !Number.isFinite(percent)) {
      await chrome.action.setBadgeText({ tabId, text: '' });
      if (typeof chrome.action.setTitle === 'function') {
        await chrome.action.setTitle({ tabId, title: 'AI Context Monitor: open the side panel' });
      }
      return;
    }

    const rounded = Math.round(percent);
    const badgeText = estimated ? `~${rounded}%` : `${rounded}%`;
    await chrome.action.setBadgeText({ tabId, text: badgeText });
    if (typeof chrome.action.setTitle === 'function') {
      await chrome.action.setTitle({
        tabId,
        title: estimated
          ? `AI Context Monitor: ~${rounded}% est. used`
          : `AI Context Monitor: ${rounded}% used`
      });
    }

    let color = BADGE_COLORS.NORMAL;
    if (percent >= 85) {
      color = BADGE_COLORS.CRITICAL;
    } else if (percent >= 65) {
      color = BADGE_COLORS.WARNING;
    }

    await chrome.action.setBadgeBackgroundColor({ tabId, color });
  } catch (err) {
    console.error('[AI Context Monitor] Badge update error:', err);
  }
}

// A full page load (refresh, or leaving the site) clears the badge; the new page's content script sets it again
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return;
  if (chrome.action) chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
});

const EXPORT_STORAGE_KEY = 'export:pending';

function newExportId() {
  return globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Context updates and export-tab handoff from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'OPEN_EXPORT_TAB') {
    const html = message.payload?.html;
    if (typeof html !== 'string' || !html) {
      sendResponse({ success: false, error: 'Missing export HTML' });
      return false;
    }
    (async () => {
      try {
        if (!chrome.storage?.session || !chrome.tabs?.create) {
          sendResponse({ success: false, error: 'Session storage or tabs API unavailable' });
          return;
        }
        const id = newExportId();
        await chrome.storage.session.set({
          [`${EXPORT_STORAGE_KEY}:${id}`]: { html, createdAt: Date.now() }
        });
        await chrome.tabs.create({ url: chrome.runtime.getURL(`export/export.html?id=${encodeURIComponent(id)}`) });
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: err?.message || 'Failed to open export tab' });
      }
    })();
    return true; // Keep channel open for async response
  }

  if (message?.type !== 'CONTEXT_UPDATED') return false;
  if (typeof sender?.tab?.id !== 'number') {
    sendResponse({ success: false });
    return false;
  }

  // Blank while the conversation is still loading, never "0%"
  const { percentage, awaitingData, estimated, evidenceType } = message.payload || {};
  const isEstimated = estimated === true || evidenceType === 'ESTIMATED';
  updateActionBadge(sender.tab.id, awaitingData ? null : percentage, isEstimated).then(() => sendResponse({ success: true }));
  return true; // Keep channel open for async response
});

// Toolbar icon: opens the side panel (Chrome narrows the page to make room)
chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
