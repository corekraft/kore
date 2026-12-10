import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}
const role = "infra/hosts/vps/roles/judge";
const readScript = () => readRoot(`${role}/templates/judge-converge.sh.j2`);

test("the judge user is made with no group sudo and no group docker", async () => {
  const script = await readScript();
  assert.match(script, /useradd --create-home --shell \/bin\/bash "\$user"/);
  assert.match(script, /grep -qx -e sudo -e docker/);
  assert.doesNotMatch(script, /usermod|--groups| -G |sudoers/);
});

test("the judge VM runs no SSH server and does not join the tailnet", async () => {
  const script = await readScript();
  assert.match(script, /apt-get purge -y openssh-server/);
  assert.doesNotMatch(script, /apt-get install[^\n]*openssh|tailscale/);
});

test("the tools are pinned and each download is checked", async () => {
  const script = await readScript();
  for (const name of [
    "agents_tools.node",
    "agents_tools.gh",
    "agents_tools.claude",
    "judge_sops_version",
    "judge_age_version",
    "agents_herdr_core_sha256",
    "agents_mise_sha256",
  ]) {
    assert.ok(script.includes(`{{ ${name} }}`), name);
  }
  assert.match(script, /sha256sum -c/);
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  const pins = await readRoot(".mise.toml");
  for (const tool of ["sops", "age"]) {
    const version = new RegExp(`^${tool} = "([^"]+)"$`, "m").exec(pins)?.[1];
    assert.ok(version, tool);
    assert.ok(defaults.includes(`judge_${tool}_version: "${version}"`), tool);
  }
});

test("the age key of the judge user is made one time", async () => {
  const script = await readScript();
  assert.match(
    script,
    /if ! \[ -s "\$home\/\.config\/sops\/age\/keys\.txt" \]; then/,
  );
  assert.match(script, /age-keygen -o ~\/\.config\/sops\/age\/keys\.txt/);
});
