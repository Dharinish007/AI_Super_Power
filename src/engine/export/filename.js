/**
 * Context Monitor - Export Filename Sanitizer
 *
 * Formats safe, deterministic export filenames:
 * `{provider}_{title-slug}_{YYYY-MM-DD_HHmm}.{ext}`
 *
 * Rules:
 * - Strip forbidden filesystem characters: <>:"/\|?* (and control chars)
 * - Collapse whitespace to hyphens
 * - Lowercase slug
 * - Cap total filename length at 80 characters
 * - 100% pure, headless, DOM-free
 */

const FORBIDDEN_CHARS_RE = /[<>:"/\\|?*]/g;

/**
 * Strips ASCII control characters (0x00-0x1F) without triggering no-control-regex.
 * @param {string} str
 * @returns {string}
 */
function stripControlChars(str) {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) >= 32) {
      out += str[i];
    }
  }
  return out;
}

/**
 * Sanitizes a string into a lowercase hyphenated slug.
 * @param {string} value
 * @param {string} [fallback='export']
 * @returns {string}
 */
export function sanitizeFilenameSlug(value, fallback = 'export') {
  if (!value || typeof value !== 'string') return fallback;

  const cleaned = stripControlChars(value)
    .replace(FORBIDDEN_CHARS_RE, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || fallback;
}

/**
 * Formats a timestamp into `YYYY-MM-DD_HHmm` (UTC).
 * @param {number|Date|string} [exportedAt]
 * @returns {string}
 */
function formatTimestamp(exportedAt) {
  let date = exportedAt instanceof Date ? exportedAt : new Date(exportedAt ?? Date.now());
  if (!Number.isFinite(date.getTime())) {
    date = new Date();
  }
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}_${hh}${min}`;
}

/**
 * Formats an export filename capped at 80 characters.
 *
 * @param {Object} [options]
 * @param {string} [options.provider='chat']
 * @param {string} [options.title='export']
 * @param {number|Date|string} [options.exportedAt]
 * @param {string} [options.ext='md']
 * @returns {string}
 */
export function formatExportFilename({
  provider = 'chat',
  title = 'export',
  exportedAt = Date.now(),
  ext = 'md'
} = {}) {
  const MAX_LEN = 80;
  const cleanProvider = sanitizeFilenameSlug(provider, 'chat');
  const cleanExt = stripControlChars(String(ext || 'md'))
    .replace(/^\.+/, '')
    .replace(FORBIDDEN_CHARS_RE, '')
    .replace(/\s+/g, '')
    .toLowerCase() || 'md';
  const timestamp = formatTimestamp(exportedAt);
  const suffix = `_${timestamp}.${cleanExt}`;
  const prefix = `${cleanProvider}_`;

  let slug = sanitizeFilenameSlug(title, 'export');
  const maxSlugLen = Math.max(1, MAX_LEN - prefix.length - suffix.length);

  if (slug.length > maxSlugLen) {
    slug = slug.slice(0, maxSlugLen).replace(/-+$/g, '') || 'export'.slice(0, maxSlugLen);
  }

  let filename = `${prefix}${slug}${suffix}`;
  if (filename.length > MAX_LEN) {
    const allowedPrefixLen = Math.max(1, MAX_LEN - suffix.length);
    filename = `${prefix}${slug}`.slice(0, allowedPrefixLen).replace(/[-_]+$/g, '') + suffix;
  }

  return filename;
}
