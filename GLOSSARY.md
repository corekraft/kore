# Kore

Kore is a platform repository and the agent-driven delivery loop that builds
it. This glossary names the concepts both share.

## Delivery loop

- [ADR](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Idea](docs/domains/context-map.md#delivery-loop): shared (context map)

**Outcome**:
The observed result that closes an idea: an experiment result, a usage result,
or a verification result. A merge is not an outcome. A ranked end-to-end result,
such as shipping an app from push to flag-on, is a cross-domain product, not an
outcome.
_Avoid_: Done, shipped

- [Safe delivery](docs/domains/factory/GLOSSARY.md#delivery-loop): Factory delivery loop

- [Safety pattern](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Two-way door](docs/domains/context-map.md#delivery-loop): shared (context map)

- [One-way door](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Decision brief](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Default on silence](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Owner inbox](docs/domains/context-map.md#delivery-loop): shared (context map)

- [Friction](docs/domains/factory/GLOSSARY.md#delivery-loop): Factory delivery loop

## Product lanes

- [Capability](docs/domains/context-map.md#product-lanes): shared (context map)
- [Domain](docs/domains/context-map.md#product-lanes): shared (context map)
- [Dormant domain](docs/domains/context-map.md#product-lanes): shared (context map)
- [Domain product](docs/domains/context-map.md#product-lanes): shared (context map)
- [Cross-domain product](docs/domains/context-map.md#product-lanes): shared (context map)
- [Charter](docs/domains/context-map.md#product-lanes): shared (context map)
- [Context map](docs/domains/context-map.md#product-lanes): shared (context map)
- [Platform-wide ADR](docs/domains/context-map.md#product-lanes): shared (context map)

## Agent roles

- [Orchestrator](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Challenger](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Main session](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Terminal](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Report](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

**Group**:
The label `group=<name>` that `session spawn` sets on a session started as part
of a pair. `session send` reaches a session's parent, its children and its group
siblings, and nothing else.
_Avoid_: Team, channel

- [Reader](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Writer](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Follow-up](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Judge](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Precheck](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

- [Tool](docs/domains/factory/GLOSSARY.md#agent-roles): Factory delivery loop

## Cost

**Handover**:
A message from a cheap session to the stronger one that passes on a case and
names the reason for it. It is counted as a reading and never enforced.
_Avoid_: Escalation, transfer

## Self-improvement

- [Harness](docs/domains/factory/GLOSSARY.md#self-improvement): Factory delivery loop

- [Guardrail](docs/domains/factory/GLOSSARY.md#self-improvement): Factory delivery loop

**Tier**:
The model and effort a role runs at. Its definition declares it, and only an
escalation or a recorded override changes it. A launch's tier has one origin:
the definition, an escalation, or a recorded override.
_Avoid_: Level, size

- [Primary metric](docs/domains/factory/GLOSSARY.md#self-improvement): Factory delivery loop

- [Ledger](docs/domains/factory/GLOSSARY.md#self-improvement): Factory delivery loop

## Progress and evidence

- [Capability ladder](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

- [Live (capability)](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

- [Fall](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

- [Flow baseline](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

- [Change evidence](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

- [Stale change evidence](docs/domains/factory/GLOSSARY.md#progress-and-evidence): Factory delivery loop

## Harness commands

- [Help guide](docs/domains/factory/GLOSSARY.md#harness-commands): Factory delivery loop

## Testing

- [Unit](docs/domains/context-map.md#testing): shared (context map)
- [Unit test](docs/domains/context-map.md#testing): shared (context map)
- [Integration test](docs/domains/context-map.md#testing): shared (context map)
- [Live test](docs/domains/context-map.md#testing): shared (context map)
- [Code domain](docs/domains/context-map.md#testing): shared (context map)

## Flags and production

- [Feature flag](docs/domains/context-map.md#flags): shared (context map)
- [Environment flag](docs/domains/context-map.md#flags): shared (context map)
- [Harness flag](docs/domains/context-map.md#flags): shared (context map)

- [Flag manifest](docs/domains/context-map.md#flags): shared (context map)

- [Proof run](docs/domains/context-map.md#flags): shared (context map)
- [Retirement](docs/domains/context-map.md#flags): shared (context map)

## Backup and recovery

- [Protection class](docs/domains/data-protection/GLOSSARY.md): Data protection and recovery
- [Recovery kit](docs/domains/data-protection/GLOSSARY.md): Data protection and recovery
- [Recovery hold](docs/domains/data-protection/GLOSSARY.md): Data protection and recovery

## Ingress

**Internal zone**:
The name an organization owns under the internal domain, beside its public zone: `<organizationId>.<internal domain>`, so suborg `api` owns `api.internal.example.com` on a platform with an external Gateway. On a one-domain platform the internal zone is the public zone. A suborg states its internal zone in its record, as it states its zone; the two never coincide where the domains differ.
_Avoid_: Private zone, tailnet zone

## App model

- [Service](docs/domains/context-map.md#app-model): shared (context map)
- [App repository](docs/domains/app-release/GLOSSARY.md): App release pipeline
- [App record](docs/domains/context-map.md#app-model): shared (context map)
- [Spec file](docs/domains/app-release/GLOSSARY.md): App release pipeline
- [Suborg](docs/domains/context-map.md#app-model): shared (context map)
- [Suborg namespace](docs/domains/context-map.md#app-model): shared (context map)
- [Grant](docs/domains/context-map.md#app-model): shared (context map)

## App delivery

- [Platform workflow](docs/domains/images/GLOSSARY.md): Images: supply and trust
- [Attestation](docs/domains/images/GLOSSARY.md): Images: supply and trust

**Candidate**:
An image digest that release automation built and signed but that is not yet
deployed. Images produces it ([images glossary](docs/domains/images/GLOSSARY.md))
and the App release pipeline turns it into a **Bump**. A newer candidate
supersedes a queued one. Candidate also names the Factory delivery loop's
ruleset that audit rules sync into before promotion (ADR 0090); the two senses
are listed under the context map's
[terms with two meanings](docs/domains/context-map.md#terms-with-two-meanings).
_Avoid_: Release candidate, build, artifact, release (alone)

- [Bump](docs/domains/app-release/GLOSSARY.md): App release pipeline

## Work graph

- [Shape](docs/domains/context-map.md#work-graph): shared (context map)
- [Needed-to-build edge](docs/domains/context-map.md#work-graph): shared (context map)
- [Needed-to-prove edge](docs/domains/context-map.md#work-graph): shared (context map)
- [Hot-file edge](docs/domains/context-map.md#work-graph): shared (context map)
- [Contract test](docs/domains/context-map.md#work-graph): shared (context map)
- [Merge queue](docs/domains/context-map.md#work-graph): shared (context map)

- [Resume state](docs/domains/factory/GLOSSARY.md#work-graph): Factory delivery loop
