import { beforeEach, describe, expect, it, vi } from "vitest";
import { featuresOf } from "./overlay-features.js";
import { baseOverlays, type Api } from "./manifest-source.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn() }));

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

beforeEach(() => {
  vi.mocked(featuresOf).mockImplementation((text) =>
    text === undefined ? null : { read: text },
  );
});

describe("baseOverlays reads each environment overlay at the merge base", () => {
  it("returns the features each overlay declares, read at the merge base and not at the head", async () => {
    const api = fakeApi(
      { [LOCAL]: "local-base-text", [VPS]: "vps-base-text" },
      ["local", "vps"],
    );
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      {
        environment: "local",
        features: { read: "local-base-text" },
        production: false,
      },
      {
        environment: "vps",
        features: { read: "vps-base-text" },
        production: false,
      },
    ]);
    const reads = api.mock.calls.filter(
      ([args]) => !args.some((a) => a.includes("/compare/")),
    );
    for (const [args] of reads) {
      expect(args.join(" ")).not.toContain(HEAD);
    }
  });

  it("hands each overlay's merge-base text to featuresOf and never the head text", async () => {
    const base = fakeApi({ [VPS]: "vps-base-text" }, ["vps"]);
    const api = vi.fn<Api>(async (args: readonly string[]) =>
      args.some((a) => a.endsWith(`?ref=${HEAD}`))
        ? "vps-head-text"
        : base(args),
    );
    await baseOverlays(api, REPO, BASE, HEAD);
    expect(featuresOf).toHaveBeenCalledWith("vps-base-text");
    expect(featuresOf).not.toHaveBeenCalledWith("vps-head-text");
  });

  it("reports an overlay as unreadable when featuresOf cannot read its features", async () => {
    vi.mocked(featuresOf).mockReturnValue(null);
    const api = fakeApi({ [LOCAL]: "not json" }, ["local"]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      { environment: "local", features: null, production: false },
    ]);
  });

  it("marks an overlay production when its base text says production is true", async () => {
    const api = fakeApi({ [VPS]: '"production": true' }, ["vps"]);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([
      expect.objectContaining({ environment: "vps", production: true }),
    ]);
  });

  it("lists the environment directories through the contents API, never the recursive tree", async () => {
    const api = fakeApi({ [VPS]: "vps-base-text" }, ["vps"]);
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

  it("reads no overlay when the base lists no environment", async () => {
    const api = fakeApi({}, []);
    expect(await baseOverlays(api, REPO, BASE, HEAD)).toEqual([]);
  });
});
