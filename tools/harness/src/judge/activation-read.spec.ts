import { describe, expect, it, vi } from "vitest";
import { readOverlayPair, readRecordsPair } from "./activation-read.js";
import type { Api } from "./manifest-source.js";

const BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const VPS = "infra/environments/vps/environment.yaml";

function apiAnswering(answers: Record<string, string>): Api {
  return vi.fn(async (args: readonly string[]) => {
    const endpoint = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const answer = answers[endpoint];
    if (answer === undefined) {
      throw new Error("gh api failed: gh: Not Found (HTTP 404)");
    }
    return answer;
  });
}

const REPO = "corekraft/kore";

describe("readOverlayPair reads an overlay at the base and at the head", () => {
  it("reads both sides as parsed JSON objects", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${VPS}?ref=${BASE}`]: '{"features":{"a":false}}',
      [`repos/${REPO}/contents/${VPS}?ref=${HEAD}`]: '{"features":{"a":true}}',
    });
    expect(await readOverlayPair(api, REPO, BASE, HEAD, VPS)).toEqual({
      environment: "vps",
      path: VPS,
      before: { features: { a: false } },
      after: { features: { a: true } },
    });
  });

  it("reports an overlay that is not JSON as unreadable, on the side that is broken", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${VPS}?ref=${BASE}`]: '{"features":{"a":false}}',
      [`repos/${REPO}/contents/${VPS}?ref=${HEAD}`]: "features: [unclosed",
    });
    const pair = await readOverlayPair(api, REPO, BASE, HEAD, VPS);
    expect(pair.before).toEqual({ features: { a: false } });
    expect(pair.after).toBeUndefined();
  });

  it("reports an overlay with no base file as unreadable at the base", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${VPS}?ref=${HEAD}`]: '{"features":{"a":true}}',
    });
    const pair = await readOverlayPair(api, REPO, BASE, HEAD, VPS);
    expect(pair.before).toBeUndefined();
    expect(pair.after).toEqual({ features: { a: true } });
  });

  it("reports a JSON value that is not an object as unreadable", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${VPS}?ref=${BASE}`]: "[1, 2]",
      [`repos/${REPO}/contents/${VPS}?ref=${HEAD}`]: "null",
    });
    const pair = await readOverlayPair(api, REPO, BASE, HEAD, VPS);
    expect(pair.before).toBeUndefined();
    expect(pair.after).toBeUndefined();
  });
});

describe("readRecordsPair reads the activations file at the base and at the head", () => {
  const RECORDS = "infra/activations.yaml";

  it("reads both sides as parsed JSON objects, under the path of the file", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${RECORDS}?ref=${BASE}`]: '{"activations":[]}',
      [`repos/${REPO}/contents/${RECORDS}?ref=${HEAD}`]:
        '{"activations":[{"flag":"a"}]}',
    });
    expect(await readRecordsPair(api, REPO, BASE, HEAD)).toEqual({
      path: RECORDS,
      before: { activations: [] },
      after: { activations: [{ flag: "a" }] },
    });
  });

  it("reports a file that is not JSON as unreadable at the head", async () => {
    const api = apiAnswering({
      [`repos/${REPO}/contents/${RECORDS}?ref=${BASE}`]: '{"activations":[]}',
      [`repos/${REPO}/contents/${RECORDS}?ref=${HEAD}`]:
        "activations: [unclosed",
    });
    const pair = await readRecordsPair(api, REPO, BASE, HEAD);
    expect(pair.before).toEqual({ activations: [] });
    expect(pair.after).toBeUndefined();
  });
});
