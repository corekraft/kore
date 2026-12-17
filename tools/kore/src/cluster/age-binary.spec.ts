import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type AgeKeypair,
  ageBinaryMode,
  binaryOnPath,
  makeScratchDir,
  makeThrowawayKeypair,
  removeScratchDir,
  runAge,
  sealAndOpen,
} from "./age-binary-support.js";

const PLAINTEXT = "hello from the age round trip\n";

describe.runIf(ageBinaryMode(process.env, binaryOnPath) === "run")(
  "the real age binary on the PATH",
  () => {
    let dir = "";
    let keypair: AgeKeypair;

    beforeAll(() => {
      dir = makeScratchDir();
      keypair = makeThrowawayKeypair(dir);
    });

    afterAll(() => {
      removeScratchDir(dir);
    });

    it("reports a version number", () => {
      expect(runAge(["--version"]).trim()).toMatch(/^v?\d+\.\d+\.\d+/);
    });

    it("decrypts to the same text it encrypted for the public recipient", () => {
      expect(sealAndOpen(PLAINTEXT, keypair, dir)).toBe(PLAINTEXT);
    });
  },
);
