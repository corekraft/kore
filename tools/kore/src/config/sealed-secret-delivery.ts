import type { ChartDeliveryValues } from "./chart-delivery.js";
import { featureEnabled, sealedSecretDeliveryFlag } from "./features.js";
import type { Repository } from "./types.js";

export function sealedSecretValues(
  repository: Repository,
): Pick<
  ChartDeliveryValues,
  "sealedSecretDelivery" | "sealedSecretNamespaces"
> {
  if (!featureEnabled(repository.environment, sealedSecretDeliveryFlag)) {
    return {};
  }
  const { name, sealedSecretDelivery: declared } = repository.environment;
  if (declared === undefined) {
    throw new Error(
      `sealedSecretDelivery in infra/environments/${name}/environment.yaml must name the platform repository and the namespaces that hold SealedSecret files, because ${sealedSecretDeliveryFlag} is on; add the block or turn ${sealedSecretDeliveryFlag} off`,
    );
  }
  return {
    sealedSecretDelivery: { environment: name, repoURL: declared.repoURL },
    sealedSecretNamespaces: [...declared.namespaces],
  };
}

export function sealedSecretDeliveryArgs(
  delivery: ChartDeliveryValues,
): string[] {
  if (
    delivery.sealedSecretDelivery === undefined ||
    delivery.sealedSecretNamespaces === undefined
  ) {
    return [];
  }
  return [
    "--set-json",
    `sealedSecretDelivery=${JSON.stringify(delivery.sealedSecretDelivery)}`,
    "--set-json",
    `sealedSecretNamespaces=${JSON.stringify(delivery.sealedSecretNamespaces)}`,
  ];
}
