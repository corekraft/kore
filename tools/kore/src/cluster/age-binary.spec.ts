import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ageBinaryMode, binaryOnPath } from "./age-binary-support.js";

const PLAINTEXT = "hello from the age round trip\n";

describe.runIf(ageBinaryMode(process.env, binaryOnPath) === "run")(
  "the real age binary on the PATH",
  () => {
    let dir = "";
    let recipient = "";
    let identity = "";

    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "age-binary-"));
      identity = join(dir, "identity.txt");
      execFileSync("age-keygen", ["-o", identity], { stdio: "ignore" });
      recipient = execFileSync("age-keygen", ["-y", identity], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    });

    afterAll(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it("reports a version number", () => {
      const version = execFileSync("age", ["--version"], { encoding: "utf8" });
      expect(version.trim()).toMatch(/^v?\d+\.\d+\.\d+/);
    });

    it("decrypts to the same text it encrypted for the public recipient", () => {
      const plain = join(dir, "plain.txt");
      const sealed = join(dir, "sealed.age");
      const opened = join(dir, "opened.txt");
      writeFileSync(plain, PLAINTEXT);

      execFileSync("age", ["-r", recipient, "-o", sealed, plain], {
        stdio: "ignore",
      });
      execFileSync("age", ["-d", "-i", identity, "-o", opened, sealed], {
        stdio: "ignore",
      });

      expect(readFileSync(opened, "utf8")).toBe(PLAINTEXT);
    });
  },
);
