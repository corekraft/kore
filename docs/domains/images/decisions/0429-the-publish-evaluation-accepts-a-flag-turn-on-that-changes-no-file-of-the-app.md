---
status: accepted
summary: Kore eval accepts the activation pattern when the commit changes no file of the app except tests and docs, and attests no-behaviour-change, because the pattern in the attestation describes the image. The judge keeps the proof of the turn-on.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0429: The publish evaluation accepts a flag turn-on that changes no file of the app

Accepted by the owner on 2026-12-27.

Source: [The image eval of an app refuses the pattern value of a flag turn-on](https://github.com/corekraft/kore/issues/9341)

Refines: [A flag turned on outside local is an activation the judge checks with its proof](../../factory/decisions/0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md)

## Context

A pull request that turns a flag on outside local declares the safety pattern `activation`. The judge checks its proof before the merge. The commit on main then has the trailer `Safety-pattern: activation`.

The image workflow of an app also starts when an environment overlay changes. The publish evaluation reads the trailer of that commit, and `activation` is not one of its patterns. The evaluation fails, and the workflow signs nothing. [One of these runs](https://github.com/corekraft/kore/actions/runs/52053143581) failed on a commit that changed one overlay value and one spec file outside the app.

The refusal protects nothing. The image holds only the files of the app, and the turn-on changes none of them.

## Decision

1. The publish evaluation accepts `activation` for a commit that changes no file of the app except tests and docs.
2. It refuses `activation` for a commit that changes any other file of the app, and the failure names the files. A migration or a flag declaration is such a file.
3. The attestation of an accepted turn-on says `no-behaviour-change`. The pattern in the attestation describes the image, and the image did not change. The commit on main keeps the record of the turn-on.
4. The head commit can be a turn-on while one earlier commit in the range changes the app. The evaluation then judges the earlier commit by its own trailer.
5. The evaluation does not check the proof of the turn-on. The judge does that before the merge, and stays the only place that does.
6. Only the publish evaluation accepts `activation`. The pull request check of an app still refuses it. A pull request that changes the app is not only a turn-on.

## Other ways considered

- Attest `activation`. The bump checklist of the app release refuses that value, and it would say that the image turns a flag on, which is not true.
- Do not start the image workflow on an overlay change. The overlay holds the flag that turns the publish on, so that turn-on would then publish nothing.
- Record a correction for each turn-on commit. A correction is for a wrong trailer, and these trailers are right.

## Consequences

- A flag turn-on no longer fails the image workflow of an app that it does not change.
- An app cannot use `activation` to pass a source change.
- The workflows call the evaluation at a pinned commit. A later change moves the pins, and adds the new signer identity to the image trust list of kore-nonprod. Until then the workflows use the old rule.
