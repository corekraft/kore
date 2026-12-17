# It just works

One `kore platform up` command, with no manual step, converges an empty or an
existing target to a ready platform every time. After that, the platform, its
operators, its APIs and each app stay available through every change. A
platform update, an app deployment and a config change are all changes of this
kind. The one exception is the scheduled reboot window for a kernel update.
A step is complete only when its readiness checks pass.
When a run fails, it stops fast and names the cause.

Part of the [Platform principles](README.md).
