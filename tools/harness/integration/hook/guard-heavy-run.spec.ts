import { describe, expect, it } from "vitest";
import {
  allowed,
  blocked,
  decide,
  decideFrom,
  type Result,
} from "../../src/testing/index.js";

const warned = (result: Result, rule: string) => {
  expect(result.action).toBe("warn");
  expect(result.rule).toBe(rule);
};

const writerBash = (command: string) =>
  decide({
    tool_name: "Bash",
    tool_input: { command },
    agent_type: "writer",
  });

describe("a heavy run judges its command as a direct call would", () => {
  it.each([
    ["the harness launch", "harness harness heavy-run -- rm -f /home/agent/zz"],
    [
      "a node launch of the harness",
      "node skills/bin/harness.mjs harness heavy-run -- rm -f /home/agent/zz",
    ],
    [
      "a launch behind an env assignment",
      "FOO=1 harness harness heavy-run -- rm -f /home/agent/zz",
    ],
    [
      "a nested heavy run",
      "harness harness heavy-run -- harness harness heavy-run -- rm -f /home/agent/zz",
    ],
    [
      "a move of the lock",
      "harness harness heavy-run -- mv /home/agent/lanes/heavy.lock /home/agent/x",
    ],
    [
      "a delete of the lock through a tilde",
      "harness harness heavy-run -- rm ~/lanes/heavy.lock",
    ],
    [
      "a delete of the lock with HOME moved",
      "HOME=/tmp/x harness harness heavy-run -- rm ~/lanes/heavy.lock",
    ],
    [
      "a write in a folder that the worktree does not hold",
      "harness harness heavy-run -- touch ../../other/x",
    ],
  ])("refuses %s, which writes outside the worktree", async (_, command) => {
    blocked(await writerBash(command), "role-worktree");
  });

  it("refuses the redirect of the outer shell that writes outside", async () => {
    blocked(
      await writerBash("harness harness heavy-run -- make > /home/agent/zz"),
      "role-worktree",
    );
  });

  it("refuses a chained write after the heavy run", async () => {
    blocked(
      await writerBash(
        "harness harness heavy-run -- make; rm -f /home/agent/zz",
      ),
      "role-worktree",
    );
  });

  it("refuses a heavy run started after a cd outside the worktree", async () => {
    blocked(
      await writerBash("cd /home/agent && harness harness heavy-run -- make"),
      "role-worktree",
    );
  });

  it("refuses a merge that a writer may not make, inside a heavy run", async () => {
    blocked(
      await writerBash(
        "harness harness heavy-run -- node skills/bin/harness.mjs judge merge 12",
      ),
      "role-no-merge",
    );
  });
});

describe("a heavy run warns, in audit, on a wrapper or an expansion, and allows a command in the worktree", () => {
  it.each([
    ["bash -c", "harness harness heavy-run -- bash -c 'rm -f /home/agent/zz'"],
    ["sh -c", "harness harness heavy-run -- sh -c 'echo x > /home/agent/zz'"],
    ["env", "harness harness heavy-run -- env -i rm -f /home/agent/zz"],
    ["timeout", "harness harness heavy-run -- timeout 5 rm -f /home/agent/zz"],
    ["nice", "harness harness heavy-run -- nice rm -f /home/agent/zz"],
    ["xargs", "harness harness heavy-run -- xargs rm -f"],
    ["eval", "harness harness heavy-run -- eval 'rm -f /home/agent/zz'"],
    [
      "mise exec",
      "harness harness heavy-run -- mise exec -- rm -f /home/agent/zz",
    ],
    ["flock", "harness harness heavy-run -- flock -w 1 /tmp/l true"],
    [
      "find -delete",
      "harness harness heavy-run -- find /home/agent/lanes -delete",
    ],
  ])(
    "warns, in audit, on a %s wrapper, which hides the program from the check",
    async (_, command) => {
      warned(await writerBash(command), "heavy-run");
    },
  );

  it("warns, in audit, on a word the shell would expand, since the check cannot see it", async () => {
    warned(
      await writerBash("harness harness heavy-run -- rm -f $TARGET"),
      "heavy-run",
    );
  });

  it("allows a heavy run of a command that stays in the worktree", async () => {
    allowed(await writerBash("harness harness heavy-run -- npm test"));
    allowed(
      await writerBash("harness harness heavy-run -- rm -f build/out.log"),
    );
  });

  it("allows a heavy run of a mise task that stays in the worktree", async () => {
    allowed(
      await writerBash(
        "harness harness heavy-run -- mise run test-related x.spec.ts",
      ),
    );
  });
});

describe("a heavy run applies the writer's own refusals to its command", () => {
  it.each([["harness flag activate x"], ["gh workflow run x"]])(
    "refuses a writer's %s inside a heavy run, as it does a direct call",
    async (inner) => {
      blocked(
        await writerBash(`harness harness heavy-run -- ${inner}`),
        "role-no-merge",
      );
    },
  );
});

