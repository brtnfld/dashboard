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
