import { seededVersion, type ProofAnswers } from "./secrets-api-proof.js";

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
          "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`, `offBoxCopiesConfirmed`, `listenerSpeaksTls`.",
      }),
    },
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
    ...overrides,
  };
}
