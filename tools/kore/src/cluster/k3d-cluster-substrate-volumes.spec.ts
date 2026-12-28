import { beforeEach, expect, test, vi } from "vitest";
import {
  k3dTrustDirectory,
  k3dTrustVolumeArgs,
  koreManagesRegistryAuth,
  registryAddress,
  writeK3dRegistriesConfig,
} from "../images/index.js";
import { CommandError } from "../runtime/index.js";
import { clusterUp } from "./cluster.js";
import { assertRunningK3dMatchesOverlay } from "./k3d-cluster.js";
import {
  commandLines,
  fakeK3d,
  fakeRepository,
  fakeRunner,
  k3dEntry,
} from "./cluster-support.js";
import { refuseDrift } from "./k3d-listing.js";
import {
  FREE_PORTS,
  LIST,
  READINESS,
  TRUST,
  TRUST_VOLUMES,
} from "./k3d-cluster-support.js";
import { waitForClusterReady } from "./readiness.js";

vi.mock("../images/index.js");
vi.mock("./readiness.js");
vi.mock("./k3d-listing.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./k3d-listing.js")>()),
  refuseDrift: vi.fn(),
}));

const repository = fakeRepository();
const agentSubstrate = fakeRepository({
  features: { "agent-substrate": true },
});

const substrateMounts = [
  { Type: "volume", Name: "k3d-kore-local-ate", Destination: "/var/lib/ate" },
  {
    Type: "volume",
    Name: "k3d-kore-local-atelet",
    Destination: "/var/lib/atelet",
  },
];

beforeEach(() => {
  vi.mocked(refuseDrift).mockResolvedValue(undefined);
  vi.mocked(k3dTrustDirectory).mockReturnValue(TRUST);
  vi.mocked(k3dTrustVolumeArgs).mockReturnValue(TRUST_VOLUMES);
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(true);
  vi.mocked(registryAddress).mockReturnValue("10.96.0.50:5000");
  vi.mocked(writeK3dRegistriesConfig).mockResolvedValue(undefined);
  vi.mocked(waitForClusterReady).mockResolvedValue(undefined);
});

function existingCluster(mounts: unknown[], running: 0 | 1 = 1) {
  return fakeRunner((command, args) => {
    if (command === "k3d" && args[1] === "list") {
      return JSON.stringify([k3dEntry(running)]);
    }
    if (command === "docker" && args[0] === "inspect") {
      return JSON.stringify([{ Mounts: mounts }]);
    }
    if (args.includes("jsonpath={.metadata.name}")) {
      return "kube-system";
    }
    return "";
  });
}

test("a stopped cluster whose server node mounts no Substrate volume is refused before its registry file is written or it starts, naming each missing volume and the delete-and-make-again remedy", async () => {
  const { runner, run } = existingCluster([], 0);
  const error: unknown = await clusterUp(
    agentSubstrate,
    runner,
    READINESS,
    "/home/u",
    FREE_PORTS,
  ).catch((caught: unknown) => caught);
  const message = (error as Error).message;
  expect(message).toContain(
    "k3d-kore-local-ate at /var/lib/ate on k3d-kore-local-server-0",
  );
  expect(message).toContain(
    "k3d-kore-local-atelet at /var/lib/atelet on k3d-kore-local-server-0",
  );
  expect(message).toContain(
    "`kore cluster destroy --environment local --yes --purge-data`",
  );
  expect(message).toContain("`kore cluster up --environment local`");
  expect(message).toContain("This deletes the databases and all data");
  expect(writeK3dRegistriesConfig).not.toHaveBeenCalled();
  expect(
    commandLines(run).filter((line) => line.startsWith("k3d cluster start")),
  ).toEqual([]);
});

test("an existing cluster whose server node mounts both Substrate volumes is not refused", async () => {
  const { runner } = existingCluster(substrateMounts);
  await expect(
    clusterUp(agentSubstrate, runner, READINESS, "/home/u", FREE_PORTS),
  ).resolves.toBeUndefined();
});

