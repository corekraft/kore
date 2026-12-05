import { beforeEach, describe, expect, it, vi } from "vitest";
import { sectionIn } from "./section.js";
import { evidenceLinkOf, evidenceStatusOf } from "./digest-link.js";

vi.mock("./section.js");
vi.mock("./status.js");

const REPO = "corekraft/kore";
const NUMBER = 2473;
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const BODY = "Safety pattern: no-behaviour-change\n";
const LINK = "https://github.com/corekraft/kore/pull/2473#evidence";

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

describe("evidenceStatusOf: the kore/evidence status of a commit read through GraphQL", () => {
  it("returns the commit the status is on and the state of its kore/evidence context, in lower case", () => {
    expect(
      evidenceStatusOf({
        oid: HEAD,
        status: {
          contexts: [
            { context: "ci/build", state: "FAILURE" },
            { context: "kore/evidence", state: "SUCCESS" },
          ],
        },
      }),
    ).toEqual({ sha: HEAD, state: "success" });
  });

  it("returns undefined when the commit carries no kore/evidence context", () => {
    expect(
      evidenceStatusOf({
        oid: HEAD,
        status: { contexts: [{ context: "ci/build", state: "SUCCESS" }] },
      }),
    ).toBeUndefined();
  });

  it("returns undefined when the commit carries no statuses at all", () => {
    expect(evidenceStatusOf({ oid: HEAD, status: null })).toBe(undefined);
  });

  it("returns undefined for a value that is not a commit", () => {
    expect(evidenceStatusOf("not a status")).toBeUndefined();
  });
});
