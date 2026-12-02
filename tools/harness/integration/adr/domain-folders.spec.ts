// The harness adr commands over a domain's decisions folder: adr new numbers past it and indexes it in order, and adr supersede finds it by number.
// ADR: 0193

import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import {
  ADR_NEW as NEW,
  FakeRunner,
  adrFile,
  fixture,
} from "../../src/testing/index.js";

const DOMAIN = "docs/domains/identity/decisions/0150-sessions.md";
const THIRD_LINE =
  "- [`docs/decisions/0003-third.md`](decisions/0003-third.md) — third.";
const DOMAIN_LINE =
  "- [`docs/domains/identity/decisions/0150-sessions.md`](domains/identity/decisions/0150-sessions.md) — Sessions expire.";

/** The classification list: 0001 and 0003 stay at the root, 0150 belongs to identity. */
const CLASSIFIED = JSON.stringify({
  "0001": { home: "platform", why: "Stays at the root." },
  "0003": { home: "platform", why: "Stays at the root." },
  "0150": { home: "identity", why: "Sessions belong to identity." },
});

/** The fixture with a domain's ADR 0150 in its decisions folder, classified to identity, and its index line after the third ADR's. */
function withDomainAdr() {
  const f = fixture();
  f.fs.files.set("docs/decisions/classification.yaml", CLASSIFIED);
  f.fs.files.set(DOMAIN, adrFile("0150", "sessions"));
  const index = f.fs.files.get("docs/index.md") ?? "";
  f.fs.files.set(
    "docs/index.md",
    index.replace(THIRD_LINE, `${THIRD_LINE}\n${DOMAIN_LINE}`),
  );
  return f;
}

describe("harness adr new past a domain's ADR", () => {
  it("numbers one past the domain's ADR and writes the new ADR to the root folder", async () => {
    const f = withDomainAdr();
    expect(await run(NEW, f.deps)).toBe(0);
    expect(
      f.fs.files.has("docs/decisions/0151-harness-tools-are-great.md"),
    ).toBe(true);
  });

  it("places the new index line after the domain ADR's line, since its number is the later", async () => {
    const f = withDomainAdr();
    await run(NEW, f.deps);
    const lines = (f.fs.files.get("docs/index.md") ?? "").split("\n");
    expect(lines[lines.indexOf(DOMAIN_LINE) + 1]).toBe(
      "- [`docs/decisions/0151-harness-tools-are-great.md`](decisions/0151-harness-tools-are-great.md) — Tools are great.",
    );
  });
});

describe("harness adr supersede of a domain's ADR", () => {
  it("finds the domain's ADR by its number and marks it superseded by the root ADR", async () => {
    const f = withDomainAdr();
    expect(
      await run(["adr", "supersede", "--old", "150", "--new", "3"], f.deps),
    ).toBe(0);
    expect((f.fs.files.get(DOMAIN) ?? "").split("\n").slice(0, 3)).toEqual([
      "---",
      "status: superseded",
      "superseded-by: docs/decisions/0003-third.md",
    ]);
  });

  it("names a domain's ADR as the replacement by its repository path", async () => {
    const f = withDomainAdr();
    expect(
      await run(["adr", "supersede", "--old", "1", "--new", "150"], f.deps),
    ).toBe(0);
    expect(
      (f.fs.files.get("docs/decisions/0001-first.md") ?? "")
        .split("\n")
        .slice(0, 5),
    ).toEqual([
      "---",
      "status: superseded",
      `superseded-by: ${DOMAIN}`,
      "scope: platform",
      "summary: Existing.",
    ]);
  });
});

describe("harness adr new --domain", () => {
  const DOMAIN_NEW =
    "docs/domains/identity/decisions/0151-harness-tools-are-great.md";
  const ROOT_NEW = "docs/decisions/0151-harness-tools-are-great.md";
  const CHARTER_ON_MAIN = "origin/main:docs/domains/identity/CHARTER.md";

  it("writes into the domain's folder and indexes it there when its charter is on origin/main", async () => {
    const f = withDomainAdr();
    const runner = new FakeRunner([
      {
        match: (command, args) =>
          command === "git" &&
          args[0] === "cat-file" &&
          args[2] === CHARTER_ON_MAIN,
        result: { code: 0 },
      },
      {
        match: (command, args) => command === "git" && args[0] === "cat-file",
        result: { code: 1 },
      },
    ]);
    f.deps.runner = runner;
    expect(await run([...NEW, "--domain", "identity"], f.deps)).toBe(0);
    expect(
      runner.calls
        .filter((call) => call.command === "git")
        .map((call) => call.args),
    ).toEqual([["cat-file", "-e", CHARTER_ON_MAIN]]);
    expect(f.fs.files.has(DOMAIN_NEW)).toBe(true);
    expect(f.fs.files.has(ROOT_NEW)).toBe(false);
    const lines = (f.fs.files.get("docs/index.md") ?? "").split("\n");
    expect(lines[lines.indexOf(DOMAIN_LINE) + 1]).toBe(
      "- [`docs/domains/identity/decisions/0151-harness-tools-are-great.md`](domains/identity/decisions/0151-harness-tools-are-great.md) — Tools are great.",
    );
  });

  it("writes at the root, and says why, when the charter is not on origin/main", async () => {
    const f = withDomainAdr();
    f.deps.runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "cat-file",
        result: { code: 1 },
      },
    ]);
    expect(await run([...NEW, "--domain", "identity"], f.deps)).toBe(0);
    expect(f.fs.files.has(ROOT_NEW)).toBe(true);
    expect(f.fs.files.has(DOMAIN_NEW)).toBe(false);
    expect(f.out()).toMatch(
      /^Note: docs\/domains\/identity\/CHARTER\.md is not on origin\/main, so the ADR is written in docs\/decisions, not docs\/domains\/identity\/decisions\./,
    );
  });

  it("refuses a --domain that is not a slug, and writes nothing", async () => {
    const f = withDomainAdr();
    const index = f.fs.files.get("docs/index.md");
    expect(await run([...NEW, "--domain", "Identity"], f.deps)).toBe(1);
    expect(f.err()).toBe(
      '"Identity" is not a domain slug; pass one from docs/domains/context-map.md, such as cli.\n',
    );
    expect(f.fs.files.has(ROOT_NEW)).toBe(false);
    expect(f.fs.files.has(DOMAIN_NEW)).toBe(false);
    expect(f.fs.files.get("docs/index.md")).toBe(index);
  });
});
