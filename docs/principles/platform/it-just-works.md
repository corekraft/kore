# It just works

One `kore platform up` command, with no manual step, converges an empty or an
existing target to a ready platform every time. After that, the platform, its
operators, its APIs and each app stay available through every change. A
platform update, an app deployment and a config change are all changes of this
kind. One exception is the scheduled reboot window for a kernel update. The
other, for a limited time, is
[agent-runtime on kore-nonprod](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md).
The third, for a limited time and on kore-nonprod only, is a rotation of the keys
of Agent Substrate. It stops the agent sandboxes for some minutes. It ends when
the keys move to the secrets store, on 2027-03-31 at the latest
([The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](../../domains/agent-runtime/decisions/0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-exception-to-it-just-works)).
The fourth exception applies to kore-nonprod only, for a limited time. It stops
the database or the golden store of Agent Substrate during an update. It ends on
2027-01-29 at the latest. It ends earlier when a recorded update on kore-nonprod
shows that the API and the golden store still answer during the restart.
Its record is
[The two one-replica stores of Agent Substrate stop during an update on kore-nonprod, for a limited time](../../domains/agent-runtime/decisions/0412-the-two-one-replica-stores-of-agent-substrate-stop-during-an-update-on-kore-nonprod-for-a-limited-time.md).

Until [feat(agent-runtime): a scheduled job compares the GitHub ranges of kore-nonprod and reports a difference](https://github.com/corekraft/kore/issues/8893)
runs (latest 2027-01-31), agent-runtime on kore-nonprod needs the hand compare
before `kore platform up`
([agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md#the-service-reaches-github-by-address)).

Until [feat(agent-runtime): a check finds an agent sandbox that has no record](https://github.com/corekraft/kore/issues/8918)
runs (latest 2027-01-31), the operator hand-compares kore-nonprod actors and
records. See
[agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md#no-backup-covers-the-records).

A step is complete only when its readiness checks pass.
When a run fails, it stops fast and names the cause.

Part of the [Platform principles](README.md).
