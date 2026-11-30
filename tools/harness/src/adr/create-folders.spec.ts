// Adrs.create across both decision folders: the next number, the root folder it writes to, and the index line's place.
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import { localDate } from "../runtime/index.js";
import { Adrs, type NewAdr } from "./adr.js";
import {
  ANCHOR,
  INDEX,
  PLAN,
  PLAN_TEXT,
  ROOT,
  adrFile,
  fakeClock,
  fakeFileSystem,
} from "./adr-support.js";
import { adrFiles } from "./lookup.js";

vi.mock("../runtime/index.js", () => ({ localDate: vi.fn() }));
vi.mock("./lookup.js", () => ({ adrFiles: vi.fn() }));

const NOW = new Date(2026, 10, 11, 23, 59, 59);
const DOMAIN = "docs/domains/identity/decisions/0150-sessions.md";
const THIRD =
  "- [`docs/decisions/0003-third.md`](decisions/0003-third.md) — third.";
const DOMAIN_LINE = `- [\`${DOMAIN}\`](domains/identity/decisions/0150-sessions.md) — Sessions expire.`;
const ENTRY =
  "- [`docs/decisions/0151-harness-tools-are-great.md`](decisions/0151-harness-tools-are-great.md) — Tools are great.";
const NEW_ADR: NewAdr = {
  title: "Harness tools Are Great!",
  summary: "Tools are great.",
  status: "proposed",
  source: `${PLAN}#${ANCHOR}`,
};
const REPOSITORY = {
  "docs/index.md": INDEX,
  [PLAN]: PLAN_TEXT,
  "docs/decisions/0001-first.md": adrFile("0001", "first"),
  "docs/decisions/0003-third.md": adrFile("0003", "third"),
  [DOMAIN]: adrFile("0150", "sessions"),
};
/** What the lookup lists for REPOSITORY: the root ADRs, then the identity domain's. */
const LISTED = [
  { path: "docs/decisions/0001-first.md", number: "0001" },
  { path: "docs/decisions/0003-third.md", number: "0003" },
  { path: DOMAIN, number: "0150" },
];

function create(files: Record<string, string> = REPOSITORY) {
  const fs = fakeFileSystem(files);
  vi.mocked(adrFiles).mockResolvedValue(LISTED);
  return { fs, adrs: new Adrs(fs, fakeClock(NOW), ROOT) };
}

/** The text a run wrote to one repository-relative path. */
const written = (fs: ReturnType<typeof fakeFileSystem>, path: string) =>
  fs.writeFile.mock.calls.find(([p]) => p === `${ROOT}/${path}`)?.[1] ?? "";

beforeEach(() => {
  vi.mocked(localDate).mockReturnValue("2026-11-11");
});

describe("Adrs.create numbering across folders", () => {
  it("numbers one past the highest ADR, even when a domain's ADR holds it", async () => {
    const { adrs: decisions } = create();
    expect((await decisions.create(NEW_ADR, true)).number).toBe("0151");
  });

  it("asks the lookup for the ADRs in every decisions folder, not only the root", async () => {
    const { fs, adrs: decisions } = create();
    await decisions.create(NEW_ADR, true);
    expect(adrFiles).toHaveBeenCalledWith(fs, ROOT);
  });
});

describe("Adrs.create placement across folders", () => {
  it("writes the new ADR to the root folder, since a new ADR is not yet in a domain", async () => {
    const { adrs: decisions } = create();
    expect((await decisions.create(NEW_ADR, true)).files[0]?.path).toBe(
      "docs/decisions/0151-harness-tools-are-great.md",
    );
  });

  it("places the index entry after a domain ADR's line when that ADR is the highest numbered", async () => {
    const index = INDEX.replace(THIRD, `${THIRD}\n${DOMAIN_LINE}`);
    const { fs, adrs: decisions } = create({
      ...REPOSITORY,
      "docs/index.md": index,
    });
    await decisions.create(NEW_ADR, false);
    const lines = written(fs, "docs/index.md").split("\n");
    expect(lines[lines.indexOf(DOMAIN_LINE) + 1]).toBe(ENTRY);
  });
});
