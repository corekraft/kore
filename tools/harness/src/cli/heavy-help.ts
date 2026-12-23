import type { CommandHelp } from "../runtime/index.js";

export const runHelp: CommandHelp = {
  purpose:
    "Runs the command after `--` under the heavy lock that every local heavy run shares, in the folder the run starts from. It judges the command with the same guard check that a direct call gets, and it refuses a shell or another program that runs a program, because the check cannot see what that program does. It names no lock path: the lock is the heavy.lock file in the lanes folder of the account, so a run here and a run of flock on that file exclude each other.",
  when: "To run a heavy local command, such as a build, a test suite or a cluster check, as the lane rule requires, from a writer's worktree.",
  whenNot:
    "To run a light command, such as a git status or a single unit spec, which takes no lock. To run a command through a shell, such as a pipe or a redirect: run the command itself, and put the redirect in the outer shell's line.",
  flags: {},
  examples: [
    {
      command:
        "harness harness heavy-run -- mise run test-related tools/harness/src/heavy/heavy-run.spec.ts",
      shows:
        "waits up to 3600 seconds for the lock, runs the task in the folder the run starts from, and exits with the task's exit code",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the command ran under the lock and exited 0",
    },
    {
      code: 64,
      meaning:
        "no command follows `--`, so nothing ran; stderr shows the usage",
    },
    {
      code: 75,
      meaning:
        "the command did not run, because the wait for the lock ended or the lock could not be taken; stderr says Not run. Any other code is the command's own exit code",
    },
    {
      code: 77,
      meaning:
        "the command did not run, because the guard check blocked it, it runs another program, it names the lock folder, or it runs inside another heavy run; stderr names the rule and the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "creates the lanes folder and the heavy.lock file in the account's home when they are missing, holds the lock while the command runs, and runs the command in the folder the run starts from; it writes no other file of its own",
  },
  seeAlso: ["hook guard", "guardrail status"],
};
