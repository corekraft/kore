import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { addsSource } from "./none-files.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({
  isTooling: (f: { path: string }) => f.path.startsWith("tools/harness/"),
}));
vi.mock("./charter-paths.js", () => ({ isCharterPath: () => false }));
vi.mock("./none-files.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-files.js")>()),
  addsSource: vi.fn(),
  unreadable: vi.fn(() => false),
}));

const none = (files: ChangedFile[]) => hintsFor("none", files, [], []);

const withStatus = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({ ...changed, status });

beforeEach(() => {
  vi.mocked(addsSource).mockReturnValue(false);
});

describe("hintsFor none names the added, copied or renamed files that the added-source check picks", () => {
  it("names each added file the check picks, and no other", () => {
    vi.mocked(addsSource).mockImplementation(
      (f) =>
        f.path === "tools/kore/src/route.spec.handler.ts" ||
        f.path === ".claude/agents/new-role.md",
    );
    expect(
      none([
        withStatus(file("tools/kore/src/route.spec.handler.ts"), "added"),
        withStatus(file(".claude/agents/new-role.md"), "added"),
        withStatus(file("docs/new-note.md"), "added"),
      ]).addedSourceFiles,
    ).toEqual([
      "tools/kore/src/route.spec.handler.ts",
      ".claude/agents/new-role.md",
    ]);
  });

  it("names a renamed file the check picks, by its new path", () => {
    vi.mocked(addsSource).mockReturnValue(true);
    expect(
      none([
        withStatus(
          file(
            "tools/harness/src/judge/moved.ts",
            [[add("export const extra = 1;")]],
            "tools/harness/src/judge/was.ts",
          ),
          "renamed",
        ),
      ]).addedSourceFiles,
    ).toEqual(["tools/harness/src/judge/moved.ts"]);
  });

  it("names nothing when the added-source check passes every changed file", () => {
    expect(
      none([withStatus(file("docs/new-note.md"), "added")]).addedSourceFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: tooling that acts outside the repository is named", () => {
  it("names a tooling file that adds a process spawn", () => {
    expect(
      none([
        file("tools/harness/src/judge/poster.ts", [
          [add('const out = execFileSync("gh", ["issue", "list"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/poster.ts"]);
  });

  it("names a tooling file that adds a network call", () => {
    expect(
      none([
        file("tools/harness/src/judge/fetch-it.ts", [
          [add("const body = await fetch(url);")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/fetch-it.ts"]);
  });

  it("names a tooling file that reads the home directory", () => {
    expect(
      none([
        file("tools/harness/src/judge/home.ts", [
          [add("const dir = homedir();")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/home.ts"]);
  });
});

describe("hintsFor none: a support, live or testing file that acts outside the repository is named", () => {
  it("names a support file that starts a command through the runner", () => {
    expect(
      none([
        file("tools/harness/src/cli/products-support.ts", [
          [add('await deps.runner.run("gh", ["pr", "merge", "1"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/cli/products-support.ts"]);
  });

  it("names a live helper that spawns a process", () => {
    expect(
      none([
        file("tools/harness/src/judge/probe.live.ts", [
          [add('const out = execFileSync("gh", ["pr", "list"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/probe.live.ts"]);
  });

  it("names a file under testing/ that reads the home directory", () => {
    expect(
      none([
        file("tools/harness/testing/home.ts", [
          [add("const dir = homedir();")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/testing/home.ts"]);
  });
});

describe("hintsFor none: each call form the outside-call check reads is named", () => {
  it("names a call to the run() helper, which starts gh", () => {
    expect(
      none([
        file("tools/harness/src/judge/merge-it.ts", [
          [add('await run(context, root, ["pr", "merge", "1"], 1);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/merge-it.ts"]);
  });

  it("names a removal of an absolute path", () => {
    expect(
      none([
        file("tools/harness/src/judge/clean.ts", [
          [add('await rm("/var/lib/kore/cache", { recursive: true });')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/clean.ts"]);
  });

  it("names an import of node:http2", () => {
    expect(
      none([
        file("tools/harness/src/judge/h2.ts", [
          [add('import { connect } from "node:http2";')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/h2.ts"]);
  });

  it("names an import of https without the node: prefix", () => {
    expect(
      none([
        file("tools/harness/src/judge/secure.ts", [
          [add('import { request } from "https";')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/secure.ts"]);
  });

  it("names a destructure of HOME from process.env", () => {
    expect(
      none([
        file("tools/harness/src/judge/where.ts", [
          [add("const { HOME } = process.env;")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/where.ts"]);
  });

  it("leaves out a destructure of another variable from process.env", () => {
    expect(
      none([
        file("tools/harness/src/judge/ci.ts", [
          [add("const { CI } = process.env;")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });
});

describe("hintsFor none: tooling that calls out through the runner, gh or api is named", () => {
  it("names a tooling file that starts a command through the runner", () => {
    expect(
      none([
        file("tools/harness/src/judge/post.ts", [
          [add('await deps.runner.run("gh", ["issue", "close"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/post.ts"]);
  });

  it("names a tooling file that calls the gh helper or the api reader", () => {
    expect(
      none([
        file("tools/harness/src/judge/read.ts", [
          [add('await gh(ctx, ["pr"]);')],
        ]),
        file("tools/harness/src/judge/api.ts", [[add("await api(args);")]]),
      ]).externalPaths,
    ).toEqual([
      "tools/harness/src/judge/read.ts",
      "tools/harness/src/judge/api.ts",
    ]);
  });

  it("leaves out a markdown doc whose added line names a call, since no doc runs", () => {
    expect(
      none([
        file("docs/guides/net.md", [
          [add("Call fetch or spawn from the runner.")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });

  it("leaves out a tooling file that adds only in-repository logic", () => {
    expect(
      none([
        file("tools/harness/src/judge/pure.ts", [
          [add("export const total = items.length;")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });

  it("leaves out a test that mocks a spawn, since no test ships", () => {
    expect(
      none([
        file("tools/harness/src/judge/poster.spec.ts", [
          [add('const out = execFileSync("gh", ["issue", "list"]);')],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });
});
