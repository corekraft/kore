import { describe, expect, it, vi } from "vitest";
import { LoopLanding } from "./tick-loop-landing.js";
import type { ProvenProof } from "./tick-loop-report.js";

vi.mock("./tick-cli.js", () => ({
  TICK_COMMAND: "orchestrate tick",
  TICK_ENV: { KORE_ROLE: "tick" },
}));
vi.mock("../sender/index.js", () => ({
  senderFrom: vi.fn(() => ({ command: "orchestrate tick" })),
  formatSender: vi.fn(() => "sender: line"),
}));
vi.mock("./harness-cli.js", () => ({
  HarnessCliError: class extends Error {},
}));

const TREE = "/main/.claude/worktrees/loop-proof-land-otlp-20261204";

const PROOF: ProvenProof = {
  result: "confirmed",
  idea: "0054",
  commit: "a".repeat(40),
  evidence: "run 7",
  summary: "served",
};

function setup(answer: (line: string) => { code?: number; stdout?: string }) {
  const run = vi.fn((command: string, args: string[]) =>
    Promise.resolve({
      code: 0,
      stdout: "",
      stderr: "boom",
      ...answer([command, ...args].join(" ")),
    }),
  );
  const lines = () =>
    run.mock.calls.map(([command, args]) => [command, ...args].join(" "));
  return { run, lines, landing: new LoopLanding({ run } as never, "/main") };
}

const ok = (line: string) =>
  line.includes("pr open") ? { stdout: "note\nhttps://x/pull/9\n" } : {};

const land = (
  landing: LoopLanding,
  proof: ProvenProof = PROOF,
  activate = true,
) => landing.land({ flag: "otlp", day: "20261204", proof, activate });

describe("LoopLanding.land", () => {
  it("records and activates in local in its own worktree, then opens the PR", async () => {
    const { run, lines, landing } = setup(ok);

    await land(landing);

    const all = lines();
    expect(all[0]).toBe(
      `git worktree add -b loop-proof-land-otlp-20261204 ${TREE} ${PROOF.commit}`,
    );
    const at = (part: string) => all.findIndex((line) => line.includes(part));
    expect(all[at("outcome record")]).toContain(
      "--source live-run --result confirmed --flag otlp --environment local",
    );
    expect(at("outcome record")).toBeLessThan(at("flag activate"));
    expect(all[at("flag activate")]).toContain(
      "flag activate otlp --environment local",
    );
    expect(at("git commit")).toBeLessThan(at("git push"));
    expect(all[at("pr open")]).toContain("--issue 3277");
    expect(all[at("pr open")]).not.toContain("--closes");
    expect(at("pr open")).toBeLessThan(at("--add-label shape:activation"));
    expect(at("--add-label")).toBeLessThan(at("pr evidence 9 --run"));
    expect(all[at("pr open")]).not.toContain("--run");
    expect(all).toContain("gh pr edit 9 --add-label shape:activation");
    expect(all.at(-1)).toBe(`git worktree remove --force ${TREE}`);
    const inTree = run.mock.calls.filter(([command]) => command === "node");
    expect(inTree.map((call) => (call as unknown[])[2])).toEqual(
      inTree.map(() => ({ cwd: TREE, env: { KORE_ROLE: "tick" } })),
    );
  });

  it.each([
    ["a refuted proof", { ...PROOF, result: "refuted" as const }, true],
    ["a landing told not to activate", PROOF, false],
  ])("never activates for %s", async (_name, proof, activate) => {
    const { lines, landing } = setup(ok);

    await land(landing, proof, activate);

    expect(lines().join("\n")).not.toContain("flag activate");
    expect(lines().join("\n")).not.toContain("shape:activation");
    expect(lines().join("\n")).toContain("outcome record");
  });

  it("passes the flagged path to the record", async () => {
    const { lines, landing } = setup(ok);

    await land(landing, { ...PROOF, path: "up" });

    expect(lines().join("\n")).toContain("--path up");
  });

  it("stops at the first refused step and names it with its reason", async () => {
    const { lines, landing } = setup((line) =>
      line.includes("outcome record") ? { code: 1 } : {},
    );

    await expect(land(landing)).rejects.toThrow(
      /outcome record.*boom[\s\S]*kept in .*git worktree remove/,
    );
    expect(lines().join("\n")).not.toContain("flag activate");
    expect(lines().join("\n")).not.toContain("git push");
    expect(lines().join("\n")).not.toContain("worktree remove");
  });
});

describe("LoopLanding when no worktree can be made", () => {
  it("says none was made, and runs nothing more", async () => {
    const { run, landing } = setup(() => ({ code: 1 }));

    await expect(land(landing)).rejects.toThrow(/No landing worktree was made/);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("LoopLanding.pending", () => {
  it("names the flags with an open landing PR or a kept landing worktree", async () => {
    const { landing } = setup((line) =>
      line.startsWith("gh pr list")
        ? {
            stdout: JSON.stringify([
              { headRefName: "loop-proof-land-otlp-20261203" },
              { headRefName: "issue-1" },
            ]),
          }
        : { stdout: "branch refs/heads/loop-proof-land-openbao-20261202\n" },
    );

    expect(await landing.pending()).toEqual(["otlp", "openbao"]);
  });
});

describe("LoopLanding after the pull request is open", () => {
  it("reports a worktree it cannot remove, without failing the landing", async () => {
    const { landing } = setup((line) =>
      line.includes("worktree remove") ? { code: 1 } : ok(line),
    );

    await expect(land(landing)).resolves.toContain(
      `git worktree remove --force ${TREE}`,
    );
  });
});

describe("LoopLanding errors outside a landing", () => {
  it.each([
    ["pending", (l: LoopLanding) => l.pending()],
    ["fileFailure", (l: LoopLanding) => l.fileFailure("otlp", "c", "r")],
  ])("names the fix when %s cannot run a command", async (_name, act) => {
    const { landing } = setup(() => ({ code: 1 }));

    await expect(act(landing)).rejects.toThrow(
      /boom[\s\S]*gh auth status[\s\S]*rerun orchestrate tick/,
    );
  });
});

describe("LoopLanding.fileFailure", () => {
  it("files one issue that names the cause and links the run", async () => {
    const { run, landing } = setup((line) =>
      line.includes("issue list") ? { stdout: "[]" } : {},
    );

    await landing.fileFailure("otlp", "waited on the gateway", "run 7");

    const create = run.mock.calls[1]?.[1] ?? [];
    expect(create.slice(0, 4)).toEqual([
      "issue",
      "create",
      "--title",
      "Live proof failed: otlp",
    ]);
    expect(create.at(-1)).toContain("waited on the gateway");
    expect(create.at(-1)).toContain("Run: run 7");
    expect(create.at(-1)).toMatch(/^sender: line\n/);
  });

  it("files no second issue while one with that title is open", async () => {
    const { run, landing } = setup(() => ({
      stdout: JSON.stringify([{ title: "Live proof failed: otlp" }]),
    }));

    await landing.fileFailure("otlp", "again", "run 8");

    expect(run).toHaveBeenCalledTimes(1);
  });
});
