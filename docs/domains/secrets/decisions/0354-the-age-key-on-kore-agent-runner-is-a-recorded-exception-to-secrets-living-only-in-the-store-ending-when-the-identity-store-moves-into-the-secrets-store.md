---
status: accepted
summary: The plaintext age key file of the user agent on kore-agent-runner, which opens the identity store of the harness, is a recorded exception to secrets living only in the store, and it ends when that identity store moves into the secrets store.
date: 2026-12-23
last-verified: 2026-12-28
---

# ADR 0354: The age key on kore-agent-runner is a recorded exception to secrets living only in the store, ending when the identity store moves into the secrets store

Owner-main approves this record before its merge, under the delegation for rule exceptions.

Source: [GitHub App per Lane Plan § Where a key lives today](../../../../infra/plans/27-github-app-per-lane.md#where-a-key-lives-today)

Refs #7802
Refs #8006

There are two requests:

- [decision(secrets): record the age key on kore-agent-runner as an exception, or move the identity store into the secrets store](https://github.com/corekraft/kore/issues/7802)
- [Decide the key file of the agent host: record an exception for it or remove it](https://github.com/corekraft/kore/issues/8006)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key outside the store only when a recorded exception names it. This record is that exception.

## Context

The file `~/.config/sops/age/keys.txt` of the user `agent` on kore-agent-runner holds a plaintext age private key. Its mode is 0600. No recorded exception named it before this record.

This record does not move the identity store into the secrets store now. The per-lane Apps do not wait for the secrets store, as [GitHub App per Lane Plan](../../../../infra/plans/27-github-app-per-lane.md#where-a-lane-key-lives-under-this-plan) states.

The harness on the host uses the key to read its identity store, `~/.config/kore/identities.sops.json`. The harness signs token requests with the App keys in that store, as [GitHub App per Lane Plan](../../../../infra/plans/27-github-app-per-lane.md#where-a-key-lives-today) describes. A session on the host holds only the token that the harness mints.

The first lane App key on this host is a separate request. This record does not approve it.

## Decision

- **Scope.** This record covers the key in its use of today: it opens the identity store of the harness on kore-agent-runner. Changed 2026-12-28: it also covers one read by the kore CLI in `kore local up` on kore-local, which gets only the public half, as the reader below says. It does not cover a lane App key, nor any other use of the key.
- **Who can read it.** The user `agent`, root, and each process that can get root.
- **What the key opens:** The key opens the identity store `~/.config/kore/identities.sops.json` on kore-agent-runner. The store holds the App ID, installation ID and private key of the Apps `kore-writer`, `kore-reviewer`, `kore-orchestrator` and `kore-reader`. The store also holds the judge items, the machine-user token and the App items of `kore-judge`, unless the transfer omitted them. This record does not approve the judge items on this host. The decision that says where that key must live is [The judge runs on its own virtual machine that no agent pane can reach](../../factory/decisions/0246-the-judge-runs-on-its-own-virtual-machine-that-no-agent-pane-can-reach.md). The key is not known to open any other sops file, and the decrypt of the local secrets failed with it.
- **Readers.** Each tool that reads the key on kore-agent-runner:
  - The identity store of the harness. [`tools/harness/src/session/identity-store.ts`](../../../../tools/harness/src/session/identity-store.ts) runs `sops decrypt` on the store, and [`tools/harness/src/session/role-token.ts`](../../../../tools/harness/src/session/role-token.ts) reads each role identity through it.
  - The kore CLI. [`tools/kore/src/security/sops-age-identity.ts`](../../../../tools/kore/src/security/sops-age-identity.ts) reads the key at its default path only in the secrets sync of `kore local up` ([`secrets.ts`](../../../../tools/kore/src/security/secrets.ts)), and only while the flag `local-up-skip-without-identity` is on. Changed 2026-12-28: the local overlay turns that flag on, so this read runs in `kore local up` on kore-local. This record covers this read, to get the public half only. The CLI reads the key file, gives it to `age-keygen -y` and keeps only the public half. It decrypts a local document only when that public half is a recipient of the document, and on 2026-12-28 no local document names it. This record does not cover such a decrypt. In the run of 2026-12-28 the start skipped the one local document and decrypted none.
  - The identity wizard. [`tools/harness/wizards/identities.sh`](../../../../tools/harness/wizards/identities.sh), in its transfer step, runs `age-keygen -y` on the host, which reads the private key to print the public key.
  - Sops itself. When the user `agent` runs sops with no other key set, sops reads the key at its default path. This record covers that read only when it opens the identity store. Any other sops read with this key is not covered by this record.
  - The Ansible role `judge` does not read this key. The Ansible role `judge` does not run on kore-agent-runner ([`infra/hosts/vps/epyc.yaml`](../../../../infra/hosts/vps/epyc.yaml) names the roles of that host). Its template [`judge-converge.sh.j2`](../../../../infra/hosts/vps/roles/judge/templates/judge-converge.sh.j2) makes a separate key for the user `judge` on the judge VM.
- **Steps to replace the key after a suspected leak.** The owner does all these steps. No agent session does them. secrets-lead proposes these steps, and owner-main approves them with this record. The identity wizard, [`tools/harness/wizards/identities.sh`](../../../../tools/harness/wizards/identities.sh), has no one command for them.

  a) At once, make each App private key that the store holds worthless. In the settings of each App, make a new key, then delete the old key. [GitHub refuses to delete the only key](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps). Revoke the judge token and make a new judge App key, then delete the old judge App key. The lanes stop until step e ends. A deleted App key does not end a token that exists already, which lives up to 1 hour.

     Your browser downloads each new key as a .pem file. Keep each file until sub-step 5 of step d. Sub-step 5 gives it to the wizard and then deletes it.

  b) Find and close the way in before a new key goes on the host. If a person reached root, build the host again.

  c) Converge kore-agent-runner with Ansible, which installs `age` and `sops`: `ansible-playbook --diff epyc.yaml --limit kore-agent-runner`, run in `infra/hosts/vps`. On kore-agent-runner, as the user agent: delete the old key file `~/.config/sops/age/keys.txt`. Run `mkdir -p -m 700 ~/.config/sops/age`. Make a new age key: `mise exec -- age-keygen -o ~/.config/sops/age/keys.txt`.

  d) Store the new App keys in the keychain, then send them to the host. Do this on the Mac that holds the keychain items. Run sub-steps 1 to 5 right after step a, before step b. Run sub-steps 6 to 8 after step c, when the host has its new age key.

     1. Delete each old item. The wizard keeps an existing private-key item, so an old key stays unless you delete it. Run these four commands. The account is `kore`:

        ```
        security delete-generic-password -s kore.writer.private-key -a kore
        security delete-generic-password -s kore.reviewer.private-key -a kore
        security delete-generic-password -s kore.orchestrator.private-key -a kore
        security delete-generic-password -s kore.reader.private-key -a kore
        ```

        Run these two judge commands too:

        ```
        security delete-generic-password -s kore.judge.private-key -a kore
        security delete-generic-password -s kore.judge.pat -a kore
        ```

        Then check each deleted private key. Run `security find-generic-password -s <item> -a kore >/dev/null` for each of these items: kore.writer.private-key, kore.reviewer.private-key, kore.orchestrator.private-key, kore.reader.private-key and kore.judge.private-key. Each command must fail. If one succeeds, the old key is still in the keychain. Run its delete command again.

        Keep the App ID and installation number items. They name the same Apps. If you delete one, the wizard walks you through creating a new App.

     2. Run the reader run: `bash tools/harness/wizards/identities.sh --reader`. It asks for the path of the new kore-reader .pem file. Run it, because the main run does not reach the kore-reader App.

     3. Run the main run: `bash tools/harness/wizards/identities.sh`. It asks for the kore-writer App ID, the kore-writer .pem file and the kore-writer installation number. Then it asks for the judge username and the new judge token. Then it asks for the .pem file of kore-reviewer, of kore-orchestrator and of kore-judge.

        For kore-writer, paste the App ID and the installation number of the existing App. Do not create a second App. For the judge, enter the username of the existing judge account. Do not create a second account.

        The main run always asks for a judge token. On the first main run after step a, make the new judge token as the wizard directs, then paste it at the prompt. On a repeat main run, copy the keychain item `kore.judge.pat` to the clipboard, paste it at the judge token prompt, then clear the clipboard. Run `security find-generic-password -s kore.judge.pat -a kore -w | pbcopy` to copy it. If the item does not exist, make a new judge token as the wizard directs, then paste it at the prompt. Sub-step 1 deleted that item, and the wizard stores the new token only after the prompt.

        A repeat main run asks for a kore-writer .pem file again, and sub-step 5 deleted the last one. Before each repeat main run, make a new private key in the settings of the kore-writer App. Give the new file to the wizard, and delete the file as sub-step 5 says. After the wizard prints `✓ stored keychain item kore.writer.private-key`, read that line at the `Delete <path> now?` prompt. Then delete each older kore-writer key in the App settings, so that only the newest key stays.
     4. Check each private key after the main run. Run `security find-generic-password -s <item> -a kore >/dev/null` for each of kore.writer.private-key, kore.reviewer.private-key, kore.orchestrator.private-key and kore.judge.private-key. Each command must succeed. The wizard clears the screen between stages. The `stored` and `kept` lines from earlier stages are not on the screen. Do not use those lines as the check.

        If a command fails, the main run did not store that key. Do sub-step 3 again.

     5. Delete each .pem file. Step a downloaded each file. The wizard deletes a file at the prompt `Delete <path> now? (rm -P overwrites it)`. That prompt defaults to no, so answer `y`. If you answer no, or the wizard stops before that prompt, the file stays on disk.

        The wizard stops before the prompt when it cannot store the key in the keychain. Then run `rm -P <path>` yourself. Delete any other .pem file you downloaded and did not give to the wizard. No key file may stay on disk when step d ends.

     6. Run the dry run first: `bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner --no-judge --dry-run`. The dry run reads no keychain item, so it cannot show a missing key.

     7. Run the same command without `--dry-run`. The screen clears before the prompt, so you cannot see the read lines when you answer.

        Check the prompt. It must say `Send 12 identity item(s)`. If it says another count, answer no.

        Check each item: kore.writer, kore.reviewer, kore.orchestrator and kore.reader, each with app-id, installation-id and private-key. Run `security find-generic-password -s <item> -a kore >/dev/null` for each. A missing item makes the command fail. Answer yes only when the prompt says 12 and no item is missing.

        If a kore.reader item is missing, return to sub-step 2. If any other item is missing, return to sub-step 3.

        The transfer replaces the identity store whole, encrypted to the new public key. Keep `--no-judge` in both runs, so the judge items stay off this host.

     8. Do not send the judge items yet. No judge host answers `identities.sh --judge` until a playbook makes one, as [Role identities on a Linux delivery host](../../../operations/role-identities.md) states. The new judge items stay in the Mac keychain until then.

  e) Prove one token for the kore-reviewer, kore-orchestrator and kore-reader keys. Step e ends when these three pass. The kore-writer key has no proof yet. Each session start mints its token inside the wrapper: `harness session exec --role <role> --name <session> --model <model> --effort <effort> <brief>`, in [`tools/harness/src/session/exec.ts`](../../../../tools/harness/src/session/exec.ts). A start that cannot mint a token refuses and names the reason.

     Use `--role principles-review` to prove kore-reviewer, and `--role advisor` to prove kore-orchestrator. The roles `reviewer` and `orchestrator` have no role file, so `session exec` refuses them.

     The writer key has no proof yet. The local overlay turns on `owner-writer`, so the writer role takes the owner's login, not the kore-writer key.
     Prove the kore-reader key with `harness gh-reader token >/dev/null && echo minted`. The command exits 0 only when it mints a token, and the token stays off the screen.
- **Handling.** The key is never printed, logged or committed. Git holds no copy of it, not even encrypted.

## Consequences

- A compromise of the user `agent`, or of a process that can get root, reads the key and so the identity store.
- While this exception holds, the key is outside [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The exception covers only the key in the use this record names. Any other reader or any other use is a violation.
- [AGENTS.md](../../../../AGENTS.md) names this record in its Secrets list, and so does the principle.

## When this record ends

The exception ends with [Move the identity store of the harness on kore-agent-runner into the secrets store](https://github.com/corekraft/kore/issues/8505). The exception ends when the identity store moves into the secrets store. The route for that move is the one in [Application secrets never enter git, not even encrypted](0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).
