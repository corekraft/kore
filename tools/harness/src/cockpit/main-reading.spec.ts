import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMainRed } from "../judge/index.js";
import { mainStateOf } from "./main-reading.js";

vi.mock("../judge/index.js", () => ({ readMainRed: vi.fn() }));

const HEAD = "5d042a02".repeat(5);
const REPO = "corekraft/kore";

const done = (conclusion: string) => ({ status: "completed", conclusion });
const PASSED = done("success");
const QUEUED = { status: "queued", conclusion: null };
const CLEAR = { ok: true as const, red: [] };
const UNREADABLE = { ok: false as const, error: "HTTP 503" };
const PUSH_RUN = {
  id: 51487733225,
  status: "completed",
  conclusion: "failure",
  headSha: HEAD,
  url: "https://github.com/corekraft/kore/actions/runs/51487733225",
  attempt: 1,
};
const held = (reason: "failed" | "running" | "unknown", attempt = 1) => ({
  ok: true as const,
  red: [{ reason, run: { ...PUSH_RUN, attempt } }],
});

beforeEach(() => {
  vi.mocked(readMainRed).mockReset().mockResolvedValue(CLEAR);
});

interface Fake {
  required?: string[];
  checks?: Record<string, object[]>;
  pushRuns?: object[];
  rules?: unknown;
  failing?: string;
  silent?: string;
  garbled?: string;
  hidden?: number;
}

function answerOf(fake: Fake, path: string) {
  if (path.includes("/rules/")) {
    if (fake.rules !== undefined) {
      return fake.rules;
    }
    const contexts = (fake.required ?? ["check", "integration"]).map(
      (context) => ({ context }),
    );
    const parameters = { required_status_checks: contexts };
    return [
      { type: "deletion" },
      { type: "required_status_checks", parameters },
    ];
  }
  if (path.includes("/actions/runs?")) {
    const runs = fake.pushRuns ?? [];
    return { total_count: runs.length, workflow_runs: runs };
  }
  const name = new URLSearchParams(path.split("?")[1]).get("check_name")!;
  const runs = fake.checks?.[name] ?? [PASSED];
  return { total_count: runs.length + (fake.hidden ?? 0), check_runs: runs };
}

function reading(fake: Fake = {}) {
  const paths: string[] = [];
  const slept: number[] = [];
  const runner = {
    run: async (_command: string, args: readonly string[]) => {
      const path = args[1]!;
      paths.push(path);
      const broken = (part?: string) =>
        part !== undefined && path.includes(part);
      if (broken(fake.silent)) {
        return { code: 124, stdout: "", stderr: "timed out after 60000 ms" };
      }
      return {
        code: broken(fake.failing) ? 1 : 0,
        stdout: broken(fake.garbled)
          ? "<html>"
          : JSON.stringify(answerOf(fake, path)),
        stderr: "HTTP 502\n",
      };
    },
  };
  const read = () =>
    mainStateOf(
      {
        runner,
        clock: { sleep: async (ms) => void slept.push(ms) },
        root: "/repo",
      },
      REPO,
      HEAD,
    );
  const run = async () => (await read()).state;
  const causes = async () => (await read()).causes;
  return { run, causes, runner, paths, slept };
}

describe("the state of main", () => {
  it("is green from the merge gate and the required checks that the rules of main name", async () => {
    const reader = reading({ required: ["invented gate"] });

    expect(await reader.run()).toBe("green");
    expect(readMainRed).toHaveBeenCalledWith(reader.runner, "/repo", REPO);
    expect(reader.slept).toEqual([2000, 2000]);
    expect(reader.paths).toEqual([
      "repos/corekraft/kore/rules/branches/main",
      `repos/corekraft/kore/actions/runs?head_sha=${HEAD}&event=push&per_page=100`,
      `repos/corekraft/kore/commits/${HEAD}/check-runs?check_name=invented%20gate&filter=latest&per_page=100`,
    ]);
  });

  it.each([
    ["red", "a queued third attempt of the head check", held("running", 3)],
    [
      "red",
      "an older failed push run behind a newer green one",
      held("failed"),
    ],
    ["red", "a run with no known result", held("unknown")],
    ["unknown", "nothing that it can read", UNREADABLE],
  ])("is %s when the merge gate holds %s", async (state, _case, gate) => {
    vi.mocked(readMainRed).mockResolvedValue(gate);

    expect(await reading().run()).toBe(state);
  });
});

