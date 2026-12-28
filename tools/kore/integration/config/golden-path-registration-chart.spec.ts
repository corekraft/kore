import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const keySetUrl = "https://kubernetes.default.svc/openid/v1/jwks";
const issuer = "https://issuer.test.invalid";
const subjects = "system:serviceaccount:test:reader";
const caFile = "/var/run/secrets/kore/registration/ca/ca.crt";
const tokenFile = "/var/run/secrets/kore/registration/token/token";

type Entry = { name: string; value?: string };
type Mount = { name: string; mountPath: string; readOnly?: boolean };
type Container = { name: string; env?: Entry[]; volumeMounts?: Mount[] };
type PodSpec = {
  containers?: Container[];
  volumes?: unknown[];
  serviceAccountName?: string;
  automountServiceAccountToken?: boolean;
};
type Doc = {
  kind?: string;
  metadata?: { name?: string };
  spec?: { template?: { spec?: PodSpec } };
};

async function render(...set: string[]): Promise<Doc[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout
    .split("\n---\n")
    .filter((doc) => /^kind:/m.test(doc))
    .map((doc) => parse(doc) as Doc);
}

async function renderError(...set: string[]): Promise<string> {
  try {
    await render(...set);
  } catch (error) {
    return String((error as { stderr?: string }).stderr ?? error);
  }
  throw new Error("the render was accepted, and a refusal was expected");
}

const service = ["--set", "service=undercurrent"];
const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const identityOn = ["--set", "serviceIdentity=true"];
const registrationWith = (value: object) => [
  "--set-json",
  `registration=${JSON.stringify(value)}`,
];
const full = {
  issuer,
  keySetUrl,
  subjects,
};

const deployment = (docs: Doc[], name: string): Doc =>
  docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata?.name === name,
  ) ?? {};

const bffDeployment = (docs: Doc[]) => deployment(docs, "undercurrent-bff");
const frontendDeployment = (docs: Doc[]) =>
  deployment(docs, "undercurrent-frontend");

const containerNamed = (deploy: Doc, name: string): Partial<Container> =>
  deploy.spec?.template?.spec?.containers?.find(
    (container) => container.name === name,
  ) ?? {};

const variable = (deploy: Doc, name: string) =>
  (containerNamed(deploy, "bff").env ?? []).find(
    (entry) => entry.name === name,
  );

const registrationNames = (deploy: Doc) =>
  (containerNamed(deploy, "bff").env ?? [])
    .map((entry) => entry.name)
    .filter((name) => name.startsWith("UNDERCURRENT_REGISTRATION_"));

test("a render with no registration value gives the BFF no registration variable and no registration volume", async () => {
  const docs = await render(...both, ...identityOn);
  expect(registrationNames(bffDeployment(docs))).toEqual([]);
  expect(JSON.stringify(bffDeployment(docs))).not.toContain(
    "registration-token",
  );
  expect(JSON.stringify(bffDeployment(docs))).not.toContain("registration-ca");
});

test("the BFF gets each setting that the value names, as a plain variable", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  expect(variable(bffDeployment(docs), "UNDERCURRENT_REGISTRATION_ISSUER")).toEqual({
    name: "UNDERCURRENT_REGISTRATION_ISSUER",
    value: issuer,
  });
  expect(variable(bffDeployment(docs), "UNDERCURRENT_REGISTRATION_JWKS")).toEqual({
    name: "UNDERCURRENT_REGISTRATION_JWKS",
    value: keySetUrl,
  });
  expect(
    variable(bffDeployment(docs), "UNDERCURRENT_REGISTRATION_SUBJECTS"),
  ).toEqual({
    name: "UNDERCURRENT_REGISTRATION_SUBJECTS",
    value: subjects,
  });
});

