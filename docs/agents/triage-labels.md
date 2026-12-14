# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

## Scheduled triage

While the `loop-triage` flag is on in `local`, an hourly timer on kore-agents runs `harness triage run` over the open `needs-triage` issues ([The delivery loop improves itself inside an owner charter](../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)). An issue that lacks a shape or product label gets one read-only reader session that proposes them, which a later run applies. `harness triage run --help` states the rules.

## Outcome labels

`harness outcome record` marks the issue of a closed idea with exactly one of these labels ([Ideas and outcomes are markdown records mirrored to issues](../domains/factory/decisions/0079-idea-and-outcome-records.md)). They are not triage roles and no skill applies them by hand; each must exist in the repository, or the tool fails naming the `gh label create` command.

| Label                  | Meaning                                         |
| ---------------------- | ----------------------------------------------- |
| `outcome:confirmed`    | The measured result met the expected outcome    |
| `outcome:refuted`      | The measured result contradicted the hypothesis |
| `outcome:inconclusive` | The evidence could not settle the hypothesis    |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## Shape labels

Every ticket carries exactly one shape label, the step of its capability's chain that it is ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)). Its body states the same shape on its `**Shape:**` line. How the `## Files` section and the edges follow from the shape is set out in [the issue tracker guide](issue-tracker.md#shape-labels-and-the-files-section).

| Label               | Meaning                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `shape:decision`    | A choice the owner or the decision pipeline makes, with its brief before it is filed        |
| `shape:contract`    | A schema, interface or ADR that other tickets build against, render-only in the cluster     |
| `shape:impl`        | An implementation behind a flag, built against a contract or a stub                         |
| `shape:live-proof`  | A live run that proves one flag in one environment                                          |
| `shape:activation`  | Turns a flag on, after its live proof has recorded a green outcome                          |
| `shape:dev-tooling` | Developer tooling: harness commands, skills, docs and tracker setup, with no cluster change |
| `edge:hot-file`     | Marks a blocked-by link that exists only because two tickets share a file                   |
