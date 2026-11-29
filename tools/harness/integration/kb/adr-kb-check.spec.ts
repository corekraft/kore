import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { findings } from "../../src/kb/index.js";
import {
  ADR_NEW as NEW,
  adrFile,
  fixture,
  type MemoryFs,
} from "../../src/testing/index.js";

const DOMAIN = "docs/domains/identity/decisions/0150-sessions.md";
const THIRD_LINE =
  "- [`docs/decisions/0003-third.md`](decisions/0003-third.md) — third.";
const DOMAIN_LINE = `- [\`${DOMAIN}\`](domains/identity/decisions/0150-sessions.md) — Sessions expire.`;

async function kbFindings(fs: MemoryFs) {
  return findings({
    files: () => [...fs.files.keys()],
    read: (p) => fs.files.get(p) ?? null,
  });
}

/** The fixture with a domain's ADR 0150 in its decisions folder, and its index line when `indexed`. */
function withDomainAdr(indexed: boolean) {
  const f = fixture();
  f.fs.files.set(DOMAIN, adrFile("0150", "sessions"));
  if (indexed) {
    const index = f.fs.files.get("docs/index.md") ?? "";
    f.fs.files.set(
      "docs/index.md",
      index.replace(THIRD_LINE, `${THIRD_LINE}\n${DOMAIN_LINE}`),
    );
  }
  return f;
}

describe("harness adr new against kb-check", () => {
  it("passes the frontmatter, link and index rules with no hand edits", async () => {
    const f = fixture();
    expect(await run(NEW, f.deps)).toBe(0);
    expect(await kbFindings(f.fs)).toEqual([]);
  });

  it("passes with a Refines line too", async () => {
    const f = fixture();
    expect(await run([...NEW, "--refines", "ADR 0001"], f.deps)).toBe(0);
    expect(await kbFindings(f.fs)).toEqual([]);
  });

  it("the check does notice a missing index entry (the fixture is not vacuous)", async () => {
    const f = fixture();
    await run(NEW, f.deps);
    f.fs.files.set(
      "docs/index.md",
      f.fs.files.get("docs/index.md")?.replace(/.*0004-.*\n/, "") ?? "",
    );
    expect(await kbFindings(f.fs)).not.toEqual([]);
  });
});

describe("harness adr supersede against kb-check", () => {
  it("leaves the superseded chain valid with no hand edits", async () => {
    const f = fixture();
    expect(await run(NEW, f.deps)).toBe(0);
    const argv = ["adr", "supersede", "--old", "3", "--new", "4"];
    expect(await run(argv, f.deps)).toBe(0);
    expect(await kbFindings(f.fs)).toEqual([]);
  });

  it("the check does notice a dangling superseded-by (the fixture is not vacuous)", async () => {
    const f = fixture();
    await run(["adr", "supersede", "--old", "1", "--new", "3"], f.deps);
    f.fs.files.delete("docs/decisions/0003-third.md");
    expect(await kbFindings(f.fs)).not.toEqual([]);
  });
});

describe("kb-check on a domain's ADR", () => {
  it("passes a domain ADR that has its frontmatter and an index line", async () => {
    expect(await kbFindings(withDomainAdr(true).fs)).toEqual([]);
  });

  it("reports a domain ADR the index omits, so the index covers every decisions folder", async () => {
    expect(await kbFindings(withDomainAdr(false).fs)).toEqual([
      expect.objectContaining({
        file: "docs/index.md",
        message: `${DOMAIN} is not in the index`,
      }),
    ]);
  });

  it("checks a domain ADR's frontmatter as an ADR's, so a missing date is reported", async () => {
    const f = withDomainAdr(true);
    f.fs.files.set(
      DOMAIN,
      (f.fs.files.get(DOMAIN) ?? "").replace("date: 2026-01-01\n", ""),
    );
    expect(await kbFindings(f.fs)).toEqual([
      expect.objectContaining({
        file: DOMAIN,
        message: "frontmatter date is missing",
      }),
    ]);
  });
});