test("a new cluster is created with the Substrate volumes and is not refused for lacking them", async () => {
  const { runner, run } = fakeK3d(undefined);
  await clusterUp(agentSubstrate, runner, READINESS, "/home/u", FREE_PORTS);
  expect(commandLines(run)).toContainEqual(
    expect.stringContaining("--volume k3d-kore-local-ate:/var/lib/ate@all"),
  );
});

test("while agent-substrate is off, an existing cluster without the Substrate volumes is not refused or inspected", async () => {
  const { runner, run } = existingCluster([]);
  await expect(
    clusterUp(repository, runner, READINESS, "/home/u", FREE_PORTS),
  ).resolves.toBeUndefined();
  expect(
    commandLines(run).filter((line) => line.startsWith("docker ")),
  ).toEqual([]);
});

test("a server node that docker cannot inspect is refused before any change, naming the node and the Docker remedy", async () => {
  const { runner, run } = fakeRunner((command, args) => {
    if (command === "docker") {
      throw new CommandError("docker", [...args], {
        stdout: "",
        stderr: "no such container",
        code: 1,
      });
    }
    return command === "k3d" && args[1] === "list"
      ? JSON.stringify([k3dEntry(1)])
      : "";
  });
  const error: unknown = await clusterUp(
    agentSubstrate,
    runner,
    READINESS,
    "/home/u",
    FREE_PORTS,
  ).catch((caught: unknown) => caught);
  expect((error as Error).message).toContain("k3d-kore-local-server-0");
  expect((error as Error).message).toContain("Docker is running");
  expect(
    commandLines(run).filter((line) => line.startsWith("k3d cluster")),
  ).toEqual([LIST]);
  expect(writeK3dRegistriesConfig).not.toHaveBeenCalled();
});

test("a server node that docker cannot inspect names Docker's own stderr in the refusal", async () => {
  const { runner } = fakeRunner((command, args) => {
    if (command === "docker") {
      throw new CommandError("docker", [...args], {
        stdout: "",
        stderr:
          "Cannot connect to the Docker daemon at unix:///var/run/docker.sock",
        code: 1,
      });
    }
    return command === "k3d" && args[1] === "list"
      ? JSON.stringify([k3dEntry(1)])
      : "";
  });
  const error: unknown = await clusterUp(
    agentSubstrate,
    runner,
    READINESS,
    "/home/u",
    FREE_PORTS,
  ).catch((caught: unknown) => caught);
  expect((error as Error).message).toContain(
    "Cannot connect to the Docker daemon at unix:///var/run/docker.sock",
  );
  expect(writeK3dRegistriesConfig).not.toHaveBeenCalled();
});

test("a running cluster whose server node mounts neither Substrate volume is refused, naming each missing volume", async () => {
  const { runner } = existingCluster([], 1);
  const error: unknown = await assertRunningK3dMatchesOverlay(
    agentSubstrate,
    runner,
  ).catch((caught: unknown) => caught);
  const message = (error as Error).message;
  expect(message).toContain(
    "k3d-kore-local-ate at /var/lib/ate on k3d-kore-local-server-0",
  );
  expect(message).toContain(
    "k3d-kore-local-atelet at /var/lib/atelet on k3d-kore-local-server-0",
  );
});

test("a running cluster whose server node mounts both Substrate volumes is not refused", async () => {
  const { runner } = existingCluster(substrateMounts);
  await expect(
    assertRunningK3dMatchesOverlay(agentSubstrate, runner),
  ).resolves.toBeUndefined();
});

test("while agent-substrate is off, a running cluster without the Substrate volumes is not inspected", async () => {
  const { runner, run } = existingCluster([], 1);
  await expect(
    assertRunningK3dMatchesOverlay(repository, runner),
  ).resolves.toBeUndefined();
  expect(
    commandLines(run).filter((line) => line.startsWith("docker ")),
  ).toEqual([]);
});
