import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const component = "kore-signin-test-user";
const flag = "signin-test-user-proof";

async function renderLocal(flagOn: boolean): Promise<string> {
  const repository = await loadRepository("local");
  repository.environment.features = {
    ...repository.environment.features,
    [flag]: flagOn,
  };
  const found = repository.catalog.components.find(
    (candidate) => candidate.name === component,
  );
  if (found === undefined) {
    throw new Error(
      `no component named ${component} in the catalog: add it to infra/catalog/components.yaml with featureFlag ${flag}`,
    );
  }
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, found, helmTemplateArgs(repository, found)),
    { cwd: repository.root, encoding: "utf8" },
  );
}

test("with the flag off, the local render makes no object of the sign-in test user chart", async () => {
  expect((await renderLocal(false)).trim()).toBe("");
});

test("with the flag on, the local render makes the proof Job in kore-signin-test", async () => {
  const text = await renderLocal(true);
  expect(text).toMatch(/^kind: Job$/m);
  expect(text).toMatch(/^  name: signin-check$/m);
  expect(text).toMatch(/^  namespace: kore-signin-test$/m);
});

test("with the flag on, the local render makes the user config whose check reads the local Undercurrent and Keycloak addresses", async () => {
  const text = await renderLocal(true);
  expect(text).toMatch(/^kind: ConfigMap$/m);
  expect(text).toMatch(/^  name: signin-check-user$/m);
  expect(text).toContain(
    '    APP="https://undercurrent.canary.kore.internal/"',
  );
  expect(text).toContain(
    '    LOGIN="https://keycloak.platform.kore.internal/realms/platform/login-actions/"',
  );
  expect(text).toContain(
    '    AVAIL="https://undercurrent.canary.kore.internal/api/cockpit/availability"',
  );
  expect(text).toContain(
    '    WHOAMI="https://undercurrent.canary.kore.internal/api/whoami"',
  );
  expect(text).toContain('    MARK="\\"signedIn\\":true"');
});

test("with the flag on, the Job mounts the local CA bundle, and every curl of the check trusts it and never skips the certificate check", async () => {
  const text = await renderLocal(true);
  expect(text).toMatch(
    /- name: local-ca\n\s+configMap:\n\s+name: "kore-local-ca"/,
  );
  expect(text).toMatch(/mountPath: \/local-ca\n\s+readOnly: true/);
  expect(text).toContain(
    "    cat /etc/ssl/certs/ca-certificates.crt /local-ca/bundle.crt > /tmp/ca.crt",
  );
  expect(text).toContain("    CA=/tmp/ca.crt");
  const curls = text.split("\n").filter((line) => line.includes("curl "));
  expect(curls.length).toBeGreaterThan(0);
  expect(curls.filter((line) => !line.includes("--cacert"))).toEqual([]);
  expect(text).not.toMatch(/curl[^\n]* (-k|--insecure)\b/);
  expect("    curl -k https://x").toMatch(/curl[^\n]* (-k|--insecure)\b/);
});
