# hc Pin: herdr-core 0.1.23

Operational facts about the pinned `hc` binary, the terminal core that the
harness's session tools run on (the [hc-Native Sessions Plan](../../infra/plans/16-hc-native-sessions.md)).
The herdr pin is gone from `.mise.toml`, and hc is the only session path.

## The pin

| Pin                  | Value                                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hc` version         | `0.1.23` (exact)                                                                                                                                   |
| Where it is checked  | `hc --version` prints `hc 0.1.23`. `HcTerminals` compares it once per process ([Port, fake, contract, in the hc-Native Sessions Plan](../../infra/plans/16-hc-native-sessions.md#step-2-port-fake-contract)) and fails closed on a mismatch or a missing binary |
| Hosts                | Both: the Linux agents VM (kore-agents) and the developer's macOS machine                                                                          |
| Same version on both | Required. The core protocol differs between versions                                                                                               |

## Why there is no mise pin

`hc` is not in the mise registry, so `.mise.toml` cannot pin it. The mise
pin for the other tools does not apply here. The exact `hc --version` check
above is the pin, and a host-setup note (below) installs it. mise also cannot
pin the macOS app bundle, so the macOS install is checked by version only.

## How a host installs it

- **Floor:** `hc update --version 0.1.23`. This is a floor, not an exact
  pin: `hc update` downloads "the latest release" from a source it does not
  print, so a later release can satisfy the floor. Run `hc --version` after
  the update and confirm `hc 0.1.23`.
- **Exact binary:** `hc update --from <file>`, with a file that is the 0.1.23
  binary (or the signed app on macOS). Use this when the floor would install a
  newer release. Confirm with `hc --version`.
- **Mismatch:** a host that prints another version must be fixed before the
  session tools switch to hc. The check is planned to name this pin and the
  install command.

## Compatibility evidence

Recorded per the [pin-upgrade skill](../../skills/pin-upgrade/SKILL.md):

- The contract this plan depends on is the hc principles that `hc --skill`
  documents at 0.1.21. The [hc-Native Sessions Plan](../../infra/plans/16-hc-native-sessions.md) lists them: terminals with parents,
  `hc wait`, reported status, labels, `hc send` to a parent, and structured
  errors. Those are the 0.1.21 facts the plan relies on.
- Step 2 settled against the real core under a scratch `HC_SESSION` (`tools/harness/integration/terminal/`): a parent's exit ends its child (confirmed); a holder crash ends a live terminal as `finished` with reason `holder_lost` and no exit code (confirmed); `hc server stop` ends a live terminal with reason `server_stop`. **Not settled:** a core restart keeps the terminals (the brief barred `hc server restart`, so it was not run), a reboot, and the notes and agent status that need a real claude parent. [Port, fake, contract, in the hc-Native Sessions Plan](../../infra/plans/16-hc-native-sessions.md#step-2-port-fake-contract) findings list each.
- The recorded replies to each method, named with `hc 0.1.21`, are `tools/harness/src/terminal/hc-0.1.21.fixtures.ts`.
- The recorded replies were captured at 0.1.21 and are kept for 0.1.23: the
  0.1.22 and 0.1.23 changelogs (`CHANGELOG.md` in `herdrdev/herdr-core`) add
  `hc events --doc`, `hc ls --format table` and program resume (OSC 7577), and
  change no reply the harness reads. The change that matters to sessions is
  that 0.1.23 terminals no longer inherit the core's environment: a stopped
  core starts from the login environment, so kore-agents' login profile must
  put `~/.local/bin` and the mise shims on `PATH`.
- Upgrading from 0.1.21 (2026-12-01): both hosts move together, the Mac
  through Herdr.app and kore-agents through the agents role, which installs
  the tarball named by `agents_herdr_core_version` against
  `agents_herdr_core_sha256`. Until both print `hc 0.1.23`, the session tools
  on the other host fail closed.
- **Row:** the hc 0.1.23 row in [`infra/catalog/compatibility.md`](../../infra/catalog/compatibility.md) records the date, the contract and the release source.

## Open

- Nothing open about the release source: herdr-core is released from
  `herdrdev/herdr-core` to `https://releases.herdr.dev/core/<version>/`, and
  each release's `manifest.json` lists a sha256 per target. kore-agents
  checks the linux-x86_64 tarball against it.

## Reaching the delivery terminal from the Mac

The Mac main session reaches the delivery terminal on kore-agents with hc. It
replaces the ssh and herdr relay that carried these messages before:

```sh
hc send kore-agents/<id> "<text>"
```

- `<id>` is the terminal labelled `kore-delivery=1` on kore-agents. Read its id
  there with `hc ls --label kore-delivery=1`.
- The Mac adds the host once with `hc machine add`, under the name
  `kore-agents`; `hc machine ls` lists the machines added there. hc reaches the
  machine over ssh; no harness command runs its own ssh.
- Sessions on kore-agents never use this relay. Their own messages go through
  `harness session send`, which is for sessions the caller may reach.

## The delivery parent on kore-agents

A systemd timer run has no terminal of its own, so the sessions it starts need
a parent. The agents role starts `kore-delivery.service` at converge and at boot. The
service reports ready only once its terminal exists. It runs
`~/.local/bin/kore-delivery watch`, which every 60 seconds starts
a parentless plain shell labelled `kore-delivery=1`, in the repository, when
none is live, and refuses with the ids when two are. The core and the terminal
live in that unit's cgroup, so a timer session outlives its timer run.
`kore-triage.service` and `kore-decision-schedule.service` require the unit,
so a lost terminal comes back within a minute. Neither the script nor the
units use `--no-parent` or `--outlive-parent`.

All of this applies only while the `kore-delivery-parent` flag is on in
`infra/environments/local/environment.yaml`. The flag is off by default, and
a converge with it off renders what main renders. Turning it off after it was
on stops and disables the unit, ends the kore-delivery terminal the role
created, and removes the script. The role ends only a terminal labelled
`kore-delivery-owner=agents-role`, which the script adds when it starts one;
a terminal without that label is left alone. Ending that terminal ends every
session it parents, since a child ends with its parent: those sessions' work
survives in their worktrees, and any still without a report is recorded as
blocked, not finished.

## Related

- [`infra/plans/16-hc-native-sessions.md`](../../infra/plans/16-hc-native-sessions.md) — the plan that adopts hc's model. Step 1 declared the `hc-sessions` flag; Step 6 removed the flag and the herdr path, so hc is the only session path.
- [`infra/environments/local/environment.yaml`](../../infra/environments/local/environment.yaml), [`vps`](../../infra/environments/vps/environment.yaml), [`managed-example`](../../infra/environments/managed-example/environment.yaml) — no overlay lists the `hc-sessions` flag any more.
