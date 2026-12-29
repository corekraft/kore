# One owner per resource

Each resource in Kore has one owner. The owner is one of these:

- a domain
- a cross-domain product, for its integration only
- the platform owner, for the files that the context map gives it

Only the owner sets the desired state of its resources. Inside the owner, one
tool or component writes each resource. Each domain has a list of
capabilities. A product uses the capabilities of one or more domains.

A different domain or product uses the capabilities of the owner. It never
writes a resource that a different owner holds. With one writer, each change
stays applied. No second writer can undo it.

Two recorded exceptions:

- [The closing-words step is a second writer of the release body, and the release content proof accepts the body it leaves](../../domains/factory/decisions/0405-the-closing-words-step-is-a-second-writer-of-the-release-body-and-the-release-content-proof-accepts-the-body-it-leaves.md).
- [Lanes gives tickets under a consent of the signed-in person](../../domains/identity/decisions/0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md). A person turns the client of Lanes off in the Keycloak console in a stop.

An app uses Kore only through Kore APIs
([Each app requests its desired state from its own repository](app-requests-its-desired-state.md)).
Each Kore API is a capability of a domain. Thus each request from the app goes
through the owner of the resource.

Part of the [Platform principles](README.md).
