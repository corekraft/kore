---
summary: With host-update-shadow on, the shadow timer on kore-vps records what the host updater would do
hypothesis: With host-update-shadow on, a timer on kore-vps records one verdict for main as a user that is not root, and an open stop issue changes the verdict to stopped.
expected-outcome: Each run adds one record line, the unit runs as kore-update, and a run with an open stop issue records the verdict stopped with the switch open.
measurement: On kore-vps, read the file /var/lib/kore-host-update/record.jsonl and the unit user after a timer run, then after a run with an open vps-host-update-stop issue.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4713
outcome: confirmed
---

# Idea 0213: Prove host-update-shadow on kore-vps

The flag `host-update-shadow` applies to vps only. With it on, the role `infra/hosts/vps/roles/host-update` installs a timer that runs the shadow host updater every 15 minutes. The shadow applies nothing. The [host updater decision](../domains/host-node/decisions/0245-a-timer-on-kore-vps-applies-the-host-layer-and-holds-what-the-accept-rule-refuses.md) records the design. The live ticket is [Record the shadow run of the host updater on kore-vps and turn its flag on](https://github.com/corekraft/kore/issues/4018).

## Commands and what each must print

Run every command from the Mac.

1. `mise run vps-apply -- --limit kore-vps -e kore_host_update_shadow_flag=true`, from a clean clone of a commit of main. It exits 0. The role writes `/etc/kore-host-update/applied` only for a clean clone. Thus set the flag with the extra variable. Do not edit the overlay.
2. Read `/var/lib/kore-host-update/record.jsonl` after a timer run. It holds one line for each run, with a verdict.
3. `systemctl show kore-host-update-shadow.service -p User -p Group`, on the host. It prints `kore-update` for both.
4. Open an issue with the label `vps-host-update-stop`. The next run records the verdict `stopped` with the switch `open`.
5. Close the issue. The next run records the switch `clear`.

Fail: step 1 exits non-zero, or a run records the verdict `error`. The unit running as root is also a fail. So is a run in step 4 with no `stopped` verdict.

## Way back

With the flag off, the same apply removes the timer, the service, the user and the files that the role installed.

## Safety

`feature-flagged`. The flag is off in `infra/environments/vps/environment.yaml`. The flag turns on only after `harness outcome record` with a live-run outcome for `host-update-shadow` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: host-update-shadow
- Environment: vps
- Build: b22e6d70f2186a543bf90059b2bafbfd31e93f6e
- Wiring: host-update-shadow off; features sha256:5d4af20312b50ffef962713066d9a16092d7fdcd86bb3056327b1c73ab829438
- Path: infra/hosts/vps/roles/host-update via kore-host-update-shadow.timer on kore-vps
- Evidence: kore-vps 2026-12-11, commit 4545d438c from a clean clone, flag set by extra var: runs at 01:20Z current/clear, 01:35Z stopped/open, 01:50Z hold/clear; unit user kore-update
- Recorded: 2026-12-11

The timer recorded one line for each run and ran as kore-update. The open stop issue gave the verdict stopped with the switch open. After the close, the switch was clear and the verdict was hold, because main had moved to a commit that the accept rule holds. The overlay flag stayed off during the run.
