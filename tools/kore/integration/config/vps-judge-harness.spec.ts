import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const harnessRepository = "https://github.com/corekraft/kore.git";
const pinnedNode = "26.14.0";
const scratch: string[] = [];

type Fixture = {
  root: string;
  origin: string;
  first: string;
  second: string;
  side: string;
  env: NodeJS.ProcessEnv;
};

type Install = {
  status: number | null;
  stdout: string;
  stderr: string;
};

afterAll(() => {
  for (const dir of scratch) {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function readTemplate(): Promise<string> {
  const root = await findRoot();
  return readFile(
    join(root, "infra/hosts/vps/roles/judge/templates/judge-harness.sh.j2"),
    "utf8",
  );
}

function renderTemplate(
  template: string,
  values: Record<string, string>,
  rootHome: string,
): string {
  return template
    .replace(/\{\{ ([\w.]+) \}\}/g, (_, name: string) => {
      const value = values[name];
      if (value === undefined) {
        throw new Error(
          `The judge-harness template names ${name}, and this test renders no value for it. Add ${name} to the values the test passes.`,
        );
      }
      return value;
    })
    .replace("cd /root", `cd ${rootHome}`);
}

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

function git(cwd: string, args: string[], env: NodeJS.ProcessEnv): string {
  const childEnv = cleanGitEnv();
  Object.assign(childEnv, env);
  const result = spawnSync("git", args, {
    cwd,
    env: childEnv,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(" ")} failed in ${cwd}: ${result.stderr.trim()}`,
    );
  }
  return result.stdout.trim();
}

function gitEnv(root: string, origin: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_GLOBAL: join(root, "global.gitconfig"),
    GIT_CONFIG_SYSTEM: join(root, "system.gitconfig"),
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `url.${origin}.insteadOf`,
    GIT_CONFIG_VALUE_0: harnessRepository,
    GIT_AUTHOR_NAME: "judge-test",
    GIT_AUTHOR_EMAIL: "judge-test@kore.internal",
    GIT_COMMITTER_NAME: "judge-test",
    GIT_COMMITTER_EMAIL: "judge-test@kore.internal",
  };
}

function commitFile(
  cwd: string,
  message: string,
  env: NodeJS.ProcessEnv,
): string {
  writeFileSync(join(cwd, "harness.txt"), `${message}\n`);
  git(cwd, ["add", "harness.txt"], env);
  git(cwd, ["commit", "-m", message], env);
  return git(cwd, ["rev-parse", "HEAD"], env);
}

function fixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), "judge-harness-"));
  scratch.push(root);
  const origin = join(root, "origin");
  mkdirSync(origin);
  mkdirSync(join(root, "bin"));
  writeFileSync(
    join(root, "bin", "mise"),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> '${join(root, "mise.calls")}'\n`,
    { mode: 0o755 },
  );
  const env = gitEnv(root, origin);
  git(origin, ["init", "-b", "main"], env);
  const first = commitFile(origin, "first", env);
  const second = commitFile(origin, "second", env);
  git(origin, ["checkout", "-b", "side", first], env);
  const side = commitFile(origin, "side", env);
  git(origin, ["checkout", "main"], env);
  return { root, origin, first, second, side, env };
}

function copyDir(fx: Fixture): string {
  return join(fx.root, "kore-harness");
}

function copyHead(fx: Fixture): string {
  return git(copyDir(fx), ["rev-parse", "HEAD"], fx.env);
}

function miseCalls(fx: Fixture): string[] {
  const log = join(fx.root, "mise.calls");
  return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
}

function runScript(script: string, env: NodeJS.ProcessEnv): Promise<Install> {
  return new Promise((resolve, reject) => {
    const childEnv = cleanGitEnv();
    Object.assign(childEnv, env);
    const child = spawn("bash", ["-s"], { env: childEnv });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
    child.stdin.end(script);
  });
}

async function installFrom(fx: Fixture, commit: string): Promise<Install> {
  const script = renderTemplate(
    await readTemplate(),
    {
      "judge_harness_commit.stdout": commit,
      judge_harness_dir: copyDir(fx),
      "agents_tools.node": pinnedNode,
    },
    fx.root,
  );
  return runScript(script, {
    ...fx.env,
    PATH: `${join(fx.root, "bin")}:${process.env.PATH}`,
  });
}

test("installs the commit it is given, not the tip of main", async () => {
  const fx = fixture();

  const install = await installFrom(fx, fx.first);

  expect(install.status, install.stderr).toBe(0);
  expect(install.stdout).toContain("judge-changed");
  expect(copyHead(fx)).toBe(fx.first);
  expect(copyHead(fx)).not.toBe(fx.second);
});

test("refuses a commit that is not on main, and keeps the copy it had", async () => {
  const fx = fixture();
  const installed = await installFrom(fx, fx.second);
  expect(installed.status, installed.stderr).toBe(0);

  const refused = await installFrom(fx, fx.side);

  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain(
    `commit ${fx.side} is not on main. Apply from a commit of main.`,
  );
  expect(copyHead(fx)).toBe(fx.second);
  expect(miseCalls(fx)).toHaveLength(2);
});

test("builds the harness with the pinned node once for each commit it installs", async () => {
  const fx = fixture();
  const build = [
    `exec node@${pinnedNode} -- npm --prefix ${copyDir(fx)}/tools/harness ci`,
    `exec node@${pinnedNode} -- npm --prefix ${copyDir(fx)}/tools/harness run build`,
  ];

  const firstRun = await installFrom(fx, fx.second);
  const repeatRun = await installFrom(fx, fx.second);
  const nextRun = await installFrom(fx, fx.first);

  expect(firstRun.stdout).toContain("judge-changed");
  expect(repeatRun.status).toBe(0);
  expect(repeatRun.stdout).not.toContain("judge-changed");
  expect(nextRun.stdout).toContain("judge-changed");
  expect(miseCalls(fx)).toEqual([...build, ...build]);
});

test("marks the copy as a safe git directory in the system config", async () => {
  const fx = fixture();
  const installed = await installFrom(fx, fx.second);
  expect(installed.status, installed.stderr).toBe(0);

  const safe = git(
    fx.root,
    ["config", "--file", join(fx.root, "system.gitconfig"), "safe.directory"],
    fx.env,
  );

  expect(safe).toBe(copyDir(fx));
});
