import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const INFRA = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra",
);
const ROLE = join(INFRA, "hosts/vps/roles/agents");
const read = (path: string): string => readFileSync(join(ROLE, path), "utf8");

const FLAG = "gh-reader-wrapper";

function taskNamed(tasks: string, name: RegExp): string {
  const block = tasks
    .split("\n- name: ")
    .find((candidate) => name.test(candidate.split("\n")[0] ?? ""));
  expect(block, `a task named ${name}`).toBeDefined();
  return block ?? "";
}

describe("the agents role delivers the gh wrapper", () => {
  it("installs the wrapper as gh in the agent's own bin directory, ahead of the mise shim", () => {
    const task = taskNamed(
      read("tasks/main.yaml"),
      /^Install the gh reader wrapper/,
    );

    expect(task).toMatch(/src: gh-reader-wrapper/);
    expect(task).toMatch(
      /dest: "\/home\/\{\{ agents_user \}\}\/\.local\/bin\/gh"/,
    );
    expect(task).toMatch(/mode: "0755"/);
  });

  it("renders the wrapper's configuration with the real gh, the mint command and the flag's default", () => {
    const task = taskNamed(
      read("tasks/main.yaml"),
      /^Render the gh reader wrapper's configuration/,
    );
    const template = read("templates/gh-reader.conf.j2");

    expect(task).toMatch(/src: gh-reader\.conf\.j2/);
    expect(task).toMatch(/mode: "0644"/);
    expect(template).toContain(
      "KORE_GH_READER:={{ 'on' if agents_gh_reader_enabled | bool else 'off' }}",
    );
    expect(template).toContain("KORE_GH_REAL:={{ agents_gh_real }}");
    expect(template).toContain(
      "KORE_GH_READER_MINT:={{ agents_gh_reader_mint }}",
    );
    expect(read("defaults/main.yaml")).toContain("harness.mjs gh-reader token");
    expect(read("templates/gh-reader.conf.j2")).toContain(
      "KORE_GH_CALL_GUARD:={{ 'on' if agents_gh_call_guard_enabled | bool else 'off' }}",
    );
    expect(read("defaults/main.yaml")).toMatch(
      /^agents_gh_call_guard_enabled: .*features\['gh-call-guard'\] \| default\(false\)/m,
    );
    expect(read("templates/gh-reader.conf.j2")).toContain(
      "KORE_GH_CALL_LOG:={{ agents_gh_call_log }}",
    );
    expect(read("defaults/main.yaml")).toMatch(
      /^agents_gh_call_log: "\/home\/\{\{ agents_user \}\}\/\.local\/state\/kore\/gh-calls"$/m,
    );
  });

  it("points the real gh at the mise shim, never at the wrapper itself", () => {
    const defaults = read("defaults/main.yaml");

    expect(defaults).toMatch(
      /agents_gh_real: "\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims\/gh"/,
    );
    expect(defaults).toMatch(
      new RegExp(
        `agents_gh_reader_enabled: .*features\\['${FLAG}'\\] \\| default\\(false\\)`,
      ),
    );
  });

  it("installs keyutils only while the flag is on, so a host with the flag off changes nothing for it", () => {
    const tasks = read("tasks/main.yaml");
    const install = taskNamed(tasks, /^Install the keyring package/);

    expect(install).toMatch(/^ {6}- keyutils$/m);
    expect(install).toMatch(/^ {2}when: agents_gh_reader_enabled$/m);
    expect(
      taskNamed(tasks, /^(- name: )?Install the agent runtime packages/),
    ).not.toMatch(/- keyutils/);
  });

  it("leaves git's credential helper on the owner's login through the mise shim", () => {
    expect(read("defaults/main.yaml")).toMatch(
      /agents_gh_helper: "!\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims\/gh auth git-credential"/,
    );
  });
});

