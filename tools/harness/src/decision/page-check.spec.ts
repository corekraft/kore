import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkPage } from "./page-check.js";
import { networkLoads, policyProblems } from "./page-network.js";
import { missingSections } from "./page-sections.js";

vi.mock("./page-network.js", () => ({
  networkLoads: vi.fn(),
  policyProblems: vi.fn(),
}));
vi.mock("./page-sections.js", () => ({ missingSections: vi.fn() }));

const LINKED = `<main><a href="https://github.com/corekraft/kore/issues/3459">corekraft/kore#3459</a></main>`;

beforeEach(() => {
  vi.mocked(networkLoads).mockReturnValue([]);
  vi.mocked(policyProblems).mockReturnValue([]);
  vi.mocked(missingSections).mockReturnValue([]);
});

describe("checkPage refuses a page that lacks the exact Content-Security-Policy meta", () => {
  it("returns the policy problem after the network loads and before the sections", () => {
    vi.mocked(networkLoads).mockReturnValue(["a network load"]);
    vi.mocked(policyProblems).mockReturnValue(["add this exact tag"]);
    vi.mocked(missingSections).mockReturnValue(["Evidence"]);
    expect(checkPage(LINKED, "3459")).toEqual([
      "a network load",
      "add this exact tag",
      "Evidence",
    ]);
  });

  it("passes the same page to the policy check", () => {
    checkPage(LINKED, "3459");
    expect(policyProblems).toHaveBeenCalledWith(LINKED);
  });
});

describe("checkPage reports the network loads, then the missing sections", () => {
  it("returns no problems when both checks are clean and the page links its issue", () => {
    expect(checkPage(LINKED, "3459")).toEqual([]);
  });

  it("returns the network problems first, then the missing sections", () => {
    vi.mocked(networkLoads).mockReturnValue(["a network load"]);
    vi.mocked(missingSections).mockReturnValue(["Evidence"]);
    expect(checkPage(LINKED, "3459")).toEqual(["a network load", "Evidence"]);
  });

  it("passes the same page to both checks", () => {
    checkPage(LINKED, "3459");
    expect(networkLoads).toHaveBeenCalledWith(LINKED);
    expect(missingSections).toHaveBeenCalledWith(LINKED);
  });
});

describe("checkPage refuses a page that does not link its own issue", () => {
  it("names the issue it does not link, since ADR 0223 rule 4 says the page links its issue", () => {
    expect(checkPage(LINKED, "3280")).toEqual([
      "the page does not link its issue #3280 (no link to .../issues/3280)",
    ]);
  });

  it("does not take issue 3459 as a link to issue 34590", () => {
    expect(checkPage("<main>.../issues/34590</main>", "3459")).toEqual([
      "the page does not link its issue #3459 (no link to .../issues/3459)",
    ]);
  });
});
