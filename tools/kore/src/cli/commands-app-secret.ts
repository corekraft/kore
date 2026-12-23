const refusal =
  "kore app-secret refuses to write an application secret into git: an application secret never enters git, not even encrypted. The secrets API has no route now, so no other way to enter an application secret exists yet. Do not write the file and do not commit a value. Stop and report to the owner of the Secrets product, who names the route when the secrets API ships. The runbook docs/domains/secrets/runbooks/enter-an-application-secret.md says the same.";

export async function appSecretCommand(): Promise<number> {
  throw new Error(refusal);
}
