import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "vitest";
import {
  installWith,
  runRole,
  token,
  withDir,
  writeStub,
} from "./vps-agent-sandbox-node-support.js";

const waitCall =
  "k3s kubectl --kubeconfig /var/lib/rancher/k3s/agent/kubelet.kubeconfig wait --for=condition=Ready node/localhost";
const fastTries = [
  "agent_sandbox_node_ready_retries=2",
  "agent_sandbox_node_ready_delay_seconds=0",
];

test("a failed installer run stops the role with its exit code and the log to read, prints no token and restarts nothing", async () => {
  const { output, calls } = await installWith({
    installer: 'echo "$K3S_TOKEN"; exit 7',
  });
  assert.match(
    output,
    /"msg": "agent-sandbox-node: the k3s installer exited with code 7 \(124 means that it ran past 600 seconds\), and its output is hidden because the run holds the join token\. Run `journalctl -u k3s-agent` on kore-agent-runner\. If that is empty, check that kore-agent-runner can download the k3s release from github\.com\."/,
  );
  assert.match(output, /failed=1 /);
  assert.equal(output.includes(token), false);
  assert.equal(calls, "installer\n");
});

test("an installer that does not return in time stops the role", async () => {
  const { output } = await installWith({ installer: "exec sleep 20" }, [
    "agent_sandbox_node_install_timeout_seconds=2",
  ]);
  assert.match(
    output,
    /"msg": "agent-sandbox-node: the k3s installer exited with code 124 \(124 means that it ran past 2 seconds\), /,
  );
  assert.match(output, /failed=1 /);
  assert.equal(output.includes(token), false);
});

test("every successful install restarts k3s-agent and then waits for this node, reading it with the kubelet credential", async () => {
  const { output, calls } = await installWith({});
  assert.match(output, /failed=0 /);
  assert.equal(
    calls,
    `installer\nsystemctl restart k3s-agent\n${waitCall} --timeout=10s\n`,
  );
});

test("a node that is Ready only on a later try passes the join", async () => {
  await withDir(async (dir) => {
    const tried = join(dir, "tried");
    const { output, calls } = await installWith(
      { k3s: `[ -e '${tried}' ] && exit 0; touch '${tried}'; exit 1` },
      fastTries,
    );
    assert.match(output, /failed=0 /);
    assert.equal(calls.split(waitCall).length - 1, 2);
  });
});

test("a node that does not become Ready stops the join with the cause and the fix", async () => {
  const { output, calls } = await installWith(
    { k3s: 'echo "timed out waiting for the condition" >&2; exit 1' },
    fastTries,
  );
  assert.ok(
    output.includes(
      '"msg": "agent-sandbox-node: node localhost is not Ready in kore-nonprod. kubectl said: timed out waiting for the condition. Run `journalctl -u k3s-agent` on kore-agent-runner. Check that AGENT_NODE_K3S_TOKEN is current and that kore-agent-runner reaches https://10.81.0.10:6443. If kore-nonprod holds an old Node object with this name, delete it and run the join again."',
    ),
    output,
  );
  assert.match(output, /failed=1 /);
  assert.ok(calls.split(waitCall).length - 1 > 1, calls);
});

const tokenFile = "/etc/systemd/system/k3s-agent.service.env";

function joinWith(dir: string, vars: string[]): Promise<string> {
  return runRole(
    [
      "agent_sandbox_node_join=true",
      "agent_sandbox_node_reserved_gib=12",
      `agent_sandbox_node_server_uninstall_script=${join(dir, "none")}`,
      ...vars,
    ],
    ["--check"],
    token,
  );
}

test("a join refuses before any change until a decision record names the plaintext token file", async () => {
  await withDir(async (dir) => {
    for (const record of [
      [],
      ["docs/decisions/9999-no-such-record.md"],
      [
        "docs/domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md",
      ],
      ["infra/hosts/vps/roles/agent-sandbox-node/README.md"],
    ]) {
      const output = await joinWith(
        dir,
        record.map(
          (path) => `agent_sandbox_node_token_exception_record=${path}`,
        ),
      );
      assert.ok(
        output.includes(
          `"msg": "agent-sandbox-node: agent_sandbox_node_join is true and no recorded exception covers the join token that the k3s installer writes in plaintext to ${tokenFile} on kore-agent-runner. Secrets live only in the secrets store, so ask the owner. After a decision record under docs/ records the exception and names that file, set agent_sandbox_node_token_exception_record to the path of the record from the repository root."`,
        ),
        output,
      );
      assert.match(output, /changed=0 .* failed=1 /);
    }
  });
});

test("a join passes the exception check once a decision record names the token file", async () => {
  await withDir(async (dir) => {
    const record = "docs/domains/secrets/decisions/9999-token-file.md";
    await mkdir(dirname(join(dir, record)), { recursive: true });
    await writeFile(join(dir, record), `The exception names ${tokenFile}.\n`);
    const output = await joinWith(dir, [
      `agent_sandbox_node_token_exception_record=${record}`,
      `agent_sandbox_node_repository_root=${dir}`,
    ]);
    assert.doesNotMatch(output, /no recorded exception covers/);
    assert.match(output, /Download the pinned k3s installer\]/);
  });
});

test("a join refuses before any change while a standalone k3s server is installed", async () => {
  await withDir(async (dir) => {
    const server = join(dir, "k3s-uninstall.sh");
    await writeStub(server, "exit 0");
    const output = await runRole(
      [
        "agent_sandbox_node_join=true",
        "agent_sandbox_node_reserved_gib=12",
        `agent_sandbox_node_server_uninstall_script=${server}`,
      ],
      ["--check"],
      token,
    );
    assert.ok(
      output.includes(
        `"msg": "agent-sandbox-node: a standalone k3s server is installed on kore-agent-runner (${server} exists), and an agent cannot share the host with it. Remove that server as infra/plans/28-agent-runner-migration.md says, then run the join again."`,
      ),
      output,
    );
    assert.match(output, /changed=0 .* failed=1 /);
  });
});
