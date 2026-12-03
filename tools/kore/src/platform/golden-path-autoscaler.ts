export interface Autoscaler {
  minReplicas: number;
  maxReplicas: number;
  scaleDownWindowSeconds: number;
}

export const defaultScaleDownWindowSeconds = 300;

interface Autoscalers {
  items?: {
    spec?: {
      scaleTargetRef?: { kind?: string; name?: string };
      minReplicas?: number;
      maxReplicas?: number;
      behavior?: { scaleDown?: { stabilizationWindowSeconds?: number } };
    };
  }[];
}

export function autoscalerOf(
  listing: string,
  deployment: string,
): Autoscaler | undefined {
  const { items = [] } = JSON.parse(listing) as Autoscalers;
  const target = items.find(
    ({ spec }) =>
      spec?.scaleTargetRef?.kind === "Deployment" &&
      spec.scaleTargetRef.name === deployment,
  );
  if (target?.spec === undefined) {
    return undefined;
  }
  return {
    minReplicas: target.spec.minReplicas ?? 1,
    maxReplicas: target.spec.maxReplicas ?? 1,
    scaleDownWindowSeconds:
      target.spec.behavior?.scaleDown?.stabilizationWindowSeconds ??
      defaultScaleDownWindowSeconds,
  };
}
