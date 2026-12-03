import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Repository } from "../../src/config/index.js";
import { forwardAddress, ghcrOrganization } from "../../src/images/index.js";
import {
  CommandError,
  type Runner,
  type RunOptions,
  type RunResult,
} from "../../src/runtime/index.js";

export const hex = (char: string): string => char.repeat(64);
export const digest = (char: string): string => `sha256:${hex(char)}`;
export const forward = forwardAddress;
export const ghcr = "ghcr.io";
export const releasePath = "infra/environments/vps/services/auth.release.json";
export const ca =
  "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n";
export const token = "gho_fixtureToken0123456789";
export const owner = "kore-owner";
export const pushPassword = "pushPassword-0123abc";
export const signers = [
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.3.1",
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0",
];

const attestation = (char: string): string =>
  `${ghcr}/${ghcrOrganization}/auth-attestation@${digest(char)}`;

function releaseJson(
  frontend: string,
  bff: string,
  rejected: string[] = [],
): string {
  const [frontendDigest = "", frontendAttestation = ""] = frontend.split(":");
  const [bffDigest = "", bffAttestation = ""] = bff.split(":");
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "auth" },
    spec: {
      commit: "c".repeat(40),
      components: {
        frontend: {
          digest: digest(frontendDigest),
          attestation: attestation(frontendAttestation),
        },
        bff: {
          digest: digest(bffDigest),
          attestation: attestation(bffAttestation),
          rejected: rejected.map((char) => digest(char)),
        },
      },
    },
  });
}

export const currentRecord = releaseJson("a:e", "b:f", ["4"]);
const history: Record<string, string> = {
  c0: currentRecord,
  c1: releaseJson("8:9", "6:7"),
  c2: releaseJson("7:8", "5:6"),
  c3: releaseJson("7:8", "4:5"),
};

export const artifacts: [string, string][] = [
  ["corekraft/auth/frontend", "a"],
  ["corekraft/auth-attestation", "e"],
  ["corekraft/auth/frontend", "8"],
  ["corekraft/auth-attestation", "9"],
  ["corekraft/auth/frontend", "7"],
  ["corekraft/auth-attestation", "8"],
  ["corekraft/auth/bff", "b"],
  ["corekraft/auth-attestation", "f"],
  ["corekraft/auth/bff", "6"],
  ["corekraft/auth-attestation", "7"],
  ["corekraft/auth/bff", "5"],
  ["corekraft/auth-attestation", "6"],
];

export const tagDigest = digest("0");

const tagsOf = (char: string): { sig: string; att: string } => ({
  sig: `sha256-${hex(char)}.sig`,
  att: `sha256-${hex(char)}.att`,
});

export function expectedCopies(): [string, string][] {
  return artifacts.flatMap(([repository, char]) => {
    const tags = tagsOf(char);
    return [
      [
        `${ghcr}/${repository}@${digest(char)}`,
        `${forward}/${repository}@${digest(char)}`,
      ],
      [
        `${ghcr}/${repository}:${tags.sig}`,
        `${forward}/${repository}:${tags.sig}`,
      ],
      [
        `${ghcr}/${repository}:${tags.att}`,
        `${forward}/${repository}:${tags.att}`,
      ],
    ];
  });
}

export function repositoryWith(
  root: string,
  features: Record<string, boolean>,
): Repository {
  return {
    root,
    environment: {
      name: "vps",
      provider: "managed",
      kubeContext: "kore-vps",
      registry: { address: "10.43.0.50:5000" },
      features,
    },
    imageTrustValues: { trust: { type: "keyless", subjects: signers } },
  } as unknown as Repository;
}

export interface Workspace {
  root: string;
  systemRoots: string;
  remove: () => Promise<void>;
}

