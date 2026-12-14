/**
 * Sanitize and encode all HTML in a user-provided/API-provided string. This does not allow for any HTML nodes.
 *
 * @param  {String} str  The provided string (from the user or an API)
 * @return {String} The sanitized string
 */
function sanitizeHTML(str) {
  return str.replace(/[^\w-. ]/gi, (s) => `&#${s.charCodeAt(0)};`);
}

/**
 * Escape a value for use as HTML text or a quoted attribute value.
 * null and undefined become ''.
 * @param {*} value
 * @returns {string}
 */
function escapeHTML(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (c) => entities[c]);
}

/**
 * The URL, escaped for an href or src attribute, if it is an absolute
 * http(s) URL; '' for anything else (javascript:, data:, relative,
 * unparseable).
 * @param {*} value
 * @returns {string}
 */
function safeUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? escapeHTML(url.href) : '';
  } catch (e) {
    return '';
  }
}

const METRICS_HTML_CONFIG = {
  ALLOWED_TAGS: ['p', 'strong', 'em', 'b', 'i', 'code', 'br', 'ul', 'ol', 'li', 'span', 'a'],
  ALLOWED_ATTR: ['class', 'href'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

// DOMPurify hook: a class only on p/span and only of plain words; an href
// only as an absolute http(s) URL.
function restrictMetricsAttributes(node) {
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const cls = node.getAttribute('class');
  if (cls !== null && !((node.tagName === 'P' || node.tagName === 'SPAN') && /^[\w -]+$/.test(cls))) {
    node.removeAttribute('class');
  }
  const href = node.getAttribute('href');
  if (href === null) return;
  node.removeAttribute('href');
  try {
    const url = new URL(href, window.location.href);
    if (url.protocol === 'https:' || url.protocol === 'http:') node.setAttribute('href', url.href);
  } catch (e) {
    // No href: the link text stays, as plain text.
  }
}

/**
 * Reduce a metrics section's HTML (metrics.json `data`) to plain formatting
 * with DOMPurify: the tags in METRICS_HTML_CONFIG, a class on p/span, and
 * http(s) links. The data repeats text from outside the project
 * (contributors' profiles, repository file names). If DOMPurify did not load,
 * only the text is kept.
 * @param {string} html
 * @returns {string} the sanitized HTML
 */
function sanitizeMetricsHTML(html) {
  if (typeof DOMPurify === 'undefined' || !DOMPurify.isSupported) {
    return escapeHTML(new DOMParser().parseFromString(String(html), 'text/html').body.textContent);
  }
  DOMPurify.addHook('afterSanitizeAttributes', restrictMetricsAttributes);
  try {
    return DOMPurify.sanitize(String(html), METRICS_HTML_CONFIG);
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes', restrictMetricsAttributes);
  }
}

/**
 * Fetch one repository's record from repos/<owner>/<name>.json, which the
 * Pages workflow writes (.github/scripts/build_catalog_data.py). Without it,
 * as in a local build, read the record from intReposInfo.json instead.
 * @param {string} repoName repository name (owner/repo format)
 * @returns {Promise<Object|null>} the record, or null if there is none
 */
function fetchRepoInfo(repoName) {
  const dataDir = `${window.config.baseUrl}/explore/github-data`;
  const repoPath = repoName.split('/').map(encodeURIComponent).join('/');
  return fetch(`${dataDir}/repos/${repoPath}.json`)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.statusText))))
    .catch(() =>
      fetch(`${dataDir}/intReposInfo.json`)
        .then((res) => res.json())
        .then((infoJson) => (Object.hasOwn(infoJson.data, repoName) ? infoJson.data[repoName] : null)),
    );
}
