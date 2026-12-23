import { argocdApplicationsCheck } from "./readiness-argocd.js";
import { clientCheck } from "./readiness-client.js";
import { existenceCheck } from "./readiness-existence.js";
import { gatewayCheck, type GatewayContext } from "./readiness-gateway.js";
import {
  namespacedCheck,
  type NamespacedContext,
} from "./readiness-namespaced.js";
import { openbaoCheck } from "./readiness-openbao.js";
import { organizationCheck } from "./readiness-organization.js";
import { xrdCheck } from "./readiness-xrd.js";

export function customCheck(
  context: GatewayContext &
    Pick<NamespacedContext, "capture" | "checkWithBase">,
  resource: string,
): { condition: string; run: (timeout: string) => Promise<void> } | undefined {
  return (
    argocdApplicationsCheck(context, resource) ??
    gatewayCheck(context, resource) ??
    organizationCheck(context, resource) ??
    clientCheck(context, resource) ??
    openbaoCheck(context, resource) ??
    xrdCheck(context, resource) ??
    namespacedCheck(context, resource) ??
    existenceCheck(context, resource)
  );
}
