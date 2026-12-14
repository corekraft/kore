# A flag activates only on live proof

A change to what runs in a cluster merges behind a flag and declares a safety
pattern. Only `harness flag activate` activates a platform flag, after a
recorded proof for that environment. A change that no flag can hold proves
itself in a live run before it merges. The
[evidence-activation charter](../../domains/evidence-activation/CHARTER.md#activation-routes-and-exceptions)
gives each proof route, each exception and the rule for flag retirement.
_Audited: `flag-activation` (kb-check reports `harness flag audit`)._

Part of the [Platform principles](README.md).
