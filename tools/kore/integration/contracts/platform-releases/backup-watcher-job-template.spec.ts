import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const cronJobName = "kore-backup-daily";
const cronJobPath = `/apis/batch/v1/namespaces/kore-backup/cronjobs/${cronJobName}`;
const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
const requestNamespace = "leads--vps";
const jobPath = `${jobsPath}/${cronJobName}-request-${requestNamespace}`;
const policyDirectory = "infra/policies/gatekeeper-backup-watcher";

interface ApiResponse {
  status: number;
  body: string;
}

type ApiRequest = (
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
) => Promise<ApiResponse>;

type StartBackupRun = (
  request: ApiRequest,
  item: { metadata: { name: string; namespace: string } },
) => Promise<string>;

const missingExport =
  "the cluster barrel must export startBackupRun and the type ApiRequest, so that the contract test can call the Job builder: add them to tools/kore/src/cluster/index.ts and to its barrel spec";

async function startBackupRunOfBarrel(): Promise<StartBackupRun> {
  const barrel: unknown = await import("../../../src/cluster/index.js");
  const exported =
    typeof barrel === "object" && barrel !== null
      ? Object.entries(barrel).find(([name]) => name === "startBackupRun")?.[1]
      : undefined;
  if (typeof exported !== "function") {
    throw new Error(missingExport);
  }
  return exported as StartBackupRun;
}

interface Container {
  name: string;
  image: string;
  args?: string[];
}

interface PodSpec {
  serviceAccountName?: string;
  containers: Container[];
  initContainers?: Container[];
}

interface JobSpec {
  template: { spec: PodSpec };
}

interface Parameters {
  serviceAccountName: string;
  images: string[];
}

interface Violation {
  msg: string;
  violatingObject: { kind: string };
}

const digestPinned = (name: string): string =>
  `registry.example/${name}@sha256:${"a".repeat(64)}`;

function cronJobBody(pod: PodSpec): string {
  const spec: JobSpec = { template: { spec: pod } };
  return JSON.stringify({ spec: { jobTemplate: { spec } } });
}

function backupContainer(image: string): Container {
  return {
    name: "backup",
    image,
    args: [
      "kore-backup",
      "--databases",
      JSON.stringify([{ namespace: requestNamespace, database: "leads-db" }]),
    ],
  };
}

function podWithInit(): PodSpec {
  return {
    serviceAccountName: cronJobName,
    initContainers: [{ name: "prepare", image: digestPinned("kore-prepare") }],
    containers: [backupContainer(digestPinned("kore-backup"))],
  };
}

async function run(
  pod: PodSpec,
): Promise<{ error: unknown; job: Record<string, unknown>; posts: number }> {
  const startBackupRun = await startBackupRunOfBarrel();
  const bodies: Record<string, unknown>[] = [];
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    if (method === "GET" && path === jobPath) {
      return { status: 404, body: "{}" };
    }
    if (method === "GET" && path === cronJobPath) {
      return { status: 200, body: cronJobBody(pod) };
    }
    if (method === "POST" && path === jobsPath) {
      bodies.push(body as Record<string, unknown>);
      return { status: 201, body: "{}" };
    }
    throw new Error(`the fake API does not answer ${method} ${path}`);
  });
  const error = await startBackupRun(request, {
    metadata: { name: "leads-backup", namespace: requestNamespace },
  }).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  return { error, job: bodies[0]!, posts: bodies.length };
}

function podOf(job: Record<string, unknown>): PodSpec {
  return (job as unknown as { spec: JobSpec }).spec.template.spec;
}

async function policyParameters(root: string): Promise<Parameters> {
  const output = execFileSync(
    "yq",
    [
      "-o=json",
      ".spec.parameters",
      resolve(root, policyDirectory, "constraints/backupwatcherjob.yaml"),
    ],
    { encoding: "utf8" },
  );
  return JSON.parse(output) as Parameters;
}

