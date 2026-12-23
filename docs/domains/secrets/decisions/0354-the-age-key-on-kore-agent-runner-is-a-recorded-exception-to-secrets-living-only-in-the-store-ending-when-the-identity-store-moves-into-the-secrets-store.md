---
status: accepted
summary: The plaintext age key file of the user agent on kore-agent-runner, which opens the identity store of the harness, is a recorded exception to secrets living only in the store, and it ends when that identity store moves into the secrets store.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0354: The age key on kore-agent-runner is a recorded exception to secrets living only in the store, ending when the identity store moves into the secrets store

Owner-main approves this record before its merge, under the delegation for rule exceptions.

Source: [`infra/plans/27-github-app-per-lane.md` § Where a key lives today](../../../../infra/plans/27-github-app-per-lane.md#where-a-key-lives-today)

Refs #7802
Refs #8006

There are two requests:

- [decision(secrets): record the age key on kore-agent-runner as an exception, or move the identity store into the secrets store](https://github.com/corekraft/kore/issues/7802)
- [Decide the key file of the agent host: record an exception for it or remove it](https://github.com/corekraft/kore/issues/8006)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key outside the store only when a recorded exception names it. This record is that exception.

## Context

The file `~/.config/sops/age/keys.txt` of the user `agent` on kore-agent-runner holds a plaintext age private key. Its mode is 0600. No recorded exception named it before this record.

This record does not move the identity store into the secrets store now. The per-lane Apps do not wait for the secrets store, as [the plan](../../../../infra/plans/27-github-app-per-lane.md#where-a-lane-key-lives-under-this-plan) states.

The harness on the host uses the key to read its identity store, `~/.config/kore/identities.sops.json`. The harness signs token requests with the App keys in that store, as [the plan of the per-lane GitHub Apps](../../../../infra/plans/27-github-app-per-lane.md#where-a-key-lives-today) describes. A session on the host holds only the token that the harness mints.

The first lane App key on this host is a separate request. This record does not approve it.

## Decision

- **Scope.** This record covers the key in its use of today: it opens the identity store of the harness on kore-agent-runner. It does not cover a lane App key, nor any other use of the key.
- **Who can read it.** The user `agent`, root, and each process that can get root.
- **What the key opens.** The identity store `~/.config/kore/identities.sops.json` on kore-agent-runner. The store holds the App ID, installation ID and private key of the Apps `kore-writer`, `kore-reviewer`, `kore-orchestrator` and `kore-reader`. It also holds the judge items (the machine-user token and the App items of `kore-judge`), unless the transfer omits them. The key is not known to open any other sops file, and the decrypt of the local secrets failed with it. The request is [Decide the key file of the agent host: record an exception for it or remove it](https://github.com/corekraft/kore/issues/8006).
- **Readers.** Each tool that reads the key on kore-agent-runner:
  - The identity store of the harness. [`tools/harness/src/session/identity-store.ts`](../../../../tools/harness/src/session/identity-store.ts) runs `sops decrypt` on the store, and [`tools/harness/src/session/role-token.ts`](../../../../tools/harness/src/session/role-token.ts) reads each role identity through it.
  - The kore CLI. [`tools/kore/src/security/sops-age-identity.ts`](../../../../tools/kore/src/security/sops-age-identity.ts) reads the key at its default path only in the secrets sync of `kore local up` ([`secrets.ts`](../../../../tools/kore/src/security/secrets.ts)), and only while the flag `local-up-skip-without-identity` is on. No overlay sets that flag, so this read does not run today.
  - The identity wizard. [`tools/harness/wizards/identities.sh`](../../../../tools/harness/wizards/identities.sh), in its transfer step, runs `age-keygen -y` on the host, which reads the private key to print the public key.
  - Sops itself. When the user `agent` runs sops with no other key set, sops reads the key at its default path. This record covers that read only when it opens the identity store. Any other sops read with this key is not covered by this record.
  - The judge role does not read this key. The judge role does not run on kore-agent-runner ([`infra/hosts/vps/epyc.yaml`](../../../../infra/hosts/vps/epyc.yaml) names the roles of that host). Its template [`judge-converge.sh.j2`](../../../../infra/hosts/vps/roles/judge/templates/judge-converge.sh.j2) makes a separate key for the user `judge` on the judge VM.
- **Steps to replace the key.** Owner-main approves these steps with this record. The identity wizard, [`tools/harness/wizards/identities.sh`](../../../../tools/harness/wizards/identities.sh), has no one command for them. Steps 1, 3 and 4 come from the Linux steps of the wizard, as [Role identities on a Linux delivery host](../../../operations/role-identities.md) also states them. Steps 2 and 5 come from owner-main. Use these steps after a suspected leak:
  1. Converge kore-agent-runner with Ansible, which installs `age` and `sops`: `ansible-playbook --diff epyc.yaml --limit kore-agent-runner`, run in `infra/hosts/vps`.
  2. Delete the old key file `~/.config/sops/age/keys.txt` on the host.
  3. Make a new key on the host: `age-keygen -o ~/.config/sops/age/keys.txt`.
  4. On the Mac that holds the keychain items, run `bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner --dry-run`, then the same command without `--dry-run`. The transfer reads the host's new public key and replaces the identity store whole, encrypted to that key. Add `--no-judge` to keep the judge items off the host.
  5. Rotate each GitHub App private key that the old identity store can hold. The Apps are `kore-writer`, `kore-reviewer`, `kore-orchestrator`, `kore-reader` and, unless the transfer omitted the judge items, `kore-judge`. Delete each old key in the App's settings. Store each new key in the keychain, then run step 4 again. If the transfer sent the judge items, revoke and reissue the judge token (`kore.judge.pat`). Store the new token in the keychain before you run step 4 again.

  After you rotate any item on the Mac, run step 4 again. The wizard gives that rule.
- **Handling.** The key is never printed, logged or committed. Git holds no copy of it, not even encrypted.

## Consequences

- A compromise of the user `agent`, or of a process that can get root, reads the key and so the identity store.
- While this exception holds, the key is outside [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The exception covers only the key in the use this record names. Any other reader or any other use is a violation.
- [AGENTS.md](../../../../AGENTS.md) names this record in its Secrets list, and so does the principle.

## When this record ends

The exception ends when the identity store moves into the secrets store. The route for that move is the one in [Application secrets never enter git, not even encrypted](0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).
