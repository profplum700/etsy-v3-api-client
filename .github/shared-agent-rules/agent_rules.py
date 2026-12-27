#!/usr/bin/env python3
"""Keep one copy of the agent rules every repository shares.

agent-rules/shared.md is the only place the shared rules are written. `sync`
copies them between markers into each repository's AGENTS.md, together with a
CI workflow and a copy of this file, so the repository can check itself.
The BEGIN marker carries a hash of the block, so a hand edit is detectable
without network access.

Commands:
  render                 Print the block that sync writes.
  sync REPO_DIR...       Write the block, the workflow and this checker into each checkout.
  check REPO_DIR...      Fail unless each checkout matches agent-rules/shared.md.
  check --sealed DIR     Fail if the block was edited by hand, or AGENTS.md itself has gone stale
                         (run by each repository's CI). See "AGENTS.md checks" below.
  check --remote [REPO]  Check repositories on GitHub through `gh api` (default: agent-rules/consumers.json).
                         Reads each default branch. This is the only check that catches drift from shared.md.

The copy that sync writes into a repository's .github/ only supports `check --sealed`.

AGENTS.md size (every form of `check`, the shared block included):
  - AGENTS.md is no larger than 32,768 bytes (32 KiB). Some agent platforms read no further by default and drop the rest
    without saying so, so a longer file has rules those agents never see (hpd/618).

AGENTS.md checks (local `check`, outside the shared block):
  - `until <date>` and `TODO(<date>)` with a date that has passed. Delete or update the line.
  - Backticked repository paths (a file with an extension, no wildcards or placeholders)
    that do not exist in the checkout.
  - An optional word budget. A repository sets it in .github/shared-agent-rules/config.json:
      {"maxWords": 1200, "excludeSections": ["Review guidelines"], "ignorePaths": ["docs/not-yet.md"]}
    "runsOn" there sets the generated workflow's runner. Default: the light lane in the henrypitmandigital
    organisation, self-hosted elsewhere, and GitHub-hosted under USE_GITHUB_RUNNERS or for a fork's pull request.
    Words in the shared block and in excluded sections are not counted.

Platform path checks (local `check` and `check --sealed`), on once config.json has "platformPaths" (hpd/960):
      {"platformPaths": {"allow": {".claude/settings.json": "why it must exist", ".claude/hooks/": "why"}}}
  - A tracked path that names an AI platform fails unless `allow` lists it, by its exact path or by a folder ending in
    "/", with a reason. An entry that matches no such path fails too, so the list stays short.
  - A skill lives once, in .agents/skills/<name>/. .claude/skills holds only a link to each, ../../.agents/skills/<name>,
    because Claude Code reads skills nowhere else. These links need no `allow` entry.

Workflow checks (local `check` and `check --sealed`):
  - Every `actions/upload-artifact` step under .github/workflows sets `retention-days` between 1 and 7.
    GitHub keeps an artifact 90 days by default, and the organisation's artifact storage is counted
    hour by hour across the month (17 Nov 2026). A step whose artifact a later run reads may keep it
    longer when a comment in the step, or just above it, says `# artifact-read-by: <the reader>`.
  - Every job whose `runs-on` asks for the `light` label sets a job-level `timeout-minutes` of 5 or less.
    One that can land on pool-6 (`light` alone, or an expression) also uses no `container:`, `services:`
    or `docker://` step. The light lane (pool-6 on the organisation's runner host) only stays fast while its
    jobs are short, and pool-6 has no Docker access. See ci-runners-vps docs/runner-workload-routing-contract.md.
    A production job (deploy, migration, sync, smoke) that normally ends in under 5 minutes, but must not be killed
    at 5, may set up to 30 when a comment line among the job's own keys says
    `# light-lane-production: <why it needs longer>` (Henry, 24 Dec 2026, hpd/1281). A job that takes the lane for
    some inputs only may set `${{ <condition> && 30 || 600 }}` when its `runs-on` picks light on the same condition.

Standard library only.
"""
from __future__ import annotations

import argparse
import base64
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHARED = ROOT / "agent-rules" / "shared.md"
CONSUMERS = ROOT / "agent-rules" / "consumers.json"

