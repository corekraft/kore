import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  checkProofAnswers,
  failedCheckNames,
  listCheckName,
  mintProofKeys,
  otherSuborg,
  proofAudience,
  proofCheckNames,
  proofIssuer,
  proofMapping,
  proofNames,
  proofSuborg,
  proofWriterGroup,
  proofOtherGroup,
  renderSuborgPolicy,
  signProofToken,
  type ProofAnswers,
} from "./secrets-api-proof.js";
import {
  openBaoSetupRequests,
  proofManifests,
} from "./secrets-api-proof-objects.js";
import { keycloakTokenVerifier } from "./secrets-token-verifier.js";

const policyTemplate = readFileSync(
  new URL(
    "../../../../infra/tofu/stacks/secrets-api/secrets-api-policy.hcl.tftpl",
    import.meta.url,
  ),
  "utf8",
);
const runId = "0123456789ab";
const madeUpValue = "made-up-value-0123456789ab";
const otherValue = "made-up-second-value-0123456789ab";
const now = 1_800_000_000;
const keys = mintProofKeys("made-up-proof-key");
const stranger = mintProofKeys("made-up-proof-key");

function verifierFor(signingKeys: readonly unknown[]) {
  return keycloakTokenVerifier({
    issuer: proofIssuer,
    audience: proofAudience,
    keys: async () => signingKeys as never,
    now: () => now,
    mapping: proofMapping,
    log: () => {},
  });
}

function answersWith(overrides: Partial<ProofAnswers> = {}): ProofAnswers {
  return {
    list: {
      status: 200,
      body: JSON.stringify({
        secrets: [{ name: "billing/api-key", versions: [1] }],
      }),
    },
    noToken: {
      status: 401,
      body: JSON.stringify({ error: "No bearer token." }),
    },
    wrongSuborg: {
      status: 403,
      body: JSON.stringify({ error: "The token belongs to suborg other." }),
    },
    writeGate: {
      status: 409,
      body: JSON.stringify({
        error:
          "The first application value of this environment waits for facts that the record does not show.",
      }),
    },
    logs: "GET /v1/suborgs/proof/secrets 200\nThe secrets API listens on port 8080. The flag secrets-api is on.\n",
    ...overrides,
  };
}

describe("the proof names of a run", () => {
  test("names the role binding with the run id", () => {
    expect(proofNames(runId).binding).toContain(runId);
  });

  test("refuses a run id that is not twelve lowercase hex digits", () => {
    expect(() => proofNames("NOT-A-RUN")).toThrow(/run id/);
  });
});

describe("the OpenBao policy of the proof", () => {
  test("renders the three paths of the stack for the proof suborg", () => {
    const policy = renderSuborgPolicy(policyTemplate, proofSuborg);
    expect(policy).toContain(`path "kore-suborgs/data/proof/*"`);
    expect(policy).toContain(`path "kore-suborgs/metadata/proof/"`);
    expect(policy).toContain(`path "kore-suborgs/metadata/proof/*"`);
    expect(policy).not.toContain("${suborg}");
  });

  test("refuses a suborg name that the stack refuses", () => {
    expect(() => renderSuborgPolicy(policyTemplate, "kore-proof")).toThrow(
      /suborg/,
    );
    expect(() => renderSuborgPolicy(policyTemplate, "Proof")).toThrow(/suborg/);
  });
});

describe("the signed tokens of the proof", () => {
  test("a token of the writer group is accepted for the proof suborg with read and write", async () => {
    const token = signProofToken(keys, {
      issuer: proofIssuer,
      audience: proofAudience,
      groups: [proofWriterGroup],
      expiresAt: now + 600,
    });
    await expect(verifierFor(keys.jwks.keys).verify(token)).resolves.toEqual({
      suborg: proofSuborg,
      roles: ["read", "write"],
    });
  });

  test("a token of the other group is accepted only for the other suborg", async () => {
    const token = signProofToken(keys, {
      issuer: proofIssuer,
      audience: proofAudience,
      groups: [proofOtherGroup],
      expiresAt: now + 600,
    });
    await expect(verifierFor(keys.jwks.keys).verify(token)).resolves.toEqual({
      suborg: otherSuborg,
      roles: ["read", "write"],
    });
  });

  test("the server refuses a token signed by another key", async () => {
    const token = signProofToken(stranger, {
      issuer: proofIssuer,
      audience: proofAudience,
      groups: [proofWriterGroup],
      expiresAt: now + 600,
    });
    await expect(
      verifierFor(keys.jwks.keys).verify(token),
    ).resolves.toBeUndefined();
  });

  test("the server refuses a token past its expiry", async () => {
    const token = signProofToken(keys, {
      issuer: proofIssuer,
      audience: proofAudience,
      groups: [proofWriterGroup],
      expiresAt: now - 1,
    });
    await expect(
      verifierFor(keys.jwks.keys).verify(token),
    ).resolves.toBeUndefined();
  });
});

