# agent-sandbox-node

Joins kore-agent-runner to kore-nonprod as a k3s agent, and removes it again. Both
switches are `false` in `defaults/main.yaml`, so by default the role changes nothing.

The role needs the decision item of the join,
[decision(host-node): join kore-agent-runner to kore-nonprod as a tainted node](https://github.com/corekraft/kore/issues/7333),
and the [migration plan](../../../../plans/28-agent-runner-migration.md). That decision
item approves build and merge only. Nobody sets a switch on a host before a separate go
of the owner.

## Install

Set `agent_sandbox_node_join` to `true` and put the join token from the secrets store in
the environment variable `AGENT_NODE_K3S_TOKEN`. The role never prints the token. With
join on and no token, the role stops before it changes anything.

## Remove

Set `agent_sandbox_node_remove` to `true`. The role runs
`/usr/local/bin/k3s-agent-uninstall.sh` if that file exists, and does nothing if it does
not. This is the way back.
