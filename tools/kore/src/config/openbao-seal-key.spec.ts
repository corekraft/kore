import { expect, test } from "vitest";
import { sealKeyIdOf, sealKeyRefusals } from "./openbao-seal-key.js";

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
    "the OpenBao seal key id is not set for vps: set current_key_id in the static seal block of infra/environments/vps/values/openbao.yaml or in infra/environments/common/values/openbao.yaml, or turn openbao-snapshots off",
  ]);
});

test("with openbao-snapshots off, no seal key id is required", () => {
  expect(
    sealKeyRefusals(
      { name: "vps", features: { "openbao-snapshots": false } },
      undefined,
    ),
  ).toEqual([]);
});