describe("a heavy run judges its command with each rule a direct call meets", () => {
  it("blocks a commit that skips the hooks when a heavy run wraps it", async () => {
    blocked(
      await writerBash(
        'harness harness heavy-run -- git commit --no-verify -m "$M"',
      ),
      "no-verify",
    );
  });
});

describe("a heavy run judges its command from the caller's folder, as a direct call does", () => {
  const fromSubfolder = decideFrom("/repo/tools/harness");
  const writer = (command: string) => ({
    tool_name: "Bash",
    tool_input: { command },
    agent_type: "writer",
  });

  it("allows a relative copy inside a heavy run from a subfolder, as a direct call is allowed", async () => {
    allowed(await fromSubfolder(writer("cp ../x.txt y.txt")));
    allowed(
      await fromSubfolder(
        writer("harness harness heavy-run -- cp ../x.txt y.txt"),
      ),
    );
  });
});

describe("a heavy run is refused when its command cannot be read", () => {
  it.each([
    ["with no separator", "harness harness heavy-run"],
    [
      "with arguments but no separator",
      "harness harness heavy-run rm -f /home/agent/zz",
    ],
    ["with a separator and nothing after it", "harness harness heavy-run --"],
  ])("refuses a heavy run %s", async (_, command) => {
    blocked(await writerBash(command), "heavy-run-form");
  });
});

describe("a heavy run refuses what a direct call refuses, and a writer's own marker skips no check", () => {
  it.each([
    "harness flag activate x",
    "gh workflow run x",
    "rm -f /home/agent/zz",
    "git commit --no-verify -m msg",
  ])(
    "refuses %s inside a heavy run with the rule a direct call gets",
    async (command) => {
      const direct = await writerBash(command);
      expect(direct.action).toBe("block");
      const heavy = await writerBash(`harness harness heavy-run -- ${command}`);
      expect(heavy.action).toBe("block");
      expect(heavy.rule).toBe(direct.rule);
    },
  );

  it("refuses a heavy run whose command the writer marked as holding the lock", async () => {
    blocked(
      await writerBash(
        "KORE_HEAVY_LOCK_HELD=1 harness harness heavy-run -- rm -f /home/agent/zz",
      ),
      "role-worktree",
    );
  });

  it("refuses a direct write that the writer marks as holding the lock", async () => {
    blocked(
      await writerBash("KORE_HEAVY_LOCK_HELD=1 rm -f /home/agent/zz"),
      "role-worktree",
    );
  });
});

describe("a heavy run's help is never refused as a heavy run with no command", () => {
  it.each([
    "harness harness heavy-run --help",
    "harness harness heavy-run -h",
    "harness help harness heavy-run",
  ])("allows %s", async (command) => {
    allowed(await writerBash(command));
  });
});

describe("a heavy run judges its command in the folder that an earlier cd in the same command leaves", () => {
  it("allows a relative copy in a heavy run after a cd into a subfolder, as the direct call is allowed", async () => {
    allowed(await writerBash("cd tools/harness && cp ../x.txt y.txt"));
    allowed(
      await writerBash(
        "cd tools/harness && harness harness heavy-run -- cp ../x.txt y.txt",
      ),
    );
  });

  it("refuses a relative removal in a heavy run that a cd leaves the worktree to reach", async () => {
    blocked(
      await decideFrom("/repo/tools/harness")({
        tool_name: "Bash",
        tool_input: {
          command: "cd ../.. && harness harness heavy-run -- rm -f ../x",
        },
        agent_type: "writer",
      }),
      "role-worktree",
    );
  });
});

describe("a heavy run's words inside a data heredoc are text, not a command", () => {
  it("allows a data heredoc whose body names a heavy run", async () => {
    allowed(
      await writerBash(
        "cat <<'EOF'\nharness harness heavy-run -- rm -f /home/agent/zz\nEOF",
      ),
    );
  });
});

describe("a heavy run judges the assignments in front of its launch as a direct call does", () => {
  const sameAsDirect = async (direct: string, heavy: string) => {
    const expected = await writerBash(direct);
    expect(expected.action).toBe("block");
    expect(await writerBash(heavy)).toMatchObject({
      action: "block",
      rule: (expected as { rule: string }).rule,
    });
  };

  it("refuses a git add with GIT_DIR and GIT_WORK_TREE in front, as the direct call is refused", async () => {
    await sameAsDirect(
      "GIT_DIR=/home/agent/other GIT_WORK_TREE=/home/agent/other git add x",
      "GIT_DIR=/home/agent/other GIT_WORK_TREE=/home/agent/other harness harness heavy-run -- git add x",
    );
  });

  it("refuses a git add with two assignments in front, as the direct call is refused", async () => {
    await sameAsDirect(
      "FOO=1 GIT_DIR=/home/agent/other git add x",
      "FOO=1 GIT_DIR=/home/agent/other harness harness heavy-run -- git add x",
    );
  });

  it("allows a harmless assignment in front of an allowed test command", async () => {
    allowed(
      await writerBash(
        "FOO=1 harness harness heavy-run -- mise run test-related tools/harness/src/heavy/command-word.spec.ts",
      ),
    );
  });
});
