import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { editLabels, liftPause } from "./answer-hold-apply.js";
import {
  LABEL_SPECS,
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
} from "./answer-labels.js";

// The runner is the only collaborator: answer-hold-apply.ts imports constants and types, so no module is mocked.

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const SHAPE_LABEL = "shape:decision";
const LIST_ARGS = [
  "label",
  "list",
  "--repo",
  REPO,
  "--json",
  "name",
  "--limit",
  "500",
];
const EDIT_ARGS = ["issue", "edit", "2300", "--repo", REPO];

function ok(stdout = "") {
  return { stdout, stderr: "", code: 0 };
}

function failed(stderr: string) {
  return { stdout: "", stderr, code: 1 };
}

/** The labels the repository has, as gh label list prints them. */
function listOf(...names: string[]) {
  return ok(JSON.stringify(names.map((name) => ({ name }))));
}

function runnerWith(...results: ReturnType<typeof ok>[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { runner, run };
}

/** The gh call that creates one decision label with its description and colour. */
function createOf(
  name: typeof ONE_WAY_WAIT_LABEL | typeof PAUSED_DECISION_LABEL,
) {
  const spec = LABEL_SPECS[name];
  return [
    "gh",
    [
      "label",
      "create",
      name,
      "--repo",
      REPO,
      "--description",
      spec.description,
      "--color",
      spec.color,
    ],
    { cwd: CWD },
  ];
}

describe("editLabels creates each label the repository lacks, with its description and colour", () => {
  it("creates each missing label, then adds both in one issue edit", async () => {
    const { runner, run } = runnerWith(listOf(SHAPE_LABEL), ok(), ok(), ok());

    const error = await editLabels(
      runner,
      { repo: REPO, cwd: CWD },
      DECISION,
      [ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL],
      [],
    );

    expect(error).toBeUndefined();
    expect(run.mock.calls).toEqual([
      ["gh", LIST_ARGS, { cwd: CWD }],
      createOf(ONE_WAY_WAIT_LABEL),
      createOf(PAUSED_DECISION_LABEL),
      [
        "gh",
        [
          ...EDIT_ARGS,
          "--add-label",
          ONE_WAY_WAIT_LABEL,
          "--add-label",
          PAUSED_DECISION_LABEL,
        ],
        { cwd: CWD },
      ],
    ]);
  });
});

describe("editLabels adds a label the repository already has without creating it", () => {
  it("a label the repository already has is never created, so only the issue edit runs after the list", async () => {
    const { runner, run } = runnerWith(
      listOf(ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL),
      ok(),
    );

    await editLabels(
      runner,
      { repo: REPO, cwd: CWD },
      DECISION,
      [ONE_WAY_WAIT_LABEL],
      [],
    );

    expect(run.mock.calls).toEqual([
      ["gh", LIST_ARGS, { cwd: CWD }],
      ["gh", [...EDIT_ARGS, "--add-label", ONE_WAY_WAIT_LABEL], { cwd: CWD }],
    ]);
  });
});

describe("editLabels removes a label with one issue edit, and runs nothing when there is nothing to change", () => {
  it("removing a label edits the issue without reading the repository's labels or creating any", async () => {
    const { runner, run } = runnerWith(ok());

    const error = await editLabels(
      runner,
      { repo: REPO, cwd: CWD },
      DECISION,
      [],
      [PAUSED_DECISION_LABEL],
    );

    expect(error).toBeUndefined();
    expect(run.mock.calls).toEqual([
      [
        "gh",
        [...EDIT_ARGS, "--remove-label", PAUSED_DECISION_LABEL],
        { cwd: CWD },
      ],
    ]);
  });

  it("nothing to add or remove runs no gh call at all", async () => {
    const { runner, run } = runnerWith();

    expect(
      await editLabels(runner, { repo: REPO, cwd: CWD }, DECISION, [], []),
    ).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("liftPause removes decision:paused from its decision with one issue edit", () => {
  it("removes decision:paused with one issue edit, and reads no labels first", async () => {
    const { runner, run } = runnerWith(ok());

    expect(
      await liftPause(runner, { repo: REPO, cwd: CWD }, DECISION),
    ).toBeUndefined();
    expect(run.mock.calls).toEqual([
      [
        "gh",
        [...EDIT_ARGS, "--remove-label", PAUSED_DECISION_LABEL],
        { cwd: CWD },
      ],
    ]);
  });

  it("a failed edit names the issue and the rerun", async () => {
    const { runner } = runnerWith(failed("nope"));

    expect(await liftPause(runner, { repo: REPO, cwd: CWD }, DECISION)).toBe(
      "gh issue edit failed for #2300: nope. Check `gh auth status`, then rerun the answer: it posts nothing twice and finishes the label edit.",
    );
  });
});

describe("editLabels treats a label gh reports as already existing as present, though the list missed it", () => {
  it("a label the list missed is not an error: gh says it already exists, so the run goes on to the issue edit", async () => {
    const { runner, run } = runnerWith(
      listOf(SHAPE_LABEL),
      failed(
        `label with name "${ONE_WAY_WAIT_LABEL}" already exists; use \`--force\` to update its color and description`,
      ),
      ok(),
    );

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [ONE_WAY_WAIT_LABEL],
        [],
      ),
    ).toBeUndefined();
    expect(run.mock.calls).toEqual([
      ["gh", LIST_ARGS, { cwd: CWD }],
      createOf(ONE_WAY_WAIT_LABEL),
      ["gh", [...EDIT_ARGS, "--add-label", ONE_WAY_WAIT_LABEL], { cwd: CWD }],
    ]);
  });

  it("a rerun after the list missed a label adds it once and creates nothing it does not lack", async () => {
    const { runner, run } = runnerWith(
      listOf(SHAPE_LABEL),
      failed(`label with name "${ONE_WAY_WAIT_LABEL}" already exists`),
      failed(`label with name "${PAUSED_DECISION_LABEL}" already exists`),
      ok(),
    );

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL],
        [],
      ),
    ).toBeUndefined();
    expect(run.mock.calls.map(([, args]) => args[1])).toEqual([
      "list",
      "create",
      "create",
      "edit",
    ]);
  });
});

