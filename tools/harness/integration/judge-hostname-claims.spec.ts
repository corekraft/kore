import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { hostnameClaims, type ChangedFile } from "../src/judge/index.js";
import { ProcessRunner } from "../src/runtime/index.js";
import { cleanGitEnv } from "../src/testing/index.js";
import { assertBuildCurrent } from "./judge-hostname-claims-support.js";

const REPO = "corekraft/kore";
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const built = existsSync(join(repoRoot, "tools/kore/dist/src/cli/cli.js"));

const git = (cwd: string, args: readonly string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=claims",
      "-c",
      "user.email=claims@example.invalid",
      ...args,
    ],
    {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: cleanGitEnv(),
    },
  ).trim();

const LOGIN = "infra/environments/local/services/login.json";
const PORTAL = "infra/environments/local/services/portal.json";
const SHOP = "infra/environments/local/services/shop.json";

const service = (name: string, hostnames: string[], cpu = "100m") =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: {
      organization: "platform",
      environments: ["local"],
      components: {
        frontend: { resources: { requests: { cpu, memory: "64Mi" } } },
      },
      hostnames,
    },
  });

function commit(dir: string, files: Record<string, string>, message: string) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "--allow-empty", "-m", message]);
  return git(dir, ["rev-parse", "HEAD"]);
}

const copies: string[] = [];

async function copyDir(prefix: string) {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  copies.push(dir);
  return dir;
}

async function originOf() {
  const origin = await copyDir("claims-origin-");
  const tracked = git(repoRoot, ["ls-files"]).split("\n").filter(Boolean);
  for (const path of tracked) {
    await mkdir(dirname(join(origin, path)), { recursive: true });
    await cp(join(repoRoot, path), join(origin, path));
  }
  git(origin, ["init", "-q", "-b", "main"]);
  git(origin, ["config", "uploadpack.allowAnySHA1InWant", "true"]);
  git(origin, ["add", "-A"]);
  git(origin, ["commit", "-q", "-m", "base"]);
  const base = git(origin, ["rev-parse", "HEAD"]);
  const withA = commit(origin, { [LOGIN]: service("login", ["login"]) }, "a");
  const onto = (name: string, from: string, files: Record<string, string>) => {
    git(origin, ["checkout", "-q", "-b", name, from]);
    return commit(origin, files, name);
  };
  const shas = {
    base,
    withA,
    prA: onto("pr-a", base, {
      [LOGIN]: service("login", ["login"]),
    }),
    prB: onto("pr-b", base, {
      [PORTAL]: service("portal", ["login"]),
    }),
    prC: onto("pr-c", base, {
      [SHOP]: service("shop", ["shop"]),
    }),
    prCAfter: onto("pr-c-after", withA, {
      [SHOP]: service("shop", ["shop"]),
    }),
    prImage: onto("pr-image", withA, {
      [LOGIN]: service("login", ["login"], "200m"),
    }),
  };
  git(origin, ["checkout", "-q", "main"]);
  return { origin, shas };
}

async function judgeOf(origin: string) {
  const mainLater = commit(
    origin,
    { "infra/environments/local/notes.txt": "later\n" },
    "later",
  );
  const judge = await copyDir("claims-judge-");
  git(judge, ["clone", "-q", `file://${origin}`, "."]);
  await cp(join(repoRoot, "tools/kore/dist"), join(judge, "tools/kore/dist"), {
    recursive: true,
  });
  await symlink(
    join(repoRoot, "tools/kore/node_modules"),
    join(judge, "tools/kore/node_modules"),
    "dir",
  );
  return { judge, mainLater };
}

async function fixture() {
  const { origin, shas } = await originOf();
  const { judge, mainLater } = await judgeOf(origin);
  return { origin, judge, shas: { ...shas, mainLater } };
}

function apiOver(origin: string) {
  return async (args: readonly string[]) => {
    const endpoint = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const rest = endpoint.slice(`repos/${REPO}/`.length);
    const compare = /^compare\/([^.]+)\.\.\.(.+)$/.exec(rest);
    if (compare) {
      const main = compare[1] ?? "";
      const head = compare[2] ?? "";
      return JSON.stringify({
        behind_by: Number(
          git(origin, ["rev-list", "--count", `${head}..${main}`]),
        ),
        merge_base_commit: { sha: git(origin, ["merge-base", main, head]) },
      });
    }
    const contents = /^contents\/([^?]+)\?ref=(.+)$/.exec(rest);
    if (!contents) {
      throw new Error(`unexpected call ${endpoint}`);
    }
    try {
      return git(origin, ["show", `${contents[2]}:${contents[1]}`]);
    } catch {
      throw new Error("gh api failed: gh: Not Found (HTTP 404)");
    }
  };
}

