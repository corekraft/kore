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

test("the refusal to keep sudo or docker names the command that removes it", async () => {
  const script = await readScript();
  assert.match(
    script,
    /incus exec \{\{ judge_name \}\} -- gpasswd -d \$user <sudo\|docker>/,
  );
  assert.match(script, /then run the playbook again/);
});

test("the cloud-init wait gives up after a time limit", async () => {
  const script = await readScript();
  assert.match(script, /timeout \d+ cloud-init status --wait/);
});

test("the cloud-init wait accepts exit codes 0 and 2 and fails on any other", async () => {
  const script = await readScript();
  assert.match(
    script,
    /cloud_init=0\n\s*timeout \d+ cloud-init status --wait >\/dev\/null \|\| cloud_init=\$\?/,
  );
  assert.match(
    script,
    /if \[ "\$cloud_init" -ne 0 \] && \[ "\$cloud_init" -ne 2 \]; then\n[^\n]*\n\s*exit 1\n\s*fi/,
  );
});

test("a cloud-init failure names the command that reads its status", async () => {
  const script = await readScript();
  assert.match(
    script,
    /cloud-init did not finish \(exit \$cloud_init\)\. Run \\`incus exec \{\{ judge_name \}\} -- cloud-init status --long\\` on kore-vps to read the status\./,
  );
});

test("the libatomic runtime that the pinned node needs is installed before mise runs", async () => {
  const script = await readScript();
  assert.match(script, /dpkg -s ca-certificates curl git libatomic1/);
  assert.match(
    script,
    /apt-get install -y --no-install-recommends ca-certificates curl git libatomic1/,
  );
  assert.ok(script.indexOf("libatomic1") < script.indexOf("mise install"));
});

test("the herdr-core binary and the hc link are restored when either is missing", async () => {
  const script = await readScript();
  assert.match(script, /\[ ! -x "\$home\/\.local\/bin\/herdr-core" \]/);
  assert.match(script, /\[ ! -L "\$home\/\.local\/bin\/hc" \]/);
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
  assert.match(
    script,
    /\{\{ agents_mise_sha256 \}\}  \/var\/cache\/mise" \| sha256sum -c/,
  );
  assert.match(
    script,
    /\{\{ agents_herdr_core_sha256 \}\}  \/var\/cache\/herdr-core\.tar\.gz" \| sha256sum -c/,
  );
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

test("a stopped run's empty age key file is removed before the key is made again", async () => {
  const script = await readScript();
  assert.match(
    script,
    /rm -f "\$home\/\.config\/sops\/age\/keys\.txt"\n\s*runuser -l "\$user" -c 'umask 077/,
  );
});
