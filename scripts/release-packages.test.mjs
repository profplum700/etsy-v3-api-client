import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createGitHub, hasPendingChangesets, isNewerVersion, listPublicPackages, releasePackages } from './release-packages.mjs';

const core = { name: '@scope/core', version: '5.1.0', needs: [] };
const react = { name: '@scope/react', version: '2.6.0', needs: ['@scope/core'] };
const npm = {
  '@scope/core': { versions: ['4.1.0'], latest: '4.1.0' },
  '@scope/react': { versions: ['2.5.4'], latest: '2.5.4' },
};

async function release({
  packages = [core, react],
  published = npm,
  lookup = async ({ name }) => published[name] ?? null,
  pendingChangesets = false,
  conclusions = {},
} = {}) {
  const started = [];
  const lines = [];
  const failed = await releasePackages({
    packages,
    pendingChangesets,
    sha: 'abc',
    lookup,
    wait: async () => {},
    log: (line) => lines.push(line),
    github: {
      ensureTag: async (tag, sha) => sha,
      startPublish: async (tag) => {
        started.push(tag);
        return { id: tag, url: `https://example.test/${tag}` };
      },
      runConclusion: async (tag) => conclusions[tag] ?? 'success',
    },
  });
  return { started, failed, output: lines.join('\n') };
}

function workspace(packages, changesets = []) {
  const root = mkdtempSync(join(tmpdir(), 'release-packages-'));
  mkdirSync(join(root, '.changeset'));
  for (const file of changesets) writeFileSync(join(root, '.changeset', file), '');
  for (const [directory, manifest] of Object.entries(packages)) {
    mkdirSync(join(root, directory), { recursive: true });
    writeFileSync(join(root, directory, 'package.json'), JSON.stringify(manifest));
  }
  return root;
}

test('publishes every version npm does not have, dependencies first', async () => {
  const { started, failed } = await release();
  assert.deepEqual(started, ['@scope/core@5.1.0', '@scope/react@2.6.0']);
  assert.deepEqual(failed, []);
});

test('does nothing when npm already has every version', async () => {
  const { started, failed } = await release({
    published: { '@scope/core': { versions: ['5.1.0'], latest: '5.1.0' }, '@scope/react': { versions: ['2.6.0'], latest: '2.6.0' } },
  });
  assert.deepEqual(started, []);
  assert.deepEqual(failed, []);
});

test('never publishes a version older than the latest on npm', async () => {
  const { started } = await release({ packages: [core], published: { '@scope/core': { versions: ['4.1.0', '5.2.0'], latest: '5.2.0' } } });
  assert.deepEqual(started, []);
});

test('leaves the first version of a new package to be published by hand', async () => {
  const { started, failed } = await release({ packages: [core], published: {} });
  assert.deepEqual(started, []);
  assert.deepEqual(failed, []);
});

test('waits for the next release pull request while changes have no version', async () => {
  const { started, output } = await release({ pendingChangesets: true });
  assert.deepEqual(started, []);
  assert.match(output, /::warning::@scope\/core@5\.1\.0/);
});

test('a failed package stops those that depend on it, and no others', async () => {
  const other = { name: '@scope/other', version: '1.1.0', needs: [] };
  const { started, failed } = await release({
    packages: [core, react, other],
    published: { ...npm, '@scope/other': { versions: ['1.0.0'], latest: '1.0.0' } },
    conclusions: { '@scope/core@5.1.0': 'failure' },
  });
  assert.deepEqual(started, ['@scope/core@5.1.0', '@scope/other@1.1.0']);
  assert.deepEqual(failed, ['@scope/core', '@scope/react']);
});

test('a failed lookup stops only that package and those that depend on it', async () => {
  const other = { name: '@scope/other', version: '1.1.0', needs: [] };
  const { started, failed } = await release({
    packages: [core, react, other],
    lookup: async ({ name }) => {
      if (name === core.name) throw new Error('npm lookup failed');
      return { versions: ['1.0.0'], latest: '1.0.0' };
    },
  });
  assert.deepEqual(started, ['@scope/other@1.1.0']);
  assert.deepEqual(failed, ['@scope/core', '@scope/react']);
});

test('publishes again when npm has the version but the MCP Registry does not', async () => {
  const published = { versions: ['5.1.0'], latest: '5.1.0', missingFromRegistry: true };
  const { started } = await release({ packages: [core], published: { '@scope/core': published } });
  assert.deepEqual(started, ['@scope/core@5.1.0']);
});

test('compares versions as numbers', () => {
  assert.equal(isNewerVersion('2.10.0', '2.9.9'), true);
  assert.equal(isNewerVersion('2.9.9', '2.10.0'), false);
  assert.equal(isNewerVersion('2.9.9', '2.9.9'), false);
});

test('lists public packages after the workspace packages they need', () => {
  const root = workspace({
    '.': { name: '@scope/core', version: '1.0.0' },
    'packages/admin': { name: '@scope/admin', version: '1.0.0', peerDependencies: { '@scope/react': '^1.0.0', react: '*' } },
    'packages/react': { name: '@scope/react', version: '1.0.0', dependencies: { '@scope/core': '^1.0.0' } },
    'packages/hidden': { name: '@scope/hidden', version: '1.0.0', private: true },
  });
  assert.deepEqual(listPublicPackages(root).map(({ name }) => name), ['@scope/core', '@scope/react', '@scope/admin']);
});

test('only changeset files count as pending changes', () => {
  const packages = { '.': { name: '@scope/core', version: '1.0.0' } };
  assert.equal(hasPendingChangesets(workspace(packages, ['config.json', 'README.md'])), false);
  assert.equal(hasPendingChangesets(workspace(packages, ['config.json', 'brave-cats-run.md'])), true);
});

test('keeps a release tag that already exists and starts Publish on the tag', async () => {
  const calls = [];
  const github = createGitHub({
    repository: 'owner/repo',
    token: 'token',
    fetchImpl: async (url, { method, body }) => {
      calls.push([method, url.replace('https://api.github.com/repos/owner/repo/', ''), body && JSON.parse(body)]);
      return method === 'GET'
        ? Response.json({ object: { sha: 'first-attempt' } })
        : Response.json({ workflow_run_id: 7, html_url: 'https://example.test/7' });
    },
  });
  assert.equal(await github.ensureTag('@scope/core@5.1.0', 'later'), 'first-attempt');
  assert.deepEqual(await github.startPublish('@scope/core@5.1.0'), { id: 7, url: 'https://example.test/7' });
  assert.deepEqual(calls, [
    ['GET', 'git/ref/tags/@scope/core@5.1.0', undefined],
    ['POST', 'actions/workflows/publish.yml/dispatches', { ref: 'refs/tags/@scope/core@5.1.0', return_run_details: true }],
  ]);
});

test('only a successful push run of CI on master can start a release', () => {
  const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.match(workflow, /workflow_run\.conclusion == 'success' &&/);
  assert.match(workflow, /workflow_run\.event == 'push' &&/);
  assert.match(workflow, /workflow_run\.head_repository\.full_name == github\.repository/);
  assert.doesNotMatch(workflow, /id-token/);
});
