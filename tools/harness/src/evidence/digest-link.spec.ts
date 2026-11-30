import { beforeEach, describe, expect, it, vi } from "vitest";
import { sectionIn } from "./section.js";
import { evidenceLinkOf, evidenceStatusOf } from "./digest-link.js";

// The resolver reads a body's Evidence section through sectionIn, a sibling in this domain, and the
// kore/evidence context name is a constant the status module owns. The section reader is mocked, so
// each test says whether the body has a section and asserts only the resolver's own rules.

vi.mock("./section.js");
vi.mock("./status.js");

const REPO = "corekraft/kore";
const NUMBER = 2473;
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const BODY = "Safety pattern: no-behaviour-change\n";
const LINK = "https://github.com/corekraft/kore/pull/2473#evidence";

/** The input of a merged pull request whose body has a section and whose head holds a success status. */
function merged(overrides: Partial<Parameters<typeof evidenceLinkOf>[0]> = {}) {
  return {
    repo: REPO,
    number: NUMBER,
    head: HEAD,
    body: BODY,
    status: { sha: HEAD, state: "success" },
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(sectionIn).mockReturnValue("## Evidence\nHead: `a`\n");
});

describe("evidenceLinkOf: the link to a merged change's evidence", () => {
  it("gives the link to the Evidence section when the body has one and the merged head's status succeeded", () => {
    expect(evidenceLinkOf(merged())).toEqual({
      link: LINK,
      reason: undefined,
    });
  });

  it("gives no link, and says the body has no Evidence section, when the body has none", () => {
    vi.mocked(sectionIn).mockReturnValue(undefined);
    expect(evidenceLinkOf(merged())).toEqual({
      link: undefined,
      reason: "the body has no Evidence section",
    });
  });

  it("gives no link, and says the merged head has no kore/evidence status, when the head has none", () => {
    expect(evidenceLinkOf(merged({ status: undefined }))).toEqual({
      link: undefined,
      reason: `no kore/evidence status on the merged head ${"a".repeat(12)}`,
    });
  });

  it("gives no link, and names the commit the status is on, when that is not the merged head", () => {
    expect(
      evidenceLinkOf(merged({ status: { sha: OTHER, state: "success" } })),
    ).toEqual({
      link: undefined,
      reason: `the kore/evidence status is on ${"b".repeat(12)}, not the merged head ${"a".repeat(12)}`,
    });
  });

  it("gives no link, and names the state, when the merged head's status is not success", () => {
    expect(
      evidenceLinkOf(merged({ status: { sha: HEAD, state: "failure" } })),
    ).toEqual({
      link: undefined,
      reason:
        "the kore/evidence status on the merged head is failure, not success",
    });
  });

  it("reads the body's section and never a link for a body with no section, even when the status succeeded", () => {
    vi.mocked(sectionIn).mockReturnValue(undefined);
    expect(evidenceLinkOf(merged()).link).toBeUndefined();
    expect(sectionIn).toHaveBeenCalledWith(BODY);
  });
});

describe("evidenceStatusOf: the kore/evidence status of a commit's combined status", () => {
  it("returns the commit the status is on and the state of its kore/evidence entry", () => {
    expect(
      evidenceStatusOf({
        sha: HEAD,
        state: "failure",
        statuses: [
          { context: "ci/build", state: "failure" },
          { context: "kore/evidence", state: "success" },
        ],
      }),
    ).toEqual({ sha: HEAD, state: "success" });
  });

  it("returns undefined when the commit carries no kore/evidence entry", () => {
    expect(
      evidenceStatusOf({
        sha: HEAD,
        state: "success",
        statuses: [{ context: "ci/build", state: "success" }],
      }),
    ).toBeUndefined();
  });

  it("returns undefined when the response holds no statuses at all", () => {
    expect(
      evidenceStatusOf({ sha: HEAD, state: "pending", statuses: [] }),
    ).toBe(undefined);
  });

  it("returns undefined for a response that is not an object", () => {
    expect(evidenceStatusOf("not a status")).toBeUndefined();
  });
});
