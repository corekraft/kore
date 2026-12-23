import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsOf } from "./precheck-pattern.js";
import { add, ctx, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./tooling.js")>()),
  isTooling: () => false,
}));

const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const HEAD = "2222222";
const VIEW = { baseSha: "1111111", headSha: HEAD, body: "" };

const FLAG = "agent-runtime.substrate";
const MANIFEST = "apps/agent-runtime/flags.yaml";
const NONPROD_FLAGS = "infra/environments/nonprod/flags/agent-runtime.json";
const SOURCE = "apps/agent-runtime/src/main/kotlin/dev/kore/Adapter.kt";
const TEST_SOURCE =
  "apps/agent-runtime/src/test/kotlin/dev/kore/AdapterTest.kt";

const manifest = (...names: string[]) =>
  JSON.stringify({
    service: "agent-runtime",
    flags: names.map((name) => ({ name, default: false })),
  });

interface Repository {
  base?: Record<string, string>;
  head?: Record<string, string>;
}

const notFound = () => new Error("gh: Not Found (HTTP 404)");

function apiOf({ base = {}, head = base }: Repository) {
  const trees: Record<string, Record<string, string>> = {
    [MERGE_BASE]: {
      "infra/environments/nonprod/environment.yaml": '{"features":{}}',
      ...base,
    },
    [HEAD]: head,
  };
  const namesIn = (sha: string, folder: string) => [
    ...new Set(
      Object.keys(trees[sha] ?? {})
        .filter((path) => path.startsWith(`${folder}/`))
        .map((path) => path.slice(folder.length + 1).split("/")[0] ?? ""),
    ),
  ];
  const listed = (folder: string, jq: string): string => {
    const names = namesIn(MERGE_BASE, folder);
    if (folder === "apps" || folder === "infra/environments") {
      return names.join("\n");
    }
    const only = /\.name == "([^"]+)"/.exec(jq)?.[1];
    return names
      .filter((name) => only === undefined || name === only)
      .map((name) => `${folder}/${name}`)
      .join("\n");
  };
  return vi.fn(async (args: readonly string[]) => {
    const resource = args.find((arg) => arg.startsWith("repos/")) ?? "";
    if (resource.includes("/compare/")) {
      return `${MERGE_BASE}\n`;
    }
    const [, path = "", sha = ""] =
      /contents\/([^?]*)\?ref=(.*)$/.exec(resource) ?? [];
    const jq = args[args.indexOf("--jq") + 1] ?? "";
    if (args.includes("--jq")) {
      return listed(path, jq);
    }
    const text = trees[sha]?.[path];
    if (text === undefined) {
      throw notFound();
    }
    return text;
  });
}

const naming = (path: string, flag: string) =>
  file(path, [
    [ctx("class Adapter {"), add(`const val SUBSTRATE = "${flag}"`)],
  ]);

async function judged(repository: Repository, files: ChangedFile[]) {
  const hints = await hintsOf(
    "feature-flagged",
    apiOf(repository),
    REPO,
    VIEW,
    files,
  );
  return assess("feature-flagged", hints, files);
}

describe("a feature-flagged change behind a flag that an app declares in its flags.yaml", () => {
  it("passes when the code names a flag that is off", async () => {
    const verdict = await judged({ base: { [MANIFEST]: manifest(FLAG) } }, [
      naming(SOURCE, FLAG),
    ]);
    expect(verdict.patternMismatch).toBeUndefined();
  });

  it("is refused when an environment turns the flag on", async () => {
    const on = JSON.stringify({ flags: { [FLAG]: true } });
    const verdict = await judged(
      { base: { [MANIFEST]: manifest(FLAG), [NONPROD_FLAGS]: on } },
      [naming(SOURCE, FLAG)],
    );
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });

  it("is refused when no file declares the flag the code names", async () => {
    const verdict = await judged({ base: { [MANIFEST]: manifest(FLAG) } }, [
      naming(SOURCE, "agent-runtime.unknown"),
    ]);
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });

  it("is refused when the code does not name the flag", async () => {
    const verdict = await judged({ base: { [MANIFEST]: manifest(FLAG) } }, [
      file(SOURCE, [[add("val timeout = 30")]]),
    ]);
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });

  it.each([
    ["a test of an app", TEST_SOURCE],
    ["a Python test of an app", "apps/agent-runtime/image/test_relay.py"],
    ["the flag file", MANIFEST],
  ])("is refused when only %s names the flag", async (_case, path) => {
    const verdict = await judged({ base: { [MANIFEST]: manifest(FLAG) } }, [
      naming(path, FLAG),
    ]);
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });

  it("passes when the same change declares the flag and names it", async () => {
    const verdict = await judged(
      { base: {}, head: { [MANIFEST]: manifest(FLAG) } },
      [naming(SOURCE, FLAG), file(MANIFEST, [[add(`"name": "${FLAG}",`)]])],
    );
    expect(verdict.patternMismatch).toBeUndefined();
  });

  it("is refused when the change removes the declaration of the flag", async () => {
    const verdict = await judged(
      {
        base: { [MANIFEST]: manifest(FLAG) },
        head: { [MANIFEST]: manifest() },
      },
      [naming(SOURCE, FLAG), file(MANIFEST, [[ctx("{")]])],
    );
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });

  const turnedOn = manifest(FLAG).replace('"default":false', '"default":true');

  it.each([
    ["is on at both sides", turnedOn, turnedOn],
    ["is new and on", manifest(), turnedOn],
    ["is turned on by the change", manifest(FLAG), turnedOn],
    ["is turned off by the change", turnedOn, manifest(FLAG)],
  ])("is refused when the default %s", async (_case, before, after) => {
    const verdict = await judged(
      { base: { [MANIFEST]: before }, head: { [MANIFEST]: after } },
      [naming(SOURCE, FLAG), file(MANIFEST, [[ctx("{")]])],
    );
    expect(verdict.patternMismatch).toContain("reads no declared flag");
  });
});

describe("an app flag file that the check cannot read", () => {
  it("says to fix an unreadable flag file on the base branch first", async () => {
    await expect(
      judged({ base: { [MANIFEST]: "service: agent-runtime" } }, [
        naming(SOURCE, FLAG),
      ]),
    ).rejects.toThrow(
      `${MANIFEST} at ${MERGE_BASE}, the merge base, is not a JSON object with a flags list, so its flags cannot be read. Write it in JSON syntax with a flags list on the base branch first, then merge that branch and rerun.`,
    );
  });

  it("says to fix an unreadable flag file of the change in the change", async () => {
    await expect(
      judged({ base: {}, head: { [MANIFEST]: "{}" } }, [
        naming(SOURCE, FLAG),
        file(MANIFEST, [[add("{}")]]),
      ]),
    ).rejects.toThrow(
      `${MANIFEST} at ${HEAD}, the head of the change, is not a JSON object with a flags list, so its flags cannot be read. Write it in JSON syntax with a flags list, commit, then rerun.`,
    );
  });
});
