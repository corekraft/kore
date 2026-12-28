import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heavyRunTail, joinWords } from "../heavy/index.js";
import { heavyScanSegments } from "./guard-heavy-form.js";
import { checkDelivery } from "./guard-role-delivery.js";
import { heavyFolders } from "./guard-role-folders.js";
import { checkProtected } from "./guard-role-protected.js";
import { READ_ONLY_ROLES } from "./guard-roles.js";
import { checkRole } from "./guard-role.js";
import { weigh } from "./guard-verdict.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-heavy-form.js", () => ({
  heavyScanSegments: vi.fn(),
}));
vi.mock("../heavy/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../heavy/index.js")>()),
  heavyRunTail: vi.fn(),
  joinWords: vi.fn(),
}));
vi.mock("./guard-role-folders.js", () => ({
  heavyFolders: vi.fn(),
}));
vi.mock("./guard-role-protected.js");
vi.mock("./guard-verdict.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-verdict.js")>()),
  weigh: vi.fn(),
}));

const ROOT = "/repo";

const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});

const call = (
  role: unknown,
  tool: string,
  input: Record<string, unknown>,
  cwd?: string,
) => checkRole(role, tool, input, ROOT, { cwd: cwd ?? ROOT });

function segmentsOf(command: string) {
  const parts = command.split(" && ");
  return parts.map((segment, at) => {
    const words = segment.split(" ");
    return {
      words,
      open: words.map(() => false),
      andFollows: at < parts.length - 1,
    };
  });
}

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
  vi.mocked(heavyScanSegments).mockImplementation(segmentsOf);
  vi.mocked(joinWords).mockImplementation((words) => words.join(" "));
  vi.mocked(heavyRunTail).mockImplementation((segment) => {
    const at = segment.indexOf("heavy-run");
    return at < 0 ? undefined : segment.slice(segment.indexOf("--") + 1);
  });
  vi.mocked(weigh).mockClear();
  vi.mocked(weigh).mockReturnValue({ action: "allow" });
});

describe("checkRole: which sessions it bounds", () => {
  it("leaves a session with no role, or an unknown role, unbounded", () => {
    expect(call(undefined, "Bash", { command: "rm -rf x" })).toBeNull();
    expect(call("someone-else", "Write", { file_path: "a" })).toBeNull();
    expect(checkProtected).not.toHaveBeenCalled();
  });

  it("returns the protected-path finding before any role rule", () => {
    const protectedHit = hit("role-protected", "a protected file");
    vi.mocked(checkProtected).mockReturnValue(protectedHit);

    expect(call("writer", "Write", { file_path: "x" })).toBe(protectedHit);
    expect(checkDelivery).not.toHaveBeenCalled();
  });

  it("hands a delivery role's call to the delivery check", () => {
    const deliveryHit = hit("role-no-merge", "a merge");
    vi.mocked(checkDelivery).mockReturnValue(deliveryHit);

    const cwd = `${ROOT}/tools/harness`;
    expect(call("judge", "Bash", { command: "gh pr merge 1" }, cwd)).toBe(
      deliveryHit,
    );
    expect(checkDelivery).toHaveBeenCalledWith(
      "judge",
      true,
      "Bash",
      { command: "gh pr merge 1" },
      { root: ROOT, cwd },
    );
  });
});

describe("checkRole: a read-only role's tools", () => {
  it("lets a read-only role use the file tools; its definition disallows them instead", () => {
    expect(call("reader", "Edit", { file_path: "a.md" })).toBeNull();
    expect(call("reader", "Write", { file_path: "a.md" })).toBeNull();
  });

  it("lets a read-only role run the REPL", () => {
    expect(call("reader", "REPL", { code: "1" })).toBeNull();
  });

  it("lets a reader run a write command such as tee in Bash", () => {
    expect(call("reader", "Bash", { command: "tee out" })).toBeNull();
  });

  it.each([
    "for f in a; do cat $f; done",
    "git fetch origin pull/1/head",
    "hc run --help",
    "harness session report <<'EOF'\nhello\nEOF",
  ])("lets a reader run %j in Bash", (command) => {
    expect(call("reader", "Bash", { command })).toBeNull();
  });

  it.each(READ_ONLY_ROLES)(
    "lets the read-only role %s run a for loop in Bash",
    (role) => {
      expect(
        call(role, "Bash", { command: "for f in a; do cat $f; done" }),
      ).toBeNull();
    },
  );

  it("still returns a read-only role's protected-path finding", () => {
    const secretHit = hit("secret-path", "a host secret");
    vi.mocked(checkProtected).mockReturnValue(secretHit);

    expect(call("reader", "Read", { file_path: ".env" })).toBe(secretHit);
  });

  it("lets a read-only role read a file", () => {
    expect(call("reader", "Read", { file_path: "a.md" })).toBeNull();
  });
});

describe("checkRole: the factory roles (idea 0090)", () => {
  it.each([
    "answerer",
    "griller",
    "orchestrator",
    "goal-check",
    "release-gate",
  ])("lets the factory role %s use the file tools", (role) => {
    expect(call(role, "Write", { file_path: "a.md" })).toBeNull();
  });

  it("leaves a factory role's Bash command unbounded by the read-only rules", () => {
    expect(call("evidence-freshness", "Bash", { command: "cat a" })).toBeNull();
  });

  it("leaves the advisor unbounded by the read-only rules", () => {
    expect(
      checkRole("advisor", "Write", { file_path: "a.md" }, ROOT),
    ).toBeNull();
    expect(checkRole("advisor", "Bash", { command: "cat a" }, ROOT)).toBeNull();
  });
});

