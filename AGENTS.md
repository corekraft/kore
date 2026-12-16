# AGENTS.md

Rules for working in this repository. Before a change, read the section index each change touches, then the full text of each rule it touches. Rules marked _Enforced_ or _Audited_ are checked by hooks; the rest are guidance ([Enforcement](docs/principles/README.md#enforcement)). Find plans and ADRs through [`docs/index.md`](docs/index.md).

## Principles

- [Platform](docs/principles/platform/README.md): it just works, a change activates in stages on proof, each app requests its desired state from its own repository, coordinate upstream tools, one owner per resource, each domain decides with its own experts, pin everything, apps use open standards, deploy often from one trusted release, secrets live only in the secrets store, fail closed.
- [Platform agents](docs/principles/platform-agents/README.md): an agent is a first-class user, agents work with agents through recorded requests, agent expectations only expand.
- [Safety](docs/principles/safety/README.md): agents have full autonomy except for money, read-only by default, consent before destruction, data outlives its workload, idempotent and resumable, validate before touching a cluster, roles start as hc terminals, every message names its sender, close only your own terminals.
- [Code](docs/principles/code/README.md): minimal dependencies, strict types, domains own their boundaries, side effects behind an interface, actionable errors, structured output, no comments, formatting and lint are automatic.
- [Testing](docs/principles/testing/README.md): test first, tests describe behavior, a unit test tests one unit alone, integration tests and their jobs, live tests are opt-in, coverage only goes up, policies have tests.
- [Changes](docs/principles/changes/README.md): Conventional Commits, commits carry the owner's identity, checks before a commit or in CI, refs until green, change evidence, scans, ASD-STE100 for specs, plans and briefs, record decisions as ADRs.
- [References](docs/principles/references/README.md): refer to things by name, not number.

## Agent skills

- Issues live in GitHub Issues on `corekraft/kore`, through `gh` ([issue tracker](docs/agents/issue-tracker.md)).
- Triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` ([triage labels](docs/agents/triage-labels.md)).
- Domain docs: read `docs/domains/context-map.md`, then the domain's `CHARTER.md`, `GLOSSARY.md` and `decisions/`; the root `GLOSSARY.md` is the term index ([domain docs](docs/agents/domain.md)).
