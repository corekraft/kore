---
status: accepted
summary: A CronJob compares the running digest of each listed image with the digest that git names, reads pods only in each listed namespace, and stays behind a flag that is off in each environment.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0460: A CronJob compares the running digest of each listed image with git, behind a flag that is off

Source: [ci(app-release): one check job compares each running image with the digest that git names](https://github.com/corekraft/kore/issues/9468)

## Context

Checking that a running image is the one git names was a manual read. The ticket asked for one check job for both kinds of image: the agent sandbox image and an app. owner-main decided on 2026-12-27 the bounds of the job: one service account inside the cluster, with get and list on pods, Roles in the named namespaces only, no ClusterRole, no exec, no logs and no Secrets, on git and the local platform now.

An advisor decided the form on the ticket. The check reads the running digest from the cluster, so it needs a new access to the cluster, and that access is the one owner-main bounded.

## Decision

1. **Form.** The check is a CronJob. Its script sits in a ConfigMap, in the small chart [image-digest-check](../../../../infra/charts/image-digest-check/README.md). No TypeScript is added under `tools/harness`.

2. **Listed images.** Each entry names its namespace, its pod label, its container, its digest and its source file in git. Only a namespace that exists on kore-local when the chart syncs is listed. The first slice lists one image there, the OPA authorizer image `opa-envoy` in `opa-system`. The sandbox image and an app release file come later, in their own slices.

3. **Failure.** The job fails and names the image when a running digest differs from the listed digest, when kubectl cannot read the pods, when no pod matches the label, when an image ID has no repository digest, when the listed digest is empty, and when the list of entries is empty.

4. **Access.** One service account in the chart namespace. A Role and a RoleBinding in each listed namespace, each with get and list on pods and no other verb or resource. No ClusterRole, no exec, no logs and no Secrets.

5. **Flag.** The flag `image-digest-check` applies to kore-local only. It is off there, and it is not applicable to kore-nonprod, kore-prod, vps or managed-example. Those four keep it false.

## Consequences

- The check passes on kore-local only when its one listed pod runs the listed digest. A pass and a failure on kore-local are still to be recorded, so the ticket stays open.
- The sandbox image joins the list at the next update of kore-nonprod, with its own namespace.
- The shell of the kubectl image is not yet shown by a run. The layer listing shows `/bin/sh` as a link to busybox, and that is recorded as stated, not proven.
- Nothing here turns the flag on in any environment.