describe("editLabels names what failed and the next step", () => {
  it("a failed label list names the repository, and edits nothing", async () => {
    const { runner, run } = runnerWith(failed("boom"));

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [PAUSED_DECISION_LABEL],
        [],
      ),
    ).toBe(
      "gh label list failed for corekraft/kore: boom. Check `gh auth status`, then rerun the answer: nothing was labelled.",
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("a label list that prints no JSON names the repository and says to rerun", async () => {
    const { runner } = runnerWith(ok("not json"));

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [PAUSED_DECISION_LABEL],
        [],
      ),
    ).toBe(
      "gh label list printed no JSON for corekraft/kore. Rerun the answer: nothing was labelled.",
    );
  });

  it("a failed label create names the label and stops before the issue edit", async () => {
    const { runner, run } = runnerWith(
      listOf(SHAPE_LABEL),
      failed("label denied"),
    );

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [PAUSED_DECISION_LABEL],
        [],
      ),
    ).toBe(
      "gh label create failed for decision:paused: label denied. Check `gh auth status`, then rerun the answer: it creates only the labels still missing.",
    );
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("editLabels names the rerun its caller gives", () => {
  it("a failed label list names the rerun its caller gives, so harness decision default is named when it hands a decision over", async () => {
    const { runner } = runnerWith(failed("boom"));

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD, rerun: "`harness decision default`" },
        DECISION,
        [PAUSED_DECISION_LABEL],
        [],
      ),
    ).toBe(
      "gh label list failed for corekraft/kore: boom. Check `gh auth status`, then rerun `harness decision default`: nothing was labelled.",
    );
  });

  it("a failed issue edit names the rerun its caller gives, and the rerun still adds nothing twice", async () => {
    const { runner } = runnerWith(failed("rate limited"));

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD, rerun: "`harness decision default`" },
        DECISION,
        [],
        [PAUSED_DECISION_LABEL],
      ),
    ).toBe(
      "gh issue edit failed for #2300: rate limited. Check `gh auth status`, then rerun `harness decision default`: it posts nothing twice and finishes the label edit.",
    );
  });

  it("a failed issue edit names the issue and the rerun, which adds nothing twice", async () => {
    const { runner } = runnerWith(failed("nope"));

    expect(
      await editLabels(
        runner,
        { repo: REPO, cwd: CWD },
        DECISION,
        [],
        [PAUSED_DECISION_LABEL],
      ),
    ).toBe(
      "gh issue edit failed for #2300: nope. Check `gh auth status`, then rerun the answer: it posts nothing twice and finishes the label edit.",
    );
  });
});
