import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cockpitCommands } from "../cli/cockpit-commands.js";
import * as uptimePublish from "./uptime-publish.js";

const SRC = join(import.meta.dirname, "..");
const SOURCE_FILES = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
  .sort();

describe("the cockpit has one uptime writer", () => {
  it("exports only the field helpers, with no post", () => {
    expect(Object.keys(uptimePublish).sort()).toEqual([
      "ENVIRONMENT_NAME",
      "STRIP_PENDING",
      "UNDERCURRENT_SERVICE",
      "fieldOf",
      "refuse",
    ]);
  });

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
});
