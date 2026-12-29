import { request as httpRequest } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import type { RunResult, Runner } from "../../src/runtime/index.js";
import {
  ProofCluster,
  proofAuditPath,
  type BrokenBodyRequest,
  type InPodRequest,
  type ProofNames,
  type ServerAnswer,
  type Transport,
} from "../../src/security/index.js";
import type { ScratchStore } from "./secrets-api-proof-store-support.js";

export interface StoreCall {
  method: string;
  path: string;
  status: number;
}

export interface StoreCallClusterInput {
  names: ProofNames;
  storeAddress: string;
  apiAddress: string;
  calls: StoreCall[];
  container: ScratchStore;
}

function textOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function pathOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
}

export function recordCall(
  calls: StoreCall[],
  method: string,
  url: string,
): StoreCall {
  const call = { method, path: pathOf(url), status: 0 };
  calls.push(call);
  return call;
}

export function recordingTransport(calls: StoreCall[]): Transport {
  return async (input, init) => {
    const call = recordCall(calls, init.method ?? "GET", input);
    const response = await fetch(input, init);
    call.status = response.status;
    return response;
  };
}

const unusedRunner: Runner = {
  async run() {
    throw new Error(
      "The store call container test does not run kubectl or docker through the proof runner.",
    );
  },
};

function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

export class StoreCallCluster extends ProofCluster {
  private readonly names: ProofNames;
  private readonly storeAddress: string;
  private readonly apiAddress: string;
  private readonly calls: StoreCall[];
  private readonly container: ScratchStore;

  constructor(input: StoreCallClusterInput) {
    super(unusedRunner);
    this.names = input.names;
    this.storeAddress = input.storeAddress;
    this.apiAddress = input.apiAddress;
    this.calls = input.calls;
    this.container = input.container;
  }

  private target(url: string): string {
    if (url.startsWith(this.names.openBaoAddress)) {
      return this.storeAddress + url.slice(this.names.openBaoAddress.length);
    }
    if (url.startsWith(this.names.serverAddress)) {
      return this.apiAddress + url.slice(this.names.serverAddress.length);
    }
    return url;
  }

  override async inPod(
    request: InPodRequest,
    _namespace: string,
  ): Promise<ServerAnswer> {
    const openBaoCall = request.url.startsWith(this.names.openBaoAddress);
    const call = openBaoCall
      ? recordCall(this.calls, request.method, request.url)
      : undefined;
    const response = await fetch(this.target(request.url), {
      method: request.method,
      headers: request.headers,
      ...(request.body === null ? {} : { body: request.body }),
    });
    const body = await response.text();
    if (call !== undefined) {
      call.status = response.status;
    }
    return { status: response.status, body };
  }

  override async breakBodyInPod(
    request: BrokenBodyRequest,
    _namespace: string,
  ): Promise<void> {
    const url = new URL(this.target(request.url));
    await new Promise<void>((resolve) => {
      const sent = httpRequest(
        {
          hostname: url.hostname,
          port: url.port,
          path: `${url.pathname}${url.search}`,
          method: request.method,
          headers: {
            ...request.headers,
            "Content-Length": String(request.declaredBytes),
          },
        },
        (answer) => {
          answer.resume();
          resolve();
        },
      );
      sent.on("error", () => resolve());
      sent.write(request.partialBody);
      setTimeout(() => {
        sent.destroy();
        resolve();
      }, 200);
    });
    await sleep(100);
  }

  override async serverRestarts(_namespace: string): Promise<number> {
    return 0;
  }

  override async serverState(
    _values: readonly string[],
    _namespace: string,
  ): Promise<string> {
    return "The container test has no pods to describe.";
  }

  override async kubectl(
    args: readonly string[],
    _input?: string,
  ): Promise<RunResult> {
    if (args.includes("cat")) {
      const path = args[args.length - 1] ?? proofAuditPath;
      return this.container.cat(path).then(
        (stdout) => ok(stdout),
        (error: unknown) => ({
          stdout: "",
          stderr: textOf(error),
          code: 1,
        }),
      );
    }
    if (args.includes("logs")) {
      return ok("The secrets API listens on port 8080. The flag secrets-api is on.\n");
    }
    return ok();
  }
}
