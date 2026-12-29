---
status: accepted
summary: The Claude sign-in that the owner makes, through the terminal (a helper session can do the browser part), in the unmodified Claude Code is the one credential that can exist inside one agent sandbox of kore-nonprod, after the conditions and limits of this record are in place, and once in one sandbox of a scratch cluster for one test of a move.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0353: The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox

Owner-main ruled for this exception on 2026-12-23. The request is
[docs(agent-runtime): record the one exception for the sign-in of the owner inside an agent sandbox](https://github.com/corekraft/kore/issues/8477).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md)

## Context

Two records say that no token enters an agent sandbox:
[Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
and
[agent-runtime adopts Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
The owner signs in to Claude Code inside an agent sandbox.
[The helper session](#the-helper-session) says who can do the browser part.
This puts one credential inside that sandbox. The sign-in is also a secret
outside the secrets store, and the principle permits that only with a recorded
exception.

## Decision

Permit one exception to the rule that no token enters an agent sandbox.

### The credential

- The exception covers one credential only: the Claude sign-in that the owner
  makes through the terminal, in the unmodified Claude Code. A
  [helper session](#the-helper-session) can do the browser part.
- It does not cover a GitHub token or any other credential. For each of these,
  no token enters an agent sandbox.
- Kore does not collect, store, copy or inject the sign-in. The risk section
  says where the agent can still put it.
- The sign-in is in the one agent sandbox where the owner made it.
- Kore does not rotate the sign-in. No document says that the sign-out of
  Claude Code revokes a claude.ai sign-in. So a copied credential counts as
  valid after the sign-out. The owner ends the session in the account settings.

### Who can read it

These can read it:

- the agent in that sandbox
- the person of
  [One named person opens the terminal of a marked agent sandbox](0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md)
- root on the node
- a cluster administrator
- each identity that can open the shell, or can get one that can.

### Conditions before the first real sign-in

1. This record reaches `main`, and [AGENTS.md](../../../../AGENTS.md) lists
   it. It refines
   [Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
   and
   [agent-runtime adopts Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
   It says who can read the credential. Owner-main approves its exact head.
2. Suspend stays off for a marked agent sandbox, which is an agent sandbox with
   the mark for sign-in. The start of the sandbox sets the mark. Suspend is off
   because the service refuses the suspend call. Substrate itself does not
   refuse a suspend. The service makes no golden snapshot from such a sandbox.
   A test shows each refusal. The one test of a move is the only exception.
3. The relay hardening reaches `main`
   ([`fix(agent-runtime): harden the terminal relay before the image is published or runs outside the trial`](https://github.com/corekraft/kore/issues/8424)).
   A recorded proof shows that no other actor and no other pod reaches the
   relay.
4. No terminal recording, transcript, log or telemetry holds terminal input or
   output during the sign-in. A test with a made-up marker text looks in each
   of these places.
5. Egress is default-deny. The sandbox reaches only the four hosts that
   owner-main approved. The list is in git. It holds no GitHub host and no
   package source. A new name needs the approval of owner-main. A recorded run
   shows that a connection to a destination outside the list fails.

   Exception for the hosts: [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md).

   A settings file that root owns turns off the claude.ai connectors and the
   Artifact tool.

6. Kore puts the credential into no copy, no shared volume and no backup. At
   each end of a sandbox that can still run, the sandbox runs the sign-out of
   Claude Code. Then the service deletes the sandbox with its disk. At each end, the service also tells the
   owner to end that session in the account settings. Before the first sign-in,
   the owner checks that they can find that place.
7. A proof with no real account covers the whole path up to the sign-in prompt.
   Only the owner signs in. A [helper session](#the-helper-session) can do the browser part. No agent types, reads or prints the sign-in.

### The helper session

On 2026-12-27 the owner said: "yes helper does it for claude logins.. and yes keycloak.. helper does it too". The words of the owner came through a session on the Mac.

The reason: each sandbox needs its own sign-in, and the browser part is a step by hand each time. The owner asked that a helper does it.

A helper session is a Claude session on the computer of the owner. It works in the browser of the owner, on the browser part of a Claude sign-in only.

The owner gives a yes to each sign-in, in the chat of the helper session. A yes from another agent does not count. One yes permits one sign-in in one sandbox.

What the helper does:

- It opens the sign-in page of Claude from the address that Claude Code shows in that one sandbox.
- It approves the sign-in on that page.

The owner moves the one-time code from the page into the terminal.

What the helper must never do:

- It reads, copies or types no one-time code.
- It types no password and no code of a second factor. If a page asks for one, the helper stops and calls the owner.
- It opens no other page and no other tab.
- It saves no screen picture. It writes the address and the sign-in into no file, chat or log.
- It reads no token, no cookie and no file of the sandbox.

Four things end it: a no of the owner, an unexpected page, the end of the sitting, and a step that fails. After a failure the owner does the sign-in.

The sign-out stays with the owner. The helper cannot open the settings of the Claude account. Each sandbox that the helper signed in adds one entry that the owner ends by hand.

The rules above are rules for the helper, not a technical limit. The service records the sign-in as the sign-in of the owner.

The approval by the helper is not tested. The first use is the test, with the owner present.

### Limits on what leaves a marked agent sandbox

Each limit has a test on a made-up value.

1. The transcript, telemetry and archive of a marked agent sandbox pass a
   filter before storage. The filter knows the forms of a Claude credential. A
   hit removes the value and warns the owner without the value.
2. Only the owner and the service can read the archive. It is never public.
3. The scan of each result, and of each copy from the holding repository to
   `kore`, also knows these forms.

The filter and the scan work on the form of a value. They never read the
credential file. On a hit, the lane stops, and the owner ends the session at
once.

No filter, no store. While an archive adapter or a results adapter is set, the
service starts a marked agent sandbox only when it has a filter for the records
of that agent sandbox. Without a filter the start is refused, whatever the flag
agent-runtime.credential-filter says. A flag can turn a wired filter on, but it
cannot stand in for the filter.

### How work goes in and comes out

The sandbox has no GitHub access and holds no GitHub credential. The service is
the only door.

- In: the service reads the ticket and the source. It puts them into the sandbox
  through the router, as one compressed archive of at most 32 MiB. The archive
  holds no secret and no private note, and a scan of the ticket text for the
  forms of a secret shows this. The sandbox makes a local git repository with no
  remote. The text of the ticket comes from GitHub through the service.
- Out: the service reads the changed files only. The limits are 200 files, 1 MiB
  for each file and 5 MiB in total. They count the bytes after unpacking. The
  service checks them again.
- The service treats the answer as hostile. It refuses a link, a device, an
  absolute path, a path with `..` and a path into `.git`. It also refuses a
  change to `.github`, a hook, an agent instruction file or agent configuration.
- Only the service writes into the private holding repository.

The filter on the result knows the forms of a Claude credential, a GitHub token,
an AWS key and a private key. It decodes each value one time from base64,
base64url, hexadecimal and URL encoding, and it joins split lines. A hit writes
nothing and warns the owner without the value. The sandbox then takes no more
tickets. The filter marks an unknown long string that looks random for the
reader, and it does not stop it.

The limit of the filter: it knows forms only. A credential that the agent encodes
two times, encrypts or splits in another way passes. Then only the private
repository and its reader remain.

The second door is from the holding repository to `kore`. A change goes through
only after a second scan and after a reader who did not write it reads it. The
reader also reads the file names, the commit texts and the pull request texts.
No automatic copy does this.

### Limits of the exception

- kore-nonprod only, except [the one test of a move](#one-test-of-a-move-on-a-scratch-cluster).
- One sandbox first. A second sandbox needs a new word of owner-main, and each of
  these first:
  - a disk limit for each sandbox
  - a closed
    [`chore(agent-runtime): no GitHub App with all repositories reaches the holding repository, before the second sandbox`](https://github.com/corekraft/kore/issues/8596)
  - a closed
    [`feat(agent-runtime): a filter before the Substrate API passes agent-runtime only its actor calls, off`](https://github.com/corekraft/kore/issues/8585)
  - a trial of a separate Unix user inside the sandbox
  - a report on the first sandbox.

  A second sandbox is a sandbox that exists at the same time as the first one.
  A new sandbox after the one before has ended is not a second one.
  Reason: [the three text tickets](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md#when-to-decide-again) need one sandbox each, one after the other, and at one time only one sandbox holds a sign-in.
  A sandbox has ended when the service has deleted it and its disk.
  Before the next sign-in, the owner has ended the entry of the sandbox before in the Claude account.
  Decided by: owner, 2026-12-27.
- One marked agent sandbox can take many tickets of one lane, each from a
  clean worktree. It never serves two lanes.
- The sandbox ends after 7 days at most.

[Agents run in throwaway Kata Containers agent sandboxes](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)
gives each session its own agent sandbox. It ends a held agent sandbox after
2 hours idle or 24 hours alive. For a marked agent sandbox, and for no
other, this record replaces these rules. The reason for many tickets
is that only the owner can sign in. A new agent sandbox for each session needs
the owner each time.

### One test of a move on a scratch cluster

The owner permits this test with a second yes for the exact plan. Owner-main
ruled its limits on 2026-12-27. The owner wants to see that Claude Code, after a
sign-in, writes an answer, moves to another worker and goes on. This section
permits that test one time.

For this test, this section stands in place of these four parts of this
record:

- the conditions before the first real sign-in
- the conditions under "Snapshots that Substrate can still make"
- the limit "kore-nonprod only"
- the limit "One sandbox first".

The test sandbox is not the second sandbox of that limit. The owner signs in
there only when no other agent sandbox holds a sign-in.

This section keeps conditions 4, 5 and 7 of the first of these parts.

The snapshot of this test is a copy of the sign-in outside its sandbox. For this
test only, this record permits that copy.

#### The test

- It runs on one scratch cluster on kore-agent-runner. A script drives Agent
  Substrate directly. The agent-runtime service has no part in it. So the service
  does not refuse the pause and does not delete the paused sandbox.
- It uses one sandbox with the pinned, unmodified Claude Code. The sandbox holds
  no ticket, no code, no GitHub credential and no other secret.
- The owner signs in there in person. No agent types, reads or prints the
  sign-in. No program on the way stores it.
- The run records no input and no output of the sandbox terminal. It records
  worker names, process ids, times, the state of the sandbox, the names of the
  snapshot files and the result of each search. It records nothing from the
  screen.
- The sandbox reaches only the four hosts of condition 5.
- There is one pause for each case: between two answers, and in the middle of an
  answer. Each pause lasts 4 minutes or less. Then the same sandbox wakes on
  another worker.
- The script closes the object store for writes before the sign-in. So the
  snapshot stays on the disk of that one node until the deletion. The script
  opens the object store again only when the node holds no snapshot file.
- The scratch cluster holds Substrate keys. The limit "no real account, token or
  sign-in" of [the local proof cluster](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-local-proof-cluster)
  does not apply to this one test. The other limits of that part apply.

#### Who can read the sign-in

The agent in the sandbox and the owner can read it. Root on kore-agent-runner,
and each identity that controls the containers of that host, can read the
sandbox and the snapshot. A cluster administrator of the scratch cluster can read
them too. So can each identity that can call its Substrate API or open a shell
there. No technical limit stops them.

#### The end, in the same sitting

1. The owner runs `/logout` in the sandbox.
2. The owner ends the Claude Code entry of this sign-in in the account settings.
3. The run deletes the sandbox and the snapshot.
4. A search of the node and of the object store finds no snapshot file. A made-up
   marker text in the sandbox shows that the search works. The search finds the
   marker in the snapshot before the deletion, and in no file after it.

The search reads files. It does not read freed disk blocks or the memory of the
host. So step 2 is the protection. No test shows that step 2 stops a copy.

At a fault, the owner does step 2 first. Then the owner runs `/logout`, if the
sandbox still answers. Then the run deletes. No second try runs on the same day.

#### Before the test

- This section is on `main`. It reaches `main` only after the second yes of the
  owner for the exact plan.
- A sha256 sum names the plan that the owner says yes to. The
  permission of owner-main names the run script by its sha256 sum. Only that
  script runs, and a changed plan needs a new yes. The pull request that brings
  this section to `main` states that sum and the yes of the owner.
- The yes of the owner also names the delete of this one sandbox. Owner-main
  records it before the test.
- The owner checks that they can find the place in the account settings that
  ends the entry.
- The same path ran with a made-up secret and passed.
- A run with no real account covers the path up to the sign-in prompt. It shows
  that no log holds a made-up text that a person typed. It shows that a
  connection to a host outside the list fails.
- Owner-main read the run script and permits a real sign-in on this host.

The exception ends with the sitting, after a pass, a fail or a stop, and at the
latest on 2026-12-28 at 07:00Z. Another run needs a new change of this record.
Nothing changes for kore-nonprod.

### When a marked agent sandbox ends

Owner-main ruled these end rules on 2026-12-23. Each agent sandbox without the
mark keeps the end after 2 hours idle.

1. The sandbox ends after 24 hours with no work. Work is a command, an opening
   of the terminal, or a model call of its lane. A terminal that stays open is not
   work, and typing in it is not work.
2. The sandbox ends at most 7 days after its start, with work or without work.
3. A marked agent sandbox that waits for its first sign-in ends after 24 hours.
4. The owner can end the sandbox at any time. The list of agent sandboxes warns
   2 hours before an end by rule 1 or rule 2.
5. Each end runs the sign-out first. Then the service confirms the archive,
   and then it deletes the sandbox and its disk. Condition 6 also applies. The
   lane takes no new ticket in the last 2 hours. A ticket that still runs after
   7 days stops with the sandbox.

   If the archive is not confirmed, the sandbox stays signed out, takes no work,
   and the service tries the archive again. If the sign-out fails, the service
   makes a notice at once to end the session.
   [The script of the notices](../../../../tools/agent-runtime-notices/README.md)
   sends it to the owner within about 10 minutes. In both cases the service
   deletes the sandbox at the 7 day limit, also with no archive. It then tells the
   owner that the archive is missing.

   The earlier rule was that the service tells the owner at once. No push channel
   to the owner exists, so a script reads the list on a timer. Owner-main ruled
   this route on 2026-12-23.

While the service has no archive adapter, rule 5 does not apply.
See [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md).
The service reads the last results, runs the
sign-out, deletes the sandbox and tells the owner that no archive exists. No step
stops the delete.

Owner-main set one more end on 2026-12-23, for marked agent sandboxes only. The
service deletes one that Substrate suspends or has suspended. It does this at its
next sweep, at most 60 seconds later, with no archive. It tells the owner to end
the session.

A marked agent sandbox that crashed has no files left to archive. The service
deletes it at the next sweep and tells the owner to end the session.

A start that did not finish gets no notice, because no command and no terminal
opens in it. If the service saw a sign-in there, or cannot tell, the owner gets
the notice.

To find a sign-in, the service looks only for the credential file. It never reads
that file. If the check cannot run, the service counts that as a sign-in. The
notice then says that the service could not check. It does not say that the owner
signed in.

A start can stop before it finishes, and its agent sandbox then does not run. The
service refuses each command there. The refusal says to start a new one with a
new key. The next sweep deletes that agent sandbox.

The record
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
refines this section. It names the ends with no archive. A command and an opening
of a terminal count as work until the service sees a model call.

No sign-out can run at these two ends, and rule 5 does not apply to them.

A sudden end of a marked agent sandbox loses the work that it finished in the
last 60 seconds. It also loses the ticket that was in work. The lane that gave
the work writes a note on that ticket.

These rules have a cost. Suspend is off, so an idle marked agent sandbox holds
the memory of its worker, 2304 MiB of kore-nonprod, and a live credential. This
is acceptable for one sandbox. Look again before the second one.

### Snapshots that Substrate can still make

Condition 2 stops the suspend call of the service. It does not stop Substrate.
Agent Substrate v1.1.0 has no switch that forbids a snapshot of one actor.

A suspend can start in these ways:

1. A caller of the Substrate API with the right `can_suspend`. Each editor of the
   atespace of the sandbox has this right, and so does each global owner. The
   service is such an editor.
2. `atelet`, when a worker asks it. No access policy controls this call. No
   program of release v1.1.0 makes the request.
3. The golden build, for its golden actor only. It does not reach a marked agent
   sandbox.

Substrate starts no suspend when `atelet` starts again or a sandbox stops with
an error. It starts none when it replaces a worker or the node starts again.
After a restart of `atelet` the sandbox stays in operation. In the other cases it
has the state crashed. This is from a read of the source code.

A run on 2026-12-23 at commit `ab24ae903e1ea69af3b91c69c86a024ed4dd43ba` tried
three of these events. It used a test cluster of one node, not kore-nonprod, with
Substrate v1.1.0. It read the state about each second, so it can miss a shorter
state.

- The run deleted the worker pod of a sandbox that was in operation. The sandbox
  had the state crashed after 5 seconds, and the node had no file of the actor.
- The run changed the worker pool. The result was the same.
- The run restarted the `atelet` pod. The sandbox stayed in operation, with its
  memory and its files.

No event made a suspend. The number of objects in the store did not change, and
the log of the API server had no suspend line. The run did not try a restart of
the node.

A change of the worker pool ends a sandbox that is in operation. So nobody
changes the worker pool, the worker image or an actor template while a marked
agent sandbox is in operation. Owner-main forbids it. How a program enforces this
is still open.

A suspend writes the memory of the sandbox to the disk of the node, and that
memory can hold the credential. It does this also while the object store refuses
each write, because the store setting stops only the copy to the store.

Owner-main accepts this risk as a recorded rest, for one marked agent sandbox on
kore-nonprod. These conditions also hold before the first real sign-in:

1. The chart pins each image of Substrate by digest.
2. The admission rules of the worker pods are on.
3. The setup Job makes no template while a sandbox is in operation, and the pool
   holds one sandbox. So a golden build and a sandbox never run together.
4. The service deletes a crashed marked agent sandbox at its next sweep, at most
   60 seconds later. Until then it refuses each command and each terminal. It
   tells the owner to end the session.
5. The service itself finds a suspend or a snapshot of a marked agent sandbox. No
   alert system is in this path. It deletes the sandbox at its next sweep, at
   most 60 seconds later. Until then it refuses each command and each terminal.
   It tells the owner to end the session. A test shows that the delete removes
   the memory files on the node and each object in the store.
6. The stored access policy gives the editor role to the service only. It gives
   the viewer role only to the egress gateway and the template reader of the
   compare Job. That Job only reads. The compare runs before the first sign-in.
7. A test from inside an agent sandbox tries as the user of the sandbox and as
   root in it. Neither one reaches a port or the socket of `atelet`, or reads the
   certificate of the worker. If one of them can, this acceptance ends.

A person with the disk of the node, or with root on the host, can read the
memory of a sandbox. A snapshot is not necessary for this. These conditions do
not change that.

The request for such a switch is
[feat(agent-runtime): Agent Substrate can forbid each snapshot of a marked agent sandbox](https://github.com/corekraft/kore/issues/8701).
It is a ticket of Kore only. No lane posts to the upstream project without the
word of owner-main.

### The risk that stays

After the sign-in, the agent can read the credential. A listed host is still a
way out. The agent can also put the credential into its result in a form that the
filter does not know. So the credential can reach a listed host, a transcript,
telemetry, the archive or the private holding repository. No test can exclude
this. The limits lower the risk, and they do not remove it.

The text of the ticket comes from GitHub through the service, and it can hold
instructions of other persons. The agent can follow them. This risk stays.

A copied credential can stay valid after the sign-out. Owner-main accepts this risk for the first sandbox.

### What this exception replaces

This exception replaces the approved 15 minute trial, and this record cancels
that trial. No issue and no record holds that approval, so this record gives no
link to it. A subscription token behind the credential provider
stays on hold. Kore buys no API key.

## Consequences

- No person signs in with a real account before each condition and each limit of
  this record is in place. This record builds none of the conditions, limits or
  end rules. The one test of a move is the only exception.
- Each other agent sandbox keeps the rule: no token enters it. A marked agent sandbox can also have one worker identity grant, as [A marked agent sandbox can have a worker identity with one grant, and the value of the grant stays outside the sandbox](0441-a-marked-agent-sandbox-can-have-a-worker-identity-with-one-grant-and-the-value-of-the-grant-stays-outside-the-sandbox.md) says. Its value stays outside the sandbox, so no further token enters. The sign-in rule of this record does not change.
- Git holds no copy of the sign-in, not even encrypted.
- Another credential in a sandbox is a violation of this record. A copy of the
  sign-in outside its sandbox is also a violation. The snapshot of the one test
  of a move is the only exception. At a violation, the lane stops, and the
  owner ends the session at once.
