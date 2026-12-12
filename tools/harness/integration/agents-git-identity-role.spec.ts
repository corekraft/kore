import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const ROLE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra/hosts/vps/roles/agents",
);
const read = (path: string): string => readFileSync(join(ROLE, path), "utf8");

const NAME = "kore-agent";
const EMAIL = "kore-agent@users.noreply.github.com";

const READ_IDENTITY = /^Read the agent's git identity/;
const SET_IDENTITY = /^Set the agent's git identity/;

function taskNamed(tasks: string, name: RegExp): string {
  const block = tasks
    .split("\n- name: ")
    .find((candidate) => name.test(candidate.split("\n")[0] ?? ""));
  if (block === undefined) {
    throw new Error(
      `No task matches ${name} in tasks/main.yaml. Add the task to the agents role, then rerun this spec.`,
    );
  }
  return block;
}

function identityTasks(): string {
  const tasks = read("tasks/main.yaml");
  return [
    `- name: ${taskNamed(tasks, READ_IDENTITY).trimEnd()}`,
    `- name: ${taskNamed(tasks, SET_IDENTITY).trimEnd()}`,
    "",
  ].join("\n");
}

function scratchHome(dir: string): {
  home: string;
  env: Record<string, string>;
} {
  const home = join(dir, "home");
  mkdirSync(home);
  const env = cleanGitEnv({
    PATH: process.env.PATH ?? "",
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
  });
  return { home, env };
}

function runIdentityStep(dir: string, home: string): string {
  const tasksPath = join(dir, "identity.yaml");
  const playbookPath = join(dir, "playbook.yaml");
  writeFileSync(tasksPath, identityTasks());
  writeFileSync(
    playbookPath,
    [
      "- hosts: localhost",
      "  connection: local",
      "  gather_facts: false",
      "  vars_files:",
      `    - ${JSON.stringify(join(ROLE, "defaults/main.yaml"))}`,
      "  tasks:",
      `    - import_tasks: ${JSON.stringify(tasksPath)}`,
      "",
    ].join("\n"),
  );
  try {
    return execFileSync(
      "ansible-playbook",
      [
        "-e",
        JSON.stringify({ agents_user: userInfo().username }),
        playbookPath,
      ],
      {
        encoding: "utf8",
        env: {
          ...cleanGitEnv({ PATH: process.env.PATH ?? "" }),
          HOME: home,
          ANSIBLE_NOCOLOR: "1",
          ANSIBLE_LOCAL_TEMP: join(dir, "ansible-tmp"),
        },
      },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        "No ansible-playbook on PATH. Run `mise install` so the pinned ansible-core is installed, then rerun this spec.",
      );
    }
    throw error;
  }
}

function changedCount(recap: string): number {
  const match = /^localhost\s*:.*\bchanged=(\d+)/m.exec(recap);
  if (match === null) {
    throw new Error(
      `No PLAY RECAP line for localhost in the ansible output: ${recap}`,
    );
  }
  return Number(match[1]);
}

function gitGlobal(env: Record<string, string>, key: string): string {
  return execFileSync("git", ["config", "--global", "--get", key], {
    encoding: "utf8",
    env,
  }).trim();
}

function setGitGlobal(
  env: Record<string, string>,
  key: string,
  value: string,
): void {
  execFileSync("git", ["config", "--global", key, value], { env });
}

function inScratch(
  test: (dir: string, home: string, env: Record<string, string>) => void,
): void {
  const dir = mkdtempSync(join(tmpdir(), "agents-git-identity-"));
  try {
    const { home, env } = scratchHome(dir);
    test(dir, home, env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("the agents role sets the agent's git identity", () => {
  it("names the agent's commits kore-agent with the noreply address after the step runs", () => {
    inScratch((dir, home, env) => {
      const recap = runIdentityStep(dir, home);

      expect(changedCount(recap)).toBe(1);
      expect(gitGlobal(env, "user.name")).toBe(NAME);
      expect(gitGlobal(env, "user.email")).toBe(EMAIL);
    });
  });

  it("replaces an identity the agent already has, so the commits name kore-agent", () => {
    inScratch((dir, home, env) => {
      setGitGlobal(env, "user.name", "someone else");
      setGitGlobal(env, "user.email", "someone@example.com");

      runIdentityStep(dir, home);

      expect(gitGlobal(env, "user.name")).toBe(NAME);
      expect(gitGlobal(env, "user.email")).toBe(EMAIL);
    });
  });

  it("changes nothing on a second run, so the host reports no change once the identity is set", () => {
    inScratch((dir, home, env) => {
      runIdentityStep(dir, home);

      const second = runIdentityStep(dir, home);

      expect(changedCount(second)).toBe(0);
      expect(gitGlobal(env, "user.name")).toBe(NAME);
      expect(gitGlobal(env, "user.email")).toBe(EMAIL);
    });
  });
});