SOURCE = "henrypitmandigital/agent-skills agent-rules/shared.md"
BLOCK_RE = re.compile(
    r"<!-- BEGIN:shared-agent-rules sha256=(?P<sha>[0-9a-f]{64}) [^\n]*?-->\n(?P<body>.*?)<!-- END:shared-agent-rules -->(?:\n|\Z)",
    re.S,
)
CHECKER_PATH = ".github/shared-agent-rules/agent_rules.py"
WORKFLOW_PATH = ".github/workflows/shared-agent-rules.yml"
# Self-hosted unless the repository sets USE_GITHUB_RUNNERS, matching the other workflows on the shared runners. A pull
# request from a fork runs on a GitHub-hosted runner by default, as ci-runners-vps's ci.yml does (hpd/264). This is
# defence in depth only: a fork's PR runs its own copy of this workflow, so it could change runs-on back. What keeps
# fork code off the runner host is the repository and organisation settings (fork PR workflows need approval; the
# runner group is limited to selected repositories). The event_name guard keeps pushes, where github.event.pull_request
# is null and so differs from github.repository, on the default runner.
# Otherwise a repository in the henrypitmandigital organisation runs on the light lane (`runs-on: light`, hpd/515): the
# org's runner host has one runner, pool-6, that takes only `light` jobs, and pool-1 to pool-5 take them too, so this
# short job no longer queues behind builds. A repository outside the organisation cannot see those runners and keeps
# 'self-hosted', today's value.
# A repository without self-hosted runners, or one that wants another runner, sets "runsOn" in its config.json (see
# "AGENTS.md checks"); that value replaces this one whole, fork rule included.
LIGHT_LANE_OWNER = "henrypitmandigital"
DEFAULT_RUNS_ON = (
    "${{ (vars.USE_GITHUB_RUNNERS == 'true' || (github.event_name == 'pull_request' && "
    "github.event.pull_request.head.repo.full_name != github.repository)) && 'ubuntu-latest' || "
    f"(github.repository_owner == '{LIGHT_LANE_OWNER}' && 'light' || 'self-hosted') }}}}"
)
SYNC_HINT = "run: python3 tools/agent_rules.py sync <this checkout> from a henrypitmandigital/agent-skills checkout"
CONFIG_PATH = ".github/shared-agent-rules/config.json"
MONTHS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
UNTIL_RE = re.compile(r"\buntil\s+(?:(\d{1,2})\s+([A-Z][a-z]{2,8})\s+(\d{4})|(\d{4})-(\d{2})-(\d{2}))")
TODO_RE = re.compile(r"TODO\((\d{4})-(\d{2})-(\d{2})\)")
CODE_RE = re.compile(r"`([^`\n]+)`")
FILE_PATH_RE = re.compile(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+\.[A-Za-z0-9]{1,5}")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.*?)\s*$")
# 32 KiB, the smallest default cap on instruction files among the platforms we use. It counts bytes, not characters.
AGENTS_MD_MAX_BYTES = 32768
# Names of AI platforms in a path. The first list is found anywhere in a path; the second only as a whole word or a part of
# a camelCase name; the third only as the platform's own dot file or folder. Those words also mean other things (a database
# cursor, a person's name).
PLATFORM_RE = re.compile(
    r"claude|codex|chatgpt|openai|anthropic|copilot|windsurf|antigravity"
    r"|(?-i:(?<![A-Za-z0-9])(?:gemini|grok|jules|qwen)(?![a-z0-9])|(?:Gemini|Grok|Jules|Qwen)(?![a-z0-9])"
    r"|(?<![A-Za-z0-9])(?:GEMINI|GROK|JULES|QWEN)(?![A-Za-z0-9]))"
    r"|(?:^|/)\.(?:cursor|cline|aider|(?:roo|kiro|junie|opencode|continue|amp|devin)(?![a-z]))(?![a-z]*ignore)",
    re.I,
)
SKILLS_DIR = ".agents/skills"
SKILL_LINKS_DIR = ".claude/skills"
ARTIFACT_MAX_DAYS = 7
UPLOAD_RE = re.compile(r"^\s*(?:-\s+)?uses:\s*['\"]?actions/upload-artifact@")
RETENTION_RE = re.compile(r"^\s*retention-days:\s*['\"]?(\d+)['\"]?\s*(?:#.*)?$", re.M)
READ_BY_RE = re.compile(r"#\s*artifact-read-by:\s*\S")
LIGHT_MAX_MINUTES = 5
# A production job's stop, not its normal length: killing a migration or a rollback part-way is worse than a long hold.
LIGHT_PRODUCTION_MAX_MINUTES = 30
# A comment line of its own, with a reason of three words or more.
LIGHT_PRODUCTION_RE = re.compile(r"^#[ \t]*light-lane-production:(?:[ \t]+[^\s<>]+){3}")
# A job that takes the lane for some of its inputs only says so twice, on one condition without a `||` of its own:
# `runs-on: ${{ <condition> && 'light' || <another fixed runner> }}` and `timeout-minutes: ${{ <condition> && 30 || 600 }}`.
CONDITIONAL_LIGHT_RE = re.compile(r"^\$\{\{\s*(.+?)\s*&&\s*'light'\s*\|\|\s*('[^']*'|fromJSON\('[^']*'\))\s*\}\}$")
CONDITIONAL_MINUTES_RE = re.compile(r"^\$\{\{\s*(.+?)\s*&&\s*(\d+)\s*\|\|\s*\d+\s*\}\}$")
# The label as a whole word: not `lightweight`, `light-tests` or `inputs.light`. Runner labels ignore case.
LIGHT_RE = re.compile(r"(?<![\w.-])light(?![\w.-])", re.I)
YAML_KEY_RE = re.compile(r"""^(?:-\s+)?(["']?)([A-Za-z0-9_.-]+)\1\s*:(?:\s+(.*))?$""")
YAML_COMMENT_RE = re.compile(r"(?:^|\s)#.*$")
MATRIX_REF_RE = re.compile(r"\bmatrix\.([A-Za-z0-9_-]+)")
DOCKER_STEP_RE = re.compile(r"""^(?:-\s+)?uses:\s*['"]?docker://""")

