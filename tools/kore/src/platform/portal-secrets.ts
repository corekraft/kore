import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { ensureBackstageOidc } from "./backstage-oidc.js";
import { ensureKeycloakAdmin } from "./keycloak-admin.js";

export { ensureKeycloakProviderCredentials } from "./keycloak-admin.js";

export async function ensurePortalSecrets(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  await ensureKeycloakAdmin(repository, runner);
  await ensureBackstageOidc(repository, runner);
}
