import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cockpitCommands } from "./cockpit-commands.js";

const SRC = join(import.meta.dirname, "..");
const IMAGES = join(import.meta.dirname, "../../../../images");
const SOURCE_FILES = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
  .sort();

describe("the cockpit has one uptime writer", () => {
  it("offers no cockpit command that posts the uptime field outside publish", () => {
    expect(Object.keys(cockpitCommands)).toEqual([
      "publish",
      "lane-publish",
      "factory-publish",
      "watch",
    ]);
  });

  it("holds no source file that names the removed log-folder writer", () => {
    const offenders = SOURCE_FILES.filter((file) =>
      /postUptimeOf|dryRunUptimeOf|COCKPIT_LOG_DIR|cockpit uptime|uptimeHelp/u.test(
        readFileSync(join(SRC, file), "utf8"),
      ),
    );

    expect(offenders).toEqual([]);
  });

  it("starts no image with a harness command that the cockpit command table does not have", () => {
    const dockerfiles = readdirSync(IMAGES, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(entry.name, "Dockerfile"))
      .filter((file) => existsSync(join(IMAGES, file)))
      .sort();
    const unknown = dockerfiles.flatMap((file) => {
      const text = readFileSync(join(IMAGES, file), "utf8");
      const match = text.match(/^ENTRYPOINT\s+(\[.*\])\s*$/mu);
      if (!match?.[1]) {
        return [];
      }
      const entrypoint = JSON.parse(match[1]) as string[];
      const harnessAt = entrypoint.indexOf("/app/harness.mjs");
      if (harnessAt < 0) {
        return [];
      }
      const words = entrypoint.slice(harnessAt + 1);
      const command = words[1];
      if (
        words[0] !== "cockpit" ||
        typeof command !== "string" ||
        !Object.hasOwn(cockpitCommands, command)
      ) {
        return [`images/${file} starts unknown command "${words.join(" ")}"`];
      }
      return [];
    });

    expect(unknown).toEqual([]);
  });
});