WORKFLOW_TEMPLATE = f"""\
# Generated by {SOURCE.split()[0]} tools/agent_rules.py sync. Do not edit.
name: Shared agent rules

on:
  pull_request:
  push:
    branches: [main, master]

permissions:
  contents: read

jobs:
  shared-agent-rules:
    runs-on: {{runs_on}}
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - run: python3 {CHECKER_PATH} check --sealed .
"""


def digest(body: str) -> str:
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def render(body: str) -> str:
    return (
        f"<!-- BEGIN:shared-agent-rules sha256={digest(body)} "
        f"generated from {SOURCE}; edit it there, then run tools/agent_rules.py sync -->\n"
        f"{body}<!-- END:shared-agent-rules -->\n"
    )


def canonical_body() -> str:
    if not SHARED.is_file():
        raise SystemExit(
            f"{SHARED} not found. This copy of the checker only supports `check --sealed`; "
            "run render, sync and check from a henrypitmandigital/agent-skills checkout."
        )
    return SHARED.read_text(encoding="utf-8")


def with_block(agents_md: str, body: str) -> str:
    block = render(body)
    matches = list(BLOCK_RE.finditer(agents_md))
    if len(matches) > 1:
        raise SystemExit("AGENTS.md has more than one shared-agent-rules block; delete all but one, then sync again")
    if matches:
        return agents_md[: matches[0].start()] + block + agents_md[matches[0].end():]
    heading = re.search(r"^# .*\n", agents_md, re.M)
    front_matter = re.match(r"---\n.*?\n---\n", agents_md, re.S)
    at = heading.end() if heading else front_matter.end() if front_matter else 0
    return agents_md[:at] + ("\n" if at else "") + block + "\n" + agents_md[at:].lstrip("\n")


def problems_for(
    agents_md: str | None,
    claude_md_exists: bool,
    expected: str | None,
    files: dict[str, str | None] | None = None,
    config: dict | str | None = None,
) -> list[str]:
    """expected=None checks only that the block is sealed; files maps the generated paths to check to their contents."""
    if claude_md_exists:
        return ["CLAUDE.md exists. Delete it: Claude Code reads AGENTS.md when no CLAUDE.md is present."]
    if agents_md is None:
        return [f"AGENTS.md is missing; {SYNC_HINT}"]
    matches = list(BLOCK_RE.finditer(agents_md))
    if not matches:
        return [f"AGENTS.md has no shared-agent-rules block; {SYNC_HINT}"]
    if len(matches) > 1:
        return ["AGENTS.md has more than one shared-agent-rules block; delete all but one"]
    sha, body = matches[0]["sha"], matches[0]["body"]
    found = []
    if digest(body) != sha:
        found.append(
            "The shared-agent-rules block in AGENTS.md was edited by hand. Put repository-specific rules "
            "outside the block, or change agent-rules/shared.md in henrypitmandigital/agent-skills and sync every repository."
        )
    elif expected is not None and body != expected:
        found.append(f"The shared-agent-rules block in AGENTS.md is older than agent-rules/shared.md; {SYNC_HINT}")
    if files is not None:
        for path, want in generated_files(config).items():
            if path in files and files[path] != want:
                found.append(f"{path} is missing or differs from what sync writes; {SYNC_HINT}")
    return found


