import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export function repositoryOf(
  name: string,
  provider: "k3d" | "managed",
): Repository {
  return {
    environment: { name, provider, kubeContext: "k3d-kore-local" },
    catalog: {
      components: [
        {
          name: "kore-agent-runtime",
          namespace: "agent-runtime--nonprod",
        },
      ],
    },
  } as unknown as Repository;
}

export interface Call {
  command: string;
  args: readonly string[];
  input: string;
}

export function recording({
  failRollout = false,
  configMap = "",
  replies = [],
}: {
  failRollout?: boolean;
  configMap?: string;
  replies?: string[];
} = {}) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      if (failRollout && args.includes("status")) {
        return Promise.reject(new Error("rollout did not finish"));
      }
      if (command === "curl") {
        return Promise.resolve({
          stdout: replies.shift() ?? "",
          stderr: "",
          code: 0,
        });
      }
      const stdout = args.includes("get") ? configMap : "";
      return Promise.resolve({ stdout, stderr: "", code: 0 });
    },
  };
  return { calls, runner };
}

export async function* lines(...codes: string[]): AsyncGenerator<string> {
  yield* codes;
}

export const issuer = "https://keycloak.platform.kore.internal";

export const loginPage = `<form id="kc-form-login" action="${issuer}/login?a=1&amp;b=2" method="post"><input name="username"><input name="password" type="password"></form>`;
export const consentPage = `<form action="${issuer}/consent" method="POST"><input type="hidden" name="code" value="consent-code"><input name="accept" type="submit" value="Yes"></form>`;
export const consentButtonPage = `<form action="${issuer}/consent" method="POST"><input type="hidden" name="code" value="consent-code"><button type="submit" name="accept" value="Yes">Yes</button></form>`;
export const donePage = "<p>Device Login Successful</p>";

export const signInFormAt = (action: string): string =>
  `<form action="${action}" method="post"><input name="username"><input name="password" type="password"></form>`;

export const replied = ({
  body = "",
  setCookie = [],
  status = 200,
}: { body?: string; setCookie?: string[]; status?: number } = {}): string =>
  [
    `HTTP/2 ${status}`,
    ...setCookie.map((cookie) => `set-cookie: ${cookie}`),
    "",
    body,
  ].join("\n");

export const redirected = ({
  status,
  location,
}: {
  status: number;
  location: string;
}): string => [`HTTP/2 ${status}`, `location: ${location}`, "", ""].join("\n");

export function fakeUsers(state: string) {
  const live = new Set<string>();
  const byUsername = new Map<string, string>();
  const passwords: string[] = [];
  const removed: string[] = [];
  const stateAtRemoval: string[] = [];
  let peak = 0;
  let made = 0;
  const users = {
    create: (username: string, password: string): Promise<string> => {
      made += 1;
      const subject = `subject-${made}`;
      passwords.push(password);
      byUsername.set(username, subject);
      live.add(subject);
      peak = Math.max(peak, live.size);
      return Promise.resolve(subject);
    },
    findIdByUsername: (username: string): Promise<string | undefined> => {
      const subject = byUsername.get(username);
      return Promise.resolve(
        subject !== undefined && live.has(subject) ? subject : undefined,
      );
    },
    remove: async (subject: string): Promise<void> => {
      stateAtRemoval.push(
        await readFile(join(state, "proof-person.json"), "utf8").catch(
          () => "",
        ),
      );
      removed.push(subject);
      live.delete(subject);
    },
  };
  const seed = (username: string): void => {
    const subject = `subject-seed-${username}`;
    byUsername.set(username, subject);
    live.add(subject);
    peak = Math.max(peak, live.size);
  };
  return {
    users,
    seed,
    live,
    passwords,
    removed,
    stateAtRemoval,
    peak: () => peak,
  };
}

export async function emptyState(): Promise<string> {
  return mkdtemp(join(tmpdir(), "proof-person-"));
}
