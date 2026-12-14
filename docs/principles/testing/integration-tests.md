# Integration tests run real domains together

**Integration tests run real domains together,** never a cluster. They gate
a release, and a merge for a pull request that changes the paths of an
integration job. The `integration` check passes when every job that ran
passed. They never gate a commit.

Part of the [Testing principles in `AGENTS.md`](../../../AGENTS.md).
