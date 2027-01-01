import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  grantsOff,
  grantsOn,
  listedGrants,
  type ListedGrant,
} from "./agent-substrate-egress-grants-support.js";
import {
  containerName,
  containers,
  copyArguments,
  createArguments,
  envoyConfig,
  gateway,
  object,
  removeArguments,
  startArguments,
  writeEnvoyFiles,
} from "./agent-substrate-egress-support.js";

const run = promisify(execFile);
const nodeAddress = "203.0.113.7";

interface Validation {
  code: number | string;
  output: string;
}

function withNodeAddress(config: string): string {
  return config.replaceAll("$(NODE_IP)", nodeAddress);
}

async function envoyImage(): Promise<string> {
  const envoy = (await containers(grantsOff)).find(
    ({ name }) => name === "envoy",
  );
  return envoy!.image;
}

async function validate(
  image: string,
  config: string,
  directory: string,
): Promise<Validation> {
  const name = containerName();
  try {
    await run("docker", createArguments(image, config, name));
    await run("docker", copyArguments(directory, name));
    const { stdout, stderr } = await run("docker", startArguments(name), {
      maxBuffer: 1 << 24,
    });
    return { code: 0, output: `${stdout}${stderr}` };
  } catch (error) {
    const failure = error as {
      code?: number | string;
      message: string;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: failure.code ?? "unknown",
      output: `${failure.message}\n${failure.stdout ?? ""}${failure.stderr ?? ""}`,
    };
  } finally {
    await run("docker", removeArguments(name)).catch(() => undefined);
  }
}

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_EGRESS"] === "1")(
  "the egress config of Agent Substrate, as the pinned Envoy validates it",
  () => {
    let image = "";
    let off = "";
    let on = "";
    let grants: ListedGrant[] = [];
    let directory = "";

    beforeAll(async () => {
      image = await envoyImage();
      off = withNodeAddress(await envoyConfig(grantsOff));
      grants = await listedGrants();
      on = withNodeAddress(await envoyConfig(grantsOn(grants)));
      directory = await writeEnvoyFiles(
        (await object(`ConfigMap/${gateway}`, grantsOff)).data!,
      );
    }, 300_000);

    afterAll(async () => {
      if (directory) {
        await rm(directory, { recursive: true, force: true });
      }
    });

    test("the config rendered with agent-runtime-grants on holds the listed grant and its address", () => {
      expect(grants).toHaveLength(1);
      expect(on).toContain(`"address":"${grants[0]!.address}"`);
      expect(off).not.toContain(`"address":"${grants[0]!.address}"`);
    });

    test("the pinned Envoy validates the config rendered with agent-runtime-grants off", async () => {
      const checked = await validate(image, off, directory);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the pinned Envoy validates the config rendered with agent-runtime-grants on and one grant", async () => {
      const checked = await validate(image, on, directory);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);
  },
);
