# It just works

`kore local up` converges on the first run, from a fresh
or an existing profile. A change to what runs in a cluster (images, chart
values, ports, probes, scheduling, readiness) declares a safety pattern and
may merge before a live run; live proof gates turning its flag on. Only
`harness flag activate` turns a platform flag on, after a recorded live-run
verification outcome for that flag and environment, a recorded release-gate
clearance of local proof (when the clearance path is enabled), or an owner
waiver ([ADR 0188](../../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
In local, while the `flag-activate-measurement` flag is on in the local overlay,
`harness flag activate` also turns a declared harness flag on under the measurement
proof, with no recorded outcome
([Local turns a harness flag on to measure it](../../domains/evidence-activation/decisions/0256-local-turns-a-harness-flag-on-to-measure-it.md)).
Inside the owner's charter, the loop runs it itself after a confirmed
outcome, in a production environment too once the advisor or a challenged
brief decides it
([ADR 0215](../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
[ADR 0222](../../decisions/0222-the-owner-keeps-only-money.md)). The one exception is a
platform-owned app flag, which the platform turns on itself under a controlled
rollout (a feature flag or a dark launch) once the criteria its manifest
pre-registered hold and an outcome is recorded
([ADR 0211](../../decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md),
[ADR 0173](../../domains/evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)). A cluster-facing
`no-behaviour-change` has no flag, so it needs a live run before merge, unless a
green identity check proves its output identical (the identity-check decision of [Code and config carry no comments](../../decisions/0204-code-and-config-carry-no-comments.md#decision)). When a
run does fail, it fails fast and names the cause, never just a timeout.
A feature or harness flag that applies to `local` retires once it is on, proven and activated in `local`, with no soak and no read of any other environment. Retirement is an exception to the live-proof gate above, because the behaviour starts elsewhere at its next rollout without a live run. This rule starts only while the `flag-retire-local` flag is on in the local overlay; while it is off, the soak rule of [A feature flag retires after it soaks on in every environment it applies to](../../domains/evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) applies. A retired harness flag keeps its catalog entry, marked `retired: true`, and its local overlay entry as `true`, until a later change can show that no older harness bundle reads them ([A feature or harness flag retires once it is proven and activated in local](../../domains/evidence-activation/decisions/0252-a-feature-or-harness-flag-retires-once-it-is-proven-and-activated-in-local.md)).
Some changes act only on a first install, and no flag can hold them. Such a change needs a live run on an empty target of each environment that the change alters, before merge ([A first-install change that no flag can hold proves itself on an empty target](../../decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md)).
_Audited: `flag-activation`; kb-check reports `harness flag audit`._

Part of the [Platform principles in `AGENTS.md`](../../../AGENTS.md).
