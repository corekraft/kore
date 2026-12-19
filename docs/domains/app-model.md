# App model

The [context map](context-map.md) links to this file.

**Service**:
The deployed unit of an application: one name, one suborg, one set of components, one app record. A repository may hold several.
_Avoid_: App (informal only), microservice, workload

**Suborg**:
An organization one level below the tenant root. It is the namespace, quota and trust boundary of its services, the second label of their hostnames, and may be a short-lived sandbox that is torn down whole.
_Avoid_: Team, project, tenant

**Suborg namespace**:
The one namespace a suborg's services share, named exactly like the suborg and owned by the platform, never by Argo CD or a service.
_Avoid_: App namespace, service namespace

**App record**:
The pair of files in the Kore repository that describe one service: the spec file, which people review, and the release file, which only the platform writes.
_Avoid_: Registration, service manifest

**Grant**:
The provider's decision that lets one named caller use named scopes of one of its components. Every call needs one, in the same suborg or across organizations; the provider's approval policy decides each grant request.
_Avoid_: Allow rule, exception

**Grant request**:
A caller's ask, stated in its own app record, to use named scopes of another service. It is desired state, not access: nothing is granted until the provider decides.
_Avoid_: Access request, subscription

**Approval policy**:
What a provider states for its scopes: approve each grant request at once, send it to the provider's approvers, or refuse it. The caller learns the outcome at once: granted, waiting for approval, or refused.
_Avoid_: Auto-grant, ACL

**Access**:
Who can reach one component of a service and how they prove who they are, written `<reach>-<caller>`, such as `public-user`. A component that states none has `internal-user`.
_Avoid_: Gateway context, exposure, visibility

**Reach**:
The network that can open a connection to a component: `internal`, the tailnet only, or `public`, the internet and the tailnet.
_Avoid_: External, exposure

**Caller**:
The kind of party a component accepts and what it must prove: `user`, a person who signs in; `system`, a workload with its own identity; `agent`, an agent with its own identity, maybe acting for a person; `none`, nobody needs to prove anything.
_Avoid_: Auth mode, noauth

**Scope**:
One named permission a component offers to `system` and `agent` callers. A caller's token holds the scopes it was given.
_Avoid_: Role, permission set

**Member**:
A service, an agent or a person that Kore knows and can attach to platform products.
_Avoid_: Principal (a mesh identity in the Identity glossary), subject (an Undercurrent record), account

**Attachment**:
The link between one member in one environment and one platform product, such as Undercurrent, the flag service or telemetry. Kore makes, changes and withdraws it when the member arrives, changes or leaves: a service when it tries to deploy, an agent when it is spawned, a person when their account is made. The member takes no other step and shapes the attachment only through what it requests. The product keeps its history when an attachment is withdrawn.
_Avoid_: Registration, enrolment, binding, onboarding
