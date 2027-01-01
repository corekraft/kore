import { readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { grantsOff } from "./agent-substrate-egress-grants-support.js";
import {
  containerName,
  copyArguments,
  createArguments,
  envoyConfig,
  gateway,
  object,
  removeArguments,
  startArguments,
  writeEnvoyFiles,
} from "./agent-substrate-egress-support.js";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("the files that the pinned Envoy validates its config with", () => {
  test("writes each data file of the ConfigMap under its own name, with its exact content", async () => {
    const data = {
      "envoy.yaml": "static_resources: {}\n",
      "sds-servicedns-cert.yaml": "resources: []\n",
    };
    const directory = await writeEnvoyFiles(data);
    directories.push(directory);
    expect((await readdir(directory)).sort()).toEqual([
      "envoy.yaml",
      "sds-servicedns-cert.yaml",
    ]);
    expect(await readFile(join(directory, "envoy.yaml"), "utf8")).toBe(
      "static_resources: {}\n",
    );
    expect(
      await readFile(join(directory, "sds-servicedns-cert.yaml"), "utf8"),
    ).toBe("resources: []\n");
  });

  test("makes the directory of the files under the OS temp folder", async () => {
    const directory = await writeEnvoyFiles({ "envoy.yaml": "" });
    directories.push(directory);
    expect(directory.startsWith(tmpdir())).toBe(true);
  });

  test("creates the validation container with no network, under the given name, before the image", () => {
    expect(
      createArguments("envoy:pinned", "static_resources: {}", "envoy-check-1"),
    ).toEqual([
      "create",
      "--network",
      "none",
      "--name",
      "envoy-check-1",
      "envoy:pinned",
      "--mode",
      "validate",
      "--config-yaml",
      "static_resources: {}",
    ]);
  });

  test("copies the files of the directory into /etc/envoy of the container, not through a host volume", () => {
    expect(copyArguments("/scratch/envoy", "envoy-check-1")).toEqual([
      "cp",
      "/scratch/envoy/.",
      "envoy-check-1:/etc/envoy/",
    ]);
  });

  test("starts the container attached, so that its exit code and output come back", () => {
    expect(startArguments("envoy-check-1")).toEqual([
      "start",
      "-a",
      "envoy-check-1",
    ]);
  });

  test("removes the container by force", () => {
    expect(removeArguments("envoy-check-1")).toEqual([
      "rm",
      "-f",
      "envoy-check-1",
    ]);
  });

  test("names each validation container uniquely", () => {
    expect(containerName()).not.toBe(containerName());
  });
});

describe("the /etc/envoy files of the rendered gateway", () => {
  test("the rendered ConfigMap holds each /etc/envoy file that the Envoy config reads", async () => {
    const config = await envoyConfig(grantsOff);
    const read = [
      ...new Set(
        [...config.matchAll(/\/etc\/envoy\/([\w.-]+)/g)].map(
          ([, name]) => name!,
        ),
      ),
    ].sort();
    const data = (await object(`ConfigMap/${gateway}`, grantsOff)).data!;
    expect(read).toEqual([
      "sds-actor-identity-validation.yaml",
      "sds-servicedns-cert.yaml",
    ]);
    expect(read.filter((name) => !(name in data))).toEqual([]);
  });
});
