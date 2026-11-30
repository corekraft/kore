import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDelivery } from "./guard-role-delivery.js";
import { checkProtected } from "./guard-role-protected.js";
import { checkReadOnlyBash } from "./guard-role-shell.js";
import { readOnly, replNotRead } from "./guard-role-writes.js";
import { checkRole } from "./guard-role.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-role-protected.js");
vi.mock("./guard-role-shell.js");
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  readOnly: vi.fn(),
  replNotRead: vi.fn(),
}));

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
  vi.mocked(readOnly).mockImplementation((what) =>
    hit("role-read-only", `${what} changes files`),
  );
  vi.mocked(replNotRead).mockReturnValue(hit("role-read-only", "REPL"));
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
  it("refuses every write tool from a read-only role", () => {
    expect(call("reader", "Edit", { file_path: "a.md" })).toMatchObject({
      rule: "role-read-only",
    });
  });

  it("refuses the REPL from a read-only role", () => {
    expect(call("reader", "REPL", { code: "1" })).toMatchObject({
      rule: "role-read-only",
    });
  });

  it("hands a read-only role's Bash command to the read-only shell check, with its role", () => {
    const shellHit = hit("role-read-only", "a write");
    vi.mocked(checkReadOnlyBash).mockReturnValue(shellHit);

    expect(call("reader", "Bash", { command: "tee out" })).toBe(shellHit);
    expect(checkReadOnlyBash).toHaveBeenCalledWith("reader", "tee out");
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
  ])("refuses every write tool from the factory role %s", (role) => {
    expect(call(role, "Write", { file_path: "a.md" })).toMatchObject({
      rule: "role-read-only",
    });
  });

  it("hands a factory role's Bash command to the read-only shell check", () => {
    call("evidence-freshness", "Bash", { command: "cat a" });
    expect(checkReadOnlyBash).toHaveBeenCalledWith(
      "evidence-freshness",
      "cat a",
    );
  });

  it("leaves the advisor unbounded while factory-roles is off, as the live advisor runs today", () => {
    expect(call("advisor", "Write", { file_path: "a.md" })).toBeNull();
    expect(call("advisor", "Bash", { command: "echo x > a" })).toBeNull();
    expect(checkProtected).not.toHaveBeenCalled();
    expect(checkReadOnlyBash).not.toHaveBeenCalled();
  });

  it("bounds the advisor as a read-only role while factory-roles is on", () => {
    const on = { factoryRoles: true };
    expect(
      checkRole("advisor", "Write", { file_path: "a.md" }, ROOT, on),
    ).toMatchObject({ rule: "role-read-only" });
    checkRole("advisor", "Bash", { command: "cat a" }, ROOT, on);
    expect(checkReadOnlyBash).toHaveBeenCalledWith("advisor", "cat a");
  });
});
