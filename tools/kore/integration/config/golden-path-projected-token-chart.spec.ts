import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const service = ["--set", "service=auth"];
const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const frontendOnly = [...service, "--set", `frontend.image=${frontend}`];
const identityOn = ["--set", "serviceIdentity=true"];
const undercurrent = {
  audience: "undercurrent-registration",
  path: "/var/run/secrets/undercurrent/token",
  expirationSeconds: 3600,
};
const tokenWith = (value: object) => [
  "--set-json",
  `projectedToken=${JSON.stringify(value)}`,
];

const named = (docs: string[], kind: string, name: string) =>
  docs.find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      doc.includes(`\n  name: ${name}\n`),
  ) ?? "";

const bffDeployment = (docs: string[]) => named(docs, "Deployment", "auth-bff");
const frontendDeployment = (docs: string[]) =>
  named(docs, "Deployment", "auth-frontend");

const tokenVolume = [
  "        - name: service-token",
  "          projected:",
  "            sources:",
  "              - serviceAccountToken:",
  '                  audience: "undercurrent-registration"',
  "                  expirationSeconds: 3600",
  '                  path: "token"',
  "",
].join("\n");

test("a render with no projectedToken mounts no projected token in any workload", async () => {
  const docs = await render(...both, ...identityOn);
  expect(docs.join("\n")).not.toContain("serviceAccountToken");
  expect(docs.join("\n")).not.toContain("service-token");
});

test("the BFF mounts the projected token at the directory of the path, read-only", async () => {
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  expect(bffDeployment(docs)).toContain(
    '            - {name: service-token, mountPath: "/var/run/secrets/undercurrent", readOnly: true}\n',
  );
});

test("the BFF's volumes name one projected token whose file is the path's last segment, for the audience and lifetime the value names", async () => {
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  expect(bffDeployment(docs)).toContain(`      volumes:\n${tokenVolume}`);
});

test("the frontend mounts no projected token, so only the BFF can read it", async () => {
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  expect(frontendDeployment(docs)).not.toContain("serviceAccountToken");
  expect(frontendDeployment(docs)).not.toContain("service-token");
});

test("the BFF with the token runs as the service's own ServiceAccount with its default token not mounted", async () => {
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  expect(bffDeployment(docs)).toContain("      serviceAccountName: auth\n");
  expect(bffDeployment(docs)).toContain(
    "      automountServiceAccountToken: false\n",
  );
});

test("the BFF keeps its flag mount beside the projected token, in one volumes list", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    "--set-json",
    'flags={"golden-path-demo":true}',
    ...tokenWith(undercurrent),
  );
  expect(bffDeployment(docs)).toContain(
    [
      "      volumes:",
      "        - name: flags",
      "          configMap:",
      "            name: auth-flags",
      tokenVolume,
    ].join("\n"),
  );
  expect(bffDeployment(docs)).toContain(
    [
      "          volumeMounts:",
      "            - {name: flags, mountPath: /etc/kore/flags, readOnly: true}",
      '            - {name: service-token, mountPath: "/var/run/secrets/undercurrent", readOnly: true}\n',
    ].join("\n"),
  );
});

test("with sign-in on, the BFF keeps its truststore and CA mounts beside the projected token", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    "--set",
    "ingress.host=auth.acme.kore.internal",
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.issuer=kore-local-ca",
    "--set",
    "signin.enabled=true",
    "--set-string",
    "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
    ...tokenWith(undercurrent),
  );
  expect(bffDeployment(docs)).toContain(
    [
      "      volumes:",
      "        - name: truststore",
      "          emptyDir: {}",
      "        - name: bff-ca",
      "          secret:",
      "            secretName: auth-bff-ca",
      "            items:",
      "              - {key: ca.crt, path: ca.crt}",
      tokenVolume,
    ].join("\n"),
  );
});

test("a projectedToken with serviceIdentity off is refused, since the token is minted for the service's own ServiceAccount", async () => {
  await expect(render(...both, ...tokenWith(undercurrent))).rejects.toThrow(
    "projectedToken needs serviceIdentity: the token is minted for the service's own ServiceAccount, which serviceIdentity creates; set serviceIdentity=true, or remove projectedToken",
  );
});

test("a projectedToken on a service with no BFF is refused, since only the BFF mounts it", async () => {
  await expect(
    render(...frontendOnly, ...identityOn, ...tokenWith(undercurrent)),
  ).rejects.toThrow(
    "projectedToken needs bff: the token is mounted in the BFF, and this service has no bff; add bff.image, or remove projectedToken",
  );
});

test("an empty audience is refused and the message names the audience to set", async () => {
  await expect(
    render(
      ...both,
      ...identityOn,
      ...tokenWith({ ...undercurrent, audience: "" }),
    ),
  ).rejects.toThrow(
    "projectedToken.audience is empty: name the one audience the token is for, such as undercurrent-registration",
  );
});

test.each([
  "kubernetes.default.svc",
  "https://kubernetes.default.svc",
  "https://kubernetes.default.svc.cluster.local",
  "k3s",
  "Undercurrent-Registration",
  "undercurrent_registration",
  "undercurrent-registration-2",
  "undercurrent registration",
  "undercurrent--registration",
  "-undercurrent-registration",
  "undercurrent-registration-",
  "registration",
])(
  "the audience %s is refused, since an audience is lower-case words joined by hyphens",
  async (audience) => {
    await expect(
      render(
        ...both,
        ...identityOn,
        ...tokenWith({ ...undercurrent, audience }),
      ),
    ).rejects.toThrow(
      `projectedToken.audience "${audience}" is not an audience name: write lower-case words joined by hyphens, such as undercurrent-registration, or https://<host>/realms/platform, the realm issuer URL; name the audience of the service that reads the token`,
    );
  },
);

