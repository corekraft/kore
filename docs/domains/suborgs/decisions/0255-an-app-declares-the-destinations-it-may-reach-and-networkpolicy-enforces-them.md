---
status: proposed
summary: An app declares the IP destinations and ports it may reach in an egress file in its own repository, the platform refuses any list it cannot enforce, and NetworkPolicy enforces the list for that app only while a dark flag is on; hostnames wait for a capability request.
date: 2026-12-11
last-verified: 2026-12-11
---

# ADR 0255: An app declares the destinations it may reach, and NetworkPolicy enforces them

Source: [Let an app declare its egress and have the platform enforce it](https://github.com/corekraft/kore/issues/1583), under [A suborg is the namespace, quota and trust boundary of its services](0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md).

Refines: [A suborg is the namespace, quota and trust boundary of its services](0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md). That ADR keeps open internet egress as the v1 default and defers a per-app allow-list to a later addition. This ADR is that addition.

Builds on: [An app declares its flags and the platform holds their state](../../app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) (the app declares, in its own repository, and the platform attests the file) and [An app is a service with a two-file record in Kore and its source in its own repository](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md) (the spec file takes only the fields it names, so the egress list does not go there).

## Status

Proposed on 2026-12-11, by the writer of [Let an app declare its egress and have the platform enforce it](https://github.com/corekraft/kore/issues/1583). No code follows until it is accepted. The decider accepts or amends it. No owner decision is open: under [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md), the owner keeps only money.

## Context

- **Open egress today.** Each suborg namespace carries a NetworkPolicy named `suborg-egress`, rendered by the Organization composition. It selects every pod and allows open internet egress, except the pod range, the service range and any recorded API address.
- **Policies add up.** A pod is allowed a flow when any NetworkPolicy that selects it allows that flow. A narrower policy beside `suborg-egress` therefore cannot remove the open rule for the pods it selects. The open rule must stop selecting the pods of an app that declares a list.
- **NetworkPolicy names no host.** It matches pods, namespaces, IP blocks and ports. It cannot match `api.example.com`.
- **The cluster's policy engine is not pinned in the repository.** The repository sets no CNI, so the k3s default applies. Whether NetworkPolicy holds for pods enrolled in the ambient mesh is open ([Prove NetworkPolicy enforcement and the mesh pair live with throwaway namespaces](https://github.com/corekraft/kore/issues/1238)). This ADR does not claim it. The live proof must.
- **Pods carry the service label.** The workload chart puts `app.kubernetes.io/part-of: <service>` on every pod template, so one policy can select one app's pods.

## Decision

- **Where the list lives.** An app declares its egress in an `egress.yaml` at the root of its own repository, beside `flags.yaml`. The platform workflow attests the file with the flags manifest. The spec file gains no field.
- **Who may change it.** The app's repository owns the file. A change reaches the cluster through a release, so the judge sees the new list in the attested release before the platform applies it. This is proposed, not yet decided: the decider may require a platform review of any change that adds a destination.
- **Shape.** The file holds one list, `destinations`. Each entry has:
  - `cidr`: an IPv4 address range, required, in CIDR form;
  - `ports`: a non-empty list of `{ port, protocol }`, where the port is 1 to 65535 and the protocol is `TCP` or `UDP`.

  The schema rejects any other field.

- **An absent or empty file keeps open egress.** No app changes until it declares a destination. The render for such an app stays the same as today.
- **`kore validate` refuses, before any cluster is touched:**
  - a `cidr` that is a hostname or any form other than an IPv4 CIDR, with the message that hostnames are not enforced in v1 and the way to write it as an address range;
  - a `cidr` that overlaps the pod range, the service range or a recorded API address, since the open rule already denies those and a declaration would reopen them;
  - `0.0.0.0/0`, which is open egress under another name: the app should omit the file instead;
  - a port or protocol outside the rule above.
- **Enforcement is two parts, behind a new dark flag `app-egress-declared`** (false in every overlay, requires `suborg-network-policy`):
  1. The workload chart puts the label `platform.kore.dev/egress: declared` on the pod template only when the app declares a list.
  2. The open rule `suborg-egress` gains a selector term that skips labelled pods: `platform.kore.dev/egress` does not exist. A new NetworkPolicy for each declaring app selects its pods, allows DNS and same-namespace traffic exactly as the open rule does today, and adds one rule per declared entry with its ports.

  While the flag is off, every render is byte-identical to today. While it is on, an app that declares nothing has the same allowed flows as today, though its open rule carries the new selector term.

- **Hostnames are not enforced in v1.** Enforcing a name needs one of the options below. None is an existing mechanism that does it, so the choice is filed as a capability request, not decided here.
- **Activation** needs a recorded live outcome through `harness flag activate`. The live proof must show, from a declaring app's pod: a listed address and port reachable; an unlisted address refused; an app with no file unchanged.

## Options considered

| Option                                                | Enforced by             | Verdict                                                                                                                                 |
| ----------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| A. IP range and port per destination                  | NetworkPolicy `ipBlock` | Chosen. The tool is already in the cluster. The render is testable offline. Apps must name addresses.                                   |
| B. Hostnames resolved to addresses at render time     | NetworkPolicy `ipBlock` | Rejected. Addresses change under a fixed list, so the allow goes stale or too wide.                                                     |
| C. Hostnames sent through a platform-run egress proxy | A gateway or the mesh   | Not offered today. The mesh charter offers no waypoint for apps, and the app's configuration must change. File as a capability request. |
| D. A CNI with DNS-name policy                         | A new network plugin    | Rejected for v1. It adds a mechanism where NetworkPolicy suffices.                                                                      |
| E. Mesh identity policy for outside addresses         | The mesh                | Rejected. Mesh identity names workloads, not outside addresses.                                                                         |

## Consequences

- A declaring app keeps DNS and its own namespace and loses every other flow not listed. Its callers and its own outbound calls must use addresses it declares.
- Hostname-based apps wait for option C or a later decision. Until then they keep open egress.
- The enforcement depends on NetworkPolicy holding for ambient pods. Until the live proof passes, the flag stays off.
- Only declaring apps get a pod-template label change. Other apps' pods do not restart.
- The build follows in two slices after acceptance: (a) the flag, the `egress.yaml` schema and `kore validate`, with unit specs; (b) the chart enforcement, a fixture app with a list, and an integration render spec.

## Acceptance

Proposed on 2026-12-11. The decider accepts or amends this ADR. Until it is accepted, the [suborg capabilities](../CAPABILITIES.md) list does not gain a declared-egress entry.
