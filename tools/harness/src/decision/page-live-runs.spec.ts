import { describe, expect, it, vi } from "vitest";
import { PageError } from "./page-error.js";
import { refuseUnscheduledRuns, type IssueRead } from "./page-live-runs.js";
import type { Finding } from "./page-shape.js";

const url = (n: string) => `https://github.com/corekraft/kore/issues/${n}`;

const finding = (settledBy?: string): Finding => ({
  check: "c",
  result: settledBy === undefined ? "pass" : "unproven",
  finding: "f",
  source: { label: "s", url: "https://example.com/s" },
  date: "2026-12-06",
  ...(settledBy === undefined
    ? {}
    : { settledBy: { label: "run", url: url(settledBy) } }),
});

const open = async (n: string): Promise<IssueRead> => ({
  state: "OPEN",
  url: url(n),
});

const refusal = (read: (n: string) => Promise<IssueRead>, linked = "7") =>
  refuseUnscheduledRuns([finding(), finding(linked)], "3459", read);

describe("an unproven finding must link an open issue that is not the page's own", () => {
  it("passes an open issue, and reads only the findings that link one", async () => {
    const read = vi.fn(open);
    await expect(refusal(read)).resolves.toBeUndefined();
    expect(read.mock.calls).toEqual([["7"]]);
  });

  it("refuses the issue of the page without reading it", async () => {
    const read = vi.fn(open);
    await expect(refusal(read, "3459")).rejects.toThrow(
      "research[1].settledBy.url: #3459 is the issue of this page. Link the open issue that schedules the live run. Nothing was written.",
    );
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses an issue that is closed", async () => {
    await expect(
      refusal(async (n) => ({ state: "CLOSED", url: url(n) })),
    ).rejects.toThrow(
      "research[1].settledBy.url: #7 is closed, not open. Link the open issue that schedules the live run. Nothing was written.",
    );
  });

  it("refuses a pull request number, open or not", async () => {
    await expect(
      refusal(async (n) => ({
        state: "OPEN",
        url: `https://github.com/corekraft/kore/pull/${n}`,
      })),
    ).rejects.toThrow(
      "research[1].settledBy.url: #7 is a pull request, not an issue. Link the open issue that schedules the live run. Nothing was written.",
    );
  });

  it("refuses an issue it cannot read, which is how a missing one shows", async () => {
    const refused = refusal(async () => ({ error: "Could not resolve" }));
    await expect(refused).rejects.toThrow(PageError);
    await expect(refused).rejects.toThrow(
      "research[1].settledBy.url: cannot read issue #7: Could not resolve. Link an open issue that exists, and check `gh auth status`. Nothing was written.",
    );
  });
});
