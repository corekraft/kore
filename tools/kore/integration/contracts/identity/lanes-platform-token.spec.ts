import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));

const chart = "infra/charts/golden-path-workload";

const projectedToken = "projectedToken";

const platformAudience =
  "https://keycloak.platform.kore.internal/realms/platform";

const platformLife = 600;

const platformPath = "/var/run/secrets/platform/token";

const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;

const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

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
  containers?: { volumeMounts?: VolumeMount[] }[];
  volumes?: Volume[];
};

type Manifest = {
  kind: string;
  metadata: { name: string };
  spec?: { template?: { spec?: PodSpec } };
};

function render(extraArgs: string[] = []): Manifest[] {
  const stdout = execFileSync(
    "helm",
    [
      "template",
      "lanes",
      chart,
      "--set",
      "service=lanes",
      "--set",
      `frontend.image=${frontend}`,
      "--set",
      `bff.image=${bff}`,
      "--set",
      "serviceIdentity=true",
      ...extraArgs,
    ],
    { encoding: "utf8", cwd: repository },
  );

  return parseAllDocuments(stdout)
    .map((doc) => doc.toJSON() as Manifest | null)
    .filter((doc): doc is Manifest => doc !== null);
}

function withPlatformToken(): string[] {
  return [
    "--set-json",
    `${projectedToken}=${JSON.stringify({
      audience: platformAudience,
      expirationSeconds: platformLife,
      path: platformPath,
    })}`,
  ];
}

function tokensOf(volume: Volume): ServiceAccountToken[] {
  return (volume.projected?.sources ?? []).flatMap((source) =>
    source.serviceAccountToken ? [source.serviceAccountToken] : [],
  );
}

function podOf(docs: Manifest[], deployment: string): PodSpec {
  return (
    docs.find(
      (doc) => doc.kind === "Deployment" && doc.metadata.name === deployment,
    )?.spec?.template?.spec ?? {}
  );
}

function everyPodToken(docs: Manifest[]): ServiceAccountToken[] {
  return docs.flatMap((doc) =>
    (doc.spec?.template?.spec?.volumes ?? []).flatMap(tokensOf),
  );
}

function projectedTokens(pod: PodSpec): ServiceAccountToken[] {
  return (pod.volumes ?? []).flatMap(tokensOf);
}

function mountedTokenFiles(
  pod: PodSpec,
): { file: string; readOnly: boolean }[] {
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

test("a render without the value projects no token for the platform realm audience", () => {
  const tokens = everyPodToken(render()).filter(
    (token) => token.audience === platformAudience,
  );
  expect(tokens).toEqual([]);
});

test.skip("[request(lanes): the Lanes service projects a ServiceAccount token for the realm platform](https://github.com/corekraft/kore/issues/9405). The Lanes BFF projects one token for the audience of that request. Its life is 600 seconds. This test runs once the request lands", () => {
  const pod = podOf(render(withPlatformToken()), "lanes-bff");
  expect(projectedTokens(pod)).toEqual([
    {
      audience: platformAudience,
      expirationSeconds: platformLife,
      path: posix.basename(platformPath),
    },
  ]);
});

test.skip("[request(lanes): the Lanes service projects a ServiceAccount token for the realm platform](https://github.com/corekraft/kore/issues/9405). The Lanes BFF mounts that token file read-only. This test runs once the request lands", () => {
  const pod = podOf(render(withPlatformToken()), "lanes-bff");
  expect(mountedTokenFiles(pod)).toEqual([
    { file: platformPath, readOnly: true },
  ]);
});
