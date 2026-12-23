import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Runner, RunOptions } from "../runtime/index.js";
import { HOLDING_REPOSITORY, Holding } from "./holding.js";

const COMMIT = "c".repeat(40);
const BASE = "a".repeat(40);
const BLOB = "d".repeat(40);
const MANIFEST_BLOB = "e".repeat(40);
const CONTENT = Buffer.from([0, 255, 10]);
const digest = createHash("sha256").update(CONTENT).digest("hex");
const written = { path: "bin/run", mode: "100755", sha256: digest };
const gone = { path: "old.txt", deleted: true };
const listed = (mode: string, blob: string, path: string) =>
  `${mode} blob ${blob}\t${path}\0`;

interface World {
  files?: unknown[];
  tree?: string;
  head?: string;
  content?: Buffer;
  ancestor?: number;
  held?: string;
  message?: string;
  escaped?: boolean;
}

function manifestText(files: unknown[], escaped: boolean): string {
  const text = JSON.stringify({ ticket: 7, base: BASE, files });
  return escaped ? text.replaceAll("-", "\\u002d") : text;
}

function answersOf({
  files = [written, gone],
  tree = listed("100755", BLOB, "files/bin/run"),
  head = COMMIT,
  content = CONTENT,
  held = listed("100644", BLOB, "old.txt"),
  message = "ticket 7\n",
  escaped = false,
}: World): Record<string, string> {
  return {
    [`cat-file commit ${COMMIT}`]: message,
    [`ls-tree -r -z --full-tree ${COMMIT}`]:
      listed("100644", MANIFEST_BLOB, "manifest.json") + tree,
    [`cat-file blob ${MANIFEST_BLOB}`]: manifestText(files, escaped),
    [`ls-remote ${HOLDING_REPOSITORY} refs/heads/ticket/7`]: `${head}\trefs/heads/ticket/7\n`,
    [`ls-tree -z ${BASE} -- old.txt`]: held,
    [`cat-file blob ${BLOB}`]: content.toString("base64"),
  };
}

function world(given: World = {}) {
  const calls: { args: string[]; options: RunOptions | undefined }[] = [];
  const answers = answersOf(given);
  const runner: Runner = {
    run(command, args, options) {
      if (command !== "git") {
        return Promise.resolve({ stdout: "", stderr: "", code: 0 });
      }
      const git = args.slice(args.indexOf("--literal-pathspecs") + 1);
      calls.push({ args: [...args], options });
      const code = git[0] === "merge-base" ? (given.ancestor ?? 0) : 0;
      const stdout = answers[git.join(" ")] ?? "";
      const stderr = code === 0 ? "" : "fatal: bad\n";
      return Promise.resolve({ stdout, stderr, code });
    },
  };
  return { holding: new Holding(runner, "/repo"), calls };
}

describe("Holding.check", () => {
  it("gives the ticket, the base and each entry with the object that holds it", async () => {
    const { holding, calls } = world();

    expect(await holding.check(COMMIT)).toEqual({
      commit: COMMIT,
      ticket: 7,
      base: BASE,
      entries: [{ path: "bin/run", mode: "100755", blob: BLOB }, gone],
    });
    expect(calls[0]?.args).toContain(HOLDING_REPOSITORY);
  });

  it("gives up on a git command that hangs, such as one that asks for a password", async () => {
    const { holding, calls } = world();

    await holding.check(COMMIT);

    expect(calls.map(({ options }) => options?.timeoutMs)).not.toContain(
      undefined,
    );
  });

  it("runs git alone, with hooks off and each object checked", async () => {
    const { holding, calls } = world();

    await holding.check(COMMIT);

    for (const { args } of calls) {
      expect(args.slice(0, 5)).toEqual([
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "transfer.fsckObjects=true",
        "--literal-pathspecs",
      ]);
    }
  });

  it("refuses a name that is not a commit id and runs nothing", async () => {
    const { holding, calls } = world();

    await expect(holding.check("ticket/7")).rejects.toThrow(/40 hex/);
    expect(calls).toEqual([]);
  });
});

describe("Holding.check: what stops it", () => {
  it.each<[string, World, RegExp]>([
    ["a branch that moved after the verdict", { head: BASE }, /moved/],
    ["a base that is not on main", { ancestor: 1 }, /not on main/],
    [
      "a file that the manifest does not name",
      { tree: listed("100644", BLOB, "files/extra") },
      /`files\/extra`, which manifest.json does not name/,
    ],
    [
      "a named file that is not there",
      { tree: "" },
      /does not hold `bin\/run`/,
    ],
    [
      "a mode that differs from the manifest",
      { tree: listed("100644", BLOB, "files/bin/run") },
      /mode/,
    ],
    [
      "a file that differs from its digest",
      { content: Buffer.from("changed") },
      /differs from its digest/,
    ],
    [
      "a deletion of a file that the base does not hold",
      { held: "" },
      /deletes `old.txt`/,
    ],
    [
      "a deletion of a folder",
      { held: `040000 tree ${BLOB}\told.txt\0` },
      /deletes `old.txt`/,
    ],
  ])("stops at %s", async (_, given, why) => {
    await expect(world(given).holding.check(COMMIT)).rejects.toThrow(why);
  });

  it("does not take a git failure as a verdict on the base", async () => {
    const { holding } = world({ ancestor: 128 });

    await expect(holding.check(COMMIT)).rejects.toThrow(
      `\`git merge-base --is-ancestor ${BASE} origin/main\` failed: fatal: bad. Fix the cause that git names`,
    );
  });

  it("stops at a commit with no manifest", async () => {
    const runner: Runner = {
      run: () => Promise.resolve({ stdout: "", stderr: "", code: 0 }),
    };

    await expect(new Holding(runner, "/repo").check(COMMIT)).rejects.toThrow(
      /no manifest.json/,
    );
  });

  it("names the git command that failed, why and what to check", async () => {
    const runner: Runner = {
      run: () =>
        Promise.resolve({ stdout: "", stderr: "not found\n", code: 128 }),
    };

    await expect(new Holding(runner, "/repo").check(COMMIT)).rejects.toThrow(
      `\`git fetch --no-tags ${HOLDING_REPOSITORY} ${COMMIT}\` failed: not found. Fix the cause that git names (\`gh auth status\` shows the access to a private repository), then run it again.`,
    );
  });
});

describe("Holding.check: the second secret scan", () => {
  const madeUp = `${["sk", "ant", ""].join("-")}${"made-up-".repeat(4)}`;
  const content = Buffer.from(`token = ${madeUp}\n`);
  const holdsIt = createHash("sha256").update(content).digest("hex");

  it.each<[string, World, string]>([
    [
      "the text of the holding commit",
      { message: `ticket 7\n\n${madeUp}\n` },
      "The text of the holding commit",
    ],
    [
      "manifest.json",
      { files: [{ ...written, note: madeUp }, gone] },
      "manifest.json",
    ],
    [
      "the name of a held file",
      { tree: listed("100644", BLOB, `files/${madeUp}`) },
      "A file name",
    ],
    [
      "a name that manifest.json writes with escapes",
      { files: [written, { path: madeUp, deleted: true }], escaped: true },
      "A file name",
    ],
    [
      "a file",
      { content, files: [{ ...written, sha256: holdsIt }, gone] },
      "`bin/run`",
    ],
  ])("refuses a credential in %s, without showing it", async (_, given, at) => {
    const refused = world(given).holding.check(COMMIT);

    await expect(refused).rejects.toThrow(`${at} holds a secret`);
    await expect(refused).rejects.not.toThrow(madeUp);
  });
});
