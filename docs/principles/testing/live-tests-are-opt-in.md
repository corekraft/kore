# Live tests are opt-in

Anything that creates or destroys a cluster runs
only when requested, never in ordinary runs. A cluster-facing `no-behaviour-change`
still needs a live run before merge, unless a green identity check proves its
output identical (the identity-check decision of [Code and config carry no comments](../../decisions/0204-code-and-config-carry-no-comments.md#decision)); any other needs one before its flag turns
on (see [A feature activates in stages, each on proof](../platform/feature-activates-in-stages.md)).

Part of the [Testing principles](README.md).
