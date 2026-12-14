#!/usr/bin/env python3
"""Split intReposInfo.json into the files the catalog page loads.

The catalog list only needs a few fields per repository, and a repository's
page only needs that repository, so neither should download every
repository's full record. From explore/github-data/intReposInfo.json this
writes, beside it:

  catalogIndex.json        the fields the catalog list shows, for every repo
  repos/<owner>/<name>.json  one repository's full record, for its page

js/catalog.js falls back to intReposInfo.json when these are missing, so a
site built without running this still works, just more slowly.
"""

import json
import pathlib
import sys

# The fields renderRepoListHtml() in js/catalog.js reads.
INDEX_FIELDS = (
    'nameWithOwner',
    'name',
    'description',
    'owner',
    'url',
    'homepageUrl',
    'primaryLanguage',
    'cdash',
    'clangTidyMetrics',
    'published',
    'spackPackage',
)


def index_entry(repo):
    entry = {f: repo[f] for f in INDEX_FIELDS if f in repo}
    owner = entry.get('owner')
    if isinstance(owner, dict):
        # The list shows only the login; avatarUrl is a long URL per repo.
        entry['owner'] = {'login': owner.get('login')}
    return entry


def repo_path(repos_dir, key):
    parts = key.split('/')
    if len(parts) < 2 or any(p in ('', '.', '..') for p in parts):
        return None
    return repos_dir.joinpath(*parts[:-1], parts[-1] + '.json')


def main(data_dir):
    data_dir = pathlib.Path(data_dir)
    repos = json.loads((data_dir / 'intReposInfo.json').read_text())['data']

    index = {key: index_entry(repo) for key, repo in repos.items()}
    (data_dir / 'catalogIndex.json').write_text(
        json.dumps({'data': index}, separators=(',', ':'))
    )

    repos_dir = data_dir / 'repos'
    written = 0
    for key, repo in repos.items():
        path = repo_path(repos_dir, key)
        if path is None:
            print(f'::warning::Skipping repository with unusable name {key!r}')
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(repo, separators=(',', ':')))
        written += 1

    print(f'catalogIndex.json: {len(index)} repositories; repos/: {written} files')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'explore/github-data')
