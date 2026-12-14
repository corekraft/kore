# It just works

One `kore platform up` command, with no manual step, converges an empty or an
existing target to a ready platform every time. After that, the platform, its
operators, its APIs and each app stay available through every change. A
platform update, an app deployment and a config change are all changes of this
kind. The one exception is the scheduled reboot window for a kernel update.
When a run fails, it stops fast and names the cause.

Two gaps stay open:

- On a managed target, `kore platform up` does not create the cluster yet
  ([Decide how kore platform up takes an empty managed target to a ready platform](https://github.com/corekraft/kore/issues/5683)).
- No live run measures availability during a change yet
  ([Decide how every change keeps the platform and each app available](https://github.com/corekraft/kore/issues/5684)).

Part of the [Platform principles](README.md).
