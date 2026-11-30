import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { ProductsError } from "./error.js";
import { applyLabelPlan, readOpenIssues, readProductState } from "./labels.js";
import type { LabelPlan } from "./plan.js";

const REPO = "corekraft/kore";
const ROOT = "/repo";
const LABEL_LIST = [
  "label",
  "list",
  "--repo",
  REPO,
  "--limit",
  "1000",
  "--json",
  "name",
];
const ISSUE_LIST = [
  "issue",
  "list",
  "--repo",
  REPO,
  "--state",
  "open",
  "--limit",
  "1000",
  "--json",
  "number,labels",
];

const OK = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

/** A runner that answers each gh call by its arguments; any call it has no answer for fails the spec. */
function runnerAnswering(
  answer: (args: readonly string[]) => RunResult | undefined,
) {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    const found = answer(args);
    if (found === undefined) {
      throw new Error(`unexpected gh call: ${args.join(" ")}`);
    }
    return Promise.resolve(found);
  });
  return { runner: { run } as Runner, run };
}

const PLAN: LabelPlan = {
  creates: [
    {
      name: "product-images",
      color: "c5def5",
      description: "Product: Images: supply and trust",
    },
  ],
  writes: [
    {
      number: 1565,
      slug: "images",
      add: ["product-images"],
      remove: ["product-factory"],
    },
  ],
  skipped: [],
};

describe("readProductState", () => {
  it("reads the repository's labels and its open issues, and makes no other call", async () => {
    const { runner, run } = runnerAnswering((args) => {
      if (args.join(" ") === LABEL_LIST.join(" ")) {
        return OK(JSON.stringify([{ name: "product-images" }]));
      }
      if (args.join(" ") === ISSUE_LIST.join(" ")) {
        return OK(
          JSON.stringify([
            {
              number: 1565,
              labels: [{ name: "product-images" }, { name: "ready-for-agent" }],
            },
          ]),
        );
      }
      return undefined;
    });

    const state = await readProductState(runner, ROOT, REPO);

    expect(run.mock.calls).toEqual([
      ["gh", LABEL_LIST, { cwd: ROOT }],
      ["gh", ISSUE_LIST, { cwd: ROOT }],
    ]);
    expect(state).toEqual({
      labels: ["product-images"],
      issues: [{ number: 1565, labels: ["product-images", "ready-for-agent"] }],
    });
  });

  it("refuses to label from a list that gh cut at 1000 issues, so no label is changed from a partial read", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({
      number: i + 1,
      labels: [],
    }));
    const { runner } = runnerAnswering((args) => {
      if (args.join(" ") === LABEL_LIST.join(" ")) {
        return OK("[]");
      }
      return OK(JSON.stringify(full));
    });

    await expect(readProductState(runner, ROOT, REPO)).rejects.toThrow(
      new ProductsError(
        "gh listed 1000 open issues, the most one read takes, so some may be missing; no label is changed. Page the list before running products apply again.",
      ),
    );
  });

  it("names the read that failed, and says to rerun, when gh fails", async () => {
    const { runner } = runnerAnswering((args) =>
      args.join(" ") === LABEL_LIST.join(" ")
        ? { stdout: "", stderr: "HTTP 401", code: 1 }
        : undefined,
    );

    await expect(readProductState(runner, ROOT, REPO)).rejects.toThrow(
      new ProductsError(
        "gh label list failed: HTTP 401. Check gh auth status, then rerun products apply with the same flags.",
      ),
    );
  });

  it("refuses an answer that is not JSON, and says to rerun", async () => {
    const { runner } = runnerAnswering((args) =>
      args.join(" ") === LABEL_LIST.join(" ") ? OK("not json") : undefined,
    );

    await expect(readProductState(runner, ROOT, REPO)).rejects.toThrow(
      new ProductsError(
        "gh returned unreadable output for the repository labels; rerun products apply.",
      ),
    );
  });
});

describe("readOpenIssues", () => {
  it("makes exactly one read, the open issue list, and returns each issue with its label names", async () => {
    const { runner, run } = runnerAnswering((args) =>
      args.join(" ") === ISSUE_LIST.join(" ")
        ? OK(JSON.stringify([{ number: 1600, labels: [{ name: "bug" }] }]))
        : undefined,
    );

    const issues = await readOpenIssues(runner, ROOT, REPO, "products check");

    expect(run.mock.calls).toEqual([["gh", ISSUE_LIST, { cwd: ROOT }]]);
    expect(issues).toEqual([{ number: 1600, labels: ["bug"] }]);
  });

  it("names the command that asked, and says to rerun it, when gh fails", async () => {
    const { runner } = runnerAnswering(() => ({
      stdout: "",
      stderr: "HTTP 401",
      code: 1,
    }));

    await expect(
      readOpenIssues(runner, ROOT, REPO, "products check"),
    ).rejects.toThrow(
      new ProductsError(
        "gh issue list failed: HTTP 401. Check gh auth status, then rerun products check with the same flags.",
      ),
    );
  });

  it("refuses an answer that is not JSON, naming the command to rerun", async () => {
    const { runner } = runnerAnswering(() => OK("not json"));

    await expect(
      readOpenIssues(runner, ROOT, REPO, "products check"),
    ).rejects.toThrow(
      new ProductsError(
        "gh returned unreadable output for the open issues; rerun products check.",
      ),
    );
  });
});

describe("applyLabelPlan", () => {
  it("creates each missing label, then edits each issue, in the plan's order and with exact gh flags", async () => {
    const { runner, run } = runnerAnswering(() => OK());

    await applyLabelPlan(runner, ROOT, REPO, PLAN);

    expect(run.mock.calls).toEqual([
      [
        "gh",
        [
          "label",
          "create",
          "product-images",
          "--repo",
          REPO,
          "--color",
          "c5def5",
          "--description",
          "Product: Images: supply and trust",
        ],
        { cwd: ROOT },
      ],
      [
        "gh",
        [
          "issue",
          "edit",
          "1565",
          "--repo",
          REPO,
          "--add-label",
          "product-images",
          "--remove-label",
          "product-factory",
        ],
        { cwd: ROOT },
      ],
    ]);
  });

  it("makes no gh call for a plan with nothing to change", async () => {
    const { runner, run } = runnerAnswering(() => OK());

    await applyLabelPlan(runner, ROOT, REPO, {
      creates: [],
      writes: [],
      skipped: [],
    });

    expect(run).not.toHaveBeenCalled();
  });

  it("stops at the first failed edit, names the issue, and says to rerun", async () => {
    const { runner, run } = runnerAnswering((args) =>
      args[0] === "label" ? OK() : { stdout: "", stderr: "HTTP 403", code: 1 },
    );

    await expect(applyLabelPlan(runner, ROOT, REPO, PLAN)).rejects.toThrow(
      new ProductsError(
        "gh issue edit failed for issue 1565: HTTP 403. Check gh auth status, then rerun products apply with the same flags; labels already in place are skipped.",
      ),
    );
    expect(run).toHaveBeenCalledTimes(2);
  });
});
