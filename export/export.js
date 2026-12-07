export const EXPORT_STORAGE_KEY = 'export:pending';
export const EXPORT_TTL_MS = 5 * 60 * 1000;

function stripUnsafeNodes(node) {
  if (!node || typeof node !== 'object') return;
  if (node.tagName && String(node.tagName).toLowerCase() === 'script') {
    node.remove?.();
    return;
  }
  if (node.attributes && typeof node.removeAttribute === 'function') {
    for (const attr of Array.from(node.attributes)) {
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
    }
  }
  if (node.childNodes) {
    for (const child of Array.from(node.childNodes)) stripUnsafeNodes(child);
  }
}

/**
 * Reads pending export HTML from chrome.storage.session, clears the key immediately,
 * renders the document cleanly into the extension page, and binds the Print button.
 */
export async function renderPendingExport({
  storage = typeof chrome !== 'undefined' ? chrome.storage?.session : null,
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null,
  now = Date.now(),
  ttlMs = EXPORT_TTL_MS
} = {}) {
  if (!doc) return { ok: false, reason: 'no_document' };

  if (!storage || typeof storage.get !== 'function') {
    const fallback = doc.getElementById('export-fallback');
    if (fallback) fallback.textContent = 'Session storage is unavailable.';
    return { ok: false, reason: 'no_storage' };
  }

  const exportId = win?.location?.search ? new URLSearchParams(win.location.search).get('id') : null;
  const storageKey = exportId ? `${EXPORT_STORAGE_KEY}:${exportId}` : EXPORT_STORAGE_KEY;

  let entry;
  try {
    const res = await storage.get(storageKey);
    entry = res ? res[storageKey] : null;
  } finally {
    if (typeof storage.remove === 'function') {
      await storage.remove(storageKey).catch(() => {});
    }
  }

  if (!entry || typeof entry.html !== 'string' || !entry.html.trim()) {
    const fallback = doc.getElementById('export-fallback');
    if (fallback) fallback.textContent = 'No pending export found. Please trigger Export chat again.';
    return { ok: false, reason: 'empty' };
  }

  if (typeof entry.createdAt === 'number' && now - entry.createdAt > ttlMs) {
    const fallback = doc.getElementById('export-fallback');
    if (fallback) fallback.textContent = 'Export session expired. Please trigger Export chat again.';
    return { ok: false, reason: 'expired' };
  }

  const Parser = win?.DOMParser || globalThis.DOMParser;
  if (typeof Parser === 'function') {
    const parsed = new Parser().parseFromString(entry.html, 'text/html');
    if (parsed.title) doc.title = parsed.title;

    const headStyles = parsed.head?.querySelectorAll('style') || [];
    for (const styleEl of headStyles) {
      doc.head?.appendChild(doc.importNode ? doc.importNode(styleEl, true) : styleEl.cloneNode(true));
    }

    if (doc.body && parsed.body) {
      doc.body.textContent = '';
      for (const child of Array.from(parsed.body.childNodes)) {
        if (child?.tagName && String(child.tagName).toLowerCase() === 'script') continue;
        stripUnsafeNodes(child);
        doc.body.appendChild(doc.importNode ? doc.importNode(child, true) : child.cloneNode(true));
      }
    }
  }

  const printBtn = doc.querySelector('.print-button');
  if (printBtn && typeof printBtn.addEventListener === 'function') {
    printBtn.addEventListener('click', () => {
      win?.print?.();
    });
  }

  return { ok: true };
}

if (typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.storage?.session) {
  document.addEventListener('DOMContentLoaded', () => {
    renderPendingExport().catch((err) => {
      console.warn('[AI Context Monitor] Failed to render export:', err);
    });
  });
}