def size_problems(size: int) -> list[str]:
    """size is the whole AGENTS.md in bytes as stored, shared block and line endings included."""
    if size <= AGENTS_MD_MAX_BYTES:
        return []
    return [
        f"AGENTS.md is {size:,} bytes, {size - AGENTS_MD_MAX_BYTES:,} over the {AGENTS_MD_MAX_BYTES:,}-byte limit. Some agents "
        "read no further, so they never see its end. Move detail into docs or a skill and leave the rule and a pointer."
    ]


def parse_until(match: re.Match) -> datetime.date | None:
    day, month, year, iso_year, iso_month, iso_day = match.groups()
    try:
        if iso_year:
            return datetime.date(int(iso_year), int(iso_month), int(iso_day))
        return datetime.date(int(year), MONTHS[month[:3]], int(day))
    except (KeyError, ValueError):
        return None


def doc_problems(agents_md: str, repo: Path, today: datetime.date, config: dict) -> list[str]:
    """Stale-text checks on AGENTS.md outside the shared block."""
    masked = BLOCK_RE.sub(lambda m: re.sub(r"[^\n]", "", m.group(0)), agents_md)
    found = []
    ignore = set(config.get("ignorePaths", []))
    exclude = set(config.get("excludeSections", []))
    words, skip_level = 0, None
    for number, line in enumerate(masked.split("\n"), 1):
        for match in UNTIL_RE.finditer(line):
            date = parse_until(match)
            if date and date < today:
                found.append(f"AGENTS.md line {number}: '{match.group(0)}' has passed. Update the line or delete it.")
        for match in TODO_RE.finditer(line):
            date = datetime.date(int(match[1]), int(match[2]), int(match[3]))
            if date < today:
                found.append(f"AGENTS.md line {number}: '{match.group(0)}' is overdue. Do it or delete it.")
        for token in CODE_RE.findall(line):
            path = re.sub(r":\d+(?:-\d+)?$", "", token.split("#")[0])
            if (
                FILE_PATH_RE.fullmatch(path)
                and not path.startswith(("@", "http"))
                and path not in ignore
                and not (repo / path).exists()
            ):
                found.append(f"AGENTS.md line {number}: `{path}` does not exist in this repository.")
        heading = HEADING_RE.match(line)
        if heading:
            level = len(heading[1])
            if skip_level is not None and level <= skip_level:
                skip_level = None
            if skip_level is None and heading[2] in exclude:
                skip_level = level
        if skip_level is None:
            words += len(line.split())
    limit = config.get("maxWords")
    if limit and words > limit:
        found.append(
            f"AGENTS.md is {words} words, over the {limit}-word budget in {CONFIG_PATH}. "
            "Move detail into docs or a skill and leave a pointer."
        )
    return found


