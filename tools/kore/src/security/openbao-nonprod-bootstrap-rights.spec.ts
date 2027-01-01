import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { expect, test } from "vitest";

const repositoryFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const nonprodLogin = () =>
  parseDocument(
    repositoryFile(
      "infra/environments/nonprod/values/openbao-operator-login.yaml",
    ),
  ).toJS() as { server: { ha: { raft: { config: string } } } };

const bootstrapPolicy = (): string => {
  const quoted = /policy = ("(?:[^"\\]|\\.)*")/.exec(
    nonprodLogin().server.ha.raft.config,
  )?.[1];
  if (quoted === undefined) {
    throw new Error(
      "No policy string in the nonprod bootstrap login. Look for `policy =` in server.ha.raft.config of infra/environments/nonprod/values/openbao-operator-login.yaml.",
    );
  }
  return JSON.parse(quoted) as string;
};

const quotedWords = (text: string): string[] =>
  [...text.matchAll(/"([^"]+)"/g)].map((word) => word[1] ?? "");

const capabilitiesOf = (path: string): string[][] =>
  [
    ...bootstrapPolicy().matchAll(
      /path "([^"]+)" \{\s*capabilities = \[([^\]]*)\]/g,
    ),
  ]
    .filter((block) => block[1] === path)
    .map((block) => quotedWords(block[2] ?? ""));

test.each([
  ["sys/mounts/auth/kubernetes", ["read"]],
  ["sys/mounts/auth/kubernetes/tune", ["read"]],
  ["sys/policies/acl/bootstrap", ["read"]],
  ["sys/policies/acl/kore-signin-test-job", ["create", "update", "read"]],
  ["auth/kubernetes/role/kore-signin-test-job", ["create", "update", "read"]],
  ["sys/policies/acl/kore-signin-test-sweeper", ["create", "update", "read"]],
  [
    "auth/kubernetes/role/kore-signin-test-sweeper",
    ["create", "update", "read"],
  ],
])(
  "nonprod grants %s exactly the capabilities the local file gives it",
  (path, capabilities) => {
    expect(capabilitiesOf(path)).toEqual([capabilities]);
  },
);

test("nonprod never grants delete on the bootstrap policy path", () => {
  expect(capabilitiesOf("sys/policies/acl/bootstrap").flat()).not.toContain(
    "delete",
  );
});

test("nonprod never grants update on the token revoke-self path", () => {
  expect(capabilitiesOf("auth/token/revoke-self").flat()).not.toContain(
    "update",
  );
});
