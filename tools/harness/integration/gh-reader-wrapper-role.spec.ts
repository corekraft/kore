import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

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

  it("installs keyutils, so the token can stay in the kernel keyring", () => {
    expect(read("tasks/main.yaml")).toMatch(/^ {6}- keyutils$/m);
  });

  it("leaves git's credential helper on the owner's login through the mise shim", () => {
    expect(read("defaults/main.yaml")).toMatch(
      /agents_gh_helper: "!\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims\/gh auth git-credential"/,
    );
  });
});

describe("the gh reader flag", () => {
  it("is a harness flag for local, declared in the catalog and off in the local overlay", () => {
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
    expect(overlay).toMatch(new RegExp(`"${FLAG}": false`));
  });
});
