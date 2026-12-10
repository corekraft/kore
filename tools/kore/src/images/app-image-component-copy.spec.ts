import { expect, test } from "vitest";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import type { AppImageComponent } from "./app-image-lock.js";
import {
  appImageTargetRepository,
  copyAppImageComponent,
} from "./app-image-component-copy.js";

const hex = "a".repeat(64);
const digest = `sha256:${hex}`;
const repository = "ghcr.io/corekraft/undercurrent/api";
const target = "127.0.0.1:30500/corekraft/undercurrent/api";
const component: AppImageComponent = { repository, digest };
const env: NodeJS.ProcessEnv = { DOCKER_CONFIG: "/scratch/copy" };
const tagNames = [`sha256-${hex}.sig`, `sha256-${hex}.att`, `sha256-${hex}`];
const tagDigests = new Map([
  [tagNames[0], `sha256:${"1".repeat(64)}`],
  [tagNames[1], `sha256:${"2".repeat(64)}`],
  [tagNames[2], `sha256:${"3".repeat(64)}`],
]);
const unknownManifest = "MANIFEST_UNKNOWN: manifest unknown";
const denied = "unauthorized: authentication required";

interface Call {
  command: string;
  args: readonly string[];
  options: { env?: NodeJS.ProcessEnv; capture?: boolean } | undefined;
}

function fakeCrane(refs: Map<string, string>, failure?: Map<string, string>) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: async (command, args, options) => {
      calls.push({ command, args, options });
      const [verb, from, to] = args;
      const failed = failure?.get(from ?? "");
      if (failed !== undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: failed,
          code: 1,
        });
      }
      if (verb === "digest") {
        const found = refs.get(from ?? "");
        if (found === undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: unknownManifest,
            code: 1,
          });
        }
        return { stdout: `${found}\n`, stderr: "", code: 0 };
      }
      if (verb === "copy") {
        const found = refs.get(from ?? "");
        if (found === undefined || to === undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: unknownManifest,
            code: 1,
          });
        }
        refs.set(to, found);
        return { stdout: "", stderr: "", code: 0 };
      }
      throw new Error(`unexpected ${command} ${args.join(" ")}`);
    },
  };
  return { runner, calls };
}

function atSource(): Map<string, string> {
  return new Map([
    [`${repository}@${digest}`, digest],
    ...[...tagDigests].map(([tag, value]): [string, string] => [
      `${repository}:${tag}`,
      value,
    ]),
  ]);
}

function atSourceAndTarget(): Map<string, string> {
  const source = atSource();
  const mirrored = [...source].map(([key, value]): [string, string] => [
    key.replace(repository, target),
    value,
  ]);
  return new Map([...source, ...mirrored]);
}

function copies(calls: readonly Call[]): string[] {
  return calls
    .filter((call) => call.args[0] === "copy")
    .map((call) => `${call.args[1]} ${call.args[2]}`);
}

test("the target repository keeps the path and takes the forward address", () => {
  expect(appImageTargetRepository(repository)).toBe(target);
});

test("a digest the registry does not have is copied by digest, then its three tags", async () => {
  const refs = atSource();
  const { runner, calls } = fakeCrane(refs);

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).resolves.toBe(true);

  expect(copies(calls)).toEqual([
    `${repository}@${digest} ${target}@${digest}`,
    ...tagNames.map((tag) => `${repository}:${tag} ${target}:${tag}`),
  ]);
  expect(refs.get(`${target}@${digest}`)).toBe(digest);
});

test("every call gets the copy environment and no capture", async () => {
  const { runner, calls } = fakeCrane(atSource());

  await copyAppImageComponent(runner, "bff", component, env);

  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.options?.env).toBe(env);
    expect(call.options?.capture).toBeUndefined();
  }
});

test("an image and its tags already at the target are not copied again", async () => {
  const { runner, calls } = fakeCrane(atSourceAndTarget());

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).resolves.toBe(false);

  expect(copies(calls)).toEqual([]);
});

test("a tag whose digest differs at the target is copied again", async () => {
  const refs = atSourceAndTarget();
  const stale = `${target}:${tagNames[0]}`;
  refs.set(stale, `sha256:${"f".repeat(64)}`);
  const { runner, calls } = fakeCrane(refs);

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).resolves.toBe(true);

  expect(copies(calls)).toEqual([`${repository}:${tagNames[0]} ${stale}`]);
  expect(refs.get(stale)).toBe(tagDigests.get(tagNames[0]));
});

test("a tag that is not at the source is ignored and never copied", async () => {
  const refs = atSource();
  refs.delete(`${repository}:${tagNames[1]}`);
  const { runner, calls } = fakeCrane(refs);

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).resolves.toBe(true);

  expect(copies(calls).some((copy) => copy.includes(".att"))).toBe(false);
});

test("an image with no tag at the source is an error that names the component", async () => {
  const refs = new Map([[`${repository}@${digest}`, digest]]);
  const { runner } = fakeCrane(refs);

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).rejects.toThrow(/bff/);
});

test("a crane error other than an unknown manifest is an error that names the component and keeps its cause", async () => {
  const failure = new Map([[`${target}@${digest}`, denied]]);
  const { runner } = fakeCrane(atSource(), failure);

  const failed = copyAppImageComponent(runner, "bff", component, env);

  await expect(failed).rejects.toThrow(/bff/);
  await expect(failed).rejects.toHaveProperty(
    "cause",
    expect.any(CommandError),
  );
});

test("a failure that is not a crane command result is rethrown as it is", async () => {
  const spawnFailure = new Error("spawn crane ENOENT");
  const runner: Runner = {
    run: async () => {
      throw spawnFailure;
    },
  };

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).rejects.toBe(spawnFailure);
});

test("a crane failure says what to check and that the copy runs again", async () => {
  const failure = new Map([[`${target}@${digest}`, denied]]);
  const { runner } = fakeCrane(atSource(), failure);

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).rejects.toThrow(/then run the copy again/);
});

test("a crane run that times out keeps its timeout text in the error", async () => {
  const timeout = new CommandTimeoutError(
    "crane",
    ["copy", "a", "b"],
    { stdout: "", stderr: "", code: 1 },
    1000,
    false,
  );
  const runner: Runner = {
    run: async () => {
      throw timeout;
    },
  };

  await expect(
    copyAppImageComponent(runner, "bff", component, env),
  ).rejects.toThrow(/timed out after 1000ms/);
});
