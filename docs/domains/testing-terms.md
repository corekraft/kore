# Testing

The [context map](context-map.md) links to this file.

**Unit**:
One class, or one function treated as a class with a single method. It is the
thing a unit test exercises.
_Avoid_: Module, component

**Unit test**:
A test of one unit alone. Everything the unit depends on that has behaviour is
replaced with a mock, including pure helpers and other units in its own
domain. Only types, error classes and constants are real. Unit tests gate
every commit.
_Avoid_: Fast test, spec

**Integration test**:
A test that real units from built domains work together. It may run local
processes and use files, but never a cluster or the network. It may replace a
domain's own cluster-facing modules with scripted replies. Integration tests
never gate a commit. They gate a release. The rule for a merge is in
[Testing](../../AGENTS.md#testing).
_Avoid_: Script test, wiring test, bundle test

**Live test**:
A test that creates, changes or destroys a cluster. It runs only when asked.
_Avoid_: Integration test, live spec, e2e test

**Code domain**:
A group of units with one area of responsibility inside one tool. Units in
other code domains reach it only through its public surface. It sits inside
one domain's owned code. Older ADRs and plans call it a domain.
_Avoid_: Domain (that is the capability grouping), package, layer
