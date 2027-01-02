# Deploy often from one trusted release

A deployment is mechanical. Kore deploys each change as often as it can, for
example every 30 seconds. A deployment changes no behaviour that users see. A
new behaviour stays off until it activates
([A change activates in stages, each on proof](change-activates-in-stages.md)).
This applies to each Kore platform component and to each app that Kore hosts.

## One release

After mutual trust, each commit of an app builds its container image one time
([Each app requests its desired state from its own repository](app-requests-its-desired-state.md)).
Protected release automation signs the image digest. After that step, the
release is data:

- the signed image digest
- the parts of the chart, which the Kore API keeps
- the values of each environment

The Kore API generates the chart from its data. Kore trusts the chart because
Kore generated it. Argo CD syncs a copy of the generated chart by its digest.

An environment adds only its values. The values are the hostname, the replica
count, the flag state and the secret references. Each part of the release has
a version.

## Each environment runs the same release

A release moves from local to nonprod to prod. Kore checks its health in each
environment. The release goes to the next environment only after it runs
healthy in the environment before it. A promotion moves the
same release and does not build again. A tag never selects what runs. A
rollback names an earlier release.

Only protected release automation makes a release and writes the release lock.
A build on a workstation runs only in its local cluster and never changes the
release lock. _Audited: `image-digest`._

The one exception is the proof run of `kore lanes-proof`. It builds an image on
a workstation and runs it in Docker Compose. That image is never pushed and
never changes the release lock
([The Docker Compose proof run is a recorded exception to the workstation build rule](../../decisions/0519-the-docker-compose-proof-run-is-a-recorded-exception-to-the-workstation-build-rule.md)).

Part of the [Platform principles](README.md).
