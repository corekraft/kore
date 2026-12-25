import { readReleaseConfig, type ReleaseConfig } from "./release-config.js";
import { withoutClosingWords } from "./release-closing-words.js";
import { proveNotes } from "./release-notes.js";
import { proveOrigin } from "./release-origin.js";
import { ReleaseRefusal } from "./release-refusal.js";
import { proveVersion } from "./release-version.js";

export interface ReleaseCommit {
  readonly sha: string;
  readonly message: string;
}

export interface ReleaseFiles {
  readonly manifest: string | undefined;
  readonly changelog: string | undefined;
}

export interface ReleaseFacts {
  readonly repo: string;
  readonly pull: {
    readonly state: string;
    readonly merged: boolean;
    readonly base: string;
    readonly headRef: string;
    readonly headRepo: string | null;
    readonly author: { readonly login: string; readonly type: string };
    readonly title: string;
    readonly body: string | null;
  };
  readonly head: {
    readonly sha: string;
    readonly parents: readonly string[];
    readonly author: string | null;
    readonly committer: string | null;
    readonly message: string;
    readonly verified: boolean;
    readonly committedAt: string;
    readonly files: readonly {
      readonly path: string;
      readonly status: string;
      readonly mode: string | undefined;
    }[];
  };
  readonly ahead: {
    readonly total: number;
    readonly commits: readonly string[];
  };
  readonly parentOnMain: boolean;
  readonly headMoves: readonly (string | null)[];
  readonly atParent: ReleaseFiles;
  readonly atMain: ReleaseFiles;
  readonly atHead: ReleaseFiles;
  readonly config: string | undefined;
  readonly releaseBase: string | undefined;
  readonly tag: string | undefined;
  readonly range: {
    readonly total: number;
    readonly commits: readonly ReleaseCommit[];
  };
}

export type ReleaseProof =
  | { readonly ok: true; readonly paths: readonly string[] }
  | { readonly ok: false; readonly rule: number; readonly reason: string };

interface Versions {
  readonly old: string;
  readonly next: string;
}

const VERSION = /^\d+\.\d+\.\d+$/;

export function manifestVersion(text: string | undefined): string | undefined {
  try {
    const parsed = JSON.parse(text ?? "null") as Record<string, unknown> | null;
    const version = parsed?.["."];
    return typeof version === "string" && VERSION.test(version)
      ? version
      : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function proveManifest({ atMain, atHead }: ReleaseFacts): Versions {
  const old = manifestVersion(atMain.manifest);
  ReleaseRefusal.unless(
    old !== undefined,
    5,
    "main holds no version in .release-please-manifest.json",
  );
  const next = manifestVersion(atHead.manifest);
  ReleaseRefusal.unless(
    next !== undefined &&
      next !== old &&
      atHead.manifest === atMain.manifest?.replace(`"${old}"`, `"${next}"`),
    5,
    "the head manifest is not the manifest on main with only the version changed",
  );
  return { old, next };
}

function insertedSection({ atMain, atHead }: ReleaseFacts): string {
  const before = atMain.changelog ?? "";
  const after = atHead.changelog ?? "";
  const title = /^# [^\n]*\n\n/.exec(before)?.[0] ?? "";
  const rest = before.slice(title.length);
  const section = after.slice(title.length, after.length - rest.length - 2);
  ReleaseRefusal.unless(
    title !== "" &&
      section !== "" &&
      section === section.trim() &&
      after === `${title}${section}\n\n${rest}`,
    6,
    "CHANGELOG.md is not the file on main with one section inserted after the title",
  );
  return section;
}

function proveBase(
  { releaseBase, tag, range }: ReleaseFacts,
  old: string,
): void {
  ReleaseRefusal.unless(
    releaseBase !== undefined,
    7,
    `no commit on main raised the manifest to ${old}`,
  );
  ReleaseRefusal.unless(tag !== undefined, 7, `the tag v${old} does not exist`);
  ReleaseRefusal.unless(
    tag === releaseBase,
    7,
    `the tag v${old} points to ${tag}, not to ${releaseBase}`,
  );
  ReleaseRefusal.unless(
    range.commits.length >= range.total,
    8,
    `the reader got ${range.commits.length} of the ${range.total} commits since the last release`,
  );
}

function proveText(
  { pull }: ReleaseFacts,
  next: string,
  { header, footer }: ReleaseConfig,
  section: string,
): void {
  const title = `chore(main): release ${next}`;
  ReleaseRefusal.unless(
    pull.title === title,
    17,
    `the title is not "${title}"`,
  );
  ReleaseRefusal.unless(
    (pull.body ?? "").replaceAll("\r\n", "\n").trim() ===
      `${header}\n---\n\n\n${withoutClosingWords(section)}\n\n---\n${footer}`,
    18,
    "the body is not the header, the changelog section with each closing word before a ticket replaced by refs, and the footer; re-run the release-please job",
  );
}

function prove(facts: ReleaseFacts): void {
  proveOrigin(facts, manifestVersion(facts.atHead.manifest));
  const { old, next } = proveManifest(facts);
  const section = insertedSection(facts);
  proveBase(facts, old);
  const config = readReleaseConfig(facts.config);
  const { repo, range, head } = facts;
  proveVersion(range.commits, { old, next }, config.patchForFeature);
  const date = new Date(head.committedAt).toISOString().slice(0, 10);
  proveNotes({
    repo,
    commits: range.commits,
    sections: config.sections,
    heading: `## [${next}](https://github.com/${repo}/compare/v${old}...v${next}) (${date})`,
    section,
  });
  proveText(facts, next, config, section);
}

export function proveRelease(facts: ReleaseFacts): ReleaseProof {
  try {
    prove(facts);
    return {
      ok: true,
      paths: [".release-please-manifest.json", "CHANGELOG.md"],
    };
  } catch (error) {
    if (error instanceof ReleaseRefusal) {
      return { ok: false, rule: error.rule, reason: error.message };
    }
    throw error;
  }
}
