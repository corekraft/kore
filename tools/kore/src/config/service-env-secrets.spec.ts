import { expect, test } from "vitest";
import { serviceEnvSecretErrors } from "./service-env-secrets.js";

const file = "infra/environments/local/services/leads.json";

const secretsRecord = (envSecrets: unknown) => ({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: { name: "leads" },
  spec: {
    organization: "platform",
    environments: ["local"],
    components: { frontend: {} },
    ...(envSecrets === undefined ? {} : { envSecrets }),
  },
});

const entry = (env: string, key: string) => ({ env, key });

test("a Service with one secret is accepted while service-secrets-field is on", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([
        entry("LEADS_API_KEY", "platform/leads/api-key"),
      ]),
      secretsFieldOn: true,
    }),
  ).toEqual([]);
});

test("a key outside the path of its own service is refused, and the message names the path that is required", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([
        entry("LEADS_API_KEY", "platform/billing/api-key"),
      ]),
      secretsFieldOn: true,
    }),
  ).toEqual([
    `${file}: spec.envSecrets entry LEADS_API_KEY: the key "platform/billing/api-key" must sit under the path of its own service, platform/leads/, and name a secret below it with no empty, "." or ".." part; rename the key to start with platform/leads/ and drop any such part`,
  ]);
});

test("a key that climbs out of its service path with .. is refused, even though it starts with the service path", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([
        entry("LEADS_API_KEY", "platform/leads/../billing/api-key"),
      ]),
      secretsFieldOn: true,
    }),
  ).toHaveLength(1);
});

test.each([
  "platform/leads/./api-key",
  "platform/leads//api-key",
  "platform/leads/api-key/",
])("a key with an empty or dot segment, such as %s, is refused", (key) => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([entry("LEADS_API_KEY", key)]),
      secretsFieldOn: true,
    }),
  ).toHaveLength(1);
});

test("a key that is the service path with nothing after it is refused", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([entry("LEADS_API_KEY", "platform/leads/")]),
      secretsFieldOn: true,
    }),
  ).toHaveLength(1);
});

test("a key under a sibling service whose name starts with the same letters is refused", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([
        entry("LEADS_API_KEY", "platform/leads-admin/api-key"),
      ]),
      secretsFieldOn: true,
    }),
  ).toHaveLength(1);
});

test("nothing is checked while service-secrets-field is off, because the schema refuses the field", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord([entry("LEADS_API_KEY", "billing/x/api-key")]),
      secretsFieldOn: false,
    }),
  ).toEqual([]);
});

test("a Service with no envSecrets has no envSecrets errors", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: secretsRecord(undefined),
      secretsFieldOn: true,
    }),
  ).toEqual([]);
});

const recordWithIdentity = (identity: {
  organization?: unknown;
  name?: unknown;
}) => ({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: identity.name === undefined ? {} : { name: identity.name },
  spec: {
    ...(identity.organization === undefined
      ? {}
      : { organization: identity.organization }),
    environments: ["local"],
    components: { frontend: {} },
    envSecrets: [entry("LEADS_API_KEY", "undefined/leads/api-key")],
  },
});

test("a Service with envSecrets and no organization is refused by name, not checked against undefined/leads/", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({ name: "leads" }),
      secretsFieldOn: true,
    }),
  ).toEqual([
    `${file}: spec.envSecrets cannot be checked: spec.organization is missing or empty. Set spec.organization to the organization that owns this Service.`,
  ]);
});

test("a Service with envSecrets and an empty organization is refused by name", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({ organization: "", name: "leads" }),
      secretsFieldOn: true,
    }),
  ).toEqual([
    `${file}: spec.envSecrets cannot be checked: spec.organization is missing or empty. Set spec.organization to the organization that owns this Service.`,
  ]);
});

test("a Service with envSecrets and no metadata.name is refused by name, not checked against platform/undefined/", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({ organization: "platform" }),
      secretsFieldOn: true,
    }),
  ).toEqual([
    `${file}: spec.envSecrets cannot be checked: metadata.name is missing or empty. Set metadata.name to the name of this Service.`,
  ]);
});

test("a Service with envSecrets and an empty metadata.name is refused by name", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({ organization: "platform", name: "" }),
      secretsFieldOn: true,
    }),
  ).toEqual([
    `${file}: spec.envSecrets cannot be checked: metadata.name is missing or empty. Set metadata.name to the name of this Service.`,
  ]);
});

test("a Service with envSecrets and neither field names both missing fields", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({}),
      secretsFieldOn: true,
    }),
  ).toHaveLength(2);
});

test("a missing organization is not reported while service-secrets-field is off", () => {
  expect(
    serviceEnvSecretErrors({
      file,
      manifest: recordWithIdentity({ name: "leads" }),
      secretsFieldOn: false,
    }),
  ).toEqual([]);
});
