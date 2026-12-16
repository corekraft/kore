import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { FakeRunner } from "../testing/index.js";
import { overlaysOf, touchedOverlays } from "./overlays.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const ENVIRONMENTS = ["common", "local", "managed-example", "vps"];
const MERGE_BASE = "1111222233334444555566667777888899990000";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const HEAD_TREE = [
  "infra/environments/common",
  "infra/environments/local",
  "infra/environments/vps",
].join("\n");

describe("overlaysOf names the environment overlays a change touches", () => {
  it("names the environment each changed path under infra/environments lies in", () => {
    expect(
      overlaysOf(
        [
          "infra/environments/local/values/x.yaml",
          "infra/environments/vps/environment.yaml",
        ],
        ENVIRONMENTS,
      ),
    ).toEqual(["local", "vps"]);
  });

  it("names each environment once, in order, however many of its paths changed", () => {
    expect(
      overlaysOf(
        [
          "infra/environments/vps/a.yaml",
          "infra/environments/local/a.yaml",
          "infra/environments/vps/b.yaml",
        ],
        ENVIRONMENTS,
      ),
    ).toEqual(["local", "vps"]);
  });

  it("touches every environment when a shared common value changes", () => {
    expect(
      overlaysOf(
        ["infra/environments/common/values/external-dns.yaml"],
        ENVIRONMENTS,
      ),
    ).toEqual(["local", "managed-example", "vps"]);
  });

  it("names an environment a change removed, which is no longer in the head", () => {
    expect(
      overlaysOf(["infra/environments/retired/env.yaml"], ENVIRONMENTS),
    ).toEqual(["retired"]);
  });

  it("ignores a file that sits directly under infra/environments, which is no overlay", () => {
    expect(
      overlaysOf(["infra/environments/schema.json"], ENVIRONMENTS),
    ).toEqual([]);
  });

  it("ignores paths outside infra/environments, and names no overlay when none is changed", () => {
    expect(
      overlaysOf(["infra/charts/x/values.yaml", "README.md"], ENVIRONMENTS),
    ).toEqual([]);
  });
});

describe("touchedOverlays names a change's overlays from git", () => {
  it("lists the paths under infra/environments that change between the merge base and the head", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "diff",
        result: { stdout: "infra/environments/local/values/x.yaml\n" },
      },
      {
        match: (command, args) => command === "git" && args[0] === "ls-tree",
        result: { stdout: HEAD_TREE },
      },
    ]);

    const touched = await touchedOverlays(runner, {
      root: ROOT,
      mergeBase: MERGE_BASE,
      head: HEAD,
    });

    expect(touched).toEqual(["local"]);
    expect(runner.calls[0]).toMatchObject({
      command: "git",
      args: [
        "diff",
        "--name-only",
        MERGE_BASE,
        HEAD,
        "--",
        "infra/environments",
      ],
      options: { cwd: ROOT },
    });
    expect(runner.calls[1]).toMatchObject({
      command: "git",
      args: ["ls-tree", "-d", "--name-only", HEAD, "infra/environments/"],
      options: { cwd: ROOT },
    });
  });

  it("touches every head environment when the shared common values change", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "diff",
        result: { stdout: "infra/environments/common/values/a.yaml\n" },
      },
      {
        match: (command, args) => command === "git" && args[0] === "ls-tree",
        result: { stdout: HEAD_TREE },
      },
    ]);

    expect(
      await touchedOverlays(runner, {
        root: ROOT,
        mergeBase: MERGE_BASE,
        head: HEAD,
      }),
    ).toEqual(["local", "vps"]);
  });
});

describe("touchedOverlays refuses, naming the cause, when git cannot say", () => {
  it("refuses when the change cannot be listed", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "diff",
        result: { code: 128, stderr: "fatal: bad revision" },
      },
    ]);

    const failure = touchedOverlays(runner, {
      root: ROOT,
      mergeBase: MERGE_BASE,
      head: HEAD,
    });

    await expect(failure).rejects.toThrow(JudgeError);
    await expect(failure).rejects.toThrow(/fatal: bad revision/);
  });

  it("refuses when the head's environments cannot be listed", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "ls-tree",
        result: { code: 128, stderr: "fatal: not a tree" },
      },
    ]);

    await expect(
      touchedOverlays(runner, {
        root: ROOT,
        mergeBase: MERGE_BASE,
        head: HEAD,
      }),
    ).rejects.toThrow(/fatal: not a tree/);
  });
});
