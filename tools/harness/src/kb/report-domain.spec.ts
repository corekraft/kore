import { expect, test } from "vitest";
import { CommandError } from "../runtime/index.js";
import { run, type KbDeps } from "./report.js";

const CLI = "docs/domains/cli/README.md";
const IDENTITY = "docs/domains/identity/README.md";
const BROKEN_LINK = "[gone](gone.md)\n";
const FIX = "point the link at an existing file or remove it";

const deps: KbDeps = {
  files: () => [CLI, IDENTITY],
  read: (path) => (path === CLI || path === IDENTITY ? BROKEN_LINK : null),
  adrPath: () => Promise.resolve("docs/decisions/0001-a.md"),
};

async function runLines(argv: string[]) {
  const lines: string[] = [];
  const status = await run(argv, deps, (line) => lines.push(line));
  return { status, lines };
}

const findingLines = (lines: string[]) =>
  lines.filter((line) => line.startsWith("docs/"));

test("--domain prints only the wrong link in that domain, and counts only it", async () => {
  const { status, lines } = await runLines(["--domain", "cli"]);

  expect(status).toBe(0);
  expect(findingLines(lines)).toEqual([
    `${CLI}:1: link target docs/domains/cli/gone.md does not exist; ${FIX}`,
  ]);
  expect(lines).toContain(
    "kb-check: 1 finding (warn mode; --strict fails on them)",
  );
});

test("without --domain both wrong links print and count, with every other finding", async () => {
  const { lines } = await runLines([]);

  expect(findingLines(lines)).toEqual([
    `${CLI}:1: link target docs/domains/cli/gone.md does not exist; ${FIX}`,
    `${IDENTITY}:1: link target docs/domains/identity/gone.md does not exist; ${FIX}`,
    "docs/index.md:1: the knowledge index is missing; create it with one entry per plan, ADR, and skill",
  ]);
  expect(lines).toContain(
    "kb-check: 3 findings (warn mode; --strict fails on them)",
  );
});

test("--domain with a name that has no folder is refused before any line prints", async () => {
  const lines: string[] = [];
  const attempt = run(["--strict", "--domain", "clii"], deps, (line) =>
    lines.push(line),
  );

  await expect(attempt).rejects.toThrow(CommandError);
  await expect(attempt).rejects.toThrow(
    "No domain named `clii`. Name a folder under docs/domains, such as `cli`, `identity`.",
  );
  expect(lines).toEqual([]);
});
