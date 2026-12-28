export const goldenMarkerName = "kore-local-golden-build";
export const goldenMarkerNamespace = "ate-system";

export interface GoldenMarker {
  templateName: string;
}

export interface GoldenMarkerPorts {
  readMarker(): Promise<GoldenMarker | undefined>;
}

const templatePattern = /^sandbox-[0-9a-f]{12}$/;

export function goldenBuildNeeded(
  marker: GoldenMarker | undefined,
  templateName: string,
): boolean {
  return marker === undefined || marker.templateName !== templateName;
}

export async function goldenNeedsBuild(
  ports: GoldenMarkerPorts,
  templateName: string,
): Promise<boolean> {
  return goldenBuildNeeded(await ports.readMarker(), templateName);
}

export function parseGoldenMarker(text: string): GoldenMarker {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} is not JSON (${String(error)}). Read it with kubectl --context k3d-kore-local --namespace ${goldenMarkerNamespace} get configmap ${goldenMarkerName} -o json.`,
    );
  }
  const templateName = (parsed as { data?: { templateName?: unknown } })?.data
    ?.templateName;
  if (typeof templateName !== "string" || !templatePattern.test(templateName)) {
    throw new Error(
      `The ConfigMap ${goldenMarkerName} in ${goldenMarkerNamespace} has data.templateName ${JSON.stringify(templateName)}, and it must be sandbox-<12 hexadecimal characters>. Read it with kubectl --context k3d-kore-local --namespace ${goldenMarkerNamespace} get configmap ${goldenMarkerName} -o json.`,
    );
  }
  return { templateName };
}
