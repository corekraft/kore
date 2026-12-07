import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDelivery } from "./guard-role-delivery.js";
import { checkPage } from "./guard-role-page.js";
import { checkProtected } from "./guard-role-protected.js";
import { READ_ONLY_ROLES } from "./guard-roles.js";
import { checkRole } from "./guard-role.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-role-page.js");
vi.mock("./guard-role-protected.js");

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

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
  vi.mocked(checkPage).mockReturnValue(null);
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

describe("checkRole: the decision-page role (issue 3479)", () => {
  it("routes the decision-page role's tool calls to the page checker, with its worktree", () => {
    const page = hit("role-page-git", "a git commit");
    vi.mocked(checkPage).mockReturnValue(page);

    expect(
      checkRole("decision-page", "Bash", { command: "git commit -m x" }, ROOT, {
        cwd: "/repo/sub",
      }),
    ).toBe(page);
    expect(checkPage).toHaveBeenCalledWith(
      "Bash",
      { command: "git commit -m x" },
      { root: ROOT, cwd: "/repo/sub" },
    );
  });

  it("keeps the protected-path finding ahead of the page checker", () => {
    const secretHit = hit("secret-path", "a host secret");
    vi.mocked(checkProtected).mockReturnValue(secretHit);

    expect(
      checkRole("decision-page", "Read", { file_path: ".env" }, ROOT),
    ).toBe(secretHit);
    expect(checkPage).not.toHaveBeenCalled();
  });

  it.each(["reader", "writer", "judge", "researcher"])(
    "never sends the %s role to the page checker",
    (role) => {
      call(role, "Bash", { command: "git commit -m x" });

      expect(checkPage).not.toHaveBeenCalled();
    },
  );
});
