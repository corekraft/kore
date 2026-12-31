import { expect, test } from "vitest";
import {
  ProofCalls,
  bootstrapLogin,
  loginAudience,
  loginMount,
  loginRole,
  madeUpAccount,
  madeUpNamespace,
  serverEnv,
} from "../../src/platform/index.js";
import { seedAccounts } from "./openbao-chain-store-calls-environment.js";
import { runner } from "./openbao-chain-store-calls-support.js";
import { stepSeed } from "./openbao-chain-store-calls-calls.js";

const longTest = 900_000;

async function operatorTokenOf(calls: ProofCalls): Promise<string> {
  const login = await bootstrapLogin(calls);
  if (!login.accepted) {
    throw new Error(
      `The operator login was refused: ${login.reason}. Nothing is revoked.`,
    );
  }
  return login.token;
}

function errorsIn(text: string): string[] | undefined {
  try {
    const body = JSON.parse(text) as { errors?: unknown };
    return Array.isArray(body.errors) ? body.errors.map(String) : undefined;
  } catch {
    return undefined;
  }
}

function storeErrorsOf(result: {
  stdout: string;
  stderr: string;
}): string[] | undefined {
  return errorsIn(result.stderr) ?? errorsIn(result.stdout);
}

export function revokeSelfCheck(): void {
  test(
    "the operator token revokes itself, a second login of its role still works, and that token is refused a revoke of another token",
    async () => {
      seedAccounts(stepSeed("read-back-first-start"));
      const calls = new ProofCalls(runner);
      const first = await operatorTokenOf(calls);
      await calls.bao(["token", "revoke", "-self"], first);
      const second = await operatorTokenOf(calls);
      await calls.bao(["token", "lookup"], second);
      const refused = await calls.podRun(
        `read -r BAO_TOKEN && export BAO_TOKEN && ${serverEnv()} bao write -format=json auth/token/revoke token=made-up-target-token`,
        `${second}\n`,
      );
      expect(refused.code).not.toBe(0);
      expect(storeErrorsOf(refused)).toEqual(["permission denied"]);
    },
    longTest,
  );
}

export function mountStandsCheck(): void {
  test(
    "the prepare-then-close step disables nothing: the bootstrap mount still answers a login, which refuses the wrong account by its service account name",
    async () => {
      seedAccounts(stepSeed("read-back-first-start"));
      const calls = new ProofCalls(runner);
      const jwt = (
        await calls.kubectl("create token", [
          "create",
          "token",
          madeUpAccount,
          "--namespace",
          madeUpNamespace,
          "--audience",
          loginAudience,
        ])
      ).trim();
      const answer = await calls.podRun(
        `${serverEnv()} bao write -format=json auth/${loginMount}/login role=${loginRole} jwt=-`,
        jwt,
      );
      expect(answer.stderr).toContain("service account name not authorized");
      expect(answer.stderr).not.toContain("no handler for route");
    },
    longTest,
  );
}