describe("a required check of the head commit of main", () => {
  it.each([
    ["red", "failed beside a passed one", [PASSED, done("failure")]],
    ["red", "timed out", [done("timed_out")]],
    ["red", "was cancelled", [done("cancelled")]],
    ["red", "did not start", [done("startup_failure")]],
    ["red", "needs an action", [done("action_required")]],
    ["unknown", "is missing", []],
    ["unknown", "runs beside a passed one", [PASSED, QUEUED]],
    ["unknown", "ended as stale", [done("stale")]],
    ["unknown", "was only skipped", [done("skipped")]],
    ["unknown", "was only neutral", [done("neutral")]],
    ["green", "was skipped beside a passed one", [done("skipped"), PASSED]],
  ])("is %s when it %s", async (state, _case, integration) => {
    expect(await reading({ checks: { integration } }).run()).toBe(state);
  });

  it.each([
    ["unknown", "integration"],
    ["green", "agent-runtime-images"],
  ])(
    "is %s while the push workflow %s runs and each check run passed",
    async (state, name) => {
      const pushRuns = [{ name, status: "in_progress" }];

      expect(await reading({ pushRuns }).run()).toBe(state);
    },
  );

  it.each([
    ["green", "success", [PASSED]],
    ["unknown", "startup_failure", [PASSED]],
    ["unknown", "cancelled", [PASSED]],
    ["unknown", "failure", [PASSED]],
    ["unknown", "skipped", [PASSED]],
    ["red", "cancelled", [done("failure")]],
  ])(
    "is %s when the push run of its name ended as %s",
    async (state, conclusion, check) => {
      const pushRuns = [{ name: "check", status: "completed", conclusion }];

      expect(await reading({ pushRuns, checks: { check } }).run()).toBe(state);
    },
  );

  it.each<[string, Fake]>([
    ["gh cannot read the rules", { failing: "/rules/" }],
    ["gh cannot read the push runs", { failing: "/actions/runs?" }],
    ["gh cannot read a check", { failing: "check_name=integration" }],
    ["gh prints no JSON", { garbled: "check_name=integration" }],
    ["the rules of main require no check", { required: [] }],
    ["GitHub holds more runs than the page", { hidden: 1 }],
  ])("is not known when %s", async (_case, fake) => {
    expect(await reading(fake).run()).toBe("unknown");
  });

  it("stays red when another read fails", async () => {
    const checks = { check: [done("failure")] };
    const reader = reading({ checks, failing: "/actions/runs?" });

    expect(await reader.run()).toBe("red");
  });
});

const LOOK = `\`gh api 'repos/corekraft/kore/commits/${HEAD}/check-runs?check_name=integration&filter=latest&per_page=100'\``;