test("with a key set address, the BFF gets the paths of the cluster CA file and its own token file as variables", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  expect(
    variable(bffDeployment(docs), "UNDERCURRENT_REGISTRATION_CA_FILE"),
  ).toEqual({ name: "UNDERCURRENT_REGISTRATION_CA_FILE", value: caFile });
  expect(
    variable(bffDeployment(docs), "UNDERCURRENT_REGISTRATION_TOKEN_FILE"),
  ).toEqual({
    name: "UNDERCURRENT_REGISTRATION_TOKEN_FILE",
    value: tokenFile,
  });
});

test("the BFF mounts the cluster CA from kube-root-ca.crt and its own token, both read-only and each in its own directory", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  const deploy = bffDeployment(docs);
  const mounts = containerNamed(deploy, "bff").volumeMounts;
  expect(mounts).toContainEqual({
    name: "registration-ca",
    mountPath: "/var/run/secrets/kore/registration/ca",
    readOnly: true,
  });
  expect(mounts).toContainEqual({
    name: "registration-token",
    mountPath: "/var/run/secrets/kore/registration/token",
    readOnly: true,
  });
  const volumes = deploy.spec?.template?.spec?.volumes;
  expect(volumes).toContainEqual({
    name: "registration-ca",
    configMap: {
      name: "kube-root-ca.crt",
      items: [{ key: "ca.crt", path: "ca.crt" }],
    },
  });
});

test("with serviceIdentity, the token belongs to the service's own ServiceAccount: no audience is named, so the API server's default applies, and it lasts an hour", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  const volumes = bffDeployment(docs).spec?.template?.spec?.volumes;
  expect(volumes).toContainEqual({
    name: "registration-token",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            expirationSeconds: 3600,
            path: "token",
          },
        },
      ],
    },
  });
});

test("the BFF runs as the service's own ServiceAccount, and the registration token is its only token mount", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  const spec = bffDeployment(docs).spec?.template?.spec;
  expect(spec?.serviceAccountName).toBe("undercurrent");
  expect(spec?.automountServiceAccountToken).toBe(false);
});

test("a setting the value does not name leaves its variable out, and the server refuses until it is given", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith({ keySetUrl }),
  );
  expect(registrationNames(bffDeployment(docs))).toEqual([
    "UNDERCURRENT_REGISTRATION_JWKS",
    "UNDERCURRENT_REGISTRATION_CA_FILE",
    "UNDERCURRENT_REGISTRATION_TOKEN_FILE",
  ]);
});

test("the frontend gets no registration variable and no registration volume", async () => {
  const docs = await render(
    ...both,
    ...identityOn,
    ...registrationWith(full),
  );
  const frontendText = JSON.stringify(frontendDeployment(docs));
  expect(frontendText).not.toContain("UNDERCURRENT_REGISTRATION_");
  expect(frontendText).not.toContain("registration-token");
  expect(frontendText).not.toContain("registration-ca");
});

test("without serviceIdentity, the registration token belongs to the namespace's default ServiceAccount, since the pod names no account", async () => {
  const docs = await render(...both, ...registrationWith({ keySetUrl }));
  const spec = bffDeployment(docs).spec?.template?.spec;
  expect(spec?.serviceAccountName).toBeUndefined();
  expect(spec?.automountServiceAccountToken).toBeUndefined();
  expect(spec?.volumes).toContainEqual({
    name: "registration-token",
    projected: {
      sources: [{ serviceAccountToken: { expirationSeconds: 3600, path: "token" } }],
    },
  });
});

test("a registration value without a bff is refused, and the refusal names bff", async () => {
  const message = await renderError(
    ...service,
    "--set",
    `frontend.image=${frontend}`,
    ...registrationWith(full),
  );
  expect(message).toContain("registration needs bff");
});

test("an unknown registration key is refused, and the refusal names the key", async () => {
  const message = await renderError(
    ...both,
    ...identityOn,
    ...registrationWith({ keySetUrl, audience: "undercurrent-registration" }),
  );
  expect(message).toContain("audience");
});
