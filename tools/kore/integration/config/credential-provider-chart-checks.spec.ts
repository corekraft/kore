import assert from "node:assert/strict";
import { test } from "vitest";
import { madeUpValues, render } from "./credential-provider-chart-support.js";

for (const profile of ["nonprod", "prod"]) {
  test(`the ${profile} profile refuses openbao.allowHttp, so OpenBao is reached only over https there`, async () => {
    await assert.rejects(
      render(true, { ...madeUpValues, profile, "openbao.allowHttp": "true" }),
      (error: Error) =>
        error.message.includes("openbao.allowHttp is true") &&
        error.message.includes("only the local profile"),
    );
  });
}

test("the flag on refuses each required value that is empty, and names the value to set", async () => {
  const cases: [string, string][] = [
    ["credentialProvider.atespace", "credentialProvider.atespace"],
    ["credentialProvider.grantsUrl", "credentialProvider.grantsUrl"],
    ["credentialProvider.openBaoAddress", "credentialProvider.openBaoAddress"],
    ["credentialProvider.openBaoCaConfigMap", "credentialProvider.openBaoCaConfigMap"],
    ["image.digest", "image.digest"],
  ];
  for (const [key, named] of cases) {
    await assert.rejects(
      render(true, { ...madeUpValues, [key]: "" }),
      (error: Error) => error.message.includes(`${named} is empty`),
      `an empty ${named} must fail the render`,
    );
  }
});

test("the flag on refuses a plain http Grants address, because the token would cross the network unencrypted", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.grantsUrl": "http://credential-grants.kore-credential-provider.svc:8080",
    }),
    (error: Error) => error.message.includes("credentialProvider.grantsUrl is not an https address"),
  );
});

test("the flag on refuses a plain http Grants address in capital letters, because a URL scheme has no case", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.grantsUrl": "HTTP://credential-grants.kore-credential-provider.svc:8080",
    }),
    (error: Error) => error.message.includes("credentialProvider.grantsUrl is not an https address"),
  );
});

test("the flag on refuses a plain http OpenBao address, because the token would cross the network unencrypted", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.openBaoAddress": "http://openbao.kore-credential-provider.svc:8200",
    }),
    (error: Error) => error.message.includes("credentialProvider.openBaoAddress is not an https address"),
  );
});

test("the flag on refuses a plain http OpenBao address in capital letters, because a URL scheme has no case", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.openBaoAddress": "HTTP://openbao.kore-credential-provider.svc:8200",
    }),
    (error: Error) => error.message.includes("credentialProvider.openBaoAddress is not an https address"),
  );
});

test("the flag on refuses a Grants or OpenBao address that does not start with https://, such as a bare host name, because the token would not be sent over TLS", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.grantsUrl": "credential-grants.kore-credential-provider.svc:8080",
    }),
    (error: Error) => error.message.includes("credentialProvider.grantsUrl is not an https address"),
  );
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.openBaoAddress": "openbao.kore-credential-provider.svc:8200",
    }),
    (error: Error) => error.message.includes("credentialProvider.openBaoAddress is not an https address"),
  );
});

test("the flag on refuses a namespace other than kore-credential-provider, because the Grants roles bind that namespace", async () => {
  await assert.rejects(
    render(true, { ...madeUpValues, namespace: "kore-other-namespace" }),
    (error: Error) => error.message.includes("namespace is not kore-credential-provider"),
  );
});
