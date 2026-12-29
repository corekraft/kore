# image-digest-check

A CronJob that compares the digest of each running image with the digest that git names. It fails and names the image when a digest differs, when kubectl cannot read the pods, when no pod matches, when a pod has no image ID, or when the expected digest is empty. An empty list of checks also fails.

It reads pods only: one service account, and a Role and RoleBinding with get and list on pods in each listed namespace. It makes no ClusterRole and reads no Secret, log or exec.

The flag `image-digest-check` is off in every environment. It is not applicable to kore-nonprod, kore-prod, vps or managed-example.

## What kore-local checks

kore-local lists one image: `opa-envoy`, the OPA authorizer Deployment `opa-authorizer` in `opa-system`, container `opa`. Its digest comes from the approved list in `infra/catalog/approved-images.yaml`. The namespace `opa-system` is one that an Argo-owned component already creates, so the Roles of this chart can be applied there.

The agent sandbox image `agent-runtime-agent-sandbox` is not listed on kore-local. Its namespace `agent-sandboxes` exists only where its flag applies, and that flag does not apply to kore-local. The sandbox image comes with kore-nonprod at its next update.
