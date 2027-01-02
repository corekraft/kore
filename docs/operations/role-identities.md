# Role identities on a Linux delivery host

Where the role identities live on each host, and how to fill a Linux host's store
([Role tokens reach panes through a FIFO handoff](../domains/factory/decisions/0096-role-tokens-reach-panes-through-a-fifo-handoff.md),
[Writer panes act as the owner and the judge is an App](../domains/factory/decisions/0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)).

## Where each host keeps them

With `role-tokens` on, `harness session spawn` reads a role's identity before it
splits a pane: each GitHub App's `app-id`, `installation-id` and `private-key`
(`kore.<role>.*`, roles `writer`, `reviewer`, `orchestrator`, `judge`), and the
machine-user PAT `kore.judge.pat`. The read-only polling App keeps its three items
as `kore.reader.*`; no role reads them. Only the gh wrapper uses them
([Polling moves to a read-only kore-reader App](../domains/factory/decisions/0265-polling-moves-to-a-read-only-kore-reader-app.md),
[A gh wrapper on the agent hosts sends known reads to the kore-reader App](../domains/factory/decisions/0270-a-gh-wrapper-on-the-agent-hosts-sends-known-reads-to-the-kore-reader-app.md)).

| Host  | Store                                                                                                           | Read with                                           |
| ----- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| macOS | the login keychain, account `kore`                                                                              | `security find-generic-password`                    |
| Linux | `~/.config/kore/identities.sops.json`, sops-encrypted to the host's own age key (`~/.config/sops/age/keys.txt`) | `sops decrypt --extract '["<item>"]'`, one per call |

The item names are the same on both. The Linux read goes through the harness's
runner, one key per call, so a value is never written to disk, put in argv or
logged. An error names the missing item and the step that fixes it, never a
value.

## Fill a Linux host's store

Prerequisite: the host has `sops` and `age`, and an age key. On the host:

```bash
age-keygen -o ~/.config/sops/age/keys.txt
```

Then, from the Mac that holds the keychain items (after `bash
tools/harness/wizards/identities.sh` has created them):

```bash
bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner --dry-run
bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner
```

The transfer reads each item from the keychain into the wizard's memory, asks the
host for its age public key (`age-keygen -y`, public only), and streams the values
over `ssh` on stdin into `sops encrypt` on the host. Plaintext touches neither
disk and no command line. The host's file is replaced whole, written `0600`
through a temporary name, so a failed run leaves the old file. Rerun it after
rotating any item on the Mac.

An item the keychain lacks is skipped and named. A value outside letters, digits
and `_+/=.:-` is refused, without printing it.

While the flag `judge-queue` is on in the local overlay, a `--transfer` sends no
judge item, and it removes the judge items the host held. `--no-judge` does the
same with the flag off. A flag that the overlay does not name is off.

## The judge host

The judge role runs in the play of kore-epyc in `infra/hosts/vps/epyc.yaml`, and it makes
the VM `kore-judge` there. The host kore-vps expired, so it no longer answers. The
`--judge` option of `identities.sh` takes the host that reaches the VM. The script
runs `incus exec` on that host without sudo, so the user there needs Incus access. That
access on kore-epyc is not proven. The decision
[The judge machine moves from kore-vps to kore-epyc, because the old server expired](../domains/factory/decisions/0531-the-judge-machine-moves-from-kore-vps-to-kore-epyc-because-the-old-server-expired.md)
records the move.

## Create the kore-reader App

On the Mac, as an owner of the `corekraft` organization, the reader step creates
the read-only polling App and stores its three items. It touches no other
identity, so run it on its own. A fresh setup runs the full wizard first, then
this step.

```bash
bash tools/harness/wizards/identities.sh --reader --dry-run
bash tools/harness/wizards/identities.sh --reader
```

The wizard walks you through these steps, in order:

1. It opens the new-App page. Set the GitHub App name to `kore-reader`, the
   Homepage URL to `https://github.com/corekraft/kore`, and untick Webhook
   Active.
2. Under repository permissions, set every one to Read-only: Contents, Pull
   requests, Issues, Checks, Actions, Commit statuses and Metadata. Grant
   nothing else.
3. Set where the App can be installed to Only on this account. Click Create
   GitHub App, then paste the App ID the page shows.
4. Under Private keys, click Generate a private key. Your browser downloads a
   `.pem` file, which is the only time the key touches disk. Paste its path. The
   wizard stores it in the keychain as `kore.reader.private-key`, then asks
   whether to delete the file with `rm -P`. Answer yes.
5. Install the App on `corekraft` with Only select repositories, picking `kore`
   and `undercurrent`. Copy the number at the end of the page address, which
   ends in `/installations/<number>`, and paste it. The wizard stores it as
   `kore.reader.installation-id`.

Then send the items to kore-agent-runner, the host that runs the agents:

```bash
bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner --dry-run
bash tools/harness/wizards/identities.sh --transfer agent@kore-agent-runner
```

The transfer sends the reader items with the other agent items. It never sends
them to the judge host.

## Check it

On the host, `harness review run <pr>` spawns a reviewer with its minted token.
If it stops, the error says which of three things is wrong: the store file is
missing (run the transfer), an item is absent from it (run the transfer after the
wizard created the item), or sops could not decrypt it (the host's age key is not
the one the file was encrypted to; run the transfer again).

## Poll through the reader

The `agents` role installs a `gh` wrapper at `~/.local/bin/gh` on kore-agents and
kore-agent-runner. It sends known read calls to the kore-reader App and leaves
every other call on the current login. It holds the token in the kernel keyring
for 45 minutes and writes it to no file. Converge the host first, so that
`keyutils`, the wrapper and `~/.config/kore/gh-reader.conf` exist.

Compare the remaining limit before and after on one lane. The owner reads it
with `gh api rate_limit` before the lane's checks run, and again after they run
with `KORE_GH_READER=on` set in that shell. A reading of the reader's limit moves
only for a routed lane. A reading of the current login also moves with every
other lane that still polls as the owner. `KORE_GH_READER=off` sends
the calls of one shell to the current login. The `gh-reader-wrapper` flag is on in the local overlay and off
in the other environments. It sets the default for each shell after the next
converge.

If the reader cannot mint, a routed call prints `gh-reader: ...` on stderr and
runs on the current login. The token command of the flag change shows the
cause: [add the gh-reader token command behind the gh-reader-wrapper flag](https://github.com/corekraft/kore/pull/5106).

While the `gh-call-guard` flag is on, the wrapper refuses `gh run watch` and `gh pr checks --watch` with exit 64, for each
login. One watch polls every few seconds and can use the hourly limit that all agents
share. The message names the command to use instead.

With the same flag, the wrapper writes one line for each call to
`~/.local/state/kore/gh-calls/<date>.tsv`: the time, the login it used (`reader`,
`login` or `refused`), the session, the role and the command words. It writes no
argument value and no answer. To count the calls of one day by login and command, run
`cut -f2,5 ~/.local/state/kore/gh-calls/<date>.tsv | sort | uniq -c | sort -rn`.
