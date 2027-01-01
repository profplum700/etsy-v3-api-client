# Publishing Guide

Packages use [Changesets](https://github.com/changesets/changesets) for independent versions and package changelogs. A normal package change does not bump or republish unrelated packages.

## Package change

1. Add a changeset to the feature PR with `pnpm changeset`, selecting only the packages whose public API or published contents changed and the appropriate bump level.
2. Merge after the PR checks pass.
3. Prepare a small release PR from current `master`:

   ```bash
   pnpm run version:packages
   ```

   This applies the changeset versions, updates package changelogs, and synchronizes the MCP Registry `server.json` version with `@profplum700/etsy-mcp-server`.
4. Review the generated versions, changelogs, dependency ranges, and `server.json`; run the normal PR checks; merge the release PR.
5. Nothing more to press. When the full `CI` run on the merged `master` commit passes, `release.yml` releases every package whose version npm does not have yet (or, for the MCP package, the MCP Registry), each after the workspace packages it depends on. For each one it creates the exact package/version tag at that commit, such as `@profplum700/etsy-mcp-server@1.0.0`, and starts `publish.yml` on that tag. Merging the release PR is the approval to publish (profplum700, 1 January 2027).

   `release.yml` holds no npm or OIDC permission. It publishes nothing while `.changeset` still holds changes that have no version, and never a version older than the latest on npm or one that `master` no longer has. So reverting the release PR withdraws every version that is not published yet; cancel a `Release` or `Publish` run that has already started.

   If one package fails, the packages that depend on it are held back and the others go ahead. To try again, rerun the failed `Release` run. Release tags never move: once a version has a tag, a fix to its contents needs a new version.

   A maintainer can still release by hand by pushing one tag at a time at a verified commit. GitHub starts no run when more than three tags arrive in one push.

6. Check npm for the new versions.

Each `publish.yml` run covers one explicit package tag; tag deletions are ignored. It validates that the tag matches a public package name and version in that commit, that the commit is on `master`, and that the same commit passed CI. A prepare job builds and packs only that package, checks the tarball manifest against the tag, and hands the exact archive to the publish job. GitHub OIDC permission is limited to the npm and Registry publishing jobs. If the npm version already exists, a retry continues only when its published tarball integrity exactly matches the archive; for the MCP package, a Registry retry continues only when the existing version metadata matches `server.json`. Mismatches and indeterminate lookup results fail closed. Rerun the failed workflow after resolving the cause; no successful-run history is used as a release baseline. For the MCP package tag, the workflow also verifies npm publication and publishes the matching metadata to the MCP Registry using GitHub OIDC.

No lockstep version bump or all-packages publish command is used. Changesets manages independent package versions; reviewing and merging the release PR is the deliberate step that releases the versions in it.

## One-time setup

- Keep npm Trusted Publishers configured for `.github/workflows/publish.yml` for each existing package.
- Before the first MCP release, create the npm package and configure its npm Trusted Publisher for this repository and workflow. npm may require a one-time initial publish before the package-specific Trusted Publisher can be configured.
- MCP Registry publication uses GitHub OIDC and requires no Registry token secret. The server namespace is `io.github.profplum700/etsy-mcp-server`.
- Ensure repository Actions allow the `publish.yml` workflow to request OIDC tokens, and allow `release.yml` its `contents: write` (tags) and `actions: write` (starting `publish.yml`) permissions.

## Initial MCP release gate

`packages/etsy-mcp-server` remains private until the owner completes live Etsy authorization, keyring integration on Windows/macOS/Linux Secret Service, MCP Inspector checks, and an independent credential/security review. After those checks pass, prepare a reviewed release commit that applies the major Changeset to set the initial version to `1.0.0` and removes the `private` flag. The publish workflow rejects a public MCP package that still has a `0.x` version. Merge only after the normal CI checks succeed; then the exact `@profplum700/etsy-mcp-server@1.0.0` tag at that verified commit authorizes its npm and Registry publication.

## Checks

Pull requests run the release and release-tag validation cases, lint, type-check (which includes the build), and the complete Vitest workspace with coverage. The publish workflow independently checks for a successful `CI` run on the exact tagged master commit.
