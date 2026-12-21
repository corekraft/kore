import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const block =
  /^\{% if kore_judge_host_flag \| bool %\}\n([\s\S]*?)^\{% endif %\}\n/gm;
const files = [
  "roles/network/templates/nftables.conf",
  "roles/network/templates/nftables.conf.j2",
];

async function readHost(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, "infra/hosts/vps", path), "utf8");
}

test("judge-host is off in the vps overlay, and the playbook reads it from there", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.["judge-host"], false);
  assert.match(
    await readHost("site.yaml"),
    /\.features\['judge-host'\] \| default\(false\)/,
  );
});

test("with judge-host off, no firewall file names the judge bridge", async () => {
  for (const path of files) {
    const flagOff = (await readHost(path)).replace(block, "");
    assert.doesNotMatch(flagOff, /incusbr-judge/, path);
  }
});

test("with judge-host on, the host forwards no new connection to the judge bridge and gives it addresses and names", async () => {
  for (const path of files) {
    const rules = [...(await readHost(path)).matchAll(block)]
      .map((match) => match[1])
      .join("");
    assert.match(rules, /oifname "incusbr-judge" ct state new drop/, path);
    assert.match(
      rules,
      /iifname "incusbr-judge" udp dport \{ 53, 67 \} accept/,
      path,
    );
    assert.match(rules, /iifname "incusbr-judge" tcp dport 53 accept/, path);
  }
});

test("the network test playbook defines judge-host, so its render of the template does not fail", async () => {
  const root = await findRoot();
  const playbook = await readFile(
    join(root, "infra/hosts/vps/test/render-firewall.yaml"),
    "utf8",
  );
  assert.match(playbook, /^\s+kore_judge_host_flag: false$/m);
});

test("the judge drop comes before the tailnet accept in the forward chain", async () => {
  const template = await readHost("roles/network/templates/nftables.conf.j2");
  const forward = template.split("chain forward {")[1] ?? "";
  const drop = forward.indexOf('oifname "incusbr-judge"');
  assert.ok(drop >= 0);
  assert.ok(drop < forward.indexOf('iifname "tailscale0" accept'));
});