test.each([
  "https://kubernetes.default.svc.cluster.local",
  "http://keycloak.platform.kore.internal/realms/platform",
  "https://keycloak.platform.kore.internal/realms/other",
  "https://keycloak.platform.kore.internal/realms/platform/",
  "https://keycloak.platform.kore.internal/realms/platform extra",
  "https://keycloak.platform.kore.internal/realms/platform/extra",
])(
  "the audience %s is refused, since it is neither lower-case words joined by hyphens nor the realm issuer URL",
  async (audience) => {
    await expect(
      render(
        ...both,
        ...identityOn,
        ...tokenWith({ ...undercurrent, audience }),
      ),
    ).rejects.toThrow(
      `projectedToken.audience "${audience}" is not an audience name: write lower-case words joined by hyphens, such as undercurrent-registration, or https://<host>/realms/platform, the realm issuer URL; name the audience of the service that reads the token`,
    );
  },
);

test.each([
  "https://keycloak.platform.kore.internal/realms/platform",
  "https://keycloak-1.platform.kore.internal/realms/platform",
])(
  "the realm issuer URL %s is rendered as the BFF projected token's audience",
  async (audience) => {
    const docs = await render(
      ...both,
      ...identityOn,
      ...tokenWith({ ...undercurrent, audience }),
    );
    expect(bffDeployment(docs)).toContain(
      [
        "        - name: service-token",
        "          projected:",
        "            sources:",
        "              - serviceAccountToken:",
        `                  audience: "${audience}"`,
        "                  expirationSeconds: 3600",
        '                  path: "token"',
        "",
      ].join("\n"),
    );
  },
);

test("the hyphenated audience undercurrent-registration renders as its golden fixture, byte for byte", async () => {
  const root = await findRoot();
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  assert.equal(
    docs.join("\n---\n"),
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-projected-token.golden.yaml",
      ),
      "utf8",
    ),
  );
});

test.each(["undercurrent-registration", "ops-report-sink", "a-b"])(
  "the audience %s is rendered, since it is lower-case words joined by hyphens",
  async (audience) => {
    const docs = await render(
      ...both,
      ...identityOn,
      ...tokenWith({ ...undercurrent, audience }),
    );
    expect(bffDeployment(docs)).toContain(
      `                  audience: "${audience}"\n`,
    );
  },
);

test.each([0, 599, 3601, 86400])(
  "a lifetime of %i seconds is refused, since only 600 to 3600 seconds is allowed",
  async (expirationSeconds) => {
    await expect(
      render(
        ...both,
        ...identityOn,
        ...tokenWith({ ...undercurrent, expirationSeconds }),
      ),
    ).rejects.toThrow(
      `projectedToken.expirationSeconds is ${expirationSeconds}: it must be from 600 (10 minutes) to 3600 (1 hour)`,
    );
  },
);

test.each([600, 3600])(
  "a lifetime of %i seconds, the ends of the range, renders the token",
  async (expirationSeconds) => {
    const docs = await render(
      ...both,
      ...identityOn,
      ...tokenWith({ ...undercurrent, expirationSeconds }),
    );
    expect(bffDeployment(docs)).toContain(
      `                  expirationSeconds: ${expirationSeconds}\n`,
    );
  },
);

test("an empty projectedToken is refused for its empty audience, not rendered as if it were absent", async () => {
  await expect(
    render(...both, ...identityOn, ...tokenWith({})),
  ).rejects.toThrow(
    "projectedToken.audience is empty: name the one audience the token is for, such as undercurrent-registration",
  );
});

test.each([
  "/var/run/secrets/kubernetes.io/serviceaccount/token",
  "/run/secrets/kubernetes.io/serviceaccount/token",
])(
  "the default ServiceAccount token directory %s is refused, so the default token is never replaced",
  async (path) => {
    await expect(
      render(...both, ...identityOn, ...tokenWith({ ...undercurrent, path })),
    ).rejects.toThrow(
      "projectedToken.path is under the default ServiceAccount token directory, /var/run/secrets/kubernetes.io; choose another path, such as /var/run/secrets/undercurrent/token",
    );
  },
);

test.each([
  "/var/run/secrets/x/../kubernetes.io/serviceaccount/token",
  "/var/run//secrets/kubernetes.io/serviceaccount/token",
  "/var/run/secrets/undercurrent/",
])(
  "the path %s is refused unless it is clean, so no ../ or repeated slash reaches the default token directory",
  async (path) => {
    await expect(
      render(...both, ...identityOn, ...tokenWith({ ...undercurrent, path })),
    ).rejects.toThrow(
      `projectedToken.path "${path}" is not a clean absolute path`,
    );
  },
);

test("a path directly under the root is refused, since its mount would be the root directory", async () => {
  await expect(
    render(
      ...both,
      ...identityOn,
      ...tokenWith({ ...undercurrent, path: "/token" }),
    ),
  ).rejects.toThrow(
    "projectedToken.path must name a file inside a directory, such as /var/run/secrets/undercurrent/token",
  );
});

test("a path with a comma is mounted as one quoted mountPath", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...tokenWith({ ...undercurrent, path: "/var/run/secrets/a,b/token" }),
  );
  expect(bffDeployment(docs)).toContain(
    '            - {name: service-token, mountPath: "/var/run/secrets/a,b", readOnly: true}\n',
  );
});

test("a relative path is refused, since the token file must be mounted at an absolute path", async () => {
  await expect(
    render(
      ...both,
      ...identityOn,
      ...tokenWith({
        ...undercurrent,
        path: "var/run/secrets/undercurrent/token",
      }),
    ),
  ).rejects.toThrow(
    "projectedToken.path must be an absolute path, such as /var/run/secrets/undercurrent/token",
  );
});
