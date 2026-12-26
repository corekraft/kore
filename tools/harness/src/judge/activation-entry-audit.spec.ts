import { describe, expect, it } from "vitest";
import { activationCheck } from "./activation.js";
import {
  entryPair,
  file,
  ideaText,
  input,
  outcomesWith,
  RECORDS,
  VPS,
} from "./activation.fixtures.js";

const NO_ENTRY = { files: [file(VPS)], records: undefined };

describe("activation check reports a production turn-on with no entry under the activation-entry item", () => {
  it("accepts the flip and names the missing entry as an audit", async () => {
    const result = await activationCheck(input(NO_ENTRY));
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
    expect(result.entryAudits).toEqual([
      expect.stringContaining(`needs an entry in ${RECORDS}`),
    ]);
  });
});

describe("activation check keeps refusing a production turn-on whose entry names another proof", () => {
  it("refuses the flip, with no entry audit", async () => {
    const result = await activationCheck(input({ records: entryPair("0999") }));
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("names proof 0999");
    expect(result.entryAudits).toBeUndefined();
  });
});

describe("activation check keeps refusing a production turn-on with no confirmed outcome", () => {
  it("refuses the flip even with no entry", async () => {
    const result = await activationCheck(
      input({
        ...NO_ENTRY,
        outcomes: outcomesWith(
          ideaText("in-cluster-ca", "vps", "refuted", "live-run"),
        ),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "No confirmed verification outcome",
    );
  });
});

describe("activation check keeps refusing a production turn-on with a malformed entry", () => {
  it("refuses the flip when the entry has no activation time", async () => {
    const result = await activationCheck(
      input({
        records: {
          path: RECORDS,
          before: { activations: [] },
          after: {
            activations: [
              { flag: "in-cluster-ca", environment: "vps", proof: "0100" },
            ],
          },
        },
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.length).toBeGreaterThan(0);
  });
});

describe("activation check keeps refusing a production turn-on beside an entry for another flag", () => {
  it("refuses the flip when the only entry names a flag that does not flip", async () => {
    const result = await activationCheck(
      input({
        records: {
          path: RECORDS,
          before: { activations: [] },
          after: {
            activations: [
              {
                flag: "gateway",
                environment: "vps",
                activatedAt: "2026-12-23T10:00:00.000Z",
                proof: "0100",
              },
            ],
          },
        },
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.length).toBeGreaterThan(0);
  });
});

describe("activation check keeps refusing a production turn-on when the records file cannot be read", () => {
  it("refuses the flip when the records pair has no readable text", async () => {
    const result = await activationCheck(
      input({
        records: { path: RECORDS, before: undefined, after: undefined },
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.length).toBeGreaterThan(0);
  });
});
