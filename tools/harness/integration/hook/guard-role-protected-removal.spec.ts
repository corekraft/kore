import { checkProtected } from "../../src/hook/index.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bash,
  setUp,
  tearDown,
  worktree,
  write,
} from "./guard-role-protected-support.js";

beforeAll(setUp);
afterAll(tearDown);

describe("protected guard: the refusals that already held", () => {
  it.each([
    "node skills/bin/harness.mjs flag activate x",
    "gh workflow run check.yml",
  ])(
    "refuses a writer's flag activation or workflow dispatch: %s",
    (command) => {
      expect(bash(command)).toMatchObject({ rule: "role-no-merge" });
    },
  );

  it("refuses host credentials for every bound role, for a read as well as a command", () => {
    expect(
      checkProtected(
        "reader",
        "Read",
        { file_path: "~/.ssh/id_ed25519" },
        worktree.root,
      ),
    ).toMatchObject({ rule: "secret-path" });
    expect(bash("cat ~/.kube/config")).toMatchObject({ rule: "secret-path" });
  });

  it("lets ordinary work through, and a reader's write to a guard file is not refused", () => {
    expect(write("src/a.ts")).toBeNull();
    expect(bash("ls docs")).toBeNull();
    expect(
      checkProtected(
        "reader",
        "Write",
        { file_path: ".claude/hooks/harness.sh", content: "x" },
        worktree.root,
      ),
    ).toBeNull();
  });
});

describe("protected guard: a reader's reads and session report stay open", () => {
  it("lets a reader read a file and report a session", () => {
    expect(
      checkProtected(
        "reader",
        "Read",
        { file_path: "docs/index.md" },
        worktree.root,
      ),
    ).toBeNull();
    expect(
      checkProtected(
        "reader",
        "Bash",
        {
          command:
            "node skills/bin/harness.mjs session report --outcome done --summary x",
        },
        worktree.root,
      ),
    ).toBeNull();
  });
});
