import { CommandError, type RunResult, type Runner } from "../runtime/index.js";
import {
  proofContext,
  type ProofCheck,
  type ServerAnswer,
} from "./secrets-api-proof.js";
import { brokenBodyScript, clientScript } from "./secrets-api-proof-objects.js";

export interface ProofEntry {
  name: string;
  directory: boolean;
}

export interface ProofFiles {
  write(path: string, text: string): Promise<void>;
  read(path: string): Promise<string>;
  entries(path: string): Promise<ProofEntry[]>;
  removeFile(path: string): Promise<void>;
  removeDir(path: string): Promise<void>;
}

export interface InPodRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

export interface BrokenBodyRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  declaredBytes: number;
  partialBody: string;
}

export interface ProofRunResult {
  runId: string;
  ok: boolean;
  checks: ProofCheck[];
}

export function restartsOfServer(podLines: string): number {
  return podLines
    .split("\n")
    .map((line) => line.trim().split(" "))
    .filter(([name]) => name?.startsWith("secrets-api-"))
    .reduce((total, [, count]) => total + Number(count ?? 0), 0);
}

export function redactValues(text: string, values: readonly string[]): string {
  return values
    .filter((value) => value !== "")
    .reduce((clean, value) => clean.split(value).join("[redacted]"), text);
}

export function expectOk(
  result: RunResult,
  what: string,
  next: string,
): string {
  if (result.code !== 0) {
    throw new Error(
      `${what} failed (${result.code}): ${result.stderr.trim() || result.stdout.trim()}. ${next}`,
    );
  }
  return result.stdout;
}

export async function shortCommitOf(
  cluster: ProofCluster,
  root: string,
): Promise<string> {
  const result = await cluster.run("git", ["rev-parse", "--short=12", "HEAD"], {
    cwd: root,
  });
  return expectOk(
    result,
    "read the short commit of the repository",
    `Run git rev-parse --short=12 HEAD in ${root}, fix the cause above, then run the proof again.`,
  ).trim();
}

export function parseAnswer(stdout: string, namespace: string): ServerAnswer {
  const parsed = JSON.parse(stdout) as { status?: unknown; body?: unknown };
  if (typeof parsed.status !== "number" || typeof parsed.body !== "string") {
    throw new Error(
      `The proof client answered with no status and body. Check its logs with kubectl --context ${proofContext} -n ${namespace} logs deployment/proof-client, then run the proof again.`,
    );
  }
  return { status: parsed.status, body: parsed.body };
}

export class ProofCluster {
  constructor(
    private readonly runner: Runner,
    private readonly signal?: AbortSignal,
  ) {}

  async run(
    command: string,
    args: readonly string[],
    options: { input?: string; cwd?: string } = {},
  ): Promise<RunResult> {
    try {
      return await this.runner.run(command, args, {
        capture: true,
        ...(options.input === undefined ? {} : { input: options.input }),
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        ...(this.signal === undefined ? {} : { signal: this.signal }),
      });
    } catch (error) {
      if (error instanceof CommandError) {
        return error.result;
      }
      throw error;
    }
  }

  kubectl(args: readonly string[], input?: string): Promise<RunResult> {
    return this.run(
      "kubectl",
      ["--context", proofContext, ...args],
      input === undefined ? {} : { input },
    );
  }

  async inPod(request: InPodRequest, namespace: string): Promise<ServerAnswer> {
    const result = await this.kubectl(
      [
        "exec",
        "-i",
        "-n",
        namespace,
        "deployment/proof-client",
        "--",
        "/nodejs/bin/node",
        "-e",
        clientScript,
      ],
      JSON.stringify(request),
    );
    return parseAnswer(
      expectOk(
        result,
        `the call ${request.method} ${request.url} from the proof client`,
        `Check the proof client with kubectl --context ${proofContext} -n ${namespace} get pods, then run the proof again.`,
      ),
      namespace,
    );
  }

  async breakBodyInPod(
    request: BrokenBodyRequest,
    namespace: string,
  ): Promise<void> {
    expectOk(
      await this.kubectl(
        [
          "exec",
          "-i",
          "-n",
          namespace,
          "deployment/proof-client",
          "--",
          "/nodejs/bin/node",
          "-e",
          brokenBodyScript,
        ],
        JSON.stringify(request),
      ),
      `the broken body of ${request.method} ${request.url} from the proof client`,
      `Check the proof client with kubectl --context ${proofContext} -n ${namespace} get pods, then run the proof again.`,
    );
  }

  async serverRestarts(namespace: string): Promise<number> {
    const pods = expectOk(
      await this.kubectl([
        "-n",
        namespace,
        "get",
        "pods",
        "-o",
        'jsonpath={range .items[*]}{.metadata.name} {.status.containerStatuses[0].restartCount}{"\\n"}{end}',
      ]),
      `read the restart count of the server pod in ${namespace}`,
      `Check the server pod with kubectl --context ${proofContext} -n ${namespace} get pods, then run the proof again.`,
    );
    return restartsOfServer(pods);
  }

  async serverState(
    values: readonly string[],
    namespace: string,
  ): Promise<string> {
    const pods = await this.kubectl([
      "-n",
      namespace,
      "get",
      "pods",
      "-o",
      "wide",
    ]);
    const logs = await this.kubectl([
      "-n",
      namespace,
      "logs",
      "deployment/secrets-api",
      "--tail=40",
    ]);
    const podText = pods.stdout.trim() || pods.stderr.trim();
    const logText = logs.stdout.trim() || logs.stderr.trim();
    return redactValues(
      `The pods of the secrets API: ${podText}. Its last log lines: ${logText}.`,
      values,
    );
  }
}
