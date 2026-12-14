# One owner per resource

Each resource in Kore has one owner, and that owner is a domain. A product
contains one or more domains. Each domain has a list of capabilities. Only the
owner domain sets the desired state of its resources.

A different domain or product uses the capabilities of the owner domain. It
never writes a resource that a different domain owns. With one owner, each
change stays applied. No second writer can undo it.

An app uses Kore only through Kore APIs
([Each app requests its desired state from its own repository](app-requests-its-desired-state.md)).
Each Kore API is a capability of a domain. Thus each request from the app goes
through the owner of the resource.

Part of the [Platform principles](README.md).
