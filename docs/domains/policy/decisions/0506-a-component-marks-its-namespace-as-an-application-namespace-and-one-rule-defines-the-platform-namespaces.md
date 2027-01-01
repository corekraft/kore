---
status: accepted
summary: A catalog component may set applicationNamespace to true, which makes its namespace an application namespace. One rule, platformNamespaces, defines the platform namespaces for the admission gate and the Crossplane Secret binding, and it leaves that namespace out while the component is active in the environment.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0506: A component marks its namespace as an application namespace, and one rule defines the platform namespaces

Source: [proof(identity): the credential provider gives one actor its credential on the Substrate trial cluster and refuses the others](https://github.com/corekraft/kore/issues/8395)

Refines: [The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md).

This record sets which namespaces the gate never gates. The Crossplane Secret binding refuses the same namespaces.

## Context

The admission gate listed every catalog component's namespace as a platform namespace. The component `kore-grants-certificate` runs in the namespace `grants`, so `grants` counted as a platform namespace. Two things followed. The gate never gated `grants`, and `kore app up grants` refused to bind the Crossplane Secret role there, because the binding refused every platform namespace.

Grants is an application. `kore app up` creates and enrolls its namespace, so it is not a platform namespace.

The admission gate and the binding each kept their own list, and the two lists had drifted. The gate listed `kube-public` and `kube-node-lease`, and the binding did not refuse them.

No environment installs Grants today. The flag `grants-service` is off in every environment.

## Decision

1. A catalog component may set `applicationNamespace`. It is a boolean. Only a component that brings something into an application namespace sets it to true. A component that leaves the field out, or sets it to false, keeps its namespace as a platform namespace.
2. `platformNamespaces(repository)` is the one rule that defines the platform namespaces. It returns three groups:
   - The fixed system namespaces: `kore-system`, `kube-system`, `kube-public` and `kube-node-lease`.
   - The namespace of each catalog component. The rule omits the namespace of a component that sets `applicationNamespace` to true, but only while that component is active in the environment. A component with no `featureFlag` is always active. A component with a `featureFlag` is active only while that flag is on, read with `featureEnabled`. While the component is inactive, its namespace stays in the list.
   - The backup namespaces. The rule adds them while the flag `database-backups` is on.
3. The admission gate and the Crossplane Secret binding both call `platformNamespaces`. Neither keeps its own list.
4. The catalog refuses a value that is not a boolean. It also refuses `applicationNamespace` set to true on a fixed system namespace. It refuses the same field in a namespace that holds a component without the field. The two namespace refusals name the component, its namespace and the fix. The non-boolean refusal names the component and the fix.

## Reasons

- One rule keeps the gate and the binding in step, so they cannot disagree again.
- A namespace that holds a platform component stays a platform namespace. The catalog refusal keeps a shared namespace from changing sides.
- The field is in the catalog, which has one owner, so the rule reads the same source as the components.

## Consequences

- While `grants-service` is off in every environment, the gate's list holds `grants`, as it does on main. So the gate's list matches main in every environment. The gate generation changes, because it hashes the catalog. Each environment's gate is stale until `kore platform up` runs.
- While `grants-service` is on in an environment, the gate's list and the Crossplane Secret binding leave `grants` out. So `kore app up grants` may bind the Crossplane Secret role there. The binding still refuses every other platform namespace.
- The one change the flag does not hold: the binding now also refuses `kube-public` and `kube-node-lease` in every environment, with the flag off or on. This only refuses more.
- Two other lists keep `grants` as before. The suborg reserved names still reserve every catalog namespace, so a suborg named `grants` stays refused. The image inventory still enrolls `grants`, so its namespace must exist before a platform up in an environment that enforces image inventory.
- The static exemption list `infra/environments/common/values/gatekeeper-admission-deny.yaml` does not name `grants`, so the webhook already covers it. That list belongs to the owner of the deny policy and is not changed by this record.
- A later record that marks a namespace another way replaces this one.
