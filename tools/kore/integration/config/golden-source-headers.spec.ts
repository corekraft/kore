import { expect, test } from "vitest";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const document = (source: string, replicas: number) =>
  `---\n# Source: ${source}\napiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: ${replicas}\n`;

test("a render whose Source header names another template still matches the golden when its objects are identical", () => {
  expect(
    withoutSourceHeaders(
      document("golden-path-workload/templates/deployment.yaml", 2),
    ),
  ).toBe(
    withoutSourceHeaders(
      document("golden-path-workload/templates/split-deployment.yaml", 2),
    ),
  );
});

test("a render with a changed object value does not match the golden, even when the Source headers agree", () => {
  const source = "golden-path-workload/templates/deployment.yaml";
  expect(withoutSourceHeaders(document(source, 2))).not.toBe(
    withoutSourceHeaders(document(source, 3)),
  );
});

test("only the # Source header lines are removed, so any other comment line still takes part in the comparison", () => {
  expect(
    withoutSourceHeaders("# Source: a.yaml\n# kept\nkind: ConfigMap\n"),
  ).toBe("# kept\nkind: ConfigMap\n");
});
