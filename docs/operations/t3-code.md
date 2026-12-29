# T3 Code Pin: 0.1.18 on kore-agent-runner

Operational facts about T3 Code on kore-agent-runner, the headless coding-agent
server of path B. It is MIT licensed, from `pingdotgg/t3code`. It drives the
coding agents the owner is already signed in to.

## The pin

| Pin                   | Value                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| T3 Code version       | `0.1.18` (exact)                                                                                       |
| Where it is checked   | `t3 --version` prints `t3 v0.1.18`                                                                     |
| Host                  | `kore-agent-runner` only                                                                               |
| Same version as the Mac app | Required. The owner's Mac app and the server on `kore-agent-runner` run 0.1.18                       |

The release tarball of 0.1.18 for linux x64 has sha256
`f0e117ca1fd9319a6161db432f99db7f51ef26d59e1efdb5dd3001eab97f75b2`, from the
release file
[`SHA256SUMS`](https://github.com/pingdotgg/t3code/releases/download/v0.1.18/SHA256SUMS).

## Why there is no mise pin

T3 Code is not in the mise registry, so `.mise.toml` cannot pin it. The agents
role pins it in the defaults of
[`infra/hosts/vps/roles/agents/defaults/main.yaml`](../../infra/hosts/vps/roles/agents/defaults/main.yaml),
and the exact `t3 --version` check above confirms it on the host.

## How a host installs it

- **The flag.** `t3-code` is a feature flag, off in the prod overlay by default. The
  `kore-agent-runner` play reads `features['t3-code'] | default(false)` from the
  prod overlay. While the flag is off, the agents role does not touch t3 and the
  owner's hand install stays as it is. The activation route is
  `harness flag activate t3-code` after the flag's live proof; the owner does
  not edit the overlay by hand.
- **The role.** After activation, the converge installs the pinned version into
  the runtime versions folder,
  `/home/{{ agents_user }}/.t3/runtime/versions/{{ agents_t3_version }}/`.
  The agents role downloads
  `t3-{{ agents_t3_version }}-linux-x64.tar.gz` from the pinned GitHub release to
  `/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz`, refuses it unless
  its sha256 matches `agents_t3_sha256`, unpacks it there with the top folder
  stripped, and writes the `.install-complete` marker that holds the version,
  the layout of T3 Code's own install script. It then points
  `/home/{{ agents_user }}/.local/bin/t3` as a symlink at the runtime `t3` and
  runs `t3 service install` as the user `agent`. The tasks are in
  [`infra/hosts/vps/roles/agents/tasks/main.yaml`](../../infra/hosts/vps/roles/agents/tasks/main.yaml).
- **The service and retries.** `t3 service install` creates or repairs the user
  unit. The owner never runs `t3 service install` by hand and never uses the
  piped install script. When `~/.local/bin/t3 --version` already prints the
  pinned version, the download, unpack and symlink steps skip; the service step
  still runs, so a converge that stopped after an unpack is repaired by the next
  one. After a pin bump the converge repoints the launcher and repairs the unit.

## The service and linger

The host runs T3 Code as the user `agent`, so the `t3` CLI lives at
`/home/agent/.local/bin/t3`. The agents role runs `t3 service install` as the
user `agent` when the `t3-code` flag is on; the owner does not run it by hand.
Read its state with `t3 service status`. The unit is
`~/.config/systemd/user/t3code.service`.

Linger is on for the user `agent` on `kore-agent-runner`, so the user service
runs without a login. The agents role enables it with
`loginctl enable-linger agent`.

## Remote access through T3 Connect

Remote access is through T3 Connect only, because `kore-agent-runner` is not on
the tailnet. Keep `t3 up` and the T3 Connect sign-in for the owner. The user
`agent` does not run `t3 up` and does not sign in to T3 Connect. The owner
completes the pairing on their own device.

## Secrets

`~/.t3` on `kore-agent-runner` holds the T3 Connect account token and the
provider session store. The directory is owned by the user `agent`. The owner
completes the T3 Connect pairing on their own device.

No secret enters git. The agents role writes only the pinned runtime under
`~/.t3/runtime/versions/{{ agents_t3_version }}` and its `.install-complete`
marker; it writes no T3 Connect account token and no provider session state.
The home is a recorded exception to secrets living only in the store: [The T3 Code home on kore-agent-runner is a recorded exception to secrets living only in the store](../domains/agent-runtime/decisions/0464-the-t3-code-home-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).
The exception ends when the owner's provider sessions move behind the secrets
API.

## Related

- [`docs/operations/hc-pin.md`](hc-pin.md) — the pin of the other tool on the
  same host, `hc`.
- [`infra/hosts/vps/roles/agents/defaults/main.yaml`](../../infra/hosts/vps/roles/agents/defaults/main.yaml)
  — `agents_t3_version` and `agents_t3_sha256`.
