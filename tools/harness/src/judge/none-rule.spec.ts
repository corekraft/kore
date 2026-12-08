import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import {
  isRuleSource,
  noneRuleOf,
  ruleFilesOf,
  ruleHashOf,
} from "./none-rule.js";

const ROOT = "/repo";
const JUDGE = `${ROOT}/tools/harness/src/judge`;

function fakeFs(files: Record<string, string>): FileSystem {
  return {
    readFile: async (path: string) => {
      const text = files[path];
      if (text === undefined) {
        throw new Error(`no such file ${path}`);
      }
      return text;
    },
    readdir: async (dir: string) =>
      Object.keys(files)
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1))
        .filter((name) => !name.includes("/")),
  } as unknown as FileSystem;
}

function judgeFiles(names: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(names).map(([name, text]) => [`${JUDGE}/${name}`, text]),
  );
}

const BASE = {
  "charter-paths.ts": "export const a = 1;",
  "tooling.ts": "export const b = 1;",
  "proof-at-base.ts": "export const c = 1;",
  "diff.ts": "export const d = 1;",
  "hostname-claims-tree.ts": "export const e = 1;",
  "none-replay-run.ts": "export const f = 1;",
  "pr-read.ts": "export const g = 1;",
  "checks.ts": "export const h = 1;",
  "hints.ts": "export const i = 1;",
  "charter-paths.spec.ts": "it('a', () => {});",
};

describe("isRuleSource: every judge TypeScript file but a spec or test is a source of the rule", () => {
  it("counts a TypeScript source", () => {
    expect(isRuleSource("charter-paths.ts")).toBe(true);
  });

  it("leaves out a spec or test file", () => {
    expect(isRuleSource("charter-paths.spec.ts")).toBe(false);
    expect(isRuleSource("pr-read.test.ts")).toBe(false);
  });

  it("leaves out a file that is not TypeScript", () => {
    expect(isRuleSource("README.md")).toBe(false);
  });
});

describe("ruleFilesOf: each source is hashed by its own name", () => {
  it("names every source in the judge folder, and no spec", async () => {
    expect(
      Object.keys(await ruleFilesOf(fakeFs(judgeFiles(BASE)), ROOT)),
    ).toEqual(
      Object.keys(BASE)
        .filter((name) => !name.endsWith(".spec.ts"))
        .sort(),
    );
  });
});

describe("noneRuleOf: a change to any source that decides a none match voids the rule", () => {
  for (const name of Object.keys(BASE).filter((n) => !n.endsWith(".spec.ts"))) {
    it(`changes when ${name} changes`, async () => {
      const before = await noneRuleOf(fakeFs(judgeFiles(BASE)), ROOT);
      const after = await noneRuleOf(
        fakeFs(judgeFiles({ ...BASE, [name]: "export const z = 9;" })),
        ROOT,
      );
      expect(after).not.toEqual(before);
    });
  }

  it("does not change when a spec file changes, since no spec decides a match", async () => {
    const before = await noneRuleOf(fakeFs(judgeFiles(BASE)), ROOT);
    const after = await noneRuleOf(
      fakeFs(
        judgeFiles({ ...BASE, "charter-paths.spec.ts": "it('z', () => {});" }),
      ),
      ROOT,
    );
    expect(after).toEqual(before);
  });

  it("changes when a new source is added to the judge folder", async () => {
    const before = await noneRuleOf(fakeFs(judgeFiles(BASE)), ROOT);
    const after = await noneRuleOf(
      fakeFs(judgeFiles({ ...BASE, "new-rule.ts": "export {};" })),
      ROOT,
    );
    expect(after).not.toEqual(before);
  });

  it("is the same hash that ruleHashOf gives for the same files", async () => {
    const files = await ruleFilesOf(fakeFs(judgeFiles(BASE)), ROOT);
    expect(await noneRuleOf(fakeFs(judgeFiles(BASE)), ROOT)).toEqual(
      ruleHashOf(files),
    );
  });
});
