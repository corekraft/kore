import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { reasonOf } from "./preflight-message.js";
import { hostProblems } from "./preflight-host.js";

vi.mock("./preflight-message.js");

const vps: Repository = fakeRepository(
  { name: "vps", provider: "managed" },
  "/work/kore",
);

beforeEach(() => {
  vi.mocked(reasonOf).mockReturnValue("REASON");
});

const recap = (changed: number, unreachable = 0, failed = 0) =>
  `PLAY RECAP *********\nkore-vps                   : ok=18   changed=${changed}    unreachable=${unreachable}    failed=${failed}    skipped=3\n`;

const exitedWith = (code: number, stdout: string): Runner => ({
  run: vi.fn(async () => {
    throw new CommandError(
      "ansible-playbook",
      ["--check", "--diff", "site.yaml"],
      { stdout, stderr: "", code },
    );
  }),
});

test("a host whose check-mode run changes nothing, reaches the host and fails nothing has no missing prerequisite", async () => {
  const { runner } = fakeRunner(() => recap(0));
  expect(await hostProblems(vps, runner)).toEqual([]);
});

test("the check is the vps-check command: ansible-playbook in check mode with diff, limited to kore-vps, in the host directory, captured, and never an apply", async () => {
  const { runner, run } = fakeRunner(() => recap(0));
  await hostProblems(vps, runner);
  expect(run).toHaveBeenCalledTimes(1);
  const [command, args, options] = run.mock.calls[0] ?? [];
  expect(command).toBe("ansible-playbook");
  expect(args).toEqual([
    "--check",
    "--diff",
    "--limit",
    "kore-vps",
    "site.yaml",
  ]);
  expect(options).toMatchObject({
    cwd: "/work/kore/infra/hosts/vps",
    capture: true,
  });
});

test("the check may take sixty minutes, so a slow tailnet route from the operator's machine does not fail the preflight", async () => {
  const { runner, run } = fakeRunner(() => recap(0));
  await hostProblems(vps, runner);
  expect(run.mock.calls[0]?.[2]).toMatchObject({ timeoutMs: 3_600_000 });
});

test("a host the check would change is missing: the problem counts the changes, and the fix names the Ansible path", async () => {
  const { runner } = fakeRunner(() => recap(2));
  const [problem] = await hostProblems(vps, runner);
  expect(problem?.name).toBe("host check-mode diff");
  expect(problem?.problem).toContain("changed=2");
  expect(problem?.fix).toContain("mise run vps-check");
});

test("a host the check cannot reach is missing: the recap names the unreachable count, not just the exit", async () => {
  const [problem] = await hostProblems(vps, exitedWith(4, recap(0, 4, 0)));
  expect(problem?.name).toBe("host check-mode diff");
  expect(problem?.problem).toContain("unreachable=4");
  expect(problem?.problem).not.toContain("did not complete");
});

test("a host the check finds failed is missing: the recap names the failed count, not just the exit", async () => {
  const [problem] = await hostProblems(vps, exitedWith(2, recap(0, 0, 2)));
  expect(problem?.problem).toContain("failed=2");
  expect(problem?.problem).not.toContain("did not complete");
});

test("a failed check-mode exit with a clean recap for kore-vps is still missing, never passed", async () => {
  const [problem] = await hostProblems(vps, exitedWith(1, recap(0)));
  expect(problem?.problem).toContain("did not complete");
  expect(problem?.problem).toContain("REASON");
});

test("a check-mode run that prints no recap for kore-vps is missing, not passed", async () => {
  const { runner } = fakeRunner(() => "PLAY RECAP\nother-host : ok=1\n");
  const [problem] = await hostProblems(vps, runner);
  expect(problem?.problem).toContain("no PLAY RECAP for kore-vps");
});

test("the captured diff is never echoed into the problem: a secret-shaped line in the output stays out of the message", async () => {
  const { runner } = fakeRunner(
    () => `+ seal_key: SECRET-DIFF-LINE\n${recap(1)}`,
  );
  const problems = await hostProblems(vps, runner);
  expect(JSON.stringify(problems)).not.toContain("SECRET-DIFF-LINE");
});

test("a check-mode run that cannot start is named as missing, with its reason, rather than thrown", async () => {
  const runner: Runner = {
    run: vi.fn(async () => {
      throw new Error("ansible-playbook: command not found");
    }),
  };
  const [problem] = await hostProblems(vps, runner);
  expect(problem?.name).toBe("host check-mode diff");
  expect(problem?.problem).toContain("REASON");
});