describe("the gh-reader mint uses the absolute mise node shim", () => {
  it("mints a token through the absolute mise node shim with a short PATH", () => {
    const defaults = read("defaults/main.yaml");
    const match = defaults.match(/^agents_gh_reader_mint: "(.+)"$/m);
    expect(match, "the agents_gh_reader_mint default").not.toBeNull();
    const home = mkdtempSync(join(tmpdir(), "gh-reader-mint-"));
    const mint = (match?.[1] ?? "")
      .replaceAll("/home/{{ agents_user }}", home)
      .replaceAll("{{ agents_user }}", home);

    const shim = join(home, ".local/share/mise/shims/node");
    mkdirSync(dirname(shim), { recursive: true });
    writeFileSync(shim, "#!/bin/sh\necho token\n");
    chmodSync(shim, 0o755);
    const shortPath = mkdtempSync(join(tmpdir(), "gh-reader-short-path-"));
    const result = spawnSync("/bin/sh", ["-c", mint], {
      env: cleanGitEnv({ PATH: shortPath }),
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("token\n");
  });
});

describe("the agents role holds the gh wrapper behind its flag", () => {
  it("installs the wrapper and its configuration only while the flag is on, and removes them while it is off", () => {
    const tasks = read("tasks/main.yaml");
    const install = taskNamed(tasks, /^Install the gh reader wrapper/);
    const render = taskNamed(
      tasks,
      /^Render the gh reader wrapper's configuration/,
    );
    const removeWrapper = taskNamed(
      tasks,
      /^Remove the gh reader wrapper while its flag is off/,
    );
    const removeConfiguration = taskNamed(
      tasks,
      /^Remove the gh reader wrapper's configuration while its flag is off/,
    );

    expect(
      taskNamed(tasks, /^Create the agent's kore configuration directory/),
    ).toMatch(/^ {2}when: agents_gh_reader_enabled$/m);
    expect(install).toMatch(/^ {2}when: agents_gh_reader_enabled$/m);
    expect(render).toMatch(/^ {2}when: agents_gh_reader_enabled$/m);
    expect(removeWrapper).toMatch(/state: absent/);
    expect(removeWrapper).toMatch(
      /path: "\/home\/\{\{ agents_user \}\}\/\.local\/bin\/gh"/,
    );
    expect(removeWrapper).toMatch(/^ {2}when: not agents_gh_reader_enabled$/m);
    expect(removeConfiguration).toMatch(/state: absent/);
    expect(removeConfiguration).toMatch(
      /path: "\/home\/\{\{ agents_user \}\}\/\.config\/kore\/gh-reader\.conf"/,
    );
    expect(removeConfiguration).toMatch(
      /^ {2}when: not agents_gh_reader_enabled$/m,
    );
  });
});

describe("the delivered gh wrapper, run as the agent's gh", () => {
  const WRAPPER = join(ROLE, "files/gh-reader-wrapper");

  function runWrapper(configuration: string, args: string[]): string {
    const dir = mkdtempSync(join(tmpdir(), "gh-reader-role-"));
    const realGh = join(dir, "real-gh");
    writeFileSync(realGh, '#!/usr/bin/env bash\necho "real gh: $*"\n');
    chmodSync(realGh, 0o755);
    const conf = join(dir, "gh-reader.conf");
    writeFileSync(conf, configuration.replaceAll("REAL_GH", realGh));
    return execFileSync(WRAPPER, args, {
      env: cleanGitEnv({
        PATH: process.env.PATH ?? "",
        KORE_GH_READER_CONFIG: conf,
      }),
      encoding: "utf8",
    });
  }

  it("finds the real gh through the rendered configuration when the environment names none", () => {
    const output = runWrapper(
      ': "${KORE_GH_READER:=off}"\n: "${KORE_GH_REAL:=REAL_GH}"\n: "${KORE_GH_READER_MINT:=/bin/false}"\n',
      ["pr", "list"],
    );

    expect(output).toBe("real gh: pr list\n");
  });

  it("passes a known read through to the real gh with the flag off, without minting a token", () => {
    const output = runWrapper(
      "KORE_GH_READER=off\nKORE_GH_REAL=REAL_GH\nKORE_GH_READER_MINT=/bin/false\n",
      ["pr", "view", "1"],
    );

    expect(output).toBe("real gh: pr view 1\n");
  });
});

describe("the gh reader flag", () => {
  it("is a harness flag for local, declared in the catalog and set in the local overlay", () => {
    const catalog = readFileSync(join(INFRA, "catalog/flags.yaml"), "utf8");
    const overlay = readFileSync(
      join(INFRA, "environments/local/environment.yaml"),
      "utf8",
    );

    expect(catalog).toMatch(
      new RegExp(
        `"name": "${FLAG}",\\s+"kind": "harness",\\s+"applies": \\["local"\\]`,
      ),
    );
    expect(overlay).toMatch(new RegExp(`"${FLAG}": (true|false)`));
  });
});
