import { randomBytes } from "node:crypto";
import {
  backstageHostname,
  gatewayEntryPort,
  keycloakHostname,
  type Repository,
} from "../config/index.js";
import { pinnedBrowserImage, runHeadlessBrowser } from "./headless-browser.js";
import type { Runner } from "../runtime/index.js";
import { defaultRealm, KeycloakTestUsers } from "./keycloak-test-user.js";
import { signInProgram, type SignInPaths } from "./signin-program.js";
import {
  checkedPageVisit,
  savePage,
  visitedPageOf,
  type SignInPageVisit,
} from "./signin-page.js";

export type { SignInPageVisit } from "./signin-page.js";

export interface SignInAssertion {
  name: string;
  ok: boolean;
  [detail: string]: unknown;
}

export interface SignInResult {
  passed: boolean;
  assertions: SignInAssertion[];
}

export function assertionsOf(reply: unknown): SignInAssertion[] {
  const assertions = (reply as { assertions?: unknown }).assertions;
  if (!Array.isArray(assertions)) {
    throw new Error(
      "the sign-in check printed a result with no assertions list",
    );
  }
  return assertions as SignInAssertion[];
}

export interface SignInTarget {
  host: string;
  realm: string;
  paths?: SignInPaths | undefined;
  page?: SignInPageVisit | undefined;
}

export function backstageSignInTarget(repository: Repository): SignInTarget {
  return {
    host: backstageHostname(repository.environment),
    realm: defaultRealm,
  };
}

export async function checkSignIn(
  repository: Repository,
  runner: Runner,
  target: SignInTarget = backstageSignInTarget(repository),
): Promise<SignInResult> {
  const visit =
    target.page === undefined ? undefined : checkedPageVisit(target.page);
  return withSignInTestUser(
    repository,
    runner,
    target.realm,
    async (username, password) => {
      const reply = await runHeadlessBrowser(runner, {
        image: pinnedBrowserImage,
        program: signInProgram({
          host: target.host,
          keycloakHost: keycloakHostname(repository.environment),
          port: gatewayEntryPort,
          username,
          password,
          paths: target.paths,
          pageVisit:
            visit === undefined
              ? undefined
              : { path: visit.path, expectedText: visit.expectedText },
        }),
        secrets: [password],
      });
      const assertions = [...assertionsOf(reply)];
      if (visit !== undefined) {
        const page = visitedPageOf(reply);
        await savePage(visit.saveTo, page, [password]);
        assertions.push({
          name: "page shows the expected text",
          ok: page.text.includes(visit.expectedText),
          path: visit.path,
        });
      }
      return {
        passed: assertions.every((assertion) => assertion.ok),
        assertions,
      };
    },
  );
}

export async function withSignInTestUser<T>(
  repository: Repository,
  runner: Runner,
  realm: string,
  run: (username: string, password: string) => Promise<T>,
): Promise<T> {
  const password = randomBytes(24).toString("base64url");
  const username = `kore-signin-check-${randomBytes(4).toString("hex")}`;
  const users = await KeycloakTestUsers.connect(repository, runner, realm);
  const id = await users.create(username, password);
  let outcome: T;
  try {
    await users.addToOperators(id);
    outcome = await run(username, password);
  } catch (error) {
    await removeOrReport(users, id, username, error);
    throw error;
  }
  await users.remove(id);
  return outcome;
}

async function removeOrReport(
  users: KeycloakTestUsers,
  id: string,
  username: string,
  original: unknown,
): Promise<void> {
  try {
    await users.remove(id);
  } catch (removal) {
    const reason =
      original instanceof Error ? original.message : String(original);
    const cause = removal instanceof Error ? removal.message : String(removal);
    throw new Error(
      `${reason}; the test user ${username} (${id}) was also not removed: ${cause}`,
    );
  }
}