export async function workspace(): Promise<Workspace> {
  const root = await mkdtemp(join(tmpdir(), "kore-image-copy-repo-"));
  const systemRoots = join(root, "system-roots.pem");
  await writeFile(
    systemRoots,
    "-----BEGIN CERTIFICATE-----\nU1lT\n-----END CERTIFICATE-----\n",
  );
  await mkdir(join(root, "infra/environments/vps/services"), {
    recursive: true,
  });
  await writeFile(join(root, releasePath), currentRecord);
  return {
    root,
    systemRoots,
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export interface WorldOptions {
  missing?: string[];
  ghcrFailure?: { reference: string; stderr: string };
  unverified?: string[];
  corrupt?: string;
  inspect?: (env: NodeJS.ProcessEnv) => void;
  token?: string;
}

export interface Call {
  command: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
  cwd?: string;
}

const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

const failure = (
  command: string,
  args: readonly string[],
  stderr: string,
): CommandError =>
  new CommandError(command, args, { stdout: "", stderr, code: 1 });

const notFound = (command: string, args: readonly string[]): CommandError =>
  failure(command, args, "MANIFEST_UNKNOWN: manifest unknown");

export class FakeWorld {
  readonly calls: Call[] = [];
  readonly store = new Map<string, string>();
  readonly runner: Runner = {
    run: async (command, args, runOptions?: RunOptions) => {
      this.calls.push({
        command,
        args: [...args],
        ...(runOptions?.env ? { env: runOptions.env } : {}),
        ...(runOptions?.cwd ? { cwd: runOptions.cwd } : {}),
      });
      if (command === "crane" && runOptions?.env !== undefined) {
        this.inspectOnce(runOptions.env);
      }
      return this.answer(command, [...args]);
    },
  };
  private inspected = false;

  constructor(private readonly options: WorldOptions = {}) {
    for (const [repository, char] of artifacts) {
      this.store.set(`${ghcr}/${repository}@${digest(char)}`, digest(char));
      this.store.set(`${ghcr}/${repository}:${tagsOf(char).sig}`, tagDigest);
      this.store.set(`${ghcr}/${repository}:${tagsOf(char).att}`, tagDigest);
    }
    for (const reference of options.missing ?? []) {
      this.store.delete(reference);
    }
  }

  private inspectOnce(env: NodeJS.ProcessEnv): void {
    if (!this.inspected && this.options.inspect !== undefined) {
      this.inspected = true;
      this.options.inspect(env);
    }
  }

  private answer(command: string, args: string[]): RunResult {
    switch (command) {
      case "kubectl":
        return ok(kubectl(args));
      case "gh":
        return ok(
          args[0] === "auth"
            ? `${this.options.token ?? token}\n`
            : `${owner}\n`,
        );
      case "git":
        return ok(git(args));
      case "crane":
        return this.crane(args);
      case "cosign":
        return this.cosign(args);
      default:
        throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    }
  }

  private crane(args: string[]): RunResult {
    if (args[0] === "digest") {
      return this.digest(args[1] ?? "");
    }
    if (args[0] === "copy") {
      return this.copy(args[1] ?? "", args[2] ?? "");
    }
    throw new Error(`unexpected crane call: ${args.join(" ")}`);
  }

  private digest(reference: string): RunResult {
    if (this.options.ghcrFailure?.reference === reference) {
      throw failure(
        "crane",
        ["digest", reference],
        this.options.ghcrFailure.stderr,
      );
    }
    const found = this.store.get(reference);
    if (found === undefined) {
      throw notFound("crane", ["digest", reference]);
    }
    return ok(`${found}\n`);
  }

  private copy(source: string, destination: string): RunResult {
    const value = this.store.get(source);
    if (value === undefined) {
      throw notFound("crane", ["copy", source, destination]);
    }
    this.store.set(
      destination,
      this.options.corrupt === destination ? digest("c") : value,
    );
    return ok("");
  }

  private cosign(args: string[]): RunResult {
    const identity = args[args.indexOf("--certificate-identity") + 1] ?? "";
    const reference = args.at(-1) ?? "";
    const unverified = this.options.unverified?.includes(reference) === true;
    if (unverified || identity !== signers[1]) {
      throw failure("cosign", args, "no matching signatures");
    }
    return ok("");
  }
}

function kubectl(args: readonly string[]): string {
  const encode = (value: string) => Buffer.from(value).toString("base64");
  if (args.includes("oci-registry-tls")) {
    return JSON.stringify({ data: { "ca.crt": encode(ca) } });
  }
  return JSON.stringify({
    data: {
      "push-username": encode("kore-push"),
      "push-password": encode(pushPassword),
      "read-username": encode("kore-read"),
      "read-password": encode("readPassword-0123"),
    },
  });
}

function git(args: readonly string[]): string {
  if (args[0] === "log") {
    return ["c0", "c1", "c2", "c3"].map((sha) => `${sha}\n`).join("");
  }
  const reference = args[1] ?? "";
  const separator = reference.indexOf(":");
  const sha = reference.slice(0, separator);
  const path = reference.slice(separator + 1);
  const text = history[sha];
  if (text === undefined) {
    const program = "git";
    throw failure(
      program,
      args,
      `fatal: path '${path}' does not exist in '${sha}'`,
    );
  }
  return text;
}
