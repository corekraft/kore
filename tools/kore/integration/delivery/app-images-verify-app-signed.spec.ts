import { expect, test } from "vitest";
import {
  appIdentity,
  appSigned,
  base,
  digests,
  identity,
  pushedBoth,
  resolvedBoth,
  signedBoth,
  signedBy,
  tag,
  tagsBoth,
  unlistedIdentity,
} from "./app-images-verify-support.js";
import {
  calls,
  setup,
  useSandbox,
  verify,
} from "./app-images-verify-run-support.js";

useSandbox();

const appSignedByApp = signedBy(appSigned, appIdentity);
const appSignedByPlatform = signedBy(appSigned, identity);

test("a successful sign job fails when the platform identity accepts the app-signed image, because the platform must refuse an image the app signed", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp, appSignedByPlatform],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/is accepted for .*but it must be refused/);
});

test("a successful sign job fails when the identity of the unlisted SHA accepts a platform digest, because the unlisted identity must refuse it", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [
      ...signedBoth,
      signedBy(`${base}/web@${digests.web}`, unlistedIdentity),
      appSignedByApp,
    ],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(unlistedIdentity);
  expect(result.stderr).toMatch(/is accepted for .*but it must be refused/);
});

test("a successful sign job fails when the app identity does not sign the app-signed image", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByPlatform],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/cosign did not verify/);
  expect(result.stderr).toContain("no matching CertificateIdentity found");
  expect(result.stderr).not.toMatch(/has no valid signature/);
});

test("a successful sign job fails with the cause shown and a rerun offer when cosign cannot verify the app-signed image, because a network error may pass on a rerun", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
    cosignBroken: [appSignedByApp],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("connection reset");
  expect(result.stderr).toMatch(/cosign did not verify/);
  expect(result.stderr).not.toMatch(/has no valid signature/);
  expect(result.stderr).toMatch(
    /Run all jobs of the workflow run again, only for a transient failure/,
  );
  expect(result.stderr).toMatch(/new kore commit/);
});

test("a successful sign job fails when the app-signed job produced no digest, because its image cannot be checked", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
  });
  const result = verify("success", { APP_SIGNED_DIGEST: "" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/app-signed job gave no digest/);
  expect(result.stderr).toMatch(/read the log of the app-signed job/);
  expect(result.stderr).toMatch(
    /Run all jobs of the workflow run again, only for a transient failure/,
  );
  expect(result.stderr).toMatch(/new kore commit/);
});

test("a successful sign job fails when the app identity is empty, because the app image cannot be checked against its own workflow", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
  });
  const result = verify("success", { APP_IDENTITY: "" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/APP_IDENTITY is empty/);
  expect(result.stderr).toMatch(/Fix:/);
});

test("a successful sign job fails when cosign cannot check the app-signed image against the platform identity, because a network error is not a refusal", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp, appSignedByPlatform],
    cosignBroken: [appSignedByPlatform],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/cosign could not check/);
  expect(result.stdout).not.toContain(
    `refused: ${appSigned} for identity ${identity}`,
  );
});

test("a successful sign job fails when cosign cannot check a platform digest against the unlisted identity, because a refusal needs cosign's answer", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
    cosignBroken: [signedBy(`${base}/web@${digests.web}`, unlistedIdentity)],
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/cosign could not check/);
  expect(result.stdout).not.toContain(
    `refused: ${base}/web@${digests.web} for identity ${unlistedIdentity}`,
  );
});

test("a successful sign job passes when the app identity signs the app image, and prints one line for each refusal with its digest and identity", () => {
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
  });
  const result = verify("success");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    `refused: ${base}/web@${digests.web} for identity ${unlistedIdentity}`,
  );
  expect(result.stdout).toContain(
    `refused: ${base}/api@${digests.api} for identity ${unlistedIdentity}`,
  );
  expect(result.stdout).toContain(
    `refused: ${appSigned} for identity ${identity}`,
  );
  expect(
    result.stdout.split("\n").filter((line) => line.startsWith("refused: ")),
  ).toHaveLength(3);
  expect(calls()).toContain(
    `cosign verify --certificate-identity ${unlistedIdentity} --certificate-oidc-issuer https://token.actions.githubusercontent.com ${base}/web@${digests.web}`,
  );
  expect(calls()).toContain(
    `cosign verify --certificate-identity ${appIdentity} --certificate-oidc-issuer https://token.actions.githubusercontent.com ${appSigned}`,
  );
});

test.each([
  ["none of the expected identities: the unlisted identity"],
  ["no matching signatures:"],
])(
  "a successful sign job still refuses the unlisted identity when cosign says %s, because the older refusal texts stay known",
  (text) => {
    const web = `${base}/web@${digests.web}`;
    const api = `${base}/api@${digests.api}`;
    setup({
      pushed: pushedBoth(),
      resolves: tagsBoth,
      signed: [...signedBoth, appSignedByApp],
      refusalTexts: {
        [`${web} ${unlistedIdentity}`]: text,
        [`${api} ${unlistedIdentity}`]: text,
        [`${appSigned} ${identity}`]: text,
      },
    });
    const result = verify("success");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `refused: ${web} for identity ${unlistedIdentity}`,
    );
    expect(result.stderr).not.toMatch(/the refusal is unknown/);
  },
);

test("a successful sign job fails with the cosign text shown when cosign gives a text that is no known refusal", () => {
  const web = `${base}/web@${digests.web}`;
  setup({
    pushed: pushedBoth(),
    resolves: tagsBoth,
    signed: [...signedBoth, appSignedByApp],
    refusalTexts: {
      [`${web} ${unlistedIdentity}`]: "context deadline exceeded",
    },
  });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("context deadline exceeded");
  expect(result.stderr).toMatch(/the refusal is unknown/);
});

test("a failed sign job makes no app-signed check, so an empty app digest and identity do not fail it", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth() });
  const result = verify("failure", { APP_SIGNED_DIGEST: "", APP_IDENTITY: "" });
  expect(result.status).toBe(0);
  expect(calls().filter((call) => call.includes(unlistedIdentity))).toEqual([]);
  expect(calls().filter((call) => call.includes(appSigned))).toEqual([]);
});

test("a successful sign job passes when each tag resolves to a digest that cosign verifies with three attestations", () => {
  setup({
    pushed: pushedBoth(),
    resolves: [
      `${base}/web:${tag} ${digests.web}`,
      `${base}/api:${tag} ${digests.api}`,
    ],
    signed: [...signedBoth, appSignedByApp],
  });
  const result = verify("success");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    `web: ${base}/web@${digests.web} is signed, with three attestations`,
  );
  expect(
    calls().filter((call) => call.includes("verify-attestation")),
  ).toHaveLength(6);
});
