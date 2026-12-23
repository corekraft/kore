# Enter an application secret

Status: no route exists yet. No person and no agent may enter an application secret into git.

An application secret never enters git, not even encrypted. It enters the platform only through the secrets API of the Secrets product, as [Application secrets never enter git, not even encrypted](../decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) requires. The secrets API has no route now. So no other way to enter an application secret exists yet.

## What to do now

1. Do not commit an application secret to git, encrypted or plain.
2. Do not write a `.enc.yaml` file under `infra/environments/<environment>/secrets/` by hand.
3. Do not run `kore app-secret`. It refuses to write the file. Its error names this runbook.
4. Stop. Report to the owner of the Secrets product. Name the ticket that needs the value, so the owner can route it when the secrets API ships.

## When the route exists

The owner of the Secrets product replaces this runbook when the secrets API has a route. Until then, no step in this runbook applies.
