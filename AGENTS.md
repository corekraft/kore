# AGENTS.md

Rules for working in this repository. Before a change, read the section index each change touches, then the full text of each rule it touches. Rules marked _Enforced_ or _Audited_ are checked by hooks; the rest are guidance ([Enforcement](docs/principles/README.md#enforcement)). Find plans and ADRs through [`docs/index.md`](docs/index.md).

## Principles

- [Platform](docs/principles/platform/README.md): it just works, a change activates in stages on proof, each app requests its desired state from its own repository, coordinate upstream tools, one owner per resource, each domain decides with its own experts, pin everything, apps use open standards, deploy often from one trusted release, secrets live only in the secrets store, fail closed, repeated friction improves the tooling.
- [Platform agents](docs/principles/platform-agents/README.md): an agent is a first-class user with structured output, actionable errors and documents written for it in ASD-STE100, agents work with agents through recorded requests, agent expectations only expand.
- [Safety](docs/principles/safety/README.md): agents have full autonomy except for money, data outlives its workload, restore drills prove each backup, every operation is safe to retry.
- [Testing](docs/principles/testing/README.md): try each change as its user, keep the ticket open until it holds the proof, observe each rollout stage against the control group, tests come first and drive the interface.
- [Changes](docs/principles/changes/README.md): merging is safe when the change follows its safety pattern and the required checks are green, record each significant change as an ADR.
- [References](docs/principles/references/README.md): refer to things by name, not number.

## Agent skills

- Issues live in GitHub Issues on `corekraft/kore`, through `gh` ([issue tracker](docs/agents/issue-tracker.md)).
- Triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` ([triage labels](docs/agents/triage-labels.md)).
- Domain docs: read `docs/domains/context-map.md`, then the domain's `CHARTER.md`, `GLOSSARY.md` and `decisions/`; the root `GLOSSARY.md` is the term index ([domain docs](docs/agents/domain.md)).
