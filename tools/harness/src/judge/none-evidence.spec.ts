import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "./errors.js";
import {
  closedIssues,
  closingOf,
  isFixTitle,
  parseClosingRefs,
} from "./none-evidence.js";
import type { Api } from "./manifest-source.js";

const answering = (stdout: string) => vi.fn<Api>().mockResolvedValue(stdout);

const REF = {
  id: "I_kwDOUYei2s8AAAABlo0lpQ",
  number: 3431,
  repository: {
    id: "R_kgDOUYei2g",
    name: "kore",
    owner: { id: "O_kgDODZWQqg", login: "corekraft" },
  },
  url: "https://github.com/corekraft/kore/issues/3431",
};

describe("isFixTitle accepts a fix title that has no breaking-change marker", () => {
  it("accepts a fix with or without a scope", () => {
    expect(isFixTitle("fix: stop the gate")).toBe(true);
    expect(isFixTitle("fix(harness): stop the gate")).toBe(true);
  });

  it("refuses a feat title, a title that is not the fix type, and a title with no colon", () => {
    expect(isFixTitle("feat: add a flag")).toBe(false);
    expect(isFixTitle("fixed: stop the gate")).toBe(false);
    expect(isFixTitle("Fix: stop the gate")).toBe(false);
    expect(isFixTitle("fix stop the gate")).toBe(false);
  });

  it("refuses a breaking-change marker, with or without a scope", () => {
    expect(isFixTitle("fix!: stop the gate")).toBe(false);
    expect(isFixTitle("fix(harness)!: stop the gate")).toBe(false);
    expect(isFixTitle("fix(har!ness): stop the gate")).toBe(false);
  });
});

describe("closingOf reads the PR's title and the issues it closes from gh's output", () => {
  it("reads the title, and each closing reference's number, owner and name", () => {
    expect(
      closingOf(
        JSON.stringify({
          title: "fix: stop the gate",
          closingIssuesReferences: [REF],
        }),
      ),
    ).toEqual({
      title: "fix: stop the gate",
      closes: [{ number: 3431, owner: "corekraft", name: "kore" }],
    });
  });

  it("leaves the title and the closes undefined when gh gives neither, so the none rule refuses", () => {
    expect(closingOf("{}")).toEqual({ title: undefined, closes: undefined });
  });

  it("leaves both undefined for output that is not JSON", () => {
    expect(closingOf("not json")).toEqual({});
  });
});

describe("parseClosingRefs reads the number, owner and name of each issue a PR closes", () => {
  it("reads each reference's number and repository, and ignores the rest", () => {
    expect(parseClosingRefs([REF])).toEqual([
      { number: 3431, owner: "corekraft", name: "kore" },
    ]);
  });

  it("reads an empty list as no closing issue", () => {
    expect(parseClosingRefs([])).toEqual([]);
  });

  it("refuses output that is not a list, or a reference with no repository", () => {
    expect(parseClosingRefs(undefined)).toBeUndefined();
    expect(parseClosingRefs("3431")).toBeUndefined();
    expect(parseClosingRefs([{ number: 3431 }])).toBeUndefined();
    expect(parseClosingRefs([REF, { number: 2 }])).toBeUndefined();
  });
});

describe("closedIssues reads each closed issue's labels through gh, and whether it is in the repository", () => {
  it("names a same-repository issue, reads its labels, and asks gh for it in that repository", async () => {
    const api = answering('{"labels":[{"name":"bug"}]}');
    expect(
      await closedIssues(api, "corekraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).toEqual([{ ref: "corekraft/kore#3431", own: true, labels: ["bug"] }]);
    expect(api).toHaveBeenCalledExactlyOnceWith([
      "issue",
      "view",
      "3431",
      "--repo",
      "corekraft/kore",
      "--json",
      "labels",
    ]);
  });

  it("matches the repository name without regard to case", async () => {
    expect(
      await closedIssues(answering('{"labels":[]}'), "CoreKraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).toEqual([{ ref: "corekraft/kore#3431", own: true, labels: [] }]);
  });

  it("marks an issue in another repository as not its own", async () => {
    expect(
      await closedIssues(
        answering('{"labels":[{"name":"bug"}]}'),
        "corekraft/kore",
        [{ number: 7, owner: "other", name: "lib" }],
      ),
    ).toEqual([{ ref: "other/lib#7", own: false, labels: ["bug"] }]);
  });
});

describe("closedIssues refuses the labels it cannot read", () => {
  it("reads an issue whose labels cannot be read as unreadable, not as bug-free", async () => {
    const gone = vi
      .fn<Api>()
      .mockRejectedValue(new JudgeError("gh issue view failed"));
    expect(
      await closedIssues(gone, "corekraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).toEqual([
      {
        ref: "corekraft/kore#3431",
        own: true,
        labels: undefined,
        cause: "gh issue view failed",
      },
    ]);
  });

  it("reads output that is not a label list as unreadable", async () => {
    expect(
      await closedIssues(answering("not json"), "corekraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).toEqual([
      {
        ref: "corekraft/kore#3431",
        own: true,
        labels: undefined,
        cause:
          "gh printed no label list for corekraft/kore#3431. Check gh auth status, then rerun the precheck.",
      },
    ]);
    expect(
      await closedIssues(answering('{"labels":"bug"}'), "corekraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).toEqual([
      {
        ref: "corekraft/kore#3431",
        own: true,
        labels: undefined,
        cause:
          "gh printed no label list for corekraft/kore#3431. Check gh auth status, then rerun the precheck.",
      },
    ]);
  });

  it("rethrows an error that is not a failed gh call", async () => {
    const broken = vi.fn<Api>().mockRejectedValue(new Error("boom"));
    await expect(
      closedIssues(broken, "corekraft/kore", [
        { number: 3431, owner: "corekraft", name: "kore" },
      ]),
    ).rejects.toThrow("boom");
  });

  it("reads no issue and asks gh for nothing when the PR closes none", async () => {
    const api = answering("unused");
    expect(await closedIssues(api, "corekraft/kore", [])).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });
});
