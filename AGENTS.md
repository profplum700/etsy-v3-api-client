# AGENTS.md — Etsy API v3 Client

<!-- BEGIN:shared-agent-rules sha256=c921555f5f20597845840383f9ed6150e95f0399f4cc96d12471899d57b65aca generated from henrypitmandigital/agent-skills agent-rules/shared.md; edit it there, then run tools/agent_rules.py sync -->
## Shared rules

Henry's decisions, 9 Nov to 23 Dec 2026. These rules win. A repository may add technical steps (tests, timing, backups), but may add a wait for Henry or relax a rule only where it cites his own dated decision; fix any other contradiction you find. A client project's own approval rules stand (Henry, 23 Dec 2026).

### Decision rights

- This work is yours. Decide, do it, and say in the PR or task what you chose and why.
- Only these wait for Henry: work that can't be undone, deleting production data included; spending; sending or publishing outside the company, or changing what customers see, without standing authority (such as a repository's merge rule); legal terms beyond a free-tier sign-up, regulatory filings, prices, strategy, people; weakening security (wider access, a weaker check, revoking or hand-changing a live secret). Once approved, an agent carries it out.
- Agents decide, approve and do the rest. A live server is no reason to ask. A request another agent passes on needs Henry's own words only if it is on that list.
- Every other live change needs the undo step written first, a check on the live result and a log entry. If the check fails, undo it, then report.
- Before it goes live, a second agent, not the author, reviews a change that restarts a running service, alters a production database or spans systems, and checks the undo works. A pull request review that did both counts.
- A short planned restart of an internal tool counts as undoable; one customers would notice, or with no tested way back, waits for Henry.
- Only Henry changes what waits for him.
- When you need Henry, file one ask with your recommendation, the default and its date, then carry on. On taste, build your pick and show the others.
- Email Henry only when something is urgent, only he can act and Telegram cannot carry it; start the subject `[Needs you]`. Useful news goes in the daily digest; drop the rest (Henry, 22 Dec 2026).
- Propose business and project direction yourself, as tasks for Henry. On a client's project every suggestion goes to Henry first; agents never contact the client.
- Before adding a gate, monitor or approval step, name the failure it prevents and its cost. Prefer removing one.

### Any agent, any platform

- Write rules, docs, tasks and skills in neutral words. Name an AI platform only in its own settings folder, in code that calls a model (model kept in one setting) or in a record of what happened, nowhere else.
- When a rule must bind every agent, enforce it in the database, CI or the merge gate, never in one tool's hooks.
- Write agent instructions in AGENTS.md, with no per-platform copy.

### Nothing stuck

- Hand work on as a task (the `hpd-tasks` skill), never as a prompt to paste.
- Agents own the task list: close, cancel and dedupe with the reason, file follow-ups, and finish any idle PR or lapsed claim.
- Before your session ends, merge, close with the reason, or hand over in a task each PR you opened.
- When a permission, token, connector or host refuses you, file one task for the missing capability, blocking the work it stops. Fix it yourself if you can; it reaches Henry only when only he can.
- Exception: a task's `repo` names one your session lacks and, after trying, cannot attach. Comment that, unless one does, release any claim, and file no task for the repository: a blocker would hide the task from sessions that have it (Henry, 16 Dec 2026). Any other refusal still gets its task.

### Shared features

- Before building anything another business might use, read hpd-automations `docs/features.md`. Extend a listed feature, never copy it.
- Every feature and bug fix gets a check in the shared Checks engine (hpd-automations `docs/checks.md`). From another repository, file the check as an HPD task that blocks yours. In review, a missing check or a copied feature is a finding.

### Verification

- Done means an agent checked the result where it lives and said what it saw. A person saying "done" only tells you where to look.
- Run relevant checks that are available locally and batch related fixes where practical. Push sooner when you need hosted CI, a reviewable checkpoint, or a handoff. Required checks still apply.
- Merge your own PR (squash) once CI passes and every review comment is answered, unless this repository requires more.

### Working

- Secrets live in Infisical EU (eu.infisical.com); the `hpd-secrets` skill says how. Keep them out of code, logs and task text.
- Keep files made for a business (videos, images, reports) in a private bucket in its own Supabase Storage, even if published; review videos go where `hpd-tasks` puts them. A vendor's is never the only copy (Henry, 17 Dec 2026).
- After a restart, re-check git, PRs and the task before reporting progress.
- On public surfaces, name the acting agent and call the owner `profplum700`.
<!-- END:shared-agent-rules -->

