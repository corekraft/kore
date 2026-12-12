# Change safety

The [context map](context-map.md) links to this file.

The two terms the suborgs and platform-releases charters use with the same
meaning. Their accepted definitions were the root glossary's Change safety
section; this map now holds them, and the root glossary no longer does (#2433).

**Capacity budget**:
What one cluster may commit to apps: what the node can allocate, less what the
platform's own pods request. The suborg quotas together may use only a fixed
share of it, so a rollout has headroom. An app that does not fit is refused
before it is delivered.
_Avoid_: Quota (a quota enforces one suborg's share of the budget, it is not the
budget), limit

**Maintenance window**:
The announced time in which the one outage a host needs, a kernel reboot, is
allowed to happen. Everything else about maintenance leaves apps up.
_Avoid_: Downtime, outage window
