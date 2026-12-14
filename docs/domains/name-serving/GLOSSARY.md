---
status: active
summary: The terms Name serving uses in its own sense, from the platform Gateway, its class, listeners and ListenerSets to the shared, internal and external Gateways, the default host, hostname claims and reserved names; shared terms link to the context map.
last-verified: 2026-11-29
---

# Name serving glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the app model's service, suborg, suborg namespace and app record,
the flag terms (feature flag, flag manifest, proof run), and the delivery
loop's safety pattern. A word with another meaning elsewhere is listed as a
pair under
[Terms with two meanings](../terms-with-two-meanings.md): this
domain reads _Gateway_ as a Gateway API ingress Gateway, defined below, not as
Telemetry's OpenTelemetry Collector gateway, and _domain_ as Names and
certificates' platform domain when it names a host.

Names and certificates defines the terms this domain's hosts sit under, and
this domain uses each in that sense, never its own:

- the _platform domain_ and the _foreign name_, defined once in the context
  map's [Shared domain terms](../context-map.md#from-names-and-certificates),
  and the _platform domain_ listed under _Domain_ in the context map's
  [Terms with two meanings](../terms-with-two-meanings.md);
- the _internal zone_, listed in the context map's
  [Shared terms](../context-map.md#shared-terms) until #2573 decides its word and
  its move.

Both domains use the internal zone with one meaning, so its definition is the
context map's shared [Internal zone](../context-map.md#from-name-serving) entry,
not one of this domain's. The terms below were split out of the
root glossary by #2429 and keep its meaning.

**Platform Gateway**:
`kore-gateway` in `kore-system`: the Gateway API Gateway the platform chart
`kore-platform-config` owns, with its listeners and its Service. On vps it is
the **Internal Gateway**.
_Avoid_: Ingress controller, load balancer

**Gateway class**:
The implementation that serves a Gateway: agentgateway with
`ingress-agentgateway` on, Istio's otherwise ([agentgateway replaces Istio ingress](decisions/0081-agentgateway-replaces-istio-ingress.md)). A **Class change**
moves a Gateway from one to the other.
_Avoid_: Ingress class, gateway provider

**Class change**:
The run that moves the **Platform Gateway** from Istio's class to
agentgateway's and releases the Istio gateway proxy in the same run, so the
Gateway keeps one owner (`gateway-class-change-release`).
_Avoid_: Gateway migration, cutover

**Ordered rollback**:
Turning agentgateway off over a cluster that runs it: kore reconciles every
component first, then refuses, naming the two `helm uninstall` steps the
operator runs, and exits non-zero (`gateway-rollback-order`). Kore never
uninstalls the CRDs itself.
_Avoid_: Gateway rollback, revert to Istio

**Listener**:
One entry of a Gateway or **ListenerSet**: a hostname, a port, a protocol and,
for HTTPS, the certificate it presents. A listener holds one hostname.
_Avoid_: Virtual host, server block

**ListenerSet**:
A Gateway API object in a suborg namespace that adds **Listeners** to a
platform Gateway, which admits it only from a namespace carrying the
**Shared-gateway label** ([Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md), accepted).
_Avoid_: Per-service Gateway, listener patch

**Route**:
An `HTTPRoute`, or a `TLSRoute` for a database, that attaches to a
**Listener** whose hostname matches its own and sends requests to a workload.
A chart owns its routes; the platform owns the Gateway they attach to.
_Avoid_: Ingress rule, virtual service

**Default host**:
`<service>.<organization>.<platform domain>`: the host every delivered service
is served at before it claims any other, inside its organization's default
zone. The _platform domain_ is Names and certificates' term ([Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md)).
_Avoid_: Service URL, default domain

**Shared Gateway**:
The **Platform Gateway** with the platform organization's wildcard listener,
to which a service's route attaches in place of its own Gateway, behind
`platform-shared-gateway` ([The platform owns the Gateway, its listeners and its certificate; charts own routes only](decisions/0133-the-platform-owns-the-gateway-its-listeners-and-its-certificate-charts-own-routes-only.md), accepted).
_Avoid_: Common gateway, platform ingress

**Shared-gateway label**:
`platform.kore.dev/shared-gateway: "true"` on a namespace the platform owns.
With `platform-shared-gateway` on, the **Shared Gateway** admits routes only
from namespaces that carry it ([The shared Gateway admits routes only from platform-labelled namespaces](decisions/0134-the-shared-gateway-admits-routes-only-from-platform-labelled-namespaces.md), accepted). A preventive layer, not
a boundary on its own.
_Avoid_: Tenant label, gateway selector

**Database listener**:
The `postgres` listener on the **Shared Gateway**: port 5432, TLS passthrough,
so each database keeps its own certificate, behind `database-routes`
([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md), accepted).
_Avoid_: Postgres ingress, database port forward

**Internal Gateway**:
The Gateway that answers only on the tailnet. Every service is reachable
through it by default, and every platform name lives behind it. It keeps the
name `kore-gateway` ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md), accepted).
_Avoid_: Private gateway, tailnet gateway

**External Gateway**:
The Gateway that answers on the public internet, `kore-gateway-external`. A
service reaches it only when its record says so, and only for the hostnames it
claims; it carries HTTPS routes only ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md), accepted).
_Avoid_: Public gateway, edge gateway

**Platform name**:
A name the platform itself serves: the registry, databases, telemetry, the
portal, Keycloak and Argo CD. Each stays a listener on the Gateway objects and
never rides the **External Gateway**.
_Avoid_: System hostname, infrastructure name

**Internal name**:
The name every service has under the _internal zone_ of its suborg, which
is Names and certificates' term: `<service>.<suborg>.<internal domain>`. It
never reaches public DNS ([Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md), accepted).
_Avoid_: Private name, tailnet name

**Hostname claim**:
A hostname a service lists in its record so the platform serves it. The first
claim merged wins and holds the name exclusively until the record or its
suborg is removed ([Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md), accepted).
_Avoid_: Hostname request, domain registration

**Reserved name**:
A label no service may claim and no suborg may take, kept in
`infra/catalog/reserved-hostnames.json`, the one file the owner reviews.
_Avoid_: Blocked name, protected name

**Hostname owner**:
The one organization, and under [Services attach to the platform Gateways through ListenerSets and hostname claims](decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md) the one suborg, that holds a host.
The hostname-ownership constraint reports a route whose host is outside its
owner's zones or held by another ([Bring organization domains by delegation, with one platform default zone each](../names-certificates/decisions/0042-organization-domains-by-delegation.md)).
_Avoid_: Host tenant, route owner
