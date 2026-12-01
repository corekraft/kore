import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDelivery } from "./guard-role-delivery.js";
import { checkProtected } from "./guard-role-protected.js";
import { checkReadOnlyBash } from "./guard-role-shell.js";
import { READ_ONLY_ROLES } from "./guard-roles.js";
import { checkRole } from "./guard-role.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-role-protected.js");
vi.mock("./guard-role-shell.js");

const ROOT = "/repo";

/** A block finding, as the verdict helpers build one. */
const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});

/** Runs one tool call as the host does, for a role with no protected finding. */
const call = (
  role: unknown,
  tool: string,
  input: Record<string, unknown>,
  cwd?: string,
) => checkRole(role, tool, input, ROOT, { cwd: cwd ?? ROOT });

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
  vi.mocked(checkReadOnlyBash).mockReturnValue(null);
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
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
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

  it("never hands a read-only role's Bash command to the read-only shell check", () => {
    vi.mocked(checkReadOnlyBash).mockReturnValue(
      hit("role-read-only", "a write"),
    );

    expect(call("reader", "Bash", { command: "tee out" })).toBeNull();
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
  });

  it.each([
    "for f in a; do cat $f; done",
    "git fetch origin pull/1/head",
    "hc run --help",
    "harness session report <<'EOF'\nhello\nEOF",
  ])("lets a reader run %j in Bash", (command) => {
    vi.mocked(checkReadOnlyBash).mockReturnValue(
      hit("role-read-only", "a write"),
    );

    expect(call("reader", "Bash", { command })).toBeNull();
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
  });

  it.each(READ_ONLY_ROLES)(
    "lets the read-only role %s run a for loop in Bash",
    (role) => {
      vi.mocked(checkReadOnlyBash).mockReturnValue(
        hit("role-read-only", "a write"),
      );

      expect(
        call(role, "Bash", { command: "for f in a; do cat $f; done" }),
      ).toBeNull();
      expect(checkReadOnlyBash).not.toHaveBeenCalled();
    },
  );

  it("still returns a read-only role's protected-path finding", () => {
    const secretHit = hit("secret-path", "a host secret");
    vi.mocked(checkProtected).mockReturnValue(secretHit);

    expect(call("reader", "Read", { file_path: ".env" })).toBe(secretHit);
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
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

  it("does not hand a factory role's Bash command to the read-only shell check", () => {
    expect(call("evidence-freshness", "Bash", { command: "cat a" })).toBeNull();
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
  });

  it("leaves the advisor unbounded by the read-only rules", () => {
    expect(
      checkRole("advisor", "Write", { file_path: "a.md" }, ROOT),
    ).toBeNull();
    expect(checkRole("advisor", "Bash", { command: "cat a" }, ROOT)).toBeNull();
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
  });
});