describe("the cause of a main that is not known", () => {
  it.each<[string, Fake, string]>([
    [
      "gh cannot read the rules",
      { failing: "/rules/" },
      "gh could not read repos/corekraft/kore/rules/branches/main: HTTP 502. Run `gh auth status`, then run the command again.",
    ],
    [
      "gh prints no JSON",
      { garbled: "/rules/" },
      "gh printed no JSON for repos/corekraft/kore/rules/branches/main. Look with `gh api 'repos/corekraft/kore/rules/branches/main'`, then run the command again.",
    ],
    [
      "GitHub holds more runs than the page",
      { hidden: 1, required: ["integration"] },
      `GitHub gave no complete list of check_runs. Look with ${LOOK}, then run the command again.`,
    ],
    [
      "the rules of main require no check",
      { required: [] },
      "The rules of main name no required check, so nothing can show main green. Look with `gh api 'repos/corekraft/kore/rules/branches/main'`, then run the command again.",
    ],
    [
      "a required check is missing",
      { checks: { integration: [] } },
      `The required check \`integration\` of commit ${HEAD} has no check run. Look with ${LOOK}, wait for the workflow that posts it or rerun that workflow, then run the command again.`,
    ],
    [
      "the rules answer is not a list",
      { rules: { message: "Not Found" } },
      "gh gave no list of rules for repos/corekraft/kore/rules/branches/main. Look with `gh api 'repos/corekraft/kore/rules/branches/main'`, then run the command again.",
    ],
  ])("says why when %s", async (_case, fake, cause) => {
    expect(await reading(fake).causes()).toContain(cause);
  });

  it("gives only the failed read when gh cannot read the push runs", async () => {
    expect(await reading({ failing: "/actions/runs?" }).causes()).toEqual([
      `gh could not read repos/corekraft/kore/actions/runs?head_sha=${HEAD}&event=push&per_page=100: HTTP 502. Run \`gh auth status\`, then run the command again.`,
    ]);
  });

  it("carries the error of the merge gate", async () => {
    vi.mocked(readMainRed).mockResolvedValue(UNREADABLE);

    expect(await reading().causes()).toEqual([
      "The merge gate cannot read main: HTTP 503. Run `harness main-red status` to see its reading.",
    ]);
  });

  it.each([
    ["green", {}],
    ["red", { checks: { check: [done("failure")] }, failing: "/actions/" }],
  ])("is empty when main is %s", async (_state, fake) => {
    expect(await reading(fake).causes()).toEqual([]);
  });
});

const NOT_PASSED = `The required check \`integration\` of commit ${HEAD} has not passed: not every run of it has passed, or the workflow of that name still runs. Look with ${LOOK}, wait for a run that still goes or rerun one with no verdict, then run the command again.`;

describe("the cause that a push run or a check run of a required name gives", () => {
  const pushRun = (status: string, conclusion: string | null) => ({
    id: 77,
    name: "integration",
    status,
    conclusion,
    html_url: "https://github.com/corekraft/kore/actions/runs/77",
  });
  const ended = `The push workflow \`integration\` of commit ${HEAD} ended as \`cancelled\`, so a passed check of that name does not count. Look at the run with \`gh run view 77 --repo corekraft/kore\` (https://github.com/corekraft/kore/actions/runs/77), rerun it with \`gh run rerun 77 --repo corekraft/kore\`, then run the command again.`;

  it.each([
    ["a passed check", [PASSED]],
    ["no check run", []],
  ])(
    "is only the ended push run when it ended without success beside %s",
    async (_case, integration) => {
      const pushRuns = [pushRun("completed", "cancelled")];
      const reader = reading({ pushRuns, checks: { integration } });

      expect(await reader.causes()).toEqual([ended]);
    },
  );

  it.each([
    ["a check run waits", [QUEUED], []],
    ["no check run is posted yet", [], [pushRun("in_progress", null)]],
    ["the push workflow still runs", [PASSED], [pushRun("queued", null)]],
  ])("says not every run passed when %s", async (_case, check, pushRuns) => {
    const reader = reading({ pushRuns, checks: { integration: check } });

    expect(await reader.causes()).toEqual([NOT_PASSED]);
  });
});

describe("a gh call of the reading of main that does not answer", () => {
  it.each(["/rules/", "/actions/runs?", "/check-runs?"])(
    "leaves main unknown, never green, and names its cause: %s",
    async (silent) => {
      const reader = reading({ silent });

      expect(await reader.run()).toBe("unknown");
      const path = reader.paths.find((each) => each.includes(silent))!;
      expect(await reader.causes()).toContain(
        `gh could not read ${path}: timed out after 60000 ms. Run \`gh auth status\`, then run the command again.`,
      );
    },
  );
});
