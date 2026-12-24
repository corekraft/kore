# It just works

One `kore platform up` command, with no manual step, converges an empty or an
existing target to a ready platform every time. After that, the platform, its
operators, its APIs and each app stay available through every change. A
platform update, an app deployment and a config change are all changes of this
kind. One exception is the scheduled reboot window for a kernel update. The
other, for a limited time, is
[agent-runtime on kore-nonprod](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md).

Until [the scheduled compare job](https://github.com/corekraft/kore/issues/8893)
runs (latest 2027-01-31), agent-runtime on kore-nonprod needs the hand compare
before `kore platform up`
([the record](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md#the-service-reaches-github-by-address)).

A step is complete only when its readiness checks pass.
When a run fails, it stops fast and names the cause.

Part of the [Platform principles](README.md).
