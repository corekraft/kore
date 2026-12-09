import { join } from "node:path";
import type { IdentityCommand } from "./identity-check.js";
import type { ChartMaterializer } from "./identity-helm.js";

export const PROBE_TEMPLATE = `{{- define "t" -}}
{{- if kindIs "map" . -}}{ {{- range $k, $v := . }}{{ $k | quote }}:{{ include "t" $v }},{{ end -}} }
{{- else if kindIs "slice" . -}}[{{ range . }}{{ include "t" . }},{{ end }}]
{{- else -}}{{ typeOf . }}={{ mustToJson . }}{{- end -}}
{{- end -}}
probe: {{ include "t" .Values | quote }}
`;

export interface ProbeInput {
  chartYaml: string;
  values: string;
  layer?: string;
}

export type Probe = (input: ProbeInput) => string;

const LAYER_FILE = "layer.yaml";

export function probeOf(
  charts: ChartMaterializer,
  run: IdentityCommand,
): Probe {
  return ({ chartYaml, values, layer }) => {
    const workspace = charts.materialize([
      { path: "Chart.yaml", content: chartYaml },
      { path: "values.yaml", content: values },
      { path: "templates/p.yaml", content: PROBE_TEMPLATE },
      ...(layer === undefined ? [] : [{ path: LAYER_FILE, content: layer }]),
    ]);
    try {
      return run("helm", [
        "template",
        "identity-probe",
        workspace.dir,
        ...(layer === undefined
          ? []
          : ["--values", join(workspace.dir, LAYER_FILE)]),
      ]);
    } finally {
      workspace.dispose();
    }
  };
}
