---
status: active
summary: The terms the Kore CLI uses in its own sense, from the command table and a mutating action to the environment lock, the operation journal, the runner and doctor; shared terms link to the context map.
last-verified: 2026-11-29
---

# Kore CLI glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (safety pattern, two-way door), the flag
terms (feature flag, environment flag), _code domain_ and the **Environment
lock**, which [Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli) defines
once for every domain that uses it. One word here has another meaning
elsewhere, and the charter proposes it as a pair for the context map's
[Terms with two meanings](../terms-with-two-meanings.md): a
**Command-line flag** is not a feature flag.

**Command**:
The first word after `kore`, such as `platform`, `local` or `doctor`, as named
in the **Command table**. The domain whose command it is owns what it does.
_Avoid_: Subcommand, verb

**Action**:
The second word after `kore` for a command that takes one, such as `up` in
`kore platform up`.
_Avoid_: Subcommand, operation

**Command table**:
The one map from each **Command** to the module that runs it and the actions
of it that mutate. A command that is not in it does not exist.
_Avoid_: Router, registry

**Mutating action**:
An **Action** the **Command table** lists as a mutation. It needs
`--environment`, runs under the **Environment lock** and is recorded in the
**Operation journal**. Every other action is read-only.
_Avoid_: Write command, destructive action

**Command-line flag**:
An option given to a command, such as `--json` or `--environment`, parsed by
the CLI. Not a feature flag, environment flag or harness flag.
_Avoid_: Flag (alone), switch

**Configured context**:
The kubectl and Helm context an environment's overlay names. Every call a
**Mutating action** makes passes it explicitly, never the current context.
_Avoid_: Current context, kube context

**Environment lock**:
The lock file a **Mutating action** holds for its environment, defined once in
[Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli)
with the other domains that use it.

**Operation journal**:
The append-only file of one environment's mutating operations, one start and
one end entry each, with secret-looking values redacted. An operation with a
start and no end reads as interrupted. Written only by the journal module.
_Avoid_: Log, history, ledger

**Runner**:
The one injectable interface every external process runs through, so every
command is testable with a fake and without a cluster.
_Avoid_: Shell, exec helper

**Device authorization grant**:
The sign-in that `kore login` runs. The CLI asks the identity provider for a
code, the person approves the code in a browser, and the CLI then holds a token
for its short life. The CLI's client, `kore-cli`, holds no secret.
_Avoid_: Device login, token flow

**Watchdog**:
The clock the **Runner** keeps on one child process: at its timeout it sends
SIGTERM, then SIGKILL after a grace period, so a hung tool fails and names
itself.
_Avoid_: Timer, killer

**Doctor**:
`kore doctor`: a read-only report on the host's tools and resources and the
environment's prerequisites, each finding with its fix.
_Avoid_: Preflight, health check

**Portability check**:
The validation that flags a provider name in an application's rendered
manifests, so provider specifics stay in the environment overlay.
_Avoid_: Provider lint

**Rollout feasibility**:
Whether a workload can roll out and drain on the overlay's declared node
count: its peak pod count, its anti-affinity to itself, its `hostPort` and its
disruption budget. Checked by an opt-in spec before live contact.
_Avoid_: Schedulability check

**Container smoke**:
The opt-in check that runs each kore-owned chart's pinned image under docker
and requires it to stay up with no bind error or fatal log line.
_Avoid_: Smoke test (alone), image test
