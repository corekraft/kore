import { describe, expect, it } from "vitest";
import type { Run } from "../evidence/index.js";
import { ProofError } from "./error.js";
import {
  buildRehearsalRecord,
  type RehearsalInput,
} from "./rehearsal-record.js";
import type { RenderComparison } from "./render-compare.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const APP = { kind: "ConfigMap", namespace: "kore", name: "app" };
const CHECKSUM = "/spec/template/metadata/annotations/checksum~1secret";

const TESTS: Run[] = [
  { command: "npx vitest run src/proof", code: 0, output: "3 passed\n" },
];

const IDENTICAL: RenderComparison = {
  identical: true,
  mainIdentical: true,
  differences: [],
  mainDifferences: [],
  leftOut: [],
};

function input(overrides: Partial<RehearsalInput> = {}): RehearsalInput {
  return {
    flag: "registry-revert-keep",
    head: HEAD,
    tests: TESTS,
    offRender: IDENTICAL,
    onRenderOk: true,
    at: new Date("2026-11-29T10:00:00.000Z"),
    ...overrides,
  };
}

describe("buildRehearsalRecord", () => {
  it("records the flag, the head SHA, the tests and their results, the render results and the time", () => {
    expect(buildRehearsalRecord(input())).toEqual({
      flag: "registry-revert-keep",
      head: HEAD,
      tests: TESTS,
      offRenderIdentical: true,
      mainRendersIdentical: true,
      offRenderScope: "charts",
      offRenderNote: expect.stringMatching(/charts only/),
      offRenderLeftOut: [],
      offRenderLimit: expect.stringMatching(/not checked/),
      onRenderOk: true,
      recordedAt: "2026-11-29T10:00:00.000Z",
    });
  });

  it("says in the record that the off-render comparison covers charts only, with the reason", () => {
    const record = buildRehearsalRecord(input());

    expect(record.offRenderScope).toBe("charts");
    expect(record.offRenderNote).toMatch(/charts only/);
    expect(record.offRenderNote).toMatch(/skips raw manifest/);
    expect(record.offRenderNote).toMatch(/gated-off components/);
    expect(record.offRenderNote).toMatch(/#2466/);
  });
});

describe("buildRehearsalRecord: what the comparison leaves out", () => {
  it("lists every field left out, by its object and path only, so no value reaches the record", () => {
    const record = buildRehearsalRecord(
      input({
        offRender: {
          ...IDENTICAL,
          leftOut: [{ object: APP, path: CHECKSUM }],
        },
      }),
    );

    expect(record.offRenderLeftOut).toEqual([{ object: APP, path: CHECKSUM }]);
  });

  it("states the limit of the comparison: a field left out is not checked, and Secret data is redacted in the renders", () => {
    const record = buildRehearsalRecord(input());

    expect(record.offRenderLimit).toMatch(/not checked/);
    expect(record.offRenderLimit).toMatch(/Secret/);
  });

  it("records a flag-off render that differs from main as not identical", () => {
    const record = buildRehearsalRecord(
      input({
        offRender: {
          identical: false,
          mainIdentical: true,
          differences: [{ object: APP, path: null, change: "added" }],
          mainDifferences: [],
          leftOut: [],
        },
      }),
    );

    expect(record.offRenderIdentical).toBe(false);
    expect(record.mainRendersIdentical).toBe(true);
  });

  it("records two renders of main that differ as not identical, so the record shows why nothing could be left out", () => {
    const record = buildRehearsalRecord(
      input({
        offRender: {
          ...IDENTICAL,
          mainIdentical: false,
          mainDifferences: [{ object: APP, path: null, change: "text" }],
        },
      }),
    );

    expect(record.mainRendersIdentical).toBe(false);
  });

  it("refuses to build a record with no head SHA, naming what it needs", () => {
    expect(() => buildRehearsalRecord(input({ head: "" }))).toThrow(ProofError);
    expect(() => buildRehearsalRecord(input({ head: "" }))).toThrow(
      /40-character SHA/,
    );
  });

  it("refuses a head that is not a full lowercase 40-character SHA", () => {
    expect(() =>
      buildRehearsalRecord(input({ head: HEAD.slice(0, 12) })),
    ).toThrow(/40-character SHA/);
    expect(() =>
      buildRehearsalRecord(input({ head: HEAD.toUpperCase() })),
    ).toThrow(/40-character SHA/);
  });

  it("refuses to build a record with no flag, naming the flag it needs", () => {
    expect(() => buildRehearsalRecord(input({ flag: " " }))).toThrow(
      /names no flag/,
    );
  });
});