async function gatorViolations(
  root: string,
  job: Record<string, unknown>,
): Promise<Violation[]> {
  const configured = (process.env.KORE_GATEKEEPER_PATHS ?? "")
    .split(":")
    .filter((path) => path !== "");
  const policyPaths = (
    configured.length > 0
      ? configured
      : [`${policyDirectory}/templates`, `${policyDirectory}/constraints`]
  ).map((path) => resolve(root, path));
  const directory = await mkdtemp(join(tmpdir(), "backup-watcher-template-"));
  try {
    const file = join(directory, "job.json");
    await writeFile(file, JSON.stringify(job));
    const result = spawnSync(
      "gator",
      [
        "test",
        ...policyPaths.flatMap((path) => ["--filename", path]),
        "--filename",
        file,
        "--output",
        "json",
      ],
      { cwd: root, encoding: "utf8", input: "" },
    );
    if (result.error || (result.stdout.trim() === "" && result.status !== 0)) {
      throw new Error(
        `gator gave no verdict (${result.error?.message ?? result.stderr}): run mise install to get the pinned gator, then run the spec again`,
      );
    }
    const all =
      (JSON.parse(result.stdout.trim() || "null") as Violation[] | null) ?? [];
    return all.filter((violation) => violation.violatingObject.kind === "Job");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const missingGuard = (what: string): string =>
  `the watcher built a Job from a ${cronJobName} template ${what}, and no guard refuses it: make backup-request-job.ts throw an error that names the field and the CronJob ${cronJobName}`;

describe.runIf(process.env.KORE_CONTRACT_RUN === "1")(
  "backup watcher Job template contract",
  () => {
    test("the Job carries the serviceAccountName and the images of the containers and init containers of the CronJob template", async () => {
      const pod = podWithInit();

      const { job } = await run(pod);

      expect(podOf(job).serviceAccountName).toBe(cronJobName);
      expect(podOf(job).containers.map((c) => c.image)).toEqual([
        digestPinned("kore-backup"),
      ]);
      expect(podOf(job).initContainers?.map((c) => c.image)).toEqual([
        digestPinned("kore-prepare"),
      ]);
    });

    test("the Job gives an init container the image of that init container and not the image of the main container", async () => {
      const pod = podWithInit();

      const { job } = await run(pod);

      const init = podOf(job).initContainers?.find(
        (container) => container.name === "prepare",
      );
      expect(init?.image).toBe(digestPinned("kore-prepare"));
      expect(init?.image).not.toBe(digestPinned("kore-backup"));
    });

    test("the watcher refuses a CronJob template with no serviceAccountName, and the message names serviceAccountName and the CronJob", async () => {
      const { error, posts } = await run({
        containers: [backupContainer(digestPinned("kore-backup"))],
      });

      expect(error, missingGuard("with no serviceAccountName")).toBeInstanceOf(
        Error,
      );
      expect((error as Error).message).toContain("serviceAccountName");
      expect((error as Error).message).toContain(cronJobName);
      expect(posts).toBe(0);
    });

    test.each(["containers", "initContainers"] as const)(
      "the watcher refuses a CronJob template whose %s hold an image with no digest, and the message names the image",
      async (field) => {
        const unpinned = "registry.example/kore-backup:latest";
        const pinned = backupContainer(digestPinned("kore-backup"));
        const loose = { name: "loose", image: unpinned };
        const pod: PodSpec = {
          serviceAccountName: cronJobName,
          containers: field === "containers" ? [pinned, loose] : [pinned],
          ...(field === "initContainers" ? { initContainers: [loose] } : {}),
        };

        const { error, posts } = await run(pod);

        expect(
          error,
          missingGuard(`with the image ${unpinned}`),
        ).toBeInstanceOf(Error);
        expect((error as Error).message).toContain(unpinned);
        expect((error as Error).message).toContain(cronJobName);
        expect(posts).toBe(0);
      },
    );

    test("the Job that the watcher builds from the pinned template passes the gator rule of the watcher Job policy", async () => {
      const root = await findRoot();
      const parameters = await policyParameters(root);
      const pod: PodSpec = {
        serviceAccountName: parameters.serviceAccountName,
        containers: [backupContainer(parameters.images[0]!)],
      };

      const { job } = await run(pod);

      expect(await gatorViolations(root, job!)).toEqual([]);
    });
  },
);
