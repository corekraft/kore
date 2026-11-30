---
status: active
summary: The terms the Golden-path app kit uses in its own sense, from the golden path and its two templates to the workload chart, the training run and the autoscaling defaults; shared terms link to the context map.
last-verified: 2026-11-30
---

# Golden-path app kit glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the app model terms (service, suborg, app record), the flag terms
(feature flag, flag manifest, proof run) and the delivery loop terms (ADR,
safety pattern). The app flag and its state are App flags' terms
([glossary](../app-flags/GLOSSARY.md)). A word with another meaning elsewhere
is listed as a pair under
[Terms with two meanings](../context-map.md#terms-with-two-meanings).

**Golden path**:
The shape every service starts from: a **Static frontend** and a **BFF** on one
host, with its data behind platform APIs. A team may leave it only by a
recorded **Escape hatch**.
_Avoid_: Paved road, blueprint

**BFF**:
Backend for frontend: the small, stateless backend each **Static frontend**
gets, served at `/api` on its service's host. It holds the service's secrets
and session, so neither reaches the browser, and it scales horizontally.
_Avoid_: API server, backend

**Static frontend**:
A service's frontend as a static build, served from an image built on a pinned
static-server base, signed and deployed by digest, at `/` on its service's
host.
_Avoid_: SPA, web app

**Golden-path template**:
One of the two starting points a service's repository is made from:
`templates/kotlin-bff` and `templates/static-frontend`. Not a Helm chart
template and not a Backstage Software Template, which creates a repository
from these.
_Avoid_: Starter, scaffold

**Workload chart**:
The `golden-path-workload` Helm chart that runs one service's **Static
frontend** and **BFF**: their Deployments, autoscalers, disruption budgets and
mounted files. Not the delivery chart, App release pipeline's, which sets its
values.
_Avoid_: Service chart, app chart

**Training run**:
The run of the **BFF** at build time, with the same JDK, flags and agent and no
secret, that stops once the Spring context has refreshed and leaves the
**AOT cache**.
_Avoid_: Warm-up, profiling run

**AOT cache**:
The JDK ahead-of-time cache of loaded and linked classes that a **Training
run** produces, baked into the BFF image as a Jib layer and used on every
start. A different JDK, flag or agent makes it invalid, and the BFF then starts
normally, more slowly.
_Avoid_: CDS archive, snapshot

**Autoscaling defaults**:
What the **Workload chart** renders while `autoscaling-defaults` is on: a CPU
HorizontalPodAutoscaler of at least two replicas and a PodDisruptionBudget per
Deployment, and no replica count of its own.
_Avoid_: HPA config, scaling policy

**Signed-in BFF**:
A **BFF** while `golden-path-signin` is on: it signs users in through its
service's Keycloak client and keeps their session. While the session is in
memory, it runs as one pod with no autoscaler.
_Avoid_: Authenticated BFF, auth proxy

**Escape hatch**:
A recorded choice to leave the **Golden path** for one service, such as a
**Static frontend** hosted outside the cluster or a native-image **BFF**. The
service records why.
_Avoid_: Exception (alone), opt-out
