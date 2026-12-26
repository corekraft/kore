import { vi } from "vitest";
import {
  absolute,
  alertEmailHelmArgs,
  applicationImageArgs,
  alertForwardingHelmArgs,
  componentValues,
  backupAlertDataSourceHelmArgs,
  componentVersion,
  dashboardSidecarHelmArgs,
  expandVersions,
  featureHelmArgs,
  gatewayClassName,
  keycloakOperatorProbeHelmArgs,
  noMatchPolicy,
  platformHelmArgs,
  prometheusPortalHelmArgs,
  registeredServiceHelmArgs,
  registryHelmArgs,
  suborgDeliveryArgs,
} from "../config/index.js";

export function configAnswers(): void {
  vi.mocked(absolute).mockImplementation(
    (repo, path) => `${repo.root}/${path}`,
  );
  vi.mocked(alertEmailHelmArgs).mockReturnValue([]);
  vi.mocked(alertForwardingHelmArgs).mockReturnValue([]);
  vi.mocked(componentValues).mockReturnValue([]);
  vi.mocked(componentVersion).mockReturnValue("1.2.3");
  vi.mocked(backupAlertDataSourceHelmArgs).mockReturnValue([]);
  vi.mocked(dashboardSidecarHelmArgs).mockReturnValue([]);
  vi.mocked(expandVersions).mockImplementation((_repo, value) => value);
  vi.mocked(featureHelmArgs).mockReturnValue([]);
  vi.mocked(gatewayClassName).mockReturnValue("kore-gateway");
  vi.mocked(keycloakOperatorProbeHelmArgs).mockReturnValue([]);
  vi.mocked(noMatchPolicy).mockReturnValue("warn");
  vi.mocked(platformHelmArgs).mockReturnValue([]);
  vi.mocked(suborgDeliveryArgs).mockReturnValue([]);
  vi.mocked(applicationImageArgs).mockReturnValue([]);
  vi.mocked(prometheusPortalHelmArgs).mockReturnValue([]);
  vi.mocked(registeredServiceHelmArgs).mockReturnValue([]);
  vi.mocked(registryHelmArgs).mockImplementation((_env, name) => [
    "--set-string",
    `registry=${name}`,
  ]);
}
