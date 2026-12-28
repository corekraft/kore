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
and the exact `t3 --version` check above confirms it on the host. The hand-run
installer takes the version through `T3CODE_VERSION`.

## How a host installs it

- **The agents role.** The agents role downloads
  `t3-{{ agents_t3_version }}-linux-x64.tar.gz` from the pinned GitHub release
  to `/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz`, refuses it unless
  its sha256 matches `agents_t3_sha256`, and unpacks it with the top folder
  stripped so that `/home/{{ agents_user }}/.local/bin/t3` is the binary. It
  skips the install when `~/.local/bin/t3 --version` already prints the pinned
  version. The tasks are in
  [`infra/hosts/vps/roles/agents/tasks/main.yaml`](../../infra/hosts/vps/roles/agents/tasks/main.yaml).
- **The hand-run install.** To install 0.1.18 on kore-agent-runner by hand, as
  the user `agent`, run:

  ```sh
  T3CODE_VERSION=0.1.18 curl -fsSL https://t3.codes/install.sh | sh
  ```

  Confirm with `t3 --version`, which prints `t3 v0.1.18`.

## The service and linger

The host runs T3 Code as the user `agent`, so the `t3` CLI lives at
`/home/agent/.local/bin/t3`. Install the systemd user service with
`t3 service install`, and read its state with `t3 service status`. The unit is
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

No secret enters git. The agents role installs only the pinned binary and never
writes `~/.t3`. The home is a recorded exception to secrets living only in the
store: [The T3 Code home on kore-agent-runner is a recorded exception to secrets living only in the store](../domains/agent-runtime/decisions/0464-the-t3-code-home-on-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).
The exception ends when the owner's provider sessions move behind the secrets
API.

## Related

- [`docs/operations/hc-pin.md`](hc-pin.md) — the pin of the other tool on the
  same host, `hc`.
- [`infra/hosts/vps/roles/agents/defaults/main.yaml`](../../infra/hosts/vps/roles/agents/defaults/main.yaml)
  — `agents_t3_version` and `agents_t3_sha256`.
