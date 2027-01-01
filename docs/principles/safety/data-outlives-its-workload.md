# Data outlives its workload

An app keeps its data apart from its workload, so a change to the workload never touches the data. This rule applies to each Kore platform component and to each app that Kore hosts.

- Each app has two releases. The resources release holds its claims, such as a database, a bucket or a volume. The workload release holds its pods, services and routes.
- The resources release is ready before the workload release starts.
- Each claim that holds data declares a retention policy. The default keeps the data.
- A removal of the app keeps its data. Only an explicit purge deletes data.

One exception, for a limited time, is
[agent-runtime on kore-nonprod](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md).

Until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only, the timed deletion of a transcript of an agent sandbox with no mark is the exception. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](../../domains/agent-runtime/decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).

Part of the [Safety principles](README.md).
