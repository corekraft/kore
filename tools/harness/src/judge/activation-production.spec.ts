import { describe, expect, it } from "vitest";
import { activationCheck } from "./activation.js";
import {
  VPS,
  file,
  vpsPair,
  ideaText,
  outcomesWith,
  RECORDS,
  NONPROD,
  entryPair,
  nonprodPair,
  input,
} from "./activation.fixtures.js";

describe("activationCheck passes or refuses a production turn-on by its entry and its confirmed outcome", () => {
  it("passes an honest production activation whose entry names the confirmed outcome", async () => {
    const result = await activationCheck(input());
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });

  it("reports a production turn-on with no entry in the activations file, and does not refuse it", async () => {
    const result = await activationCheck(
      input({ files: [file(VPS)], records: undefined }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.entryAudits?.join(" ")).toContain(
      `needs an entry in ${RECORDS}`,
    );
  });

  it("refuses a hand-written entry whose proof is not the confirmed outcome the check reads", async () => {
    const result = await activationCheck(input({ records: entryPair("0999") }));
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      `names proof 0999, but the confirmed outcome on the head is 0100`,
    );
  });
});

describe("activationCheck refuses a production activation with a second entry or turn-on", () => {
  it("refuses a production turn-on whose outcome is refuted, even with a matching entry", async () => {
    const result = await activationCheck(
      input({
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

  it("passes a nonproduction turn-on with no entry, as before", async () => {
    const result = await activationCheck(
      input({
        files: [file(NONPROD)],
        overlays: [nonprodPair(true)],
        records: undefined,
        outcomes: outcomesWith(
          ideaText("in-cluster-ca", "nonprod", "confirmed", "live-run"),
        ),
      }),
    );
    expect(result.refusals).toEqual([]);
    expect(result.flips).toHaveLength(1);
  });

  it("refuses a turn-on in local, as before", async () => {
    const result = await activationCheck(
      input({
        files: [file("infra/environments/local/environment.yaml")],
        overlays: [
          {
            ...vpsPair(true),
            environment: "local",
            path: "infra/environments/local/environment.yaml",
          },
        ],
        records: undefined,
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("in local");
  });
  it("refuses a second entry beside the one entry of a production turn-on", async () => {
    const first = {
      flag: "in-cluster-ca",
      environment: "vps",
      activatedAt: "2026-12-23T10:00:00.000Z",
      proof: "0100",
    };
    const second = { ...first, flag: "gateway", proof: "0101" };
    const result = await activationCheck(
      input({
        records: {
          path: RECORDS,
          before: { activations: [] },
          after: { activations: [first, second] },
        },
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "adds an entry for gateway in vps",
    );
  });
});
