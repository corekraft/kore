import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commandOf,
  firstPositional,
  scriptOf,
  splitSegments,
} from "../hook/index.js";
import { reachesCluster } from "./cluster.js";

vi.mock("../hook/index.js", () => ({
  commandOf: vi.fn(),
  firstPositional: vi.fn(),
  scriptOf: vi.fn(),
  splitSegments: vi.fn(),
}));

// The parser's answers for each command line: its segments as words, and the script a segment runs with -c.
const segmentsOf = new Map<string, string[][]>();
const scriptsOf = new Map<string, string>();

beforeEach(() => {
  vi.clearAllMocks();
  segmentsOf.clear();
  scriptsOf.clear();
  vi.mocked(splitSegments).mockImplementation(
    (command) => segmentsOf.get(command) ?? [],
  );
  vi.mocked(commandOf).mockImplementation((words) => ({
    name: words[0] ?? "",
    args: words.slice(1),
  }));
  vi.mocked(firstPositional).mockImplementation((args) => args[0]);
  vi.mocked(scriptOf).mockImplementation((words) =>
    scriptsOf.get(words.join(" ")),
  );
});

describe("reachesCluster names a command that reaches a cluster", () => {
  it.each([
    ["kubectl get pods", ["kubectl", "get", "pods"]],
    ["helm upgrade kore ./chart", ["helm", "upgrade", "kore", "./chart"]],
    ["k3d cluster create kore", ["k3d", "cluster", "create", "kore"]],
    ["tofu apply", ["tofu", "apply"]],
    ["kind create cluster", ["kind", "create", "cluster"]],
    ["kore local up", ["kore", "local", "up"]],
    ["kore local status", ["kore", "local", "status"]],
  ])("refuses %s", (command, words) => {
    segmentsOf.set(command, [words]);
    expect(reachesCluster(command)).toBe(true);
  });

  it("refuses a command whose cluster tool is in a later segment of the line", () => {
    segmentsOf.set("npm run test && kubectl get ns", [
      ["npm", "run", "test"],
      ["kubectl", "get", "ns"],
    ]);
    expect(reachesCluster("npm run test && kubectl get ns")).toBe(true);
  });

  it("refuses a command a shell runs with -c when that script reaches a cluster", () => {
    segmentsOf.set("bash -c 'kubectl get pods'", [
      ["bash", "-c", "kubectl get pods"],
    ]);
    scriptsOf.set("bash -c kubectl get pods", "kubectl get pods");
    segmentsOf.set("kubectl get pods", [["kubectl", "get", "pods"]]);
    expect(reachesCluster("bash -c 'kubectl get pods'")).toBe(true);
  });
});

describe("reachesCluster allows a command that reaches no cluster", () => {
  it.each([
    [
      "npm --prefix tools/harness exec vitest run",
      ["npm", "--prefix", "tools/harness", "exec"],
    ],
    [
      "node skills/bin/harness.mjs pr check 5",
      ["node", "skills/bin/harness.mjs", "pr", "check", "5"],
    ],
    ["git status --short", ["git", "status", "--short"]],
    ["kore-docs check", ["kore-docs", "check"]],
    ["kore check", ["kore", "check"]],
  ])("allows %s", (command, words) => {
    segmentsOf.set(command, [words]);
    expect(reachesCluster(command)).toBe(false);
  });

  it("allows a cluster tool named only as an argument, since only the command's name counts", () => {
    segmentsOf.set("grep kubectl tools/harness/src/hook/guard-commands.ts", [
      ["grep", "kubectl", "tools/harness/src/hook/guard-commands.ts"],
    ]);
    expect(
      reachesCluster("grep kubectl tools/harness/src/hook/guard-commands.ts"),
    ).toBe(false);
  });
});
