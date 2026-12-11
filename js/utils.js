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

const METRICS_HTML_TAGS = new Set(['P', 'STRONG', 'EM', 'B', 'I', 'CODE', 'BR', 'UL', 'OL', 'LI', 'SPAN', 'A']);
// Elements whose content is not text to show.
const METRICS_HTML_DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'MATH', 'TITLE', 'TEXTAREA', 'SELECT']);

/**
 * Reduce a metrics section's HTML (metrics.json `data`) to plain formatting:
 * the tags in METRICS_HTML_TAGS, a class on p/span, and http(s) links. Other
 * elements are unwrapped, and their text kept. The data repeats text from
 * outside the project (contributors' profiles, repository file names), so it
 * is parsed into an inert document, where nothing in it loads or runs.
 * @param {string} html
 * @returns {string} the sanitized HTML
 */
function sanitizeMetricsHTML(html) {
  const source = new DOMParser().parseFromString(String(html), 'text/html').body;
  const out = document.implementation.createHTMLDocument('');
  const copyChildren = (from, to) => {
    from.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        to.appendChild(out.createTextNode(node.textContent));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || METRICS_HTML_DROP.has(node.tagName)) return;
      if (!METRICS_HTML_TAGS.has(node.tagName)) {
        copyChildren(node, to);
        return;
      }
      const el = out.createElement(node.tagName.toLowerCase());
      const cls = node.getAttribute('class');
      if (cls && (node.tagName === 'P' || node.tagName === 'SPAN') && /^[\w -]+$/.test(cls)) {
        el.setAttribute('class', cls);
      }
      if (node.tagName === 'A') {
        const href = node.getAttribute('href');
        try {
          const url = href ? new URL(href, window.location.href) : null;
          if (url && (url.protocol === 'https:' || url.protocol === 'http:')) el.setAttribute('href', url.href);
        } catch (e) {
          // No href: the link text stays, as plain text.
        }
      }
      copyChildren(node, el);
      to.appendChild(el);
    });
  };
  copyChildren(source, out.body);
  return out.body.innerHTML;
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
