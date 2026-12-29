import { seededVersion, type ProofAnswers } from "./secrets-api-proof.js";
import type { MadeUpAnswers } from "./secrets-api-proof-made-up.js";

function madeUpReadLine(): string {
  return JSON.stringify({
    type: "response",
    request: {
      operation: "read",
      path: "kore-suborgs/data/proof/billing/made-up-proof-value",
    },
    auth: { display_name: "token-made-up-reader" },
  });
}

const madeUpDefaults: MadeUpAnswers = {
  writerWrites: {
    status: 200,
    body: JSON.stringify({ service: "billing", name: "made-up-proof-value" }),
  },
  badValueWrite: {
    status: 400,
    body: JSON.stringify({
      error:
        "The secret name `made-up-proof-value` starts with `made-up-`, so its value must start with `made-up-` too.",
    }),
  },
  badValueVersionBefore: seededVersion,
  badValueVersionAfter: seededVersion,
  readerRead: { status: 200, equal: true },
  secondWrite: {
    status: 200,
    body: JSON.stringify({ service: "billing", name: "made-up-proof-value" }),
  },
  readerReadAfterSecond: { status: 200, equal: true },
  noRightRead: {
    status: 403,
    body: JSON.stringify({ errors: ["permission denied"] }),
  },
  otherPathRead: {
    status: 403,
    body: JSON.stringify({ errors: ["permission denied"] }),
  },
  auditFile: `${madeUpReadLine()}\n${madeUpReadLine()}\n`,
};

export function answersWith(
  overrides: Partial<ProofAnswers> = {},
): ProofAnswers {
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
          "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`, `offBoxCopiesConfirmed`.",
      }),
    },
    writeGateVersionBefore: seededVersion,
    writeGateVersionAfter: seededVersion,
    afterBrokenBody: {
      list: {
        status: 200,
        body: JSON.stringify({
          secrets: [{ name: "billing/api-key", versions: [1] }],
        }),
      },
      restartsBefore: 0,
      restartsAfter: 0,
    },
    reservedDelete: {
      status: 400,
      body: JSON.stringify({
        error:
          "That service name starts with kore-, which the platform reserves for API tokens.",
      }),
    },
    reservedVersionAfterDelete: seededVersion,
    logs: "GET /v1/suborgs/proof/secrets 200\nThe secrets API listens on port 8080. The flag secrets-api is on.\n",
    ...madeUpDefaults,
    ...overrides,
  };
}