def tracked_paths(repo: Path) -> list[str] | None:
    """Every path git tracks, links included as themselves, or None when git cannot say."""
    try:
        out = subprocess.run(["git", "-C", str(repo), "ls-files", "-z"], capture_output=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None
    return sorted(path for path in out.decode("utf-8", "surrogateescape").split("\0") if path)


def platform_path_problems(repo: Path, config: dict) -> list[str]:
    """Platform-specific paths outside the allowlist, and skills kept anywhere but once in SKILLS_DIR."""
    if "platformPaths" not in config:
        return []
    setting = config["platformPaths"]
    allow = setting.get("allow", {}) if isinstance(setting, dict) else None
    if not isinstance(allow, dict) or not all(isinstance(why, str) and why.strip() for why in allow.values()):
        return [f'{CONFIG_PATH}: "platformPaths" must be {{"allow": {{"<path, or folder/>": "<why it must exist>"}}}}']
    paths = tracked_paths(repo)
    if paths is None:
        return ["The platform path check could not list the files git tracks, so it cannot pass."]
    found = []
    used = set()
    links = set()
    for path in paths:
        if path.startswith(SKILL_LINKS_DIR + "/"):
            name = path[len(SKILL_LINKS_DIR) + 1:]
            want = f"../../{SKILLS_DIR}/{name}"
            if "/" in name or not (repo / path).is_symlink() or os.readlink(repo / path) != want:
                found.append(
                    f"{path} is not a link to a skill. Keep the skill in {SKILLS_DIR}/<name>/ and link to it: "
                    f"ln -s ../../{SKILLS_DIR}/<name> {SKILL_LINKS_DIR}/<name>"
                )
            else:
                links.add(name)
            continue
        copied = path.split("/")[-1] == "SKILL.md" and not re.fullmatch(re.escape(SKILLS_DIR) + r"/[^/]+/SKILL\.md", path)
        if not copied and not PLATFORM_RE.search(path):
            continue
        entries = [entry for entry in allow if path == entry or (entry.endswith("/") and path.startswith(entry))]
        used.update(entries)
        if not entries and copied:
            found.append(
                f"{path} is a skill outside {SKILLS_DIR}/<name>/. Keep each skill once, there, or list this one with the "
                f'reason under "platformPaths" in {CONFIG_PATH}.'
            )
        elif not entries:
            found.append(
                f"{path} names an AI platform. Give it a neutral name or place, or, where the platform reads only that "
                f'path, list it with the reason under "platformPaths" in {CONFIG_PATH}.'
            )
    for entry in allow:
        if entry not in used:
            found.append(f'{CONFIG_PATH}: "platformPaths" allows {entry}, which matches no platform path. Delete the entry.')
    # A link straight under SKILLS_DIR counts as a skill, and then fails: the skill itself has to live there.
    skills = {
        path.split("/")[2] for path in paths
        if path.startswith(SKILLS_DIR + "/") and (path.count("/") > 2 or (repo / path).is_symlink())
    }
    for name in sorted(skills | links):
        if f"{SKILLS_DIR}/{name}/SKILL.md" not in paths or not (repo / SKILLS_DIR / name / "SKILL.md").is_file():
            found.append(f"{SKILLS_DIR}/{name}/SKILL.md is missing, so no platform finds the skill '{name}'.")
        if name not in links and not any(p.startswith(f"{SKILL_LINKS_DIR}/{name}/") or p == f"{SKILL_LINKS_DIR}/{name}" for p in paths):
            found.append(
                f"{SKILLS_DIR}/{name} has no link in {SKILL_LINKS_DIR}, so Claude Code does not find it. Run: "
                f"ln -s ../../{SKILLS_DIR}/{name} {SKILL_LINKS_DIR}/{name}"
            )
    return found


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip(" "))


def artifact_problems(repo: Path) -> list[str]:
    """Upload steps that keep an artifact longer than ARTIFACT_MAX_DAYS days, or GitHub's 90-day default."""
    found = []
    workflows = repo / ".github" / "workflows"
    if not workflows.is_dir():
        return found
    for path in sorted([*workflows.glob("*.yml"), *workflows.glob("*.yaml")]):
        lines = path.read_text(encoding="utf-8").split("\n")
        rel = path.relative_to(repo).as_posix()
        for i, line in enumerate(lines):
            if line.lstrip().startswith("#") or not UPLOAD_RE.match(line):
                continue
            start = i
            while start >= 0 and not lines[start].lstrip().startswith("- "):
                start -= 1
            if start < 0:
                continue
            dash = _indent(lines[start])
            end = start + 1
            while end < len(lines):
                stripped = lines[end].strip()
                if stripped and not stripped.startswith("#") and _indent(lines[end]) <= dash:
                    break
                end += 1
            top = start
            while top > 0 and lines[top - 1].strip().startswith("#"):
                top -= 1
            step = "\n".join(lines[top:end])
            days = RETENTION_RE.search(step)
            where = f"{rel} line {i + 1}"
            if days is None:
                found.append(
                    f"{where}: upload-artifact sets no retention-days, so GitHub keeps it 90 days. "
                    f"Set retention-days: {ARTIFACT_MAX_DAYS} or less."
                )
            elif not READ_BY_RE.search(step) and not 1 <= int(days[1]) <= ARTIFACT_MAX_DAYS:
                found.append(
                    f"{where}: upload-artifact keeps it {days[1]} days. Set retention-days: {ARTIFACT_MAX_DAYS} or less, "
                    "or, if a later run reads it, say so in the step with '# artifact-read-by: <the reader>'."
                )
    return found


