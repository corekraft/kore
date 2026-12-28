import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import type { AppImageService } from "./app-image-lock.js";
import { verifyAppImageService } from "./app-image-verify.js";

type Component = "frontend" | "bff";
type Reply = string | Error | undefined;
type Reject = (command: string, args: readonly string[]) => Reply;

const service = "undercurrent";
const source = "github.com/corekraft/undercurrent";
const commit = "0123456789abcdef0123456789abcdef01234567";
const platformCommit = "1".repeat(40);
const subject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${platformCommit}`;
const otherSubject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${"2".repeat(40)}`;
const issuer = "https://token.actions.githubusercontent.com";
const attestationTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
];
const unknownManifest = "MANIFEST_UNKNOWN: manifest unknown";
const lockCommand = `kore images lock --environment <name> --service ${service} --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> --source <folder>`;

const components = {
  frontend: {
    repository: "ghcr.io/corekraft/undercurrent/ui",
    digest: `sha256:${"a".repeat(64)}`,
  },
  bff: {
    repository: "ghcr.io/corekraft/undercurrent/api",
    digest: `sha256:${"b".repeat(64)}`,
  },
};
const entry: AppImageService = { commit, components };

function reference(component: Component): string {
  return `${components[component].repository}@${components[component].digest}`;
}

function fakeRunner(reject: Reject = () => undefined) {
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    const reply = reject(command, args);
    if (reply instanceof Error) {
      throw reply;
    }
    if (reply !== undefined) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: reply,
        code: 1,
      });
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

function failing(...rules: Reject[]): Reject {
  return (command, args) => {
    for (const rule of rules) {
      const reply = rule(command, args);
      if (reply !== undefined) {
        return reply;
      }
    }
    return undefined;
  };
}

function absent(component: Component): Reject {
  return (command, args) =>
    command === "crane" && args[1] === reference(component)
      ? unknownManifest
      : undefined;
}

function unreadable(component: Component): Reject {
  return (command, args) =>
    command === "crane" && args[1] === reference(component)
      ? "dial tcp 10.0.0.1:443: i/o timeout"
      : undefined;
}

function rejectSignature(component: Component): Reject {
  return (command, args) =>
    command === "cosign" &&
    args[0] === "verify" &&
    args[args.length - 1] === reference(component)
      ? "no matching signatures"
      : undefined;
}

function rejectAttestation(component: Component, type: string): Reject {
  return (command, args) =>
    command === "cosign" &&
    args[0] === "verify-attestation" &&
    args[2] === type &&
    args[args.length - 1] === reference(component)
      ? `no ${type} attestation found`
      : undefined;
}

function forSubject(trusted: string, rule: Reject): Reject {
  return (command, args) =>
    args[args.indexOf("--certificate-identity") + 1] === trusted
      ? rule(command, args)
      : undefined;
}

function verbs(run: ReturnType<typeof fakeRunner>["run"]): string[] {
  return run.mock.calls.map(([command, args]) => `${command} ${args[0]}`);
}

function flagOf(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("the check was expected to fail, but it passed");
}

test("two present components, each with a trusted signature and all three attestations, give ready", async () => {
  const { runner, run } = fakeRunner();

  await expect(
    verifyAppImageService(runner, service, entry, source, [subject]),
  ).resolves.toBe("ready");

  expect(verbs(run).filter((verb) => verb === "crane digest")).toHaveLength(2);
  expect(verbs(run).filter((verb) => verb === "cosign verify")).toHaveLength(2);
  const types = run.mock.calls
    .filter(
      ([command, args]) =>
        command === "cosign" && args[0] === "verify-attestation",
    )
    .map(([, args]) => args[2]);
  expect(types).toHaveLength(6);
  expect(new Set(types)).toEqual(new Set(attestationTypes));
  expect(new Set(run.mock.calls.map(([command]) => command))).toEqual(
    new Set(["crane", "cosign"]),
  );
});

test("a lock entry whose digests are in neither registry gives absent, with no error, and needs no subject", async () => {
  const { runner, run } = fakeRunner(
    failing(absent("frontend"), absent("bff")),
  );

  await expect(
    verifyAppImageService(runner, service, entry, source, []),
  ).resolves.toBe("absent");
  expect(verbs(run)).toEqual(["crane digest", "crane digest"]);
});

test("a service with one component missing from its registry fails and names that component, and checks no signature", async () => {
  const { runner, run } = fakeRunner(absent("bff"));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain("bff");
  expect(verbs(run).filter((verb) => verb.startsWith("cosign"))).toHaveLength(
    0,
  );
});

test("a registry that cannot be read fails, and is never reported as absent", async () => {
  const { runner } = fakeRunner(failing(absent("frontend"), unreadable("bff")));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain("bff");
  expect(message).toContain("i/o timeout");
});

