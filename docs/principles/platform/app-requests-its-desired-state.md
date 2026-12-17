# Each app requests its desired state from its own repository

An app keeps the shape of its target state in its own repository. This applies
to an app that is part of Kore and to an app that Kore hosts. Kore is an app
too: the Kore repository keeps the platform state and the record of each suborg
that the platform starts. The shape is data.
Kore keeps each version of the shape and can return to an earlier version. A
change to the shape needs no new build and no new commit pin.

The app requests its shape with a commit to its own repository. The request
needs no ticket, change or review in the Kore repository. Kore registers the app
as a service one time, after Kore and the app establish mutual trust. After
that, each commit builds once and deploys to each environment.

The request goes through a Kore API. A Kore API is any interface that an app
calls:

- a Helm chart that the app imports
- an Argo CD Application
- an HTTP service API
- an MCP tool
- a CLI action in the pipeline of the app

The Kore APIs and controllers hold the state. They make the runtime match the
shape and keep that runtime durable. They deliver each change safely to the
users of the app. The Kore API keeps tenant state in PostgreSQL
([The Kore API keeps tenant state in PostgreSQL](../../domains/kore-api/decisions/0271-the-kore-api-keeps-tenant-state-in-postgresql.md)).

Part of the [Platform principles](README.md).