def _yaml_lines(text: str) -> list[tuple[int, int, str]]:
    """(line number, indent, text) for each line that holds YAML, with comments and blank lines left out."""
    entries = []
    for number, raw in enumerate(text.split("\n"), 1):
        line = YAML_COMMENT_RE.sub("", raw).rstrip()
        if line.strip():
            entries.append((number, _indent(line), line.strip()))
    return entries


def _mapping(entries: list[tuple[int, int, str]], lo: int, hi: int) -> dict[str, tuple[int, int, str]]:
    """The keys of the block entries[lo:hi], at the indent of its first line: key -> (index, end of its value, inline value).

    A value runs over the deeper lines below its key, and over list items at the key's own indent, which YAML allows.
    """
    keys: dict[str, tuple[int, int, str]] = {}
    if lo >= hi:
        return keys
    indent = entries[lo][1]
    i = lo
    while i < hi:
        _, ind, text = entries[i]
        j = i + 1
        while j < hi and (entries[j][1] > indent or (entries[j][1] == indent and entries[j][2].startswith("- "))):
            j += 1
        match = YAML_KEY_RE.match(text)
        if ind == indent and match and not text.startswith("- "):
            keys.setdefault(match[2], (i, j, match[3] or ""))
        i = j
    return keys


def _value_text(entries: list[tuple[int, int, str]], key: tuple[int, int, str]) -> str:
    index, end, inline = key
    return " ".join([inline, *(text for _, _, text in entries[index + 1:end])])


def _matrix_picks_light(entries: list[tuple[int, int, str]], strategy: tuple[int, int, str], names: set[str]) -> bool:
    """True when the strategy block gives one of the matrix values `names` the light label, inline or as list items."""
    index, end, _ = strategy
    i = index + 1
    while i < end:
        _, ind, text = entries[i]
        match = YAML_KEY_RE.match(text)
        if match and match[2] in names:
            values = [match[3] or ""]
            j = i + 1
            while j < end and not YAML_KEY_RE.match(entries[j][2]) and (
                entries[j][1] > ind or (entries[j][1] == ind and entries[j][2].startswith("- "))
            ):
                values.append(entries[j][2])
                j += 1
            if LIGHT_RE.search(" ".join(values)):
                return True
        i += 1
    return False


def _minutes_on_light(runs_on: str, value: str) -> str:
    """The minutes a conditional timeout gives on the lane, when `runs_on` picks light on that same condition; else `value`."""
    lane, minutes = CONDITIONAL_LIGHT_RE.match(runs_on), CONDITIONAL_MINUTES_RE.match(value)
    if not lane or not minutes or lane[1] != minutes[1] or "||" in lane[1] or LIGHT_RE.search(lane[2]):
        return value
    return minutes[2]


