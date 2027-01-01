import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const pollIntervalMs = 15_000;
const publishTimeoutMs = 20 * 60_000;

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match && match.slice(1).map(Number);
}

export function isNewerVersion(version, than) {
  const [a, b] = [parseVersion(version), parseVersion(than)];
  if (!a || !b) return false;
  const index = a.findIndex((part, i) => part !== b[i]);
  return index !== -1 && a[index] > b[index];
}

/** Public workspace packages, each after the workspace packages it depends on. */
export function listPublicPackages(root = repositoryRoot) {
  const directories = ['.', ...readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join('packages', entry.name))
    .sort()];
  const manifests = new Map(directories
    .map((directory) => ({ directory, ...JSON.parse(readFileSync(join(root, directory, 'package.json'), 'utf8')) }))
    .filter((manifest) => manifest.private !== true)
    .map((manifest) => [manifest.name, manifest]));

  const ordered = new Map();
  const visit = (name, path = []) => {
    if (ordered.has(name)) return;
    if (path.includes(name)) throw new Error(`Workspace packages depend on each other in a loop: ${[...path, name].join(' > ')}.`);
    const { directory, version, mcpName, dependencies, peerDependencies } = manifests.get(name);
    const needs = Object.keys({ ...dependencies, ...peerDependencies }).filter((dependency) => manifests.has(dependency));
    for (const dependency of needs) visit(dependency, [...path, name]);
    ordered.set(name, { name, version, directory, mcpName, needs });
  };
  for (const name of manifests.keys()) visit(name);
  return [...ordered.values()];
}

export function hasPendingChangesets(root = repositoryRoot) {
  return readdirSync(join(root, '.changeset')).some((file) => file.endsWith('.md') && file !== 'README.md');
}

/** Why a package is not released now, or null when its version is new. */
export function reasonToSkip({ version }, published) {
  if (published.versions.includes(version)) return published.missingFromRegistry ? null : 'already published';
  if (!isNewerVersion(version, published.latest)) return `not newer than ${published.latest}, which npm serves as latest`;
  return null;
}

/** What npm holds, and whether an MCP server version that npm has is still missing from the MCP Registry. */
async function readPublished({ name, version, mcpName }) {
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`);
  if (response.status === 404) throw new Error('npm has no such package yet; publish its first version by hand (see PUBLISHING.md).');
  if (!response.ok) throw new Error(`npm lookup of ${name} failed with HTTP ${response.status}.`);
  const body = await response.json();
  const versions = Object.keys(body.versions);
  const missingFromRegistry = Boolean(mcpName) && versions.includes(version) && !(await isInRegistry(mcpName, version));
  return { versions, latest: body['dist-tags'].latest, missingFromRegistry };
}

async function isInRegistry(mcpName, version) {
  const response = await fetch(`https://registry.modelcontextprotocol.io/v0.1/servers/${encodeURIComponent(mcpName)}/versions/${encodeURIComponent(version)}`);
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`MCP Registry lookup of ${mcpName} failed with HTTP ${response.status}.`);
  return true;
}

export function createGitHub({ repository, token, fetchImpl = fetch }) {
  const call = async (method, path, body) => {
    const response = await fetchImpl(`https://api.github.com/repos/${repository}/${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
      body: body && JSON.stringify(body),
    });
    if (response.status === 404 && method === 'GET') return null;
    if (!response.ok) throw new Error(`GitHub ${method} ${path} failed with HTTP ${response.status}: ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  };
  return {
    /** The package version master holds now: a release reverted since this commit must not go out. */
    async masterVersion(directory) {
      const path = directory === '.' ? 'package.json' : `${directory}/package.json`;
      const file = await call('GET', `contents/${path}?ref=master`);
      return file && JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')).version;
    },
    /** Creates the tag. One left by an earlier attempt is used again only at the same commit: release tags never move. */
    async ensureTag(tag, sha) {
      let target = (await call('GET', `git/ref/tags/${tag}`))?.object;
      if (!target) {
        await call('POST', 'git/refs', { ref: `refs/tags/${tag}`, sha });
        return;
      }
      // An annotated tag is an object of its own, which points at the commit.
      while (target.type === 'tag') target = (await call('GET', `git/tags/${target.sha}`)).object;
      if (target.sha !== sha) {
        throw new Error(`the tag is already on ${target.sha}, not ${sha}. Rerun the Release run of that commit, or release a new version.`);
      }
    },
    async startPublish(tag) {
      const run = await call('POST', 'actions/workflows/publish.yml/dispatches', { ref: `refs/tags/${tag}`, return_run_details: true });
      return { id: run.workflow_run_id, url: run.html_url };
    },
    async runConclusion(id) {
      const run = await call('GET', `actions/runs/${id}`);
      return run?.status === 'completed' ? run.conclusion : null;
    },
  };
}

async function waitForRun(github, run, wait) {
  for (let waited = 0; waited < publishTimeoutMs; waited += pollIntervalMs) {
    await wait(pollIntervalMs);
    // One failed status check must not fail a release that is still publishing.
    const conclusion = await github.runConclusion(run.id).catch(() => null);
    if (conclusion) return conclusion;
  }
  return 'timed_out';
}

/** Releases each new version in turn. Returns the names of the packages that failed. */
export async function releasePackages({ packages, pendingChangesets, sha, github, lookup = readPublished, wait = sleep, log = console.log }) {
  const failed = [];
  const notPublished = new Set();
  for (const pkg of packages) {
    const tag = `${pkg.name}@${pkg.version}`;
    const hold = (reason) => {
      notPublished.add(pkg.name);
      log(`::warning::${tag}: held back, ${reason}.`);
    };
    try {
      const published = await lookup(pkg);
      const reason = reasonToSkip(pkg, published);
      if (reason) {
        if (!published.versions.includes(pkg.version)) notPublished.add(pkg.name);
        log(`${tag}: skipped, ${reason}.`);
        continue;
      }
      if (pendingChangesets) {
        hold('this commit also holds changes that have no version yet; the next release pull request will publish both');
        continue;
      }
      const missingNeed = pkg.needs.find((name) => notPublished.has(name));
      if (missingNeed) {
        hold(`it needs ${missingNeed}, which was not published`);
        continue;
      }
      const masterVersion = await github.masterVersion(pkg.directory);
      if (masterVersion !== pkg.version) {
        hold(`master now has version ${masterVersion}`);
        continue;
      }
      await github.ensureTag(tag, sha);
      const run = await github.startPublish(tag);
      log(`${tag}: publishing in ${run.url}`);
      const conclusion = await waitForRun(github, run, wait);
      if (conclusion !== 'success') throw new Error(`the Publish run ended as ${conclusion}: ${run.url}`);
      log(`${tag}: published.`);
    } catch (error) {
      log(`::error::${tag}: ${error.message}`);
      notPublished.add(pkg.name);
      failed.push(pkg.name);
    }
  }
  return failed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { GH_TOKEN: token, GITHUB_REPOSITORY: repository, RELEASE_SHA: sha } = process.env;
  if (!token || !repository || !sha) throw new Error('Set GH_TOKEN, GITHUB_REPOSITORY and RELEASE_SHA.');
  const failed = await releasePackages({
    packages: listPublicPackages(),
    pendingChangesets: hasPendingChangesets(),
    sha,
    github: createGitHub({ repository, token }),
  });
  if (failed.length > 0) process.exitCode = 1;
}
