import type { ChangelogSection } from "./release-config.js";
import type { ReleaseCommit } from "./release-proof.js";
import { ReleaseRefusal } from "./release-refusal.js";

export interface NotesInput {
  readonly repo: string;
  readonly commits: readonly ReleaseCommit[];
  readonly sections: readonly ChangelogSection[];
  readonly heading: string;
  readonly section: string;
}

interface Noted extends ReleaseCommit {
  readonly type: string;
  readonly scope: string | undefined;
  readonly description: string;
}

interface Bullet {
  readonly line: string;
  readonly heading: string | undefined;
}

const SUBJECT = /^(feat|fix|perf|refactor|docs)(?:\(([^()]*)\))?: (.+)$/;
const short = (sha: string): string => sha.slice(0, 7);

function notedOf(commits: readonly ReleaseCommit[]): Noted[] {
  return commits.flatMap(({ sha, message }) => {
    const [, type, scope, description] =
      SUBJECT.exec(message.split("\n")[0]?.trimEnd() ?? "") ?? [];
    return type === undefined || description === undefined
      ? []
      : [{ sha, message, type, scope, description }];
  });
}

function bulletsOf(
  lines: readonly string[],
  sections: readonly ChangelogSection[],
): Bullet[] {
  const headings = sections
    .filter(({ hidden }) => hidden !== true)
    .map(({ section }) => `### ${section}`);
  const bullets: Bullet[] = [];
  let at = -1;
  let heading: string | undefined;
  const filled = () =>
    ReleaseRefusal.unless(
      heading === undefined || bullets.at(-1)?.heading === heading,
      12,
      `the section heading "${heading}" has no bullet`,
    );
  for (const line of lines.filter((text) => text.trim() !== "")) {
    if (line.startsWith("* ")) {
      bullets.push({ line, heading });
      continue;
    }
    const found = headings.indexOf(line);
    ReleaseRefusal.unless(
      found > at,
      12,
      `the section line "${line}" is not a bullet or a section heading of the config in config order`,
    );
    filled();
    at = found;
    heading = line;
  }
  filled();
  return bullets;
}

const escaped = (text: string): string =>
  text.replace(/``[^`].*[^`]``|`[^`]*`|<|>/g, (match) => {
    if (match.length > 1) {
      return match;
    }
    return match === "<" ? "&lt;" : "&gt;";
  });

const linked = (text: string, repo: string): string =>
  text
    .replace(/#(\d+)/g, `[#$1](https://github.com/${repo}/issues/$1)`)
    .replace(/\B@([a-z0-9](?:-?[a-z0-9/]){0,38})/g, (match, user: string) =>
      user.includes("/") ? match : `[@${user}](https://github.com/${user})`,
    );

const commitLink = (sha: string, repo: string): string =>
  `([${short(sha)}](https://github.com/${repo}/commit/${sha}))`;

const startOf = (commit: Noted, description: string, repo: string): string =>
  `* ${commit.scope ? `**${commit.scope}:** ` : ""}${linked(description, repo)} ${commitLink(commit.sha, repo)}`;

function closedBy(tail: string, repo: string): string[] | undefined {
  if (tail === "") {
    return [];
  }
  if (!tail.startsWith(", closes ")) {
    return undefined;
  }
  const numbers = tail
    .slice(", closes ".length)
    .split(" ")
    .map((link) => {
      const number = /^\[#(\d+)\]/.exec(link)?.[1];
      return link ===
        `[#${number}](https://github.com/${repo}/issues/${number})`
        ? number
        : undefined;
    });
  return numbers.every((number) => number !== undefined) ? numbers : undefined;
}

function proveBullet(
  { line, heading }: Bullet,
  commit: Noted,
  { repo, sections }: NotesInput,
): { escapedAsReleased: boolean } {
  const section = sections.find(
    ({ type, hidden }) => type === commit.type && hidden !== true,
  )?.section;
  ReleaseRefusal.unless(
    heading === `### ${section}`,
    13,
    `the bullet for commit ${short(commit.sha)} is not under "### ${section}"`,
  );
  const released = startOf(commit, escaped(commit.description), repo);
  const start = [released, startOf(commit, commit.description, repo)].find(
    (candidate) => line.startsWith(candidate),
  );
  const closed =
    start === undefined ? undefined : closedBy(line.slice(start.length), repo);
  ReleaseRefusal.unless(
    closed !== undefined,
    13,
    `the bullet "${line}" does not match commit ${short(commit.sha)}`,
  );
  const named = new Set(
    Array.from(commit.message.matchAll(/#(\d+)/g), ([, number]) => number),
  );
  for (const number of closed) {
    ReleaseRefusal.unless(
      named.has(number),
      13,
      `commit ${short(commit.sha)} does not name #${number}, which its bullet closes`,
    );
  }
  return { escapedAsReleased: start === released };
}

function proveBullets(input: NotesInput, bullets: readonly Bullet[]): void {
  const noted = notedOf(input.commits);
  const shown = new Set<string>();
  const unescaped: string[] = [];
  for (const bullet of bullets) {
    const commit = noted.find(({ sha }) =>
      bullet.line.includes(commitLink(sha, input.repo)),
    );
    ReleaseRefusal.unless(
      commit !== undefined,
      13,
      `the bullet "${bullet.line}" names no feat, fix, perf, refactor or docs commit since the last release`,
    );
    ReleaseRefusal.unless(
      !shown.has(commit.sha),
      13,
      `two bullets name commit ${short(commit.sha)}`,
    );
    shown.add(commit.sha);
    if (!proveBullet(bullet, commit, input).escapedAsReleased) {
      unescaped.push(short(commit.sha));
    }
  }
  const silent = noted.find(({ sha }) => !shown.has(sha));
  ReleaseRefusal.unless(
    silent === undefined,
    13,
    `commit ${silent && short(silent.sha)} has no bullet`,
  );
  ReleaseRefusal.unless(
    unescaped.length === 0,
    14,
    `the bullet for commit ${unescaped[0]} shows "<" or ">" unescaped`,
  );
}

function proveMarkup({ commits, section }: NotesInput): void {
  for (const { sha, scope } of notedOf(commits)) {
    ReleaseRefusal.unless(
      scope === undefined || /^[a-z0-9\-_./,]*$/.test(scope),
      15,
      `the scope "${scope}" of commit ${short(sha)} has a character that is not a-z, 0-9, "-", "_", ".", "/" or ","`,
    );
  }
  const held = ["<details", "<summary", "<!--"].find((marker) =>
    section.toLowerCase().includes(marker),
  );
  ReleaseRefusal.unless(held === undefined, 16, `the section holds "${held}"`);
}

export function proveNotes(input: NotesInput): void {
  const [heading, ...lines] = input.section.split("\n");
  ReleaseRefusal.unless(
    heading === input.heading,
    11,
    `the section heading is not "${input.heading}"`,
  );
  proveBullets(input, bulletsOf(lines, input.sections));
  proveMarkup(input);
}
