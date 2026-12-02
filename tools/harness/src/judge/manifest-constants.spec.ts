import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "./errors.js";
import { baseFlagConstants, type Api } from "./manifest-source.js";

const REPO = "corekraft/kore";
const BASE = "1111111";
const HEAD = "2222222";
const MERGE_BASE = "3333333";
const FEATURES = "tools/kore/src/config/features.ts";

const FEATURES_TEXT = `export const ingressFlag = "ingress-agentgateway";
const privateFlag = "private-flag";
export const registryPruneFlag = 'registry-tag-pruning';
export const typedFlag: string = "typed-flag";
export const deploymentLimit = 5;
export const suborgTenancyFlag = \`suborg-tenancy\`;
export function flagOf(): string {
  return "not-a-constant";
}
`;

const FEATURE_CONSTANTS = [
  { name: "ingressFlag", flag: "ingress-agentgateway" },
  { name: "registryPruneFlag", flag: "registry-tag-pruning" },
  { name: "typedFlag", flag: "typed-flag" },
  { name: "suborgTenancyFlag", flag: "suborg-tenancy" },
];

const fakeApi = (reply: string | Error) =>
  vi.fn<Api>(async (args: readonly string[]) => {
    if (args.some((a) => a.includes("/compare/"))) {
      return `${MERGE_BASE}\n`;
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return reply;
  });

describe("baseFlagConstants reads features.ts at the merge base", () => {
  it("returns each exported string constant with the flag name it holds, read at the merge base and not at the head", async () => {
    const api = fakeApi(FEATURES_TEXT);
    expect(await baseFlagConstants(api, REPO, BASE, HEAD)).toEqual(
      FEATURE_CONSTANTS,
    );
    expect(api).toHaveBeenLastCalledWith([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${REPO}/contents/${FEATURES}?ref=${MERGE_BASE}`,
    ]);
    const reads = api.mock.calls.filter(
      ([args]) => !args.some((a) => a.includes("/compare/")),
    );
    for (const [args] of reads) {
      expect(args.join(" ")).not.toContain(HEAD);
    }
  });

  it("returns no constant for a file that declares none, so nothing matches", async () => {
    const api = fakeApi("export const deploymentLimit = 5;\n");
    expect(await baseFlagConstants(api, REPO, BASE, HEAD)).toEqual([]);
  });
});

describe("baseFlagConstants fails closed when features.ts cannot be read", () => {
  it("returns no constant when the read fails as a judge error, so no flag is read through a constant", async () => {
    const api = fakeApi(new JudgeError("gh api failed: Not Found"));
    expect(await baseFlagConstants(api, REPO, BASE, HEAD)).toEqual([]);
  });

  it("rethrows a judge error that is not a 404, so an auth, rate-limit or network failure is not reported as a mismatch", async () => {
    const api = fakeApi(
      new JudgeError("gh api failed: HTTP 403: API rate limit exceeded"),
    );
    await expect(baseFlagConstants(api, REPO, BASE, HEAD)).rejects.toThrow(
      "API rate limit exceeded",
    );
  });

  it("rethrows a failure that is not a judge error, rather than hiding it", async () => {
    const api = fakeApi(new Error("socket hang up"));
    await expect(baseFlagConstants(api, REPO, BASE, HEAD)).rejects.toThrow(
      "socket hang up",
    );
  });
});
