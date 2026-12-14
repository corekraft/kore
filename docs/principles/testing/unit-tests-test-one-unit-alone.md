# A unit test tests one unit alone

A unit is one class, or one function
treated as a class. Mock everything it depends on that has behaviour, pure
helpers and units in its own domain included; only types, error classes and
constants are real. It starts no process, waits on no real timer, and takes
under 100 ms ([Unit tests mock everything outside the unit and integration tests gate only a release](../../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md);
domains convert one at a time under the [Test Tiers Plan](../../../infra/plans/14-test-tiers.md)).

Part of the [Testing principles](README.md).
