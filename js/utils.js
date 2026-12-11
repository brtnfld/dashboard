/**
 * Sanitize and encode all HTML in a user-provided/API-provided string. This does not allow for any HTML nodes.
 *
 * @param  {String} str  The provided string (from the user or an API)
 * @return {String} The sanitized string
 */
function sanitizeHTML(str) {
  return str.replace(/[^\w-. ]/gi, (s) => `&#${s.charCodeAt(0)};`);
}
