import { describe, expect, it } from "vitest";
import type { Run } from "../evidence/index.js";
import { ProofError } from "./error.js";
import {
  buildRehearsalRecord,
  type RehearsalInput,
} from "./rehearsal-record.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";

const TESTS: Run[] = [
  { command: "npx vitest run src/proof", code: 0, output: "3 passed\n" },
];

function input(overrides: Partial<RehearsalInput> = {}): RehearsalInput {
  return {
    flag: "registry-revert-keep",
    head: HEAD,
    tests: TESTS,
    offRender: { identical: true },
    onRenderOk: true,
    at: new Date("2026-11-29T10:00:00.000Z"),
    ...overrides,
  };
}

describe("buildRehearsalRecord", () => {
  it("records the flag, the head SHA, the tests and their results, the two render results and the time", () => {
    expect(buildRehearsalRecord(input())).toEqual({
      flag: "registry-revert-keep",
      head: HEAD,
      tests: TESTS,
      offRenderIdentical: true,
      offRenderScope: "charts",
      offRenderNote: expect.stringMatching(/charts only/),
      onRenderOk: true,
      recordedAt: "2026-11-29T10:00:00.000Z",
    });
  });

  it("says in the record that the off-render comparison covers charts only, with the reason", () => {
    const record = buildRehearsalRecord(input());

    expect(record.offRenderScope).toBe("charts");
    expect(record.offRenderNote).toMatch(/charts only/);
    expect(record.offRenderNote).toMatch(/skips raw manifest/);
    expect(record.offRenderNote).toMatch(/#2466/);
  });

  it("records a flag-off render that differs from main as not identical", () => {
    const record = buildRehearsalRecord(
      input({
        offRender: {
          identical: false,
          change: "changed",
          object: { kind: "ConfigMap", namespace: "kore", name: "app" },
        },
      }),
    );

    expect(record.offRenderIdentical).toBe(false);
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
