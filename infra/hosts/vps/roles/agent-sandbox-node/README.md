# agent-sandbox-node

This role is for the join of kore-agent-runner to kore-nonprod as a k3s agent, and for
its removal. Both switches are `false` in `defaults/main.yaml`, so by default the role
changes nothing.

`epyc.yaml` runs the role for kore-agent-runner with `agent_sandbox_node_join: false`.
The play sets that value, so only `-e` on the command line changes it.

The role needs the decision item of the join,
[decision(host-node): join kore-agent-runner to kore-nonprod as a tainted node](https://github.com/corekraft/kore/issues/7333),
and the [migration plan](../../../../plans/28-agent-runner-migration.md). That decision
item approves build and merge only. Nobody sets a switch on a host before a separate go
of the owner.

## Install

Set `agent_sandbox_node_join` to `true` and put the join token from the secrets store in
the environment variable `AGENT_NODE_K3S_TOKEN`. The role never prints the token. With
join on and no token, the role stops before it changes anything. It also stops if
`agent_sandbox_node_remove` is `true` in the same run.

The role downloads the k3s installer at `k3s_version`, checks it against
`k3s_installer_sha256`, and runs it as an agent of `agent_sandbox_node_server_url`. The
play loads both values from `roles/k3s/defaults/main.yaml`. The k3s installer keeps the
join token on the node, in `/etc/systemd/system/k3s-agent.service.env`. That is a
plaintext secret on a disk, and no recorded exception covers it yet. So the role refuses
every join for now. The owner decides on the exception. After a decision record under
`docs/` records it and names that file, set `agent_sandbox_node_token_exception_record` to
the path of the record from the repository root.

The role stops an installer that runs longer than
`agent_sandbox_node_install_timeout_seconds`, and restarts `k3s-agent` after each
successful install. It refuses a join while the standalone k3s server of the spike is
installed. It passes the token to the installer on standard input, so no command line and
no verbose output holds it.

After the restart the role waits for the node `agent_sandbox_node_name` to be `Ready`, and
stops with the cause if it does not. It reads that one Node object with the kubelet
credential of the node, `/var/lib/rancher/k3s/agent/kubelet.kubeconfig`. It tries
`agent_sandbox_node_ready_retries` times.

The kubelet memory reservation, `agent_sandbox_node_reserved_gib`, has no default. Measure
the 24 h peak memory use of the lanes on kore-agent-runner first, as the
[migration plan](../../../../plans/28-agent-runner-migration.md) says, then set the
variable to that figure in whole GiB. With join on and no figure, the role stops before it
changes anything.

## Remove

Set `agent_sandbox_node_remove` to `true`. The role runs
`/usr/local/bin/k3s-agent-uninstall.sh` if that file exists, and does nothing if it does
not. This is the way back.

The removal leaves the Node object `kore-agent-runner` in kore-nonprod. kore-nonprod keeps
the node password with that object and refuses a new join under the same name. Delete the
Node object in kore-nonprod before you join again.
