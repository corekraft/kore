import { describe, expect, it, vi } from "vitest";
import {
  headOverlayNames,
  readOverlayPair,
  readRecordsPair,
} from "./activation-read.js";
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

describe("headOverlayNames reads every environment overlay at the head", () => {
  const LOCAL = "infra/environments/local/environment.yaml";
  const LISTING = `repos/${REPO}/contents/infra/environments?ref=${HEAD}`;

  function overlaysAt(files: Record<string, string>): Api {
    return apiAnswering({
      [LISTING]: "local\nvps\n",
      [`repos/${REPO}/contents/infra/environments/local?ref=${HEAD}`]: `${LOCAL}\n`,
      [`repos/${REPO}/contents/infra/environments/vps?ref=${HEAD}`]: `${VPS}\n`,
      ...Object.fromEntries(
        Object.entries(files).map(([path, text]) => [
          `repos/${REPO}/contents/${path}?ref=${HEAD}`,
          text,
        ]),
      ),
    });
  }

  it("names each overlay with the kube context it claims, and none for an overlay that claims none", async () => {
    const api = overlaysAt({
      [LOCAL]: '{"kubeContext":"k3d-kore-local"}',
      [VPS]: '{"features":{"a":true}}',
    });
    expect(await headOverlayNames(api, REPO, HEAD)).toEqual([
      { environment: "local", kubeContext: "k3d-kore-local" },
      { environment: "vps" },
    ]);
  });

  it("names the listing and the repair when the environments folder cannot be listed", async () => {
    const api = apiAnswering({});
    await expect(headOverlayNames(api, REPO, HEAD)).rejects.toThrow(
      "The environment overlays cannot be listed at infra/environments on the head",
    );
  });

  it("names the overlay file and the repair when that file is not a JSON object at the head", async () => {
    const api = overlaysAt({
      [LOCAL]: "kubeContext: [unclosed",
      [VPS]: '{"features":{"a":true}}',
    });
    await expect(headOverlayNames(api, REPO, HEAD)).rejects.toThrow(
      `${LOCAL} is not a readable JSON object on the head, so the kube context it claims cannot be read. Make the file a JSON object, then rerun.`,
    );
  });
});
