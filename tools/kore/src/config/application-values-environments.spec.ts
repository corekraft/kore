import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { releaseArgs } from "../app/release.js";
import { applicationValues } from "./application-values.js";
import { fakeRepository } from "./config-support.js";
import type { Environment } from "./types.js";

const environments = ["local", "managed-example", "nonprod", "prod", "vps"];
const mainEnvironments = ["local", "managed-example", "nonprod", "prod", "vps"];

async function loadOverlay(name: string): Promise<Environment> {
  return JSON.parse(
    await readFile(
      new URL(
        `../../../../infra/environments/${name}/environment.yaml`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Environment;
}

test.each(environments)(
  "the %s environment adds no applicationValues entry in this head",
  async (name) => {
    const environment = await loadOverlay(name);
    expect("applicationValues" in environment).toBe(false);
  },
);

test.each(mainEnvironments)(
  "the %s environment's workload install arguments stay equal to main, with no --values argument",
  async (name) => {
    const environment = await loadOverlay(name);
    const repository = fakeRepository({ environment });
    const args = releaseArgs(repository, "grants", "grants", "/charts/w", {
      values: applicationValues(repository, "grants"),
    });
    expect(args).toEqual(
      releaseArgs(repository, "grants", "grants", "/charts/w"),
    );
  },
);
