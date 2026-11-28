import { beforeEach, describe, expect, it, vi } from "vitest";
import { spawnsReader } from "./guard-role-consult.js";
import { commandOf } from "./guard-shell.js";

vi.mock("./guard-shell.js");

const BUNDLE = "skills/bin/harness.mjs";
const spawn = (...rest: string[]) => [
  "node",
  BUNDLE,
  "session",
  "spawn",
  ...rest,
];

beforeEach(() => {
  // Fake shell: the first word is the command, the rest its arguments.
  vi.mocked(commandOf).mockImplementation((segment) => ({
    name: segment[0] ?? "",
    args: segment.slice(1),
  }));
});

describe("spawnsReader: the one spawn a consulting role may run", () => {
  it("accepts a reader spawn with a name and a brief", () => {
    expect(
      spawnsReader(
        spawn("--role", "reader", "--name", "x-reader", "--brief", "Find it"),
      ),
    ).toBe(true);
  });

  it("accepts the role given as --role=reader", () => {
    expect(spawnsReader(spawn("--role=reader", "--name", "x"))).toBe(true);
  });

  it.each(["writer", "judge", "advisor", "Reader"])(
    "refuses a spawn of the %s role",
    (role) => {
      expect(spawnsReader(spawn("--role", role, "--name", "x"))).toBe(false);
    },
  );

  it("refuses a spawn that names its role twice, so a second --role cannot swap the reader out", () => {
    expect(
      spawnsReader(
        spawn("--role", "reader", "--role", "writer", "--name", "x"),
      ),
    ).toBe(false);
  });

  it("refuses a spawn with no role", () => {
    expect(spawnsReader(spawn("--name", "x"))).toBe(false);
  });

  it.each([
    ["--worktree"],
    ["--branch", "b"],
    ["--model", "claude-opus-5-5"],
    ["--model=claude-opus-5-5"],
    ["--effort", "max"],
    ["--ledger", "/tmp/l"],
    ["--ledger=/tmp/l"],
  ])(
    "refuses a reader spawn that also passes %s, which a consult never needs",
    (...flag) => {
      expect(
        spawnsReader(spawn("--role", "reader", "--name", "x", ...flag)),
      ).toBe(false);
    },
  );

  it("refuses any other session command and any other program", () => {
    expect(
      spawnsReader(["node", BUNDLE, "session", "send", "--role", "reader"]),
    ).toBe(false);
    expect(
      spawnsReader([
        "node",
        "other.mjs",
        "session",
        "spawn",
        "--role",
        "reader",
      ]),
    ).toBe(false);
    expect(spawnsReader(["hc", "run", "--role", "reader"])).toBe(false);
  });
});
