/**
 * Preview keys: the password protection for unpublished packages' metrics.
 *
 * A package's preview password derives an X25519 key pair (PBKDF2-SHA256).
 * Only the public key and the salt go in the package's file in
 * corsa-center/metrics_packages, as `preview_key`. The site build encrypts
 * the package's metrics.json and report.html to that public key (X25519,
 * HKDF-SHA256, AES-256-GCM), and the catalog page decrypts them in the
 * browser once the password is entered. The build needs no secret, and
 * nothing secret is stored anywhere.
 *
 * Used by the add-package form and the catalog page, and by
 * .github/scripts/protect_unpublished.js in the site build (Node 20+), so
 * both sides share one implementation. Needs WebCrypto with X25519.
 */
(function (root) {
  'use strict';

  const subtle = root.crypto.subtle;
  const ITERATIONS = 600000; // OWASP's recommendation for PBKDF2-SHA256
  const HKDF_INFO = new TextEncoder().encode('corsa-dashboard preview v1');
  // PKCS#8 wrapping of a raw X25519 private key (RFC 8410): this prefix,
  // then the 32 key bytes. Every WebCrypto implementation imports it.
  const PKCS8_PREFIX = Uint8Array.from([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
  ]);

  function toBase64Url(bytes) {
    let s = '';
    for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(text) {
    const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }

  function concat(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of parts) {
      out.set(p, i);
      i += p.length;
    }
    return out;
  }

  /** Case, and the kind and number of separators, don't matter. */
  function normalizePassphrase(passphrase) {
    return String(passphrase).normalize('NFKC').trim().toLowerCase().split(/[\s_-]+/).filter(Boolean).join('-');
  }

  /**
   * Random words from a word list, joined by hyphens.
   * @param {string[]} words the list to pick from
   * @param {number} count how many words
   */
  function generatePassphrase(words, count = 5) {
    const picked = [];
    // Rejection sampling, so every word is equally likely.
    const limit = Math.floor(0x100000000 / words.length) * words.length;
    const buf = new Uint32Array(1);
    while (picked.length < count) {
      root.crypto.getRandomValues(buf);
      if (buf[0] < limit) picked.push(words[buf[0] % words.length]);
    }
    return picked.join('-');
  }

  /** The 32 secret bytes a passphrase and salt derive. */
  async function deriveSecret(passphrase, salt, iterations) {
    const material = await subtle.importKey(
      'raw', new TextEncoder().encode(normalizePassphrase(passphrase)), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256));
  }

  function importPrivateKey(secret) {
    return subtle.importKey('pkcs8', concat(PKCS8_PREFIX, secret), { name: 'X25519' }, true, ['deriveBits']);
  }

  async function publicKeyOf(privateKey) {
    const jwk = await subtle.exportKey('jwk', privateKey);
    return fromBase64Url(jwk.x);
  }

  /**
   * A new preview_key for a package file, from its preview password.
   * @returns {Promise<{x25519: string, salt: string, iterations: number}>}
   */
  async function createPreviewKey(passphrase) {
    const salt = root.crypto.getRandomValues(new Uint8Array(16));
    const secret = await deriveSecret(passphrase, salt, ITERATIONS);
    const publicKey = await publicKeyOf(await importPrivateKey(secret));
    return { x25519: toBase64Url(publicKey), salt: toBase64Url(salt), iterations: ITERATIONS };
  }

  /**
   * Whether a value is a usable preview_key; the build skips packages
   * without one.
   */
  function isPreviewKey(key) {
    try {
      return !!key && typeof key === 'object'
        && fromBase64Url(key.x25519).length === 32
        && fromBase64Url(key.salt).length >= 16
        && Number.isInteger(key.iterations) && key.iterations >= 100000 && key.iterations <= 10000000;
    } catch (e) {
      return false;
    }
  }

  async function aesKey(shared, ephemeralPublic, recipientPublic, usage) {
    const ikm = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: concat(ephemeralPublic, recipientPublic), info: HKDF_INFO },
      ikm, { name: 'AES-GCM', length: 256 }, false, [usage]);
  }

  /**
   * Encrypt a file to a package's preview_key.
   * @param {Uint8Array} plaintext the file's bytes
   * @param {{x25519: string, salt: string, iterations: number}} previewKey
   * @returns {Promise<Object>} the envelope to publish as JSON
   */
  async function encrypt(plaintext, previewKey) {
    const recipientPublic = fromBase64Url(previewKey.x25519);
    const recipient = await subtle.importKey('raw', recipientPublic, { name: 'X25519' }, true, []);
    const ephemeral = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
    const ephemeralPublic = new Uint8Array(await subtle.exportKey('raw', ephemeral.publicKey));
    const shared = await subtle.deriveBits({ name: 'X25519', public: recipient }, ephemeral.privateKey, 256);
    const key = await aesKey(shared, ephemeralPublic, recipientPublic, 'encrypt');
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
    return {
      v: 1,
      // The browser needs these to derive the key from the password.
      salt: previewKey.salt,
      iterations: previewKey.iterations,
      recipient: previewKey.x25519,
      epk: toBase64Url(ephemeralPublic),
      iv: toBase64Url(iv),
      ct: toBase64Url(ciphertext),
    };
  }

  /**
   * The secret a password derives for an envelope, or null if the password is
   * wrong. The secret, not the password, is what "Remember me" keeps.
   */
  async function unlock(passphrase, envelope) {
    const secret = await deriveSecret(passphrase, fromBase64Url(envelope.salt), envelope.iterations);
    const publicKey = await publicKeyOf(await importPrivateKey(secret));
    return toBase64Url(publicKey) === envelope.recipient ? toBase64Url(secret) : null;
  }

  /**
   * Decrypt an envelope with the secret unlock() returned.
   * @returns {Promise<Uint8Array>} the file's bytes
   */
  async function decrypt(envelope, secret) {
    const privateKey = await importPrivateKey(fromBase64Url(secret));
    const ephemeralPublic = fromBase64Url(envelope.epk);
    const ephemeral = await subtle.importKey('raw', ephemeralPublic, { name: 'X25519' }, true, []);
    const shared = await subtle.deriveBits({ name: 'X25519', public: ephemeral }, privateKey, 256);
    const key = await aesKey(shared, ephemeralPublic, fromBase64Url(envelope.recipient), 'decrypt');
    return new Uint8Array(await subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64Url(envelope.iv) }, key, fromBase64Url(envelope.ct)));
  }

  const PreviewKey = {
    generatePassphrase, createPreviewKey, isPreviewKey, encrypt, unlock, decrypt, normalizePassphrase,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PreviewKey;
  } else {
    root.PreviewKey = PreviewKey;
  }
})(globalThis);
