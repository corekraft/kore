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
import {
  auditPath,
  cluster,
  dockerFile,
  seedAccounts,
} from "./openbao-chain-store-calls-environment.js";
import { runner } from "./openbao-chain-store-calls-support.js";
import { stepSeed } from "./openbao-chain-store-calls-calls.js";
import { auditLines as readAuditLines } from "./openbao-audit-lines-support.js";

const longTest = 900_000;

async function revokeErrorsInAudit(): Promise<string[]> {
  const lines = await readAuditLines(dockerFile, cluster.container, auditPath);
  return lines
    .map(
      (line) =>
        JSON.parse(line) as {
          type?: string;
          error?: string;
          request?: { path?: string };
        },
    )
    .filter(
      (entry) =>
        entry.type === "response" &&
        entry.request?.path === "auth/token/revoke",
    )
    .flatMap((entry) => starLinesOf(entry.error ?? ""));
}

function starLinesOf(wrapped: string): string[] {
  return wrapped
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("*"))
    .map((line) => line.slice(1).trim());
}

async function operatorTokenOf(calls: ProofCalls): Promise<string> {
  const login = await bootstrapLogin(calls);
  if (!login.accepted) {
    throw new Error(
      `The operator login was refused: ${login.reason}. Nothing is revoked.`,
    );
  }
  return login.token;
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
      expect(await revokeErrorsInAudit()).toEqual(["permission denied"]);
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