describe("checkRole: the audit role hands its two role findings to weigh", () => {
  const compound = { command: "cat ~/.ssh/id_rsa && gh pr merge 1" };

  it("gives weigh the two role findings as warnings, the protected one first", () => {
    vi.mocked(checkProtected).mockReturnValue(
      hit("secret-path", "a host secret"),
    );
    vi.mocked(checkDelivery).mockReturnValue(hit("role-no-merge", "a merge"));

    call("decision-page", "Bash", compound);

    expect(weigh).toHaveBeenCalledWith([
      expect.objectContaining({ action: "warn", rule: "secret-path" }),
      expect.objectContaining({ action: "warn", rule: "role-no-merge" }),
    ]);
  });

  it("returns the verdict that weigh gives", () => {
    const verdict = {
      action: "warn" as const,
      rule: "role-no-merge",
      message: "a merge",
      rules: ["role-no-merge"],
    };
    vi.mocked(checkDelivery).mockReturnValue(hit("role-no-merge", "a merge"));
    vi.mocked(weigh).mockReturnValue(verdict);

    expect(call("decision-page", "Bash", compound)).toBe(verdict);
  });

  it("returns null when weigh allows", () => {
    vi.mocked(checkDelivery).mockReturnValue(hit("role-no-merge", "a merge"));
    vi.mocked(weigh).mockReturnValue({ action: "allow" });

    expect(call("decision-page", "Bash", compound)).toBeNull();
  });
});

describe("checkRole: the audit role warns on a bound block, and the writer and the judge still block", () => {
  it("warns on a host secret from the decision-page role under secret-path", () => {
    vi.mocked(checkProtected).mockReturnValue(
      hit("secret-path", "a host secret"),
    );

    vi.mocked(checkProtected).mockReturnValue(
      hit("secret-path", "a host secret"),
    );

    call("decision-page", "Read", { file_path: ".env" });

    expect(weigh).toHaveBeenCalledWith([
      expect.objectContaining({
        action: "warn",
        rule: "secret-path",
        message: "a host secret",
      }),
      null,
    ]);
  });

  it.each([
    ["a merge", "role-no-merge", "Bash", { command: "gh pr merge 1" }],
    ["an outside write", "role-worktree", "Write", { file_path: "/etc/a" }],
  ])(
    "warns on %s from the decision-page role under %s",
    (message, rule, tool, input) => {
      vi.mocked(checkDelivery).mockReturnValue(hit(rule, message));

      call("decision-page", tool, input);

      expect(weigh).toHaveBeenCalledWith([
        null,
        expect.objectContaining({ action: "warn", rule, message }),
      ]);
    },
  );

  it("keeps the writer's delivery block", () => {
    vi.mocked(checkDelivery).mockReturnValue(hit("role-worktree", "outside"));

    expect(call("writer", "Write", { file_path: "/etc/a" })).toEqual(
      hit("role-worktree", "outside"),
    );
    expect(weigh).not.toHaveBeenCalled();
  });

  it("keeps the judge's delivery block", () => {
    vi.mocked(checkDelivery).mockReturnValue(hit("role-no-merge", "a merge"));

    expect(call("judge", "Bash", { command: "gh pr merge 1" })).toEqual(
      hit("role-no-merge", "a merge"),
    );
    expect(weigh).not.toHaveBeenCalled();
  });

  it("leaves a clean decision-page call with no finding", () => {
    expect(call("decision-page", "Bash", { command: "ls docs" })).toBeNull();
  });
});

describe("checkRole: a heavy run's command is judged per heavy run", () => {
  afterEach(() => {
    vi.mocked(heavyFolders).mockReset();
  });

  it("judges the command after the separator in the folder that an earlier cd leaves", () => {
    vi.mocked(heavyFolders).mockReturnValue([[], [`${ROOT}/tools/harness`]]);
    call("writer", "Bash", {
      command: "cd tools/harness && harness harness heavy-run -- cp ../x y",
    });

    expect(checkDelivery).toHaveBeenCalledWith(
      "writer",
      false,
      "Bash",
      { command: "cp ../x y" },
      { root: ROOT, cwd: `${ROOT}/tools/harness` },
    );
  });

  it("judges a heavy run after a && cd only in the folder that cd leaves", () => {
    vi.mocked(heavyFolders).mockReturnValue([[], [`${ROOT}/tools/harness`]]);
    call("writer", "Bash", {
      command: "cd tools/harness && harness harness heavy-run -- cp ../x y",
    });

    expect(checkDelivery).not.toHaveBeenCalledWith(
      "writer",
      false,
      "Bash",
      { command: "cp ../x y" },
      { root: ROOT, cwd: ROOT },
    );
  });

  it("weighs the finding of each heavy run in one command, not only the first", () => {
    vi.mocked(heavyFolders).mockReturnValue([[ROOT], [ROOT]]);
    vi.mocked(checkDelivery).mockImplementation(
      (_role, _reporting, _tool, input) => {
        if (input["command"] === "rm x") {
          return hit("role-worktree", "outside");
        }
        if (input["command"] === "git push origin main") {
          return hit("role-no-merge", "a merge");
        }
        return null;
      },
    );

    call("writer", "Bash", {
      command:
        "harness harness heavy-run -- rm x && harness harness heavy-run -- git push origin main",
    });

    expect(weigh).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ rule: "role-worktree" }),
        expect.objectContaining({ rule: "role-no-merge" }),
      ]),
    );
  });

  it("refuses a heavy run whose folders heavyFolders cannot read", () => {
    vi.mocked(heavyFolders).mockReturnValue(undefined);

    call("writer", "Bash", {
      command: "cd tools && harness harness heavy-run -- ls ; cd .",
    });

    expect(weigh).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
      ]),
    );
  });
});
