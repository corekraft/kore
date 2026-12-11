import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import {
  flagsAdded,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  outcomeSection: vi.fn(),
}));

const REPO = "corekraft/kore";

function outcome(fields: Record<string, string>): string {
  const lines = Object.entries(fields).map(
    ([key, value]) => `- ${key}: ${value}`,
  );
  return ["# Idea", "", "## Outcome", "", ...lines].join("\n");
}

const CONFIRMED_LOCAL = outcome({
  Kind: "verification",
  Result: "confirmed",
  Environment: "local",
  Flag: "new-flag",
});

type Route = [match: string, answer: string | Error];

function apiOf(routes: Route[]) {
  return vi.fn(async (args: readonly string[]) => {
    const key = args.join(" ");
    const hit = routes.find(([match]) => key.includes(match));
    if (hit === undefined) {
      throw new Error(`unexpected gh call: ${key}`);
    }
    if (hit[1] instanceof Error) {
      throw hit[1];
    }
    return hit[1];
  });
}

function ideasOn(record: string): Route[] {
  return [
    ["contents/docs/ideas?ref=main", "docs/ideas/0007-new.md\n"],
    ["contents/docs/ideas/0007-new.md?ref=main", record],
  ];
}

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) => text);
});

describe("flagsAdded reads the flag names a catalog diff adds", () => {
  it("names a flag the patch adds and leaves out one it removes", () => {
    const patch =
      '+      "name": "new-flag",\n-      "name": "old-flag",\n+      "name": "moved",\n-      "name": "moved",\n';
    expect(flagsAdded(patch)).toEqual(["new-flag"]);
  });

  it("returns undefined for an empty patch, so the caller can refuse", () => {
    expect(flagsAdded("")).toBeUndefined();
  });

  it("returns no names for a patch that adds no flag", () => {
    expect(flagsAdded('+      "applies": ["local"],\n')).toEqual([]);
  });
});

describe("verifiedFlagsOnMain counts only a confirmed local verification", () => {
  it("counts a flag whose idea record on main confirms it locally", async () => {
    const api = apiOf(ideasOn(CONFIRMED_LOCAL));
    expect(await verifiedFlagsOnMain(api, REPO)).toEqual(new Set(["new-flag"]));
  });

  it("does not count an outcome recorded for another environment", async () => {
    const api = apiOf(
      ideasOn(
        CONFIRMED_LOCAL.replace(
          "Environment: local",
          "Environment: production",
        ),
      ),
    );
    expect((await verifiedFlagsOnMain(api, REPO)).has("new-flag")).toBe(false);
  });

  it("does not count an inconclusive result", async () => {
    const api = apiOf(
      ideasOn(
        CONFIRMED_LOCAL.replace("Result: confirmed", "Result: inconclusive"),
      ),
    );
    expect((await verifiedFlagsOnMain(api, REPO)).has("new-flag")).toBe(false);
  });

  it("does not count an experiment, only a verification", async () => {
    const api = apiOf(
      ideasOn(
        CONFIRMED_LOCAL.replace("Kind: verification", "Kind: experiment"),
      ),
    );
    expect((await verifiedFlagsOnMain(api, REPO)).has("new-flag")).toBe(false);
  });

  it("skips an idea record with no outcome section", async () => {
    vi.mocked(outcomeSection).mockReturnValueOnce(undefined);
    const api = apiOf(ideasOn(CONFIRMED_LOCAL));
    expect((await verifiedFlagsOnMain(api, REPO)).size).toBe(0);
  });

  it("looks up an idea record whose name has a space with the space encoded", async () => {
    const api = apiOf([
      ["contents/docs/ideas?ref=main", "docs/ideas/my idea.md\n"],
      ["contents/docs/ideas/my%20idea.md?ref=main", CONFIRMED_LOCAL],
    ]);
    expect(await verifiedFlagsOnMain(api, REPO)).toEqual(new Set(["new-flag"]));
  });

  it("reads the idea records at ref main", async () => {
    const api = apiOf(ideasOn(CONFIRMED_LOCAL));
    await verifiedFlagsOnMain(api, REPO);
    const calls = api.mock.calls.map(([args]) => args.join(" "));
    expect(
      calls.some((call) => call.includes("contents/docs/ideas?ref=main")),
    ).toBe(true);
    expect(
      calls.some((call) =>
        call.includes("contents/docs/ideas/0007-new.md?ref=main"),
      ),
    ).toBe(true);
  });
});
