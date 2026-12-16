#!/usr/bin/env node
/**
 * Keep unpublished packages' metrics private on the public site.
 *
 *   node .github/scripts/protect_unpublished.js explore/github-data
 *
 * For every <name>-metrics/ folder there:
 * - published: metrics.json stays readable, minus any password_sha256;
 * - unpublished, with a preview_key in its metadata: every file is replaced
 *   by <file>.enc, encrypted to that key (js/preview-key.js), which the
 *   catalog page decrypts with the package's preview password;
 * - unpublished without a preview_key, or with an unreadable metrics.json:
 *   the folder is removed.
 *
 * A package is unpublished if its metrics.json metadata or intReposInfo.json
 * says so; intReposInfo.json is matched on every part of the repository name
 * after the owner, the names a folder may be keyed by.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const PreviewKey = require('../../js/preview-key.js');

function warn(message) {
  console.log(`::warning::${message}`);
}

function unpublishedNames(dataDir) {
  const info = JSON.parse(fs.readFileSync(path.join(dataDir, 'intReposInfo.json'), 'utf8'));
  const names = new Set();
  for (const repo of Object.values(info.data || {})) {
    if (repo && repo.published === false) {
      for (const part of String(repo.nameWithOwner || '').split('/').slice(1)) names.add(part);
    }
  }
  return names;
}

async function protect(dir, name, unpublished, counts) {
  let metrics;
  try {
    metrics = JSON.parse(fs.readFileSync(path.join(dir, 'metrics.json'), 'utf8'));
  } catch (e) {
    warn(`Left out ${name}: its metrics.json can't be read (${e.message})`);
    fs.rmSync(dir, { recursive: true, force: true });
    counts.removed++;
    return;
  }
  const metadata = (metrics && metrics.metadata) || {};
  delete metadata.password_sha256;
  const metricsJson = JSON.stringify(metrics, null, 2);

  if (metadata.published !== false && !unpublished.has(name)) {
    fs.writeFileSync(path.join(dir, 'metrics.json'), metricsJson);
    counts.published++;
    return;
  }
  if (!PreviewKey.isPreviewKey(metadata.preview_key)) {
    fs.rmSync(dir, { recursive: true, force: true });
    counts.removed++;
    return;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (!entry.isFile()) {
      fs.rmSync(file, { recursive: true, force: true });
      continue;
    }
    const plaintext = entry.name === 'metrics.json' ? Buffer.from(metricsJson) : fs.readFileSync(file);
    const envelope = await PreviewKey.encrypt(plaintext, metadata.preview_key);
    fs.writeFileSync(`${file}.enc`, JSON.stringify(envelope));
    fs.rmSync(file);
  }
  counts.encrypted++;
}

async function main(dataDir) {
  const unpublished = unpublishedNames(dataDir);
  const counts = { published: 0, encrypted: 0, removed: 0 };
  for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.endsWith('-metrics')) {
      const name = entry.name.slice(0, -'-metrics'.length);
      await protect(path.join(dataDir, entry.name), name, unpublished, counts);
    }
  }
  console.log(
    `Metrics: ${counts.published} published, ${counts.encrypted} encrypted for preview, ` +
    `${counts.removed} left out (unpublished without a preview key, or unreadable)`);
}

main(process.argv[2] || 'explore/github-data').catch((e) => {
  console.error(e);
  process.exit(1);
});
