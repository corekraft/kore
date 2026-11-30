import { beforeEach, describe, expect, it, vi } from "vitest";
import { localDate } from "../runtime/index.js";
import { Adrs } from "./adr.js";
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
vi.mock("./classification.js", async (original) => ({
  ...(await original<typeof import("./classification.js")>()),
  parseClassification: vi.fn(),
}));
vi.mock("./domain.js", async (original) => ({
  ...(await original<typeof import("./domain.js")>()),
  domainSlug: vi.fn(),
  charterOnMain: vi.fn(),
}));

const NOW = new Date(2026, 10, 11, 23, 59, 59);
const DATE = "2026-11-11";
const THIRD =
  "- [`docs/decisions/0003-third.md`](decisions/0003-third.md) — third.";
const SESSIONS = "docs/domains/identity/decisions/0150-sessions.md";
const DOMAIN_PATH =
  "docs/domains/identity/decisions/0151-harness-tools-are-great.md";
const ROOT_PATH = "docs/decisions/0151-harness-tools-are-great.md";
const DOMAIN_ENTRY =
  "- [`docs/domains/identity/decisions/0151-harness-tools-are-great.md`](domains/identity/decisions/0151-harness-tools-are-great.md) — Tools are great.";
const ROOT_ENTRY =
  "- [`docs/decisions/0151-harness-tools-are-great.md`](decisions/0151-harness-tools-are-great.md) — Tools are great.";
const CHARTER_MISSING_NOTE =
  "Note: docs/domains/identity/CHARTER.md is not on origin/main, so the ADR is written in docs/decisions, not docs/domains/identity/decisions. If the charter has merged, run git fetch origin main and rerun with --domain identity. Until it is on main, classify the ADR platform in docs/decisions/classification.yaml; then set its home to identity and run harness adr move identity.";
const REPOSITORY = {
  "docs/index.md": INDEX,
  "docs/decisions/0001-first.md": adrFile("0001", "first"),
  "docs/decisions/0003-third.md": adrFile("0003", "third"),
  [SESSIONS]: adrFile("0150", "sessions"),
  [PLAN]: PLAN_TEXT,
};
const NEW_ADR = {
  title: "Harness tools Are Great!",
  summary: "Tools are great.",
  status: "proposed",
  source: `${PLAN}#${ANCHOR}`,
};

/** The numbered ADR files the lookup lists: each file in a decisions folder, root or domain. */
function listedAdrs(files: Record<string, string>) {
  return Object.keys(files).flatMap((path) => {
    const number =
      /^docs\/(?:decisions|domains\/[^/]+\/decisions)\/(\d{4})-[^/]+\.md$/.exec(
        path,
      )?.[1];
    return number === undefined ? [] : [{ path, number }];
  });
}

function adrs(files: Record<string, string> = REPOSITORY) {
  const fs = fakeFileSystem(files);
  vi.mocked(adrFiles).mockResolvedValue(listedAdrs(files));
  return { fs, adrs: new Adrs(fs, fakeClock(NOW), ROOT) };
}

beforeEach(() => {
  vi.mocked(localDate).mockReturnValue(DATE);
});

describe("Adrs.create domain folder", () => {
  it("writes into the domain's decisions folder once its charter is on main, numbered past every folder", async () => {
    const { fs, adrs: decisions } = adrs();
    const report = await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: true } },
      false,
    );
    expect(report.number).toBe("0151");
    expect(report.files[0]?.path).toBe(DOMAIN_PATH);
    expect(fs.writeFile.mock.calls[0]?.[0]).toBe(`${ROOT}/${DOMAIN_PATH}`);
    expect(report.note).toBeUndefined();
  });

  it("links the plan four folders up, since a domain ADR sits under docs/domains/<slug>/decisions", async () => {
    const { fs, adrs: decisions } = adrs();
    await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: true } },
      false,
    );
    expect(fs.writeFile.mock.calls[0]?.[1]).toContain(
      `Source: [\`${PLAN}\` § Step 1](../../../../${PLAN}#${ANCHOR})\n`,
    );
  });

  it("indexes the domain ADR under its domain path, after the earlier entries", async () => {
    const { fs, adrs: decisions } = adrs();
    await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: true } },
      false,
    );
    expect(fs.writeFile.mock.calls[1]).toEqual([
      `${ROOT}/docs/index.md`,
      INDEX.replace(THIRD, `${THIRD}\n${DOMAIN_ENTRY}`),
    ]);
  });

  it("writes at the root, numbered past the domain's ADR, with a note saying why when the charter is not on main", async () => {
    const { fs, adrs: decisions } = adrs();
    const report = await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: false } },
      false,
    );
    expect(report.number).toBe("0151");
    expect(report.files[0]?.path).toBe(ROOT_PATH);
    expect(fs.writeFile.mock.calls[0]?.[0]).toBe(`${ROOT}/${ROOT_PATH}`);
    expect(report.note).toBe(CHARTER_MISSING_NOTE);
    expect(fs.writeFile.mock.calls[1]).toEqual([
      `${ROOT}/docs/index.md`,
      INDEX.replace(THIRD, `${THIRD}\n${ROOT_ENTRY}`),
    ]);
  });

  it("writes at the root with no note when no domain is named", async () => {
    const { adrs: decisions } = adrs();
    const report = await decisions.create(NEW_ADR, true);
    expect(report.files[0]?.path).toBe(ROOT_PATH);
    expect(report.note).toBeUndefined();
  });

  it("writes nothing on a dry run into a domain folder", async () => {
    const { fs, adrs: decisions } = adrs();
    const report = await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: true } },
      true,
    );
    expect(report.dryRun).toBe(true);
    expect(report.files[0]?.path).toBe(DOMAIN_PATH);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("Adrs.create scope line", () => {
  it("writes no scope line into a domain ADR, since its folder scopes it", async () => {
    const { fs, adrs: decisions } = adrs();
    await decisions.create(
      { ...NEW_ADR, domain: { slug: "identity", charterOnMain: true } },
      false,
    );
    expect(fs.writeFile.mock.calls[0]?.[1]?.split("\n").slice(0, 6)).toEqual([
      "---",
      "status: proposed",
      "summary: Tools are great.",
      `date: ${DATE}`,
      `last-verified: ${DATE}`,
      "---",
    ]);
  });

  it("keeps scope: platform in a root ADR's frontmatter, since only the root carries it", async () => {
    const { fs, adrs: decisions } = adrs();
    await decisions.create(NEW_ADR, false);
    expect(fs.writeFile.mock.calls[0]?.[1]?.split("\n").slice(0, 7)).toEqual([
      "---",
      "status: proposed",
      "scope: platform",
      "summary: Tools are great.",
      `date: ${DATE}`,
      `last-verified: ${DATE}`,
      "---",
    ]);
  });
});
