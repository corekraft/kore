# A feature activates in stages, each on proof

An activation changes what users see, so each activation needs proof. A
deployment does not
([Deploy often from one trusted release](deploy-often-from-one-trusted-release.md)).
This applies to each Kore platform component and to each app that Kore hosts.

A change to what runs merges behind a flag and declares a safety pattern. A
flag activates in each environment on its own: local, nonprod and prod. In
each environment, a feature activates for its users in this order:

1. one user that the app names
2. a group of users that the app names
3. a percentage of the users
4. all users

Each stage records proof that the feature was active and running for that set
of users in that environment. The next stage starts only after that proof. The app owner starts
each stage, holds it or returns to an earlier stage. If a proof fails, the
feature returns to the stage before it.

A change that no flag can hold proves itself in a live run before it merges.
Only `harness flag activate` activates a platform flag. The
[evidence-activation charter](../../domains/evidence-activation/CHARTER.md#activation-routes-and-exceptions)
gives each proof route, each exception and the rule for flag retirement.
_Audited: `flag-activation` (kb-check reports `harness flag audit`)._

Part of the [Platform principles](README.md).
