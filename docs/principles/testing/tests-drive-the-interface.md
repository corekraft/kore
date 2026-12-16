# Tests drive the interface

Write the test first. See it go red, then write the minimum code that makes it
green. The test is the first user of the code, so it drives the interface.

- **Inside a domain, test the class.** The test mocks each dependency of the
  class, a vendor included.
- **At the edge of a domain, test the usage.** The test uses what the domain
  exposes in the same way as another domain does. What the domain exposes is a
  concept in the terms of its glossary. The vendor stays inside
  ([Applications use open standards](../platform/open-standards.md)).
- **Between domains, the concept is the vendor.** A domain that depends on the
  concept mocks it as it mocks a vendor. The same rules then apply in that
  domain.

**An eval is the test of an agent.** The expectations are the interface, and the
definition is the implementation. When an eval fails, change the definition
until the eval passes
([Agent expectations only expand](../platform-agents/agent-expectations-only-expand.md)).

**Tests describe behavior.** The name of a test states the guarantee. The test
asserts the outcome, and also what must not happen.

A refactor is safe when the existing tests stay green without edits.

Part of the [Testing principles](README.md).
