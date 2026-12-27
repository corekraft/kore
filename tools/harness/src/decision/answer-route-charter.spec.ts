import { describe, expect, it, vi } from "vitest";
import { twoWayOf } from "./answer-route.js";
import { parseBrief } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./reserved.js", () => ({ RESERVED_CATEGORIES: [] }));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

describe("twoWayOf with the charter matcher on", () => {
  it.each([
    ["advisor", true],
    ["one-way", false],
  ] as const)("reads a brief routed %s as two-way: %s", (route, twoWay) => {
    vi.mocked(parseBrief).mockReturnValue({ brief: briefFixture() });
    vi.mocked(decisionRoute).mockReturnValue({
      route,
      audited: route,
      reasons: [],
    });

    expect(
      twoWayOf({ issue: 1, body: "a brief", comments: [] }, true, true),
    ).toBe(twoWay);
  });
});
