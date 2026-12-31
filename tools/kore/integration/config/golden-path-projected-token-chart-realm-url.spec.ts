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

const invalidAudienceNames = [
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
];

const invalidRealmIssuerAudiences = [
  "https://kubernetes.default.svc.cluster.local",
  "http://keycloak.platform.kore.internal/realms/platform",
  "https://keycloak.platform.kore.internal/realms/other",
  "https://keycloak.platform.kore.internal/realms/platform/",
  "https://keycloak.platform.kore.internal/realms/platform extra",
  "https://keycloak.platform.kore.internal/realms/platform/extra",
];

const named = (docs: string[], kind: string, name: string) =>
  docs.find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      doc.includes(`\n  name: ${name}\n`),
  ) ?? "";

const bffDeployment = (docs: string[]) =>
  named(docs, "Deployment", "auth-bff");

async function projectedTokenGoldenFixture(): Promise<string> {
  const root = await findRoot();
  return readFile(
    join(
      root,
      "tools/kore/integration/config/fixtures/golden-path-workload-projected-token.golden.yaml",
    ),
    "utf8",
  );
}

test.each(invalidAudienceNames)(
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

test.each(invalidRealmIssuerAudiences)(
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
  const docs = await render(...both, ...identityOn, ...tokenWith(undercurrent));
  assert.equal(docs.join("\n---\n"), await projectedTokenGoldenFixture());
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
