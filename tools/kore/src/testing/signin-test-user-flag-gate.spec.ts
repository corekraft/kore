import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the sign-in test user proof Job: the flag gate", () => {
  it("reads the Undercurrent flag ConfigMap before it makes any Secret or User", () => {
    const script = read("templates/user-config.yaml");
    const flags = script.indexOf("FLAGS=$API/api/v1/namespaces/$FLAGS_NS/");
    const secret = script.indexOf('"kind":"Secret"');
    expect(flags).toBeGreaterThan(-1);
    expect(secret).toBeGreaterThan(flags);
    expect(script.indexOf("cleanup() {")).toBeGreaterThan(flags);
  });

  it("stops with exit 1 and no User unless the flag is exactly true, and names the flag in its message", () => {
    const script = read("templates/user-config.yaml");
    const check = script.indexOf(
      "grep -qF 'undercurrent.signin-test-read-only\\\":true'",
    );
    expect(check).toBeGreaterThan(-1);
    const stop = script.slice(check, check + 400);
    expect(stop).toMatch(/undercurrent\.signin-test-read-only is not true/);
    expect(stop).toMatch(/No User is made/);
    expect(stop).toMatch(/exit 1/);
  });

  it("stops the same way when the ConfigMap is missing or answers with any HTTP code but 200", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/code=\$\(kapi -X GET "\$FLAGS"\)/);
    expect(script).toMatch(/if \[ "\$code" != "200" \]; then/);
    expect(script).toMatch(/the flag is unknown, so no User is made/);
  });

  it("reads only the one named ConfigMap, by the namespace and the name that the values give", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /^    FLAGS_NS=\{\{ required "flagsNamespace must be set/m,
    );
    expect(script).toMatch(
      /configmaps\/\{\{ required "flagsConfigMap must be set/,
    );
    expect(script).not.toMatch(
      /-X GET "\$API\/api\/v1\/namespaces\/\$NS\/configmaps"/,
    );
  });
});

describe("the sign-in test user proof Job: the certificate", () => {
  it("joins the system CA bundle and the local CA bundle into one file in /tmp, and every external call passes that file", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /cat \/etc\/ssl\/certs\/ca-certificates\.crt \/local-ca\/bundle\.crt > \/tmp\/ca\.crt/,
    );
    expect(script).toMatch(/^    CA=\/tmp\/ca\.crt$/m);
    expect(script).not.toMatch(/--insecure|curl -k |curl -sk/);
  });

  it("refuses to run when the CA bundles cannot be joined, instead of calling without a certificate check", () => {
    expect(read("templates/user-config.yaml")).toMatch(
      /the CA bundles are not readable; no check runs/,
    );
  });
});
