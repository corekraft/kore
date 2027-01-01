import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { beforeAll, describe, expect, test } from "vitest";
import {
  grantsOff,
  grantsOn,
  listedGrants,
  type ListedGrant,
} from "./agent-substrate-egress-grants-support.js";
import { containers, envoyConfig } from "./agent-substrate-egress-support.js";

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

async function validate(image: string, config: string): Promise<Validation> {
  try {
    const { stdout, stderr } = await run(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        "none",
        image,
        "--mode",
        "validate",
        "--config-yaml",
        config,
      ],
      { maxBuffer: 1 << 24 },
    );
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
  }
}

describe.runIf(process.env["KORE_CHECK_SUBSTRATE_EGRESS"] === "1")(
  "the egress config of Agent Substrate, as the pinned Envoy validates it",
  () => {
    let image = "";
    let off = "";
    let on = "";
    let grants: ListedGrant[] = [];

    beforeAll(async () => {
      image = await envoyImage();
      off = withNodeAddress(await envoyConfig(grantsOff));
      grants = await listedGrants();
      on = withNodeAddress(await envoyConfig(grantsOn(grants)));
    }, 300_000);

    test("the config rendered with agent-runtime-grants on holds the listed grant and its address", () => {
      expect(grants).toHaveLength(1);
      expect(on).toContain(`"address":"${grants[0]!.address}"`);
      expect(off).not.toContain(`"address":"${grants[0]!.address}"`);
    });

    test("the pinned Envoy validates the config rendered with agent-runtime-grants off", async () => {
      const checked = await validate(image, off);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);

    test("the pinned Envoy validates the config rendered with agent-runtime-grants on and one grant", async () => {
      const checked = await validate(image, on);
      expect(checked.code, checked.output).toBe(0);
    }, 600_000);
  },
);