def light_lane_problems(repo: Path) -> list[str]:
    """Jobs that can run on the light lane without a job timeout of LIGHT_MAX_MINUTES or less, or that need Docker.

    A job marked `# light-lane-production: <why>` may set up to LIGHT_PRODUCTION_MAX_MINUTES.
    """
    found = []
    workflows = repo / ".github" / "workflows"
    if not workflows.is_dir():
        return found
    for path in sorted([*workflows.glob("*.yml"), *workflows.glob("*.yaml")]):
        text = path.read_text(encoding="utf-8-sig")
        entries = _yaml_lines(text)
        lines = text.split("\n")
        rel = path.relative_to(repo).as_posix()
        top = _mapping(entries, 0, len(entries)) if entries and entries[0][1] == 0 else {}
        if "jobs" not in top:
            continue
        jobs_at, jobs_end, _ = top["jobs"]
        for job, (job_at, job_end, _) in _mapping(entries, jobs_at + 1, jobs_end).items():
            keys = _mapping(entries, job_at + 1, job_end)
            if "runs-on" not in keys:
                continue  # a reusable workflow call; the called workflow's own jobs are checked where they live
            runs_on = _value_text(entries, keys["runs-on"])
            on_light = bool(LIGHT_RE.search(runs_on))
            matrix_names = set(MATRIX_REF_RE.findall(runs_on))
            if not on_light and matrix_names and "strategy" in keys:
                on_light = _matrix_picks_light(entries, keys["strategy"], matrix_names)
            if not on_light:
                continue
            where = f"{rel} line {entries[job_at][0]}: job '{job}' asks for the light lane"
            # From below the job's key to its last line of YAML, so a comment above the next job is not this one's.
            # At the indent of the job's own keys, so a shell comment or a string is not the marker.
            job_lines = lines[entries[job_at][0]:entries[job_end - 1][0]]
            production = any(
                _indent(line) == entries[job_at + 1][1] and LIGHT_PRODUCTION_RE.match(line.strip()) for line in job_lines
            )
            most = LIGHT_PRODUCTION_MAX_MINUTES if production else LIGHT_MAX_MINUTES
            timeout = keys.get("timeout-minutes")
            if timeout is None:
                found.append(
                    f"{where} but sets no timeout-minutes, so it may hold the lane for 6 hours. "
                    f"Set timeout-minutes: {most} or less on the job, or keep it off light."
                )
            else:
                value = timeout[2].strip().strip("'\"")
                if production:
                    value = _minutes_on_light(runs_on.strip(), value)
                try:
                    minutes = float(value)
                except ValueError:
                    minutes = None
                if minutes is None or not 0 < minutes <= most:
                    found.append(
                        f"{where} with timeout-minutes: {timeout[2].strip() or '(empty)'}. The lane is for jobs that "
                        f"finish in under {LIGHT_MAX_MINUTES} minutes: set timeout-minutes to a number no higher than "
                        f"{most}, or keep the job off light."
                        + ("" if production else
                           " A production job that must not be killed at that point may set up to "
                           f"{LIGHT_PRODUCTION_MAX_MINUTES} with '# light-lane-production: <why>' in the job.")
                    )
            if not _may_reach_pool_6(runs_on):
                continue  # labels are AND-ed, so a set such as [self-hosted, light] never lands on pool-6
            docker = [f"'{key}:'" for key in ("container", "services") if key in keys]
            if any(DOCKER_STEP_RE.match(text) for _, _, text in entries[job_at + 1:job_end]):
                docker.append("a docker:// step")
            if docker:
                found.append(
                    f"{where} but uses {' and '.join(docker)}. pool-6 has no Docker access, so the job fails whenever "
                    "it lands there: keep it off light."
                )
    return found


