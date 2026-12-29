import type { RunResult, Runner } from "../runtime/index.js";
import type {
  ProofEntry,
  ProofFiles,
} from "./secrets-api-proof-cluster.live.js";
import { proofNames, proofPartOfKey } from "./secrets-api-proof.js";

export const root = "/work/kore";
const reportPath = `${root}/.kore/report`;
const defaultNamespace = proofNames("0123456789ab").namespace;
const oldNamespace = "secrets-api-proof";

export interface FakeLeftovers {
  namespace?: "labelled" | "unlabelled";
  oldNamespace?: "labelled" | "unlabelled";
  bindings?: number;
  hostImages?: string[];
  nodeImages?: string[];
  runFolders?: Record<string, Record<string, string>>;
}

export interface FakeCluster {
  runner: Runner;
  calls: string[];
  clean: { root: string; files: ProofFiles };
  namespace: () => "labelled" | "unlabelled" | "absent";
  bindings: () => number;
  hostImages: () => string[];
  nodeImages: () => string[];
  filePaths: () => string[];
}

function answer(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function notFound(namespace: string): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): namespaces "${namespace}" not found`,
    code: 1,
  };
}

function namespaceJson(labelled: boolean, namespace: string): string {
  const labels = labelled ? { [proofPartOfKey]: namespace } : {};
  return JSON.stringify({ metadata: { name: namespace, labels } });
}

function folderOf(path: string): { folder: string; name: string } | undefined {
  const match = new RegExp(`^${reportPath}/([^/]+)/([^/]+)$`).exec(path);
  return match ? { folder: match[1]!, name: match[2]! } : undefined;
}

function filesDouble(
  folders: Record<string, Record<string, string>>,
): ProofFiles {
  return {
    async write() {},
    async read(path) {
      const found = folderOf(path);
      return (found && folders[found.folder]?.[found.name]) ?? "";
    },
    async entries(path): Promise<ProofEntry[]> {
      if (path === reportPath) {
        return Object.keys(folders).map((name) => ({ name, directory: true }));
      }
      const folder = folders[path.slice(reportPath.length + 1)];
      return Object.keys(folder ?? {}).map((name) => ({
        name,
        directory: false,
      }));
    },
    async removeFile(path) {
      const found = folderOf(path);
      if (found) {
        delete folders[found.folder]?.[found.name];
      }
    },
    async removeDir() {},
  };
}

function namespaceAnswer(
  leftovers: FakeLeftovers,
  namespace: "labelled" | "unlabelled" | "absent",
  requested: string,
): RunResult {
  if (requested === oldNamespace) {
    const old = leftovers.oldNamespace;
    return old === undefined
      ? notFound(oldNamespace)
      : answer(namespaceJson(old === "labelled", oldNamespace));
  }
  return namespace === "absent"
    ? notFound(defaultNamespace)
    : answer(namespaceJson(namespace === "labelled", defaultNamespace));
}

export function fakeCluster(leftovers: FakeLeftovers = {}): FakeCluster {
  const calls: string[] = [];
  let namespace: "labelled" | "unlabelled" | "absent" =
    leftovers.namespace ?? "absent";
  let bindings = leftovers.bindings ?? 0;
  let hostImages = [...(leftovers.hostImages ?? [])];
  let nodeImages = [...(leftovers.nodeImages ?? [])];
  const folders = structuredClone(leftovers.runFolders ?? {});

  function kubectl(rest: readonly string[]): RunResult {
    if (rest[0] === "get" && rest[1] === "namespace") {
      return namespaceAnswer(leftovers, namespace, rest[2] ?? "");
    }
    if (rest[0] === "get" && rest[1] === "clusterrolebinding") {
      return answer(
        Array.from(
          { length: bindings },
          (_, index) => `clusterrolebinding/b${index}`,
        ).join("\n"),
      );
    }
    if (rest[0] === "delete" && rest[1] === "clusterrolebinding") {
      bindings = 0;
    }
    return answer();
  }

  function docker(args: readonly string[]): RunResult {
    if (args[0] === "image" && args[1] === "ls") {
      return answer(hostImages.join("\n"));
    }
    if (args[0] === "image" && args[1] === "rm") {
      hostImages = hostImages.filter((ref) => ref !== args[2]);
      return answer();
    }
    if (args[0] === "exec" && args.includes("ls")) {
      return answer(nodeImages.join("\n"));
    }
    if (args[0] === "exec" && args.includes("rm")) {
      nodeImages = nodeImages.filter((ref) => ref !== args[args.length - 1]);
      return answer();
    }
    return answer();
  }

  const runner: Runner = {
    async run(command, args) {
      calls.push([command, ...args].join(" "));
      if (command === "kubectl") {
        return kubectl(args.slice(2));
      }
      return command === "docker" ? docker(args) : answer();
    },
  };

  return {
    runner,
    calls,
    clean: { root, files: filesDouble(folders) },
    namespace: () => namespace,
    bindings: () => bindings,
    hostImages: () => hostImages,
    nodeImages: () => nodeImages,
    filePaths: () =>
      Object.entries(folders).flatMap(([folder, files]) =>
        Object.keys(files).map((name) => `${folder}/${name}`),
      ),
  };
}