describe("the throwaway objects of the proof", () => {
  const manifests = proofManifests(proofNames(runId), {
    rootToken: "made-up-root-token-0123456789ab",
    jwksDocument: keys.jwks,
    serveScript: "module.exports = {};",
  });

  test("the review binding grants the one service account of the throwaway namespace", () => {
    const binding = manifests.find(
      (item) => item.kind === "ClusterRoleBinding",
    ) as unknown as {
      metadata: { name: string };
      roleRef: { name: string };
      subjects: { kind: string; name: string; namespace: string }[];
    };
    expect(binding.metadata.name).toBe(proofNames(runId).binding);
    expect(binding.roleRef.name).toBe("system:auth-delegator");
    expect(binding.subjects).toEqual([
      {
        kind: "ServiceAccount",
        name: "openbao",
        namespace: "secrets-api-proof",
      },
    ]);
  });

  test("the OpenBao deployment reads the root token from a Secret, not from its text", () => {
    const deployment = JSON.stringify(
      manifests.find(
        (item) =>
          item.kind === "Deployment" && item.metadata.name === "openbao",
      ),
    );
    expect(deployment).not.toContain("made-up-root-token-0123456789ab");
    expect(deployment).toContain("PROOF_ROOT_TOKEN");
  });
});

describe("the OpenBao setup of the proof", () => {
  test("the role binds only the server's service account in the throwaway namespace", () => {
    const requests = openBaoSetupRequests(proofNames(runId), {
      policy: 'path "kore-suborgs/data/proof/*" {}',
    });
    const role = requests.find((request) =>
      request.path.startsWith("/v1/auth/kubernetes/role/"),
    );
    expect(role?.body).toMatchObject({
      bound_service_account_names: ["secrets-api"],
      bound_service_account_namespaces: ["secrets-api-proof"],
      audience: "openbao",
      token_policies: ["secrets-api-proof"],
      token_no_default_policy: true,
    });
  });
});

describe("the answers of the proof", () => {
  test("holds every check when each answer is right and no made-up value appears", () => {
    const checks = checkProofAnswers(answersWith(), [madeUpValue, otherValue]);
    expect(failedCheckNames(checks)).toEqual([]);
  });

  test("fails the list check when the list answer names no secret and its version", () => {
    const checks = checkProofAnswers(
      answersWith({
        list: { status: 200, body: JSON.stringify({ secrets: [] }) },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(listCheckName);
  });

  test("fails the list check when the made-up value is in the list answer, and the detail names no value", () => {
    const checks = checkProofAnswers(
      answersWith({
        list: {
          status: 200,
          body: JSON.stringify({
            secrets: [
              { name: "billing/api-key", versions: [1], value: madeUpValue },
            ],
          }),
        },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.listHoldsNoValue,
    );
    expect(JSON.stringify(checks)).not.toContain(madeUpValue);
  });

  test("fails the no-token check when the server answers anything but 401", () => {
    const checks = checkProofAnswers(
      answersWith({ noToken: { status: 200, body: "{}" } }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(proofCheckNames.refusesNoToken);
  });

  test("fails the other-suborg check when the server answers anything but 403", () => {
    const checks = checkProofAnswers(
      answersWith({ wrongSuborg: { status: 200, body: "{}" } }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesOtherSuborg,
    );
  });

  test("fails the write check when the first-value gate does not refuse the write", () => {
    const checks = checkProofAnswers(
      answersWith({ writeGate: { status: 200, body: "{}" } }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writeGateRefuses,
    );
  });

  test("fails the log check when a made-up value is in the server log", () => {
    const checks = checkProofAnswers(
      answersWith({ logs: `a line that holds ${madeUpValue}\n` }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(proofCheckNames.logHoldsNoValue);
    expect(JSON.stringify(checks)).not.toContain(madeUpValue);
  });
});