def _may_reach_pool_6(runs_on: str) -> bool:
    """False only for a fixed label set that holds another label beside light, which pool-6 (label light alone) cannot match."""
    if "${{" in runs_on:
        return True
    labels = runs_on.split("labels:", 1)[1] if "labels:" in runs_on else runs_on
    if "group:" in runs_on and "labels:" not in runs_on:
        return True
    # A token starts with a letter, digit or underscore, so a block list's "- " or a folded ">-" marker is not read as a
    # label, and an "&anchor" name is dropped first.
    labels = re.sub(r"&[^\s\[\]{},]+", " ", labels.split("group:", 1)[0])
    tokens = re.findall(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", labels)
    return {token.lower() for token in tokens} == {"light"}  # [light, light] still asks for light alone


def read_config(repo: Path) -> dict | str:
    raw = read_local(repo, CONFIG_PATH)
    if raw is None:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as error:
        return f"{CONFIG_PATH} is not valid JSON: {error}"
    return data if isinstance(data, dict) else f"{CONFIG_PATH} must be a JSON object"


def runs_on(config: dict | str) -> str:
    value = config.get("runsOn", DEFAULT_RUNS_ON) if isinstance(config, dict) else DEFAULT_RUNS_ON
    if not isinstance(value, str) or not value.strip() or "\n" in value:
        raise SystemExit(f'{CONFIG_PATH}: "runsOn" must be a one-line runner label or expression')
    return value


def generated_files(config: dict | str | None = None) -> dict[str, str]:
    return {
        WORKFLOW_PATH: WORKFLOW_TEMPLATE.replace("{runs_on}", runs_on(config or {})),
        CHECKER_PATH: Path(__file__).read_text(encoding="utf-8"),
    }


def read_local(repo: Path, rel: str) -> str | None:
    path = repo / rel
    return path.read_text(encoding="utf-8") if path.is_file() else None


def check_local(repo: Path, sealed: bool) -> list[str]:
    expected = None if sealed else canonical_body()
    config = read_config(repo)
    # A consumer's copy cannot judge itself against agent-skills, but it can hold the workflow that runs it to its template.
    paths = [WORKFLOW_PATH] if sealed else list(generated_files(config))
    files = {rel: read_local(repo, rel) for rel in paths}
    agents_md = read_local(repo, "AGENTS.md")
    found = problems_for(
        agents_md,
        (repo / "CLAUDE.md").exists() or (repo / "CLAUDE.md").is_symlink(),
        expected,
        files,
        config,
    )
    if agents_md is not None:
        # The file's own bytes: read_local turns CRLF into LF, which would undercount.
        found += size_problems((repo / "AGENTS.md").stat().st_size)
        if isinstance(config, str):
            found.append(config)
        else:
            found += doc_problems(agents_md, repo, datetime.date.today(), config)
    if isinstance(config, dict):
        found += platform_path_problems(repo, config)
    found += artifact_problems(repo)
    found += light_lane_problems(repo)
    return found


def gh_contents(repo: str, rel: str, jq: str) -> str | None:
    """None when the path is absent on the default branch; any other gh failure stops the check."""
    result = subprocess.run(
        ["gh", "api", f"repos/{repo}/contents/{rel}", "--jq", jq],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        if "Not Found" in result.stderr or "404" in result.stderr:
            return None
        raise SystemExit(f"gh api failed for {repo}/{rel}: {result.stderr.strip()}")
    return result.stdout


def gh_file(repo: str, rel: str) -> str | None:
    content = gh_contents(repo, rel, ".content")
    return None if content is None else base64.b64decode(content).decode("utf-8")


def check_remote(repo: str) -> list[str]:
    raw_config = gh_file(repo, CONFIG_PATH)
    try:
        config = json.loads(raw_config) if raw_config else {}
    except json.JSONDecodeError:
        config = {}
    files = {rel: gh_file(repo, rel) for rel in generated_files(config)}
    claude_md_exists = gh_contents(repo, "CLAUDE.md", ".path") is not None
    agents_md = gh_file(repo, "AGENTS.md")
    found = problems_for(agents_md, claude_md_exists, canonical_body(), files, config)
    return found + size_problems(len((agents_md or "").encode("utf-8")))


def cmd_render(args) -> int:
    sys.stdout.write(render(canonical_body()))
    return 0


def cmd_sync(args) -> int:
    body = canonical_body()
    for repo in map(Path, args.repos):
        agents = repo / "AGENTS.md"
        current = agents.read_text(encoding="utf-8") if agents.exists() else "# Agent instructions\n"
        agents.write_text(with_block(current, body), encoding="utf-8")
        for rel, content in generated_files(read_config(repo)).items():
            (repo / rel).parent.mkdir(parents=True, exist_ok=True)
            (repo / rel).write_text(content, encoding="utf-8")
        print(f"synced {repo}")
    return 0


def cmd_check(args) -> int:
    if args.remote:
        targets = args.repos or json.loads(CONSUMERS.read_text(encoding="utf-8"))["repos"]
        results = {repo: check_remote(repo) for repo in targets}
    else:
        if not args.repos:
            raise SystemExit("check needs at least one checkout directory, or --remote")
        results = {repo: check_local(Path(repo), args.sealed) for repo in args.repos}
    failed = 0
    for repo, problems in results.items():
        if not problems:
            print(f"ok {repo}")
        for problem in problems:
            print(f"! {repo}: {problem}", file=sys.stderr)
        failed += bool(problems)
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("render").set_defaults(func=cmd_render)
    p = sub.add_parser("sync")
    p.add_argument("repos", nargs="+")
    p.set_defaults(func=cmd_sync)
    p = sub.add_parser("check")
    p.add_argument("repos", nargs="*")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--sealed", action="store_true", help="check only that the block was not hand-edited")
    mode.add_argument("--remote", action="store_true", help="read repositories through gh api")
    p.set_defaults(func=cmd_check)
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
