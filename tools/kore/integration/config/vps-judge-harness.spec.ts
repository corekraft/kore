import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readHost(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, "infra/hosts/vps", path), "utf8");
}

test("the judge host takes the harness from the commit of the hand apply", async () => {
  const tasks = await readHost("roles/judge/tasks/main.yaml");
  assert.match(tasks, /- rev-parse\n {6}- HEAD\n {2}delegate_to: localhost/);
});

test("the judge host builds only a commit of main, and the judge user cannot change the copy", async () => {
  const script = await readHost("roles/judge/templates/judge-harness.sh.j2");
  const check = script.indexOf(
    'merge-base --is-ancestor "$commit" origin/main',
  );
  assert.ok(check >= 0);
  assert.ok(check < script.indexOf("checkout --detach"));
  const refusal = script.slice(check, script.indexOf("fi", check));
  assert.match(refusal, /is not on main[\s\S]*exit 1\n\s*$/);
  assert.doesNotMatch(script, /refs\/pull|chown|runuser/);
});

test("the README tells a person how to sign in on the judge host", async () => {
  assert.match(
    await readHost("README.md"),
    /sudo incus exec kore-judge -- su - judge/,
  );
});