test("a present component that no trusted subject has signed fails, and the error names the service, the component, the check and the fix", async () => {
  const { runner } = fakeRunner(rejectSignature("bff"));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain(service);
  expect(message).toContain("bff");
  expect(message).toContain("signature");
  expect(message).toContain("To fix:");
  expect(message).toContain(lockCommand);
  expect(message).not.toContain("app image lock");
});

test("a service with one component missing from its registry names kore images lock with its real options, and never tells the operator to write the lock by hand", async () => {
  const { runner } = fakeRunner(absent("bff"));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain(lockCommand);
  expect(message).not.toContain("app image lock");
});

test("with cosign verify failing for the bff only, the error names bff and does not name frontend", async () => {
  const { runner } = fakeRunner(rejectSignature("bff"));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain("bff");
  expect(message).not.toContain(`${service} frontend (`);
});

test("with cosign verify failing for a bff-only entry, the fix names --bff and does not give --frontend", async () => {
  const bffOnly = { commit, components: { bff: components.bff } };
  const { runner } = fakeRunner(rejectSignature("bff"));
  const message = await failureOf(
    verifyAppImageService(runner, service, bffOnly, source, [subject]),
  );

  expect(message).toContain("--bff sha256:<hex>");
  expect(message).not.toContain("--frontend");
});

test("a present component that misses one of the three attestations fails, and the error names that attestation", async () => {
  const flags = "urn:kore:flags-manifest:v1";
  const { runner } = fakeRunner(rejectAttestation("bff", flags));

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain("bff");
  expect(message).toContain(flags);
});

test("a component passes when one trusted subject passes its signature and all three attestations, even if another subject fails", async () => {
  const flags = "urn:kore:flags-manifest:v1";
  const { runner } = fakeRunner(
    failing(
      forSubject(subject, rejectAttestation("frontend", flags)),
      forSubject(subject, rejectAttestation("bff", flags)),
    ),
  );

  await expect(
    verifyAppImageService(runner, service, entry, source, [
      subject,
      otherSubject,
    ]),
  ).resolves.toBe("ready");
});

test("every failure of both components is reported in one error", async () => {
  const { runner } = fakeRunner(
    failing(rejectSignature("frontend"), rejectSignature("bff")),
  );

  const message = await failureOf(
    verifyAppImageService(runner, service, entry, source, [subject]),
  );

  expect(message).toContain("frontend");
  expect(message).toContain("bff");
});

test("every cosign call names the source repository, the lock commit, the subject and the issuer", async () => {
  const { runner, run } = fakeRunner();

  await verifyAppImageService(runner, service, entry, source, [subject]);

  const cosignCalls = run.mock.calls.filter(
    ([command]) => command === "cosign",
  );
  expect(cosignCalls).toHaveLength(8);
  for (const [, args] of cosignCalls) {
    expect(flagOf(args, "--certificate-github-workflow-repository")).toBe(
      "corekraft/undercurrent",
    );
    expect(flagOf(args, "--certificate-github-workflow-sha")).toBe(commit);
    expect(flagOf(args, "--certificate-identity")).toBe(subject);
    expect(flagOf(args, "--certificate-oidc-issuer")).toBe(issuer);
  }
});

test.each([
  [
    "a release.yaml subject",
    `https://github.com/corekraft/kore/.github/workflows/release.yaml@${platformCommit}`,
  ],
  [
    "a branch ref",
    "https://github.com/corekraft/kore/.github/workflows/app-images.yml@main",
  ],
  [
    "a short commit",
    `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${platformCommit.slice(0, 7)}`,
  ],
  [
    "another repository's workflow",
    `https://github.com/someone/else/.github/workflows/app-images.yml@${platformCommit}`,
  ],
])(
  "a subject of %s is refused before any cosign call",
  async (_label, refused) => {
    const { runner, run } = fakeRunner();

    await expect(
      verifyAppImageService(runner, service, entry, source, [refused]),
    ).rejects.toThrow(service);
    expect(verbs(run).filter((verb) => verb.startsWith("cosign"))).toHaveLength(
      0,
    );
  },
);

test("an empty list of subjects is refused before any cosign call", async () => {
  const { runner, run } = fakeRunner();

  await expect(
    verifyAppImageService(runner, service, entry, source, []),
  ).rejects.toThrow(service);
  expect(verbs(run).filter((verb) => verb.startsWith("cosign"))).toHaveLength(
    0,
  );
});

test.each([
  ["a URL", "https://github.com/corekraft/undercurrent"],
  ["an owner with no name", "github.com/corekraft"],
  ["an extra path segment", "github.com/corekraft/undercurrent/extra"],
])(
  "a source repository that is %s is refused before any cosign call",
  async (_label, refused) => {
    const { runner, run } = fakeRunner();

    await expect(
      verifyAppImageService(runner, service, entry, refused, [subject]),
    ).rejects.toThrow(service);
    expect(verbs(run).filter((verb) => verb.startsWith("cosign"))).toHaveLength(
      0,
    );
  },
);
