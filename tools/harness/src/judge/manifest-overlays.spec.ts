import { describe, expect, it, vi } from "vitest";
import { baseOverlays, type Api } from "./manifest-source.js";

const REPO = "corekraft/kore";
const BASE = "1111111";
const HEAD = "2222222";
const MERGE_BASE = "3333333";
const VPS = "infra/environments/vps/environment.yaml";
const LOCAL = "infra/environments/local/environment.yaml";

const fakeApi = (texts: Record<string, string>, environments: string[]) =>
  vi.fn<Api>(async (args: readonly string[]) => {
    if (args.some((a) => a.includes("/compare/"))) {
      return `${MERGE_BASE}\n`;
    }
    const endpoint = args.find((a) => a.startsWith("repos/")) ?? "";
    if (
      endpoint === `repos/${REPO}/contents/infra/environments?ref=${MERGE_BASE}`
    ) {
      return environments.map((e) => `${e}\n`).join("");
    }
    const directory = /contents\/infra\/environments\/([^/?]+)\?ref=/.exec(
      endpoint,
    )?.[1];
    if (directory !== undefined) {
      const path = `infra/environments/${directory}/environment.yaml`;
      return path in texts ? `${path}\n` : "";
    }
    const path = /contents\/(.+)\?ref=/.exec(endpoint)?.[1] ?? "";
    return texts[path] ?? "";
  });

describe("baseOverlays reads each environment overlay at the merge base", () => {
  it("returns the features each overlay declares, read at the merge base and not at the head", async () => {
    const api = fakeApi(
      {
        [LOCAL]: '{"features": {"a": true}}',
        [VPS]: '{"features": {"registry-tailnet-forward": false}}',
      },
      ["local", "vps"],
    );
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: { a: true } },
      { environment: "vps", features: { "registry-tailnet-forward": false } },
    ]);
    const reads = api.mock.calls.filter(
      ([args]) => !args.some((a) => a.includes("/compare/")),
    );
    for (const [args] of reads) {
      expect(args.join(" ")).not.toContain(HEAD);
    }
  });

  it("lists the environment directories through the contents API, never the recursive tree", async () => {
    const api = fakeApi({ [VPS]: '{"features": {}}' }, ["vps"]);
    await baseOverlays(api, REPO, BASE, HEAD);
    const endpoints = api.mock.calls.flatMap(([args]) => args.join(" "));
    expect(endpoints.join("\n")).not.toContain("git/trees");
    expect(endpoints.join("\n")).not.toContain("recursive");
    expect(api).toHaveBeenCalledWith(
      expect.arrayContaining([
        `repos/${REPO}/contents/infra/environments?ref=${MERGE_BASE}`,
      ]),
    );
  });

  it("reads no overlay for an environment directory that has no environment.yaml", async () => {
    const api = fakeApi({}, ["vps"]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([]);
  });

  it("reads an overlay with no features object as declaring no flag", async () => {
    const api = fakeApi({ [LOCAL]: '{"name": "local"}' }, ["local"]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: {} },
    ]);
  });

  it("reads an overlay that is not JSON as unreadable, so it declares nothing it can be trusted for", async () => {
    const api = fakeApi({ [LOCAL]: "features: { a: true }  # comment" }, [
      "local",
    ]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: null },
    ]);
  });

  it("reads no overlay when the base lists no environment", async () => {
    const api = fakeApi({}, []);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([]);
  });
});
