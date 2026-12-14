import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { domains, type DomainName } from "../../src/cli/index.js";
import { harnessMentions } from "../../src/help/index.js";

const ROOT = resolve(import.meta.dirname, "../../../..");
const DIRECTORIES = [
  "skills",
  ".claude/agents",
  "docs/guides",
  "docs/operations",
  "docs/agents",
  "docs/principles",
];
const FILES = [
  "AGENTS.md",
  "README.md",
  "GLOSSARY.md",
  "docs/index.md",
];

const FLAGS_KEPT_UNTIL_1802 = [".claude/agents/", "skills/write-adr/"];

function currentDocuments(): string[] {
  const inDirectories = DIRECTORIES.flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true })
      .map(String)
      .filter((name) => name.endsWith(".md"))
      .map((name) => `${dir}/${name}`),
  );
  return [...inDirectories, ...FILES].sort();
}

const documents = currentDocuments();
const mentions = documents.flatMap((file) =>
  harnessMentions(readFileSync(join(ROOT, file), "utf8")).map((mention) => ({
    file,
    ...mention,
  })),
);

function isDomainName(name: string): name is DomainName {
  return Object.hasOwn(domains, name);
}

function unknownReason(words: readonly string[]): string | undefined {
  const [domain, command] = words;
  if (domain === undefined) {
    return undefined;
  }
  if (!isDomainName(domain)) {
    return `no domain \`${domain}\``;
  }
  const commands = domains[domain];
  if (command === undefined || Object.hasOwn(commands, command)) {
    return undefined;
  }
  return `no command \`${domain} ${command}\``;
}

describe("the current documents point at help instead of listing flags", () => {
  it("scans the real skills, agent definitions and guides, so the checks below are not vacuous", () => {
    expect(documents).toContain("skills/retro/SKILL.md");
    expect(documents).toContain(".claude/agents/writer.md");
    expect(documents).toContain("docs/guides/contributor.md");
    expect(mentions.length).toBeGreaterThan(50);
  });

  it("lists no flag of a harness command, outside the agent definitions and write-adr that wait on #1802", () => {
    const listings = mentions
      .filter((m) => m.flags.length > 0)
      .filter(
        (m) => !FLAGS_KEPT_UNTIL_1802.some((dir) => m.file.startsWith(dir)),
      )
      .map(
        (m) =>
          `${m.file}:${m.line} lists --${m.flags.join(" --")} after harness ${m.words.join(" ")}`,
      );
    expect(listings).toEqual([]);
  });

  it("names only harness commands that exist", () => {
    const unknown = mentions
      .map((m) => {
        const reason = unknownReason(m.words);
        return reason === undefined
          ? undefined
          : `${m.file}:${m.line} names ${reason}`;
      })
      .filter((problem) => problem !== undefined);
    expect(unknown).toEqual([]);
  });
});
