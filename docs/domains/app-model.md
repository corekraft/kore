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
An entry in a service's spec that lets another named service in another suborg reach it. Without one, traffic between suborgs is denied.
_Avoid_: Allow rule, exception