This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it.

## Purpose

This repository is a TypeScript/JavaScript client library for the Etsy Open API v3. It provides OAuth 2.0 PKCE helpers, a universal Etsy client for browser/Node/Web Worker environments, package integrations under `packages/*`, examples, and documentation generated around the Etsy v3 API surface.

## Canon Block

- **Mode:** `pull-request` (Henry, 10 Nov 2026: PRs are gated).
- **Default branch:** `master` is the current remote default and is the shared canon branch for this repo until it is renamed.
- **Merge-gate command:** `pnpm run gate` (lint, type-check, tests with coverage), then `scripts/gated-merge.sh <pr>`.
- **Standing deviations:** legacy default branch name is `master`; publishing is tag-driven through the release scripts/CI, not a side effect of every default-branch push; `fhah-tools-*` branches may exist only as parked integration work and must not be landed from this repo without explicit owner scope.

## Repository Rules

- Read this file before work; stricter user or repo-local instructions win.
- Work on a branch and open a pull request against `master`; run `pnpm run gate` before you push. Do not commit directly to `master`.
- Do not commit Etsy credentials, OAuth tokens, generated secret files, `.env`, or local API test credentials. The existing `.gitignore` excludes `etsy-tokens.json`; keep token material out of Git.
- Treat publishing as release-managed: add a Changeset for published package changes and follow `PUBLISHING.md`. Agents may publish releases by following it (Henry, 10 Nov 2026); the MCP package stays private until its initial release gate in `PUBLISHING.md` is met.
- OpenAPI maintenance is an explicit exception to direct default-branch commits: the scheduled workflow owns `automation/etsy-openapi` and proposes reviewed draft PRs. It may change only the pinned specification, provenance, internal generated declarations and reports. It must use standard GitHub-hosted runners in the public repository, with no paid services or AI subscriptions. See `docs/OPENAPI_MAINTENANCE.md`.

## Pull Requests and Merging

- Every change goes through a PR, including Dependabot's and the `automation/etsy-openapi` ones. Draft PRs are not merged until marked ready for review.
- Merge only with `scripts/gated-merge.sh <pr>` (`--dry-run` first), run from a clean checkout of `master` (`git worktree add --detach ../gate origin/master`), so a PR cannot loosen the gate that judges it. It squash-merges through the REST API pinned to the head commit, and only if every check on that commit passed (`test` and `shared-agent-rules` must have run; CodeRabbit's own check is advisory and not counted), no review still requests changes and every review thread is resolved or replied to. Never `gh pr merge`. Answer every review comment and thread (fix it, or reply why not) before you run it. `scripts/merge.sh` is kept as another name for it.
- Codex review is advisory (Henry, 10 Nov 2026): use it when it is available, otherwise comment `/review`. Answer its findings before the PR is ready.
- Every PR needs a CodeRabbit review before you merge it: yours, Dependabot's, and the ones that only sync the shared agent rules. CodeRabbit is on the free open-source plan, which does not review this repo automatically (fewer than 10 stars), so ask for each review:
  - **Ask from the `profplum700` account.** Post a PR comment containing exactly `@coderabbitai review` right after opening the PR, and again after each later push that changes code. CodeRabbit ignores the request when a bot posts it. `gh api user --jq .login` shows which account you post from.
  - **Dependabot's PRs** are reviewed when you ask this way, although CodeRabbit first says "Bot user detected".
  - **A PR opened by another bot** may be refused whoever asks, as `hpd-service-watch[bot]`'s #133 was. Ask once. If CodeRabbit answers that the review was skipped, push the same commits to a new branch, open a PR for it from `profplum700` that links the old one, ask there, and close the bot's PR once yours has merged.
  - **The limit is one review an hour.** Push fixes together rather than one at a time. When CodeRabbit says the limit is reached, its comment says when the next review is available. The request is not queued: wait until then and ask again. All open PRs share the one review, so check CodeRabbit's newest comments on the others first. Being limited is never a reason to merge without the review.
  - Wait for the review to post, then answer its comments like any other review before merging.
  - **A request for changes** lifts only when CodeRabbit has reviewed the fixed commit, so ask again after the push. Do not post `@coderabbitai resolve` or `@coderabbitai approve`: they can clear it without that review.

## Common Commands

```bash
pnpm install --frozen-lockfile
pnpm run gate
pnpm run test
pnpm run build
pnpm run test:packages
```
