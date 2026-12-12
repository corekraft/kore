# Flags

The [context map](context-map.md) links to this file.

**Feature flag**:
A flag that holds back a platform capability until it is proven live. It is
retired once it is on in every environment it applies to.
_Avoid_: Toggle, switch

**Environment flag**:
A flag that selects how one kind of environment is built, not a capability. It
stays a flag and is never retired.
_Avoid_: Feature flag, environment variable

**Harness flag**:
A flag for the delivery loop's own tooling. It is read where the loop runs, not
in the cluster.
_Avoid_: Platform flag

**Flag manifest**:
The one file that declares each flag's kind, the environments it applies to and
the flags it requires.
_Avoid_: Flag registry, flag list

**Proof run**:
A live run that turns one new flag on in an environment from the pull request
that carries it, using only release chart and image locks, to produce that
flag's outcome.
_Avoid_: Test run, canary

**Retirement**:
Deleting a feature flag, its off path and their tests once it has soaked.
_Avoid_: Cleanup, removal
