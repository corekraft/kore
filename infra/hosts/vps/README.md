# VPS host

Desired state for the rented VPS host `kore-vps`, which no playbook converges now
([The VPS host is converged by an Ansible playbook in the repository](../../../docs/domains/host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).

## Rebuilding from nothing

No playbook applies to kore-vps now, so the host cannot be converged from this repository. See [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).

The whole rebuild, with the restores and what is still planned, is in
[rebuilding the box](../../../docs/operations/rebuild-the-box.md). Hold the
items in the [recovery kit](../../../docs/operations/recovery-kit.md) before you
start.

If the tailnet is lost, the provider's
rescue mode is the way back in.

## The agents VM

No play converges kore-agents now, so the steps in this section are historical. They describe the removed site playbook and the VM that expired on 2026-12-20.

The removed `incus` role created `kore-agents` (an Incus VM on the private bridge
`incusbr0`), and the removed site playbook's second play converged it through the host. The VM runs
herdr-core (`hc`), bd (beads, with its usage metrics kept off), Claude Code, gh, mise and tmux as the `agent` account,
which has Docker and no sudo. The `agents` role gives it a local mkcert CA in its
home and trusts that CA in the system store, as root, so `kore local up` never
asks for a password; the key stays on the VM. It also adds a `kore-dns` link that
sends only `platform.kore.internal` names to the platform DNS on `127.0.0.1:1053`,
so `kore local up` profiles with `platform-dns` resolve, and installs `lsof`.

The VM gets `incus_agents_cpus` vCPUs, 7 of the host's 8 threads, and k3s keeps
its CPU weight over it. A run sets a changed limit on the running VM too. Incus
adds a new vCPU offline in the guest: bring it online with
`ssh debian@kore-vps sudo incus exec kore-agents -- sh -c 'echo 1 > /sys/devices/system/cpu/cpu<n>/online'`,
or restart the VM.

With `TAILSCALE_AUTH_KEY` set, the removed playbook signed the VM in too. Without it,
the run stopped at the VM's sign-in check: run
`ssh debian@kore-vps sudo incus exec kore-agents -- tailscale up --hostname=kore-agents`,
approve the link.

Tailscale SSH is off on the VM (`tailscale_ssh: false`): its own sshd checks
`authorized_keys`, where the removed playbook put your public keys. Then as `agent`
(`ssh agent@kore-agents`); none of these secrets enter the repository:

1. `gh auth login` with a fine-grained token limited to `corekraft/kore`.
2. `claude` and sign in.

## The judge host

The role `judge` makes the virtual machine `kore-judge` on kore-epyc at each converge
of `epyc.yaml`. It never deletes the machine. The decision
[The judge machine moves from kore-vps to kore-epyc](../../../docs/domains/factory/decisions/0531-the-judge-machine-moves-from-kore-vps-to-kore-epyc-because-the-old-server-expired.md)
records the move.

The machine runs no SSH server and is not on the tailnet. The host firewall
drops each new connection that it forwards to the machine. A person reaches it
only through kore-epyc:

1. `ssh debian@kore-epyc`
2. `sudo incus exec kore-judge -- su - judge`

The harness is in `/opt/kore-harness`. It is a copy of the commit of the last
hand apply, and that commit must be on `main`. The user `judge` cannot change
it.

The table describes the expired kore-vps node.

| Part of the node (64 GiB) | Memory | Disk in the thin pool (1000 GiB) |
| ------------------------- | ------ | -------------------------------- |
| k3s (vps overlay)         | 20 GiB | none                             |
| kore-agents               | 40 GiB | 800 GiB                          |
| kore-judge                | 4 GiB  | 40 GiB                           |

## kore-epyc

`epyc.yaml` converges the second box, `kore-epyc` (ns546037), as the decision
[kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](../../../docs/domains/host-node/decisions/0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md)
records. It never runs against kore-vps.

1. In the provider's control panel, install Debian 13 with software RAID1, a
   1 GiB `/boot`, a 30 GiB `/` on the LVM volume `root`, 4 GiB swap per disk,
   and a placeholder LVM volume `reserve` at `/srv/vg-reserve` that takes the
   rest of the volume group `vg`, plus your SSH public key. The panel cannot
   leave the volume group free, so the `epyc-storage` role removes the empty
   placeholder and makes the 425 GiB thin pool. It refuses a placeholder that
   holds files.
2. `export TAILSCALE_AUTH_KEY=<key>`, then
   `ansible-playbook --diff epyc.yaml -e ansible_host=<public address> --limit kore-epyc`.
   This run joins the tailnet and stops at the firewall, which admits SSH only
   on `tailscale0`. Run `ansible-playbook --diff epyc.yaml --limit kore-epyc`
   over the tailnet to load it, then `ansible-playbook --diff epyc.yaml` for the
   VMs, then `unset TAILSCALE_AUTH_KEY`. If a load ever cuts the controller off,
   a timer removes the firewall table after five minutes.
3. `tofu apply` in `infra/tofu/stacks/tailnet` tags `kore-epyc` as `tag:vps`.
4. The agents role stops until the repository is cloned in the agent runner.
   As `agent`, through `ssh -J debian@kore-epyc agent@10.82.0.10`, run
   `gh auth login`, clone `corekraft/kore` to `~/development/corekraft/kore`,
   run `claude` and sign in, then run `ansible-playbook --diff epyc.yaml` again.

The agent runner is not on the tailnet. A machine that joins with a person's
auth key is a member until it is tagged, and a member can reach every machine,
prod included.

| VM                  | vCPU | Memory | Disk    | CPU weight | Bridge            |
| ------------------- | ---- | ------ | ------- | ---------- | ----------------- |
| `kore-prod`         | 12   | 24 GiB | 100 GiB | 1000       | `incusbr-prod`    |
| `kore-nonprod`      | 12   | 32 GiB | 60 GiB  | 300        | `incusbr-nonprod` |
| `kore-agent-runner` | 32   | 60 GiB | 220 GiB | 50         | `incusbr-agents`  |

Incus sets no CPU weight on a VM and runs every QEMU process in the one cgroup
of `incus.service`. So every minute the timer `kore-vm-cpu-weight.timer` moves
each VM's QEMU process into its own scope, `kore-vm-<name>.scope` in
`kore-vms.slice`, and sets the scope's CPU weight. A VM that restarts is back
in `incus.service` until the next tick. The
firewall drops forwarded traffic between the bridges, except from the agent
runner to `kore-nonprod` and to TCP 5000 on `kore-prod`, the registry. In the
agent runner, drop-ins on `fstrim.timer` and `fstrim.service` give freed blocks back to the thin pool
every four hours, at 00, 04, 08, 12, 16 and 20 UTC, with no random delay and no catch-up run at boot. The
service drop-in trims the root filesystem only, at nice 19 and idle I/O priority. The drop-ins and their tasks run only while the flag
`agent-runner-fstrim-four-hours` is on in `infra/environments/prod/environment.yaml`. It is off
until owner-main's live run, and the overlay turns it on only after that run. With the flag
off, the role removes both drop-ins and restarts the timer, so the stock weekly schedule and the stock service return. The prod and nonprod VMs keep the weekly timer. `kore-worktree-prune.timer`
runs `harness session prune --apply` every 6 hours. The flag `agent-runner-prune-finds-hc` is off by default, in `infra/environments/prod/environment.yaml`. When it is on, the unit's `PATH` holds `~/.local/bin`, where `hc` is, and the unit passes `--require-check`, so a pass that can check no worktree fails instead of keeping every worktree.
The flag `agent-runner-neovim-config` is on in the same file. When it is on, the `agents` role gives `agent` the owner's Neovim config at a pinned commit, the locked plugins and tree-sitter parsers, and extra pinned tools in `~/.config/mise/conf.d/nvim.toml`. Agent sessions run as the same account, so they get these tools too. Turning the flag off again removes nothing.
The agent runner sets `agents_loop_host: false`, so the delivery loop's timers
(triage, decision schedule, ledger copy, delivery, scorecard) stay on
`kore-agents`. The `hc` role installs hc for `debian` on the host, the two
cluster VMs, the agent runner and `kore-agents`, from the pin in the `agents`
role, which installs it for `agent` in the agent runner and `kore-agents`. Add each box once with `hc machine add`:
`kore-epyc`, `kore-prod`, `kore-nonprod` and `agent@kore-agent-runner`. The
last three need the `ProxyJump` hosts from your `~/.ssh/config`.
From a device on the tailnet, ports 2210, 2211 and 2212 of `kore-epyc`
forward to SSH on `kore-prod`, `kore-nonprod` and `kore-agent-runner`. The
firewall accepts them only from `tailscale0`. The `epyc-guest-keys` role
authorizes each `~/.config/kore/epyc-guest-keys/*.pub` on the controller in the
VMs, for a client that cannot use `ProxyJump`, such as a phone.
k3s in the two cluster VMs is not built yet.

### The filesystem for the state of Agent Substrate actors

`atelet` keeps the state of each actor, its memory included, in `/var/lib/ate`.
The `ate-state` role runs before the `k3s` role on the two cluster VMs. With
`ate_state_volume` false, the default, it makes `/var/lib/ate` empty and
immutable, so that nothing writes there, root included. `atelet` then stops at
its start. So Agent Substrate does not run on a VM without its own filesystem.

With `ate_state_volume` true, as for `kore-nonprod` only, the role also mounts
an ext4 filesystem on that directory, before k3s at each start. The filesystem
is on a second virtual disk, so no loop file is on the root disk. The disk is a
10 GiB block volume of the thin pool, `kore-nonprod-atestate`. The `epyc-vms`
role makes and attaches it, with the size `state_disk` of its VM list.

- `ate_state_device` is the path of the disk in the VM. The inventory sets it.
- The role formats only an empty disk. It refuses a disk that holds other data.
- Without the disk, the run stops and the directory stays immutable.
- A first run needs no restart of k3s.

Run `ansible-playbook --diff epyc.yaml --limit kore-epyc` first, to attach the
disk. Then run `ansible-playbook --diff epyc.yaml --limit kore-nonprod`.

The run on `kore-epyc` does more than attach the disk. It converges the whole
host, and it sets the CPU and memory limits of each VM to the values of the VM
list of `epyc-vms`. A run with `--check` skips each `incus` command that changes
something. For each VM that exists, it prints the wanted and the present CPU and
memory limit, and whether a normal run changes them. A limit that is not set
shows as `not set`. It prints no line about the new disk. Before the run, read
those lines: a `Difference` line names a limit that the run changes.

To undo it, first stop `atelet` and each worker pod, because the unmount fails
while they use the files. Before `atelet` ran for the first time, nothing must
stop. Then run `ansible-playbook --diff epyc.yaml --limit kore-nonprod` with
`-e ate_state_volume=false -e ate_state_remove=true`. The undo unmounts the
filesystem and removes the mount unit. It keeps the disk and its data, and the
directory stays immutable.

The next normal run of the play mounts the disk again, because the inventory sets
`ate_state_volume` to true. To keep the undo, merge a change that sets it to
false.

To free the space after the undo, run these two commands on `kore-epyc`. The
second command removes the data of the disk.

1. `incus config device remove kore-nonprod atestate`
2. `incus storage volume delete default kore-nonprod-atestate`

While `kore-nonprod` has `state_disk`, the next run of the play makes the volume
again. To keep the space free, the same change must also remove `state_disk`.

A run on a real VM needs an approval of owner-main.

## Published ports

`port-table.yaml` is the one table of what the host publishes: each public or
tailnet port, the node port it maps to and the Service that owns it. The
`network` role rewrites each published port to its node port before connection
tracking, per address, and puts the port back on the reply. It uses no NAT,
because kube-proxy does not see a connection that the host already mapped. A
tailnet port answers only the tailnet and the pods. A rewritten connection carries the mark bit `0x01000000`, which only
published ports use, and its TCP segments are limited to 1240 bytes, because a
path MTU error does not return to a rewritten connection. The role drops every other
node port that arrives off the tailnet, except the external Gateway's. The host's public and tailnet addresses come from the play's facts
(`kore_host_addresses`, set by the removed `site.yaml`); the `k3s` role publishes them to the
cluster as the `kore-host-addresses` ConfigMap. Neither address is in the
repository, and that task's output is suppressed. All of it sits behind the
`host-published-ports` flag in the vps overlay, off until a live run on kore-vps
and `harness flag activate`; with it off the run writes today's firewall and no
ConfigMap.

## k3s

The `k3s` role runs a single-node k3s on the host for the persistent kore: the
pinned version, the SQLite datastore, Traefik and servicelb disabled, data on
its own volume at `/var/lib/rancher`, and CPU and IO priority over the agents
VM. The API answers on the tailnet only. The `k3s` role wrote the
kubeconfig to `~/.kube/kore-vps.yaml` on your machine with the context
`kore-vps`; it is a credential and never enters the repository.

### Kubelet reserves

While the `k3s-kubelet-reserves` flag is on in `infra/environments/vps/environment.yaml`
(off until a live run and `harness flag activate`), the role writes the kubelet's
settings into `/etc/rancher/k3s/config.yaml` as `kubelet-arg`, all from the
overlay's `cluster.kubelet`: `kube-reserved` and `system-reserved`; one
`eviction-hard` argument carrying every eviction signal the overlay sets
(`memory.available`, `nodefs.available`, `nodefs.inodesFree`,
`imagefs.available`, and `imagefs.inodesFree` when set), because setting it
replaces kubelet's defaults; `image-gc-high-threshold` and
`image-gc-low-threshold`; and `shutdown-grace-period` and
`shutdown-grace-period-critical-pods`. The memory floor must sit above kubelet's
default of 100Mi, and a run refuses one that does not. The figures are the
measurement's (#1542) and the role holds none. With the flag on and a figure
absent, the run stops before it writes the config and names each overlay field it
lacks. A run with the flag off changes nothing here.

### Trusting the in-cluster registry

k3s pulls from the in-cluster registry (`registry.address` in
`infra/environments/vps/environment.yaml`) over TLS, so its containerd needs
the registry's public CA. The role installs it with no by-hand step. While the
`k3s-registry-trust` flag is on in `infra/environments/vps/environment.yaml` (off
until a live run and `harness flag activate`), the role reads the public `ca.crt`
from the registry's TLS Secret `kore-registry/oci-registry-tls` through the
controller's kubeconfig, and only that key: the Secret's private key never leaves
the cluster. It writes the CA to `/etc/rancher/k3s/registry-ca.crt` and
`/etc/rancher/k3s/registries.yaml`, and restarts k3s only when one of them
changed. A run with the flag off changes nothing here.

### Upgrading k3s

The window is checked only while `k3s_upgrade_window` is true in the VM play of `epyc.yaml`.
That play sets it false, so the overlay's `k3s-upgrade-window` flag does not reach it, and
no run of that play reads the window nor refuses a pin change.

With `k3s_upgrade_window` true, a run that changes the `k3s_version` pin upgrades k3s only inside
the maintenance window, a weekday and an hour in UTC that recur every week. The window was
every Sunday at 03:00 UTC, as [the owner's decision on the maintenance window](https://github.com/corekraft/kore/issues/2594) recorded. It was the `k3s_maintenance_window` of the kore-vps entry, which was removed with the kore-vps target. The window now sits in the VM play of `epyc.yaml`, for kore-prod and kore-nonprod, marked `confirmed: true`, as the owner answered. Their `k3s_upgrade_window` stays false, so no run reads the window yet. A k3s that is installed but
prints a version the role cannot read (`vX.Y.Z+k3sN`) stops the run before any host
change, and says what to check, rather than skipping the window. Outside the window the run
stops before it changes the host, and names the window and the override. A run
that names `-e k3s_outside_window_override=true` proceeds, and prints that it is an
override. A pin that skips a minor version is refused whatever the window, and a
rollback to the previous minor is the same path in reverse.

Before the version changes, the role copies the SQLite datastore to
`/var/lib/rancher/k3s/pre-upgrade-snapshots/` (root only). That copy is the
rollback aid: a rollback restores it and reinstalls the previous pin in the same
window. k3s restarts in place, and no task drains the node ([Host and k3s changes follow the same safety patterns and run in a maintenance window](../../../docs/domains/host-node/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)). A first
install and a run that leaves the pin unchanged are not upgrades.

Until `kore platform up --environment vps` has deployed the registry, the Secret
is absent: the task skips and says the registry is not deployed yet, and the run
succeeds. No playbook applies to kore-vps now, so no run installs the CA
after the registry is deployed. The role refuses a Secret whose `ca.crt` holds a private key or no
certificate, before anything is written to the node.

### Rebooting for a kernel update

No playbook applies to kore-vps now. The reboot playbook and the kore-vps
inventory entry were removed with the kore-vps target, which expired
([Remove the Ansible target kore-vps, which expired](https://github.com/corekraft/kore/issues/8173)).
`unattended-upgrades` still installs kernel updates and never reboots. The
`kernel-reboot-in-window` flag stays declared in `infra/environments/vps/environment.yaml`,
off. Which play applies the other roles is open in
[Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).

The `agent-panes` role installs the wrapper, `kore-agent-panes`, which runs
`harness panes` as the agent inside the VM named by `agent_panes_host` through incus. The play of
kore-epyc applies the role after `epyc-vms`, because incus runs only on kore-epyc, with `agent_panes_host: kore-agent-runner`.
While the flag is off, the wrapper refuses every verb. The flag is read only when a play renders the wrapper, so turning it on needs that play run again. The wrapper passes `stop` and `restart`
to `harness panes`. [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249)
removes only `--window`. No playbook calls the wrapper now.

## The host-update role

The `host-update` role is the last role of the play. It runs in one of two
states, chosen by the `host-update-shadow` flag in
`infra/environments/vps/environment.yaml`.

With the flag on, the role installs the path of the shadow run: the `git`
package, the `kore-update` system user and group (shell `/usr/sbin/nologin`, no
sudo rights), the pinned Node archive from nodejs.org, checked against the
sha256 in `host_update_node_sha256`, and the host updater, copied from the
checkout after `mise run harness-build` in it. The Node version is read from
`agents_tools.node` of the agents role. The config directory holds the file
`applied`: the commit of the checkout, written only when the checkout is clean
and its commit is on `origin/main`, and removed otherwise. The config directory
is mode `0755` and the file `applied` is mode `0644`, both owned by root.
The role also installs the service `kore-host-update-shadow.service`, which runs
the host updater as `kore-update` with its state in `/var/lib/kore-host-update`,
and the timer `kore-host-update-shadow.timer`, which runs the service every
`host_update_interval` (15 minutes by default). The role reloads systemd, then
enables and starts the timer.

With the flag off, the role removes the shadow units, the config, install and
state directories, and the `kore-update` user and group. It never removes the
`git` package.

## The OpenBao static seal key

The `openbao` role places the static seal key that OpenBao unseals itself with
after a reboot ([The OpenBao static seal key is a recorded exception to no plaintext on disk](../../../docs/domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md),
the one recorded exception to no plaintext on disk). It runs after `k3s` and
does nothing while the `openbao` flag in `infra/environments/vps/environment.yaml`
is off (off until a live run and `harness flag activate`).

The key is base64 text that decodes to 32 bytes. The controller keeps it at
`~/.config/kore/openbao-static-seal.key`, outside the repository, and the role
streams it to the node through stdin, never logged, to
`/etc/kore/openbao/static-seal.key`: a root-only file (mode 0400) on the root
filesystem, not on the k3s data volume. Create the controller copy on a first
placement only; on a rebuild, copy it from the recovery kit instead, because a
new key cannot unseal an OpenBao that holds the old one.

```sh
install -d -m 0700 ~/.config/kore
openssl rand -base64 32 > ~/.config/kore/openbao-static-seal.key
chmod 0400 ~/.config/kore/openbao-static-seal.key
```

A missing or short controller key stops the run and changes nothing. After every
apply the role checks the node's file: mode, owner, group, location and content.
It never overwrites a key that is already there, and a drift stops the run
without a repair.

## OpenBao in the cluster

The platform deploys one OpenBao in the `openbao` namespace behind the same
`openbao` flag, off in every overlay
([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../../../docs/domains/secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).
It is one replica with Raft storage on the `kore-retained` class, the injector
and CSI sub-charts off, the chart and the image pinned in
`infra/catalog/versions.yaml` with their evidence in `infra/catalog/compatibility.md`.

The pod cannot read the root-only seal key the role placed, because OpenBao runs
as a non-root user. An init container copies it from `/etc/kore/openbao` to a
memory volume owned by that user, and the static seal reads the copy. The copy
never reaches a disk, a Secret or a log.

Self-initialization runs once, on the first start, and enables one file audit
device at `/openbao/audit/audit.log` on its own volume. Nothing else is configured:
no auth method, policy or mount. The audit log has no rotation yet, so the volume
is the limit until the backup decision sets one.

`kore platform up` waits for `statefulset/openbao` with a check that fails closed
and names the cause: `OpenBao is uninitialised`, `OpenBao is sealed`, or
`OpenBao has no audit device`. A Ready pod alone proves none of the three.

The recovery shares do not exist after self-initialization: the root token is
revoked and no share is generated. The owner creates them when the first
authenticated identity exists, with `bao operator rotate-keys -init -target=recovery`
run by the owner in their own terminal, so the shares print once to that terminal.
No script, agent session, CI job or `tee` touches them, and nobody copies them
into a file or a log: the owner moves each share by hand into the recovery kit
([The OpenBao static seal key is a recorded exception to no plaintext on disk](../../../docs/domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)).
The single-voter Raft setup through this chart is proven only by the live proof
ticket [#1603](https://github.com/corekraft/kore/issues/1603).