const claimsOf = (
  origin: string,
  root: string,
  mainSha: string,
  headSha: string,
  files: ChangedFile[],
) =>
  hostnameClaims({
    api: apiOver(origin),
    runner: new ProcessRunner(),
    root,
    repo: REPO,
    mainSha,
    headSha,
    files,
  });

let scratch = "";
let savedTmpdir: string | undefined;

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function sweepStaleScratch(): Promise<void> {
  const dir = tmpdir();
  for (const name of await readdir(dir)) {
    const match = /^claims-scratch-(\d+)-/.exec(name);
    if (match !== null && !processAlive(Number(match[1]))) {
      await rm(join(dir, name), { recursive: true, force: true });
    }
  }
}

beforeAll(async () => {
  await sweepStaleScratch();
  savedTmpdir = process.env.TMPDIR;
  scratch = await mkdtemp(join(tmpdir(), `claims-scratch-${process.pid}-`));
  process.env.TMPDIR = scratch;
  await assertBuildCurrent(repoRoot);
});

afterEach(async () => {
  await Promise.all(
    copies.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

afterAll(async () => {
  if (savedTmpdir === undefined) {
    delete process.env.TMPDIR;
  } else {
    process.env.TMPDIR = savedTmpdir;
  }
  await rm(scratch, { recursive: true, force: true });
});

const changed = (path: string): ChangedFile => ({
  path,
  previousPath: path,
  status: "modified",
  deleted: false,
  added: [],
  addedLines: [],
  removed: 0,
  netRemoved: 0,
  after: [],
  trail: [],
});

describe.skipIf(!built)("the hostname claims over a real repository", () => {
  it("passes the first claim of a name while main is where the pull request began", async () => {
    const { origin, judge, shas } = await fixture();
    const report = await claimsOf(origin, judge, shas.base, shas.prA, [
      changed(LOGIN),
    ]);
    expect(report).toEqual({ touches: true, behindBy: 0, refusals: [] });
  }, 120_000);

  it("refuses a claim, naming the package, when the judge's CLI has no node_modules to load it from", async () => {
    const { origin, judge, shas } = await fixture();
    await rm(join(judge, "tools/kore/node_modules"), { force: true });
    const report = await claimsOf(origin, judge, shas.base, shas.prA, [
      changed(LOGIN),
    ]);
    expect(report.touches).toBe(true);
    expect(report.refusals.join("\n")).toMatch(
      /the package yaml is not installed/,
    );
  }, 120_000);

  it("refuses the second claim of the same name after the first merges, naming the holder and the update", async () => {
    const { origin, judge, shas } = await fixture();
    const report = await claimsOf(origin, judge, shas.withA, shas.prB, [
      changed(PORTAL),
    ]);
    expect(report.touches).toBe(true);
    expect(report.refusals.some((r) => r.includes("update from main"))).toBe(
      true,
    );
    expect(
      report.refusals.some((r) =>
        r.includes(
          `${PORTAL}: spec.hostnames[0] "login.kore.internal" is already claimed by ${LOGIN}`,
        ),
      ),
    ).toBe(true);
  }, 120_000);
});

describe.skipIf(!built)(
  "the hostname claims of a stale PR over a real repository",
  () => {
    it("refuses a stale PR with distinct claims until it is brought up to date, then passes", async () => {
      const { origin, judge, shas } = await fixture();
      const stale = await claimsOf(origin, judge, shas.withA, shas.prC, [
        changed(SHOP),
      ]);
      expect(stale.refusals).toHaveLength(1);
      expect(stale.refusals[0]).toMatch(/1 commit behind main/);
      expect(stale.refusals[0]).toMatch(/update from main/);
      const updated = await claimsOf(origin, judge, shas.withA, shas.prCAfter, [
        changed(SHOP),
      ]);
      expect(updated).toEqual({ touches: true, behindBy: 0, refusals: [] });
    }, 240_000);

    it("passes a stale PR that changes no claim", async () => {
      const { origin, judge, shas } = await fixture();
      const report = await claimsOf(origin, judge, shas.mainLater, shas.prImage, [
        changed(LOGIN),
      ]);
      expect(report).toEqual({ touches: false, behindBy: 1, refusals: [] });
    }, 120_000);

    it("names the CLI to build when the judge's checkout has none", async () => {
      const { origin, judge, shas } = await fixture();
      await rm(join(judge, "tools/kore/dist"), {
        recursive: true,
        force: true,
      });
      const report = await claimsOf(origin, judge, shas.base, shas.prA, [
        changed(LOGIN),
      ]);
      expect(report.refusals[0]).toMatch(/npm run build in tools\/kore/);
    }, 120_000);
  },
);

describe.skipIf(!built)("the copies the claims tests make", () => {
  it("leave no copy in the temp directory once the tests above have run", async () => {
    expect(await readdir(scratch)).toEqual([]);
  });
});
