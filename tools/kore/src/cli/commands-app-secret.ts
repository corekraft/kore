const refusal =
  "kore app-secret refuses to write. No route exists yet for an application secret, because the secrets API has no route. An application secret never enters git, not even encrypted: read the decision Application secrets never enter git, not even encrypted at https://github.com/corekraft/kore/blob/main/docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md. The secrets API route is tracked in the ticket Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag (https://github.com/corekraft/kore/issues/6369). Do not write a file and do not commit a value. Stop and report to the owner of the Secrets product, and name the ticket that needs the value; see the runbook Enter an application secret at https://github.com/corekraft/kore/blob/main/docs/domains/secrets/runbooks/enter-an-application-secret.md.";

export async function appSecretCommand(): Promise<number> {
  throw new Error(refusal);
}
