import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import { add, file } from "./tooling.fixtures.js";

const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const WORKER = "grants.worker-identity.enabled";
const WORKER_GATE = `@ConditionalOnProperty(name = ["${WORKER}"], havingValue = "true")`;

const unplacedAt = (body: string) =>
  appDeclaredReadingOf([file(PATH, [[add(WORKER_GATE)]])], [], {
    declared: new Map([["grants", new Map([[WORKER, false]])]]),
    texts: new Map([[PATH, body]]),
  })?.refusals;

describe("appDeclaredReadingOf refuses a class that a Spring Boot root annotation loads, when a gated class refers to it", () => {
  it.each(["SpringBootApplication", "SpringBootConfiguration"])(
    "refuses the class that @%s loads, and says the framework loads it",
    (annotation) => {
      const body = [
        "package dev.kore.grants",
        "",
        `@${annotation}`,
        "class Helper {",
        "}",
        "",
        WORKER_GATE,
        "class Worker {",
        "    fun make(): Helper = Helper()",
        "}",
      ].join("\n");
      expect(unplacedAt(body)).toEqual([
        `Helper in ${PATH} loads with ${WORKER} off: the framework loads it, and no line gates it on that flag. Gate it behind the flag, then rerun the precheck`,
      ]);
    },
  );
});
