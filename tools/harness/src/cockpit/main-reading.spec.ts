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
  pushRuns?: { name: string; status: string }[];
  failing?: string;
  garbled?: string;
  hidden?: number;
}

function answerOf(fake: Fake, path: string) {
  if (path.includes("/rules/")) {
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
      return {
        code: broken(fake.failing) ? 1 : 0,
        stdout: broken(fake.garbled)
          ? "<html>"
          : JSON.stringify(answerOf(fake, path)),
        stderr: "HTTP 502\n",
      };
    },
  };
  const run = () =>
    mainStateOf(
      {
        runner,
        clock: { sleep: async (ms) => void slept.push(ms) },
        root: "/repo",
      },
      REPO,
      HEAD,
    );
  return { run, runner, paths, slept };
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
