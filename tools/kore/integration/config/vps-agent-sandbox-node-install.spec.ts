import assert from "node:assert/strict";
import { test } from "vitest";
import {
  installWith,
  readRole,
  runRole,
  token,
  withStubs,
} from "./vps-agent-sandbox-node-support.js";

const installerPath = "{{ agent_sandbox_node_installer_path }}";

type Task = {
  environment?: Record<string, string>;
  "ansible.builtin.get_url"?: {
    url: string;
    dest: string;
    checksum: string;
  };
  "ansible.builtin.command"?: { argv: string[] };
};

test("with join false no installer runs and nothing restarts", async () => {
  await withStubs({}, async (stubs) => {
    const output = await runRole(stubs.vars, [], token);
    assert.match(output, /changed=0 .* failed=0 /);
    assert.equal(await stubs.calls(), "");
  });
});

test("the installer is fetched with get_url and the checksum k3s_installer_sha256, and runs at k3s_version", async () => {
  const defaults =
    await readRole<Record<string, unknown>>("defaults/main.yaml");
  assert.equal(
    defaults["agent_sandbox_node_installer_path"],
    "/usr/local/lib/k3s-install-{{ k3s_version }}.sh",
  );
  const tasks = await readRole<Task[]>("tasks/main.yaml");
  const downloads = tasks.flatMap(
    (task) => task["ansible.builtin.get_url"] ?? [],
  );
  assert.deepEqual(
    downloads.map(({ url, dest, checksum }) => ({ url, dest, checksum })),
    [
      {
        url: "https://raw.githubusercontent.com/k3s-io/k3s/{{ k3s_version | urlencode }}/install.sh",
        dest: installerPath,
        checksum: "sha256:{{ k3s_installer_sha256 }}",
      },
    ],
  );
  assert.deepEqual(
    tasks
      .filter((task) =>
        task["ansible.builtin.command"]?.argv.includes(installerPath),
      )
      .map((task) => task.environment),
    [
      {
        INSTALL_K3S_VERSION: "{{ k3s_version }}",
        K3S_URL: "{{ agent_sandbox_node_server_url }}",
      },
    ],
  );
});

test("the installer receives the join token, and no run output holds it, even at the highest verbosity", async () => {
  const checked = await runRole(
    ["agent_sandbox_node_join=true", "agent_sandbox_node_reserved_gib=12"],
    ["--check", "-vvvvv"],
    token,
  );
  assert.match(
    checked,
    /Note whether the k3s join token is in the environment/,
  );
  assert.equal(checked.includes(token), false);

  const installed = await installWith(
    {
      installer:
        'test "$K3S_TOKEN" = "$AGENT_NODE_K3S_TOKEN" || exit 9; echo "$K3S_TOKEN"',
    },
    [],
    ["-vvvvv"],
  );
  assert.match(installed.output, /failed=0 /);
  assert.equal(installed.output.includes(token), false);
});
