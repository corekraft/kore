import { describe, expect, it, vi } from "vitest";
import { baseOverlays, type Api } from "./manifest-source.js";

const REPO = "corekraft/kore";
const BASE = "1111111";
const HEAD = "2222222";
const MERGE_BASE = "3333333";
const VPS = "infra/environments/vps/environment.yaml";
const LOCAL = "infra/environments/local/environment.yaml";

const fakeApi = (texts: Record<string, string>, paths: string[]) =>
  vi.fn<Api>(async (args: readonly string[]) => {
    if (args.some((a) => a.includes("/compare/"))) {
      return `${MERGE_BASE}\n`;
    }
    if (args.some((a) => a.includes("/git/trees/"))) {
      return paths.map((p) => `${p}\n`).join("");
    }
    const path = /contents\/(.+)\?ref=/.exec(args.at(-1) ?? "")?.[1] ?? "";
    return texts[path] ?? "";
  });

describe("baseOverlays reads each environment overlay at the merge base", () => {
  it("returns the features each overlay declares, read at the merge base and not at the head", async () => {
    const api = fakeApi(
      {
        [LOCAL]: '{"features": {"a": true}}',
        [VPS]: '{"features": {"registry-tailnet-forward": false}}',
      },
      [LOCAL, VPS],
    );
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: { a: true } },
      { environment: "vps", features: { "registry-tailnet-forward": false } },
    ]);
    expect(api).toHaveBeenCalledWith(
      expect.arrayContaining([
        `repos/${REPO}/git/trees/${MERGE_BASE}?recursive=1`,
      ]),
    );
    const reads = api.mock.calls.filter(
      ([args]) => !args.some((a) => a.includes("/compare/")),
    );
    for (const [args] of reads) {
      expect(args.join(" ")).not.toContain(HEAD);
    }
  });

  it("reads an overlay with no features object as declaring no flag", async () => {
    const api = fakeApi({ [LOCAL]: '{"name": "local"}' }, [LOCAL]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: {} },
    ]);
  });

  it("reads an overlay that is not JSON as unreadable, so it declares nothing it can be trusted for", async () => {
    const api = fakeApi({ [LOCAL]: "features: { a: true }  # comment" }, [
      LOCAL,
    ]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: null },
    ]);
  });

  it("reads no overlay when the tree lists none", async () => {
    const api = fakeApi({}, []);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([]);
  });
});
