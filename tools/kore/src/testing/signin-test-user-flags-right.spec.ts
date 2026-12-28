import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the signin-test-user chart: the flags right", () => {
  it("gives the Job get on the one flags ConfigMap of the Undercurrent namespace, and no other verb", () => {
    const text = read("templates/flags-rbac.yaml");
    expect(text).toMatch(/kind: Role\n/);
    expect(text).toMatch(
      /resources: \["configmaps"\]\n\s+resourceNames: \[\{\{ required "flagsConfigMap must be set[^\n]*\n\s+verbs: \["get"\]/,
    );
    expect(text.match(/verbs:/g)).toHaveLength(1);
  });

  it("binds the Role to the Job's own service account, in the chart's namespace", () => {
    expect(read("templates/flags-rbac.yaml")).toMatch(
      /subjects:\n\s+- kind: ServiceAccount\n\s+name: signin-test-job\n\s+namespace: \{\{ \.Values\.namespace \}\}/,
    );
  });

  it("puts the Role and its RoleBinding in the flags namespace, which the values name", () => {
    const text = read("templates/flags-rbac.yaml");
    expect(
      text.match(/namespace: \{\{ required "flagsNamespace must be set/g),
    ).toHaveLength(2);
  });

  it("keeps the flags Role and its RoleBinding inside the enabled switch, so the flag off removes both", () => {
    const text = read("templates/flags-rbac.yaml");
    expect(text.startsWith("{{- if .Values.enabled }}")).toBe(true);
    expect(text.trimEnd().endsWith("{{- end }}")).toBe(true);
  });

  it("takes the flags namespace and the ConfigMap name from the values, with no default", () => {
    expect(read("values.yaml")).toMatch(/^flagsNamespace: ""$/m);
    expect(read("values.yaml")).toMatch(/^flagsConfigMap: ""$/m);
  });
});
