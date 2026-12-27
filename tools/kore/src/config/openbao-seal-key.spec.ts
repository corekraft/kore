import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import {
  loadOpenBaoSealKeyId,
  sealKeyIdOf,
  sealKeyRefusals,
} from "./openbao-seal-key.js";
import type { Component, Environment } from "./types.js";

vi.mock("node:fs/promises");

const CONFIG = [
  "ui = false",
  'listener "tcp" {',
  '  address = "[::]:8200"',
  "}",
  'seal "static" {',
  '  current_key_id = "kore-fake-static-seal-1"',
  '  current_key = "file:///openbao/seal/static-seal.key"',
  "}",
].join("\n");

test("the seal key id is the current_key_id of the static seal block of the OpenBao config", () => {
  expect(sealKeyIdOf(CONFIG)).toBe("kore-fake-static-seal-1");
});

test("a config with no static seal block names no seal key id", () => {
  expect(
    sealKeyIdOf('listener "tcp" {\n  address = "[::]:8200"\n}'),
  ).toBeUndefined();
  expect(sealKeyIdOf(undefined)).toBeUndefined();
});

test("with openbao-snapshots on and a seal key id, nothing is refused", () => {
  expect(
    sealKeyRefusals(
      { name: "vps", features: { "openbao-snapshots": true } },
      "kore-fake-static-seal-1",
    ),
  ).toEqual([]);
});

test("with openbao-snapshots on and no seal key id, the refusal names the value, the file and the flag", () => {
  expect(
    sealKeyRefusals(
      { name: "vps", features: { "openbao-snapshots": true } },
      undefined,
    ),
  ).toEqual([
    "the OpenBao seal key id is not set for vps: set current_key_id in the static seal block of a values file the OpenBao render reads for vps, or turn openbao-snapshots off",
  ]);
});

test("with openbao-snapshots off, the loader reads no OpenBao layer, so a repository loads without them", async () => {
  vi.mocked(readFile).mockRejectedValue(new Error("must not be read"));
  const environment = {
    name: "nonprod",
    features: { "openbao-snapshots": false },
    componentValues: {},
  } as unknown as Environment;
  const openbao = {
    name: "openbao",
    values: ["infra/environments/common/values/openbao.yaml"],
  } as unknown as Component;
  await expect(
    loadOpenBaoSealKeyId("/repo", environment, openbao),
  ).resolves.toBeUndefined();
  expect(readFile).not.toHaveBeenCalled();
});

test("with openbao-snapshots off, no seal key id is required", () => {
  expect(
    sealKeyRefusals(
      { name: "vps", features: { "openbao-snapshots": false } },
      undefined,
    ),
  ).toEqual([]);
});
