import { execFile } from "node:child_process";
import { join, posix } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

const undercurrentToken = {
  audience: "undercurrent-registration",
  path: "/var/run/secrets/undercurrent/token",
  expirationSeconds: 3600,
};

type ServiceAccountToken = {
  audience: string;
  expirationSeconds: number;
  path: string;
};
type Volume = {
  name: string;
  projected?: { sources?: { serviceAccountToken?: ServiceAccountToken }[] };
};
type VolumeMount = { name: string; mountPath: string; readOnly?: boolean };
type PodSpec = {
  containers?: { name: string; volumeMounts?: VolumeMount[] }[];
  volumes?: Volume[];
};
type Manifest = {
  kind: string;
  metadata: { name: string };
  spec?: { template?: { spec?: PodSpec } };
};

async function render(extraArgs: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=lanes",
    "--set",
    `frontend.image=${frontend}`,
    "--set",
    `bff.image=${bff}`,
    "--set",
    "serviceIdentity=true",
    ...extraArgs,
  ]);
  return parseAllDocuments(stdout)
    .map((doc) => doc.toJSON() as Manifest | null)
    .filter((doc): doc is Manifest => doc !== null);
}

const withToken = [
  "--set-json",
  `projectedToken=${JSON.stringify(undercurrentToken)}`,
];

function podSpec(docs: Manifest[], deployment: string): PodSpec {
  return (
    docs.find(
      (doc) => doc.kind === "Deployment" && doc.metadata.name === deployment,
    )?.spec?.template?.spec ?? {}
  );
}

function tokensOf(volume: Volume): ServiceAccountToken[] {
  return (volume.projected?.sources ?? []).flatMap((source) =>
    source.serviceAccountToken ? [source.serviceAccountToken] : [],
  );
}

function projectedTokens(docs: Manifest[]): ServiceAccountToken[] {
  return docs.flatMap((doc) =>
    (doc.spec?.template?.spec?.volumes ?? []).flatMap(tokensOf),
  );
}

function tokenFiles(
  docs: Manifest[],
  deployment: string,
): { file: string; readOnly: boolean }[] {
  const pod = podSpec(docs, deployment);
  const mounts = (pod.containers ?? []).flatMap(
    (container) => container.volumeMounts ?? [],
  );
  return (pod.volumes ?? []).flatMap((volume) =>
    tokensOf(volume).flatMap((token) =>
      mounts
        .filter((mount) => mount.name === volume.name)
        .map((mount) => ({
          file: posix.join(mount.mountPath, token.path),
          readOnly: mount.readOnly === true,
        })),
    ),
  );
}

test("a render with the value projects one service account token, for the audience undercurrent-registration", async () => {
  const docs = await render(withToken);
  expect(projectedTokens(docs)).toEqual([
    {
      audience: "undercurrent-registration",
      expirationSeconds: 3600,
      path: "token",
    },
  ]);
});

test("the BFF mounts that token file at /var/run/secrets/undercurrent/token, read-only", async () => {
  const docs = await render(withToken);
  expect(tokenFiles(docs, "lanes-bff")).toEqual([
    { file: "/var/run/secrets/undercurrent/token", readOnly: true },
  ]);
});

test("a render without the value projects no token and mounts no token file", async () => {
  const docs = await render([]);
  expect(projectedTokens(docs)).toEqual([]);
  expect(tokenFiles(docs, "lanes-bff")).toEqual([]);
});
