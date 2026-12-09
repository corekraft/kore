import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { main } from "../../src/testing/index.js";

const fixture = fileURLToPath(
  new URL("./fixtures/app-images", import.meta.url),
);

let app: string;
let printed: string[];

beforeEach(async () => {
  app = await mkdtemp(join(tmpdir(), "kore-app-images-"));
  await cp(fixture, app, { recursive: true });
  printed = [];
  vi.spyOn(process.stdout, "write").mockImplementation(
    (chunk: string | Uint8Array) => {
      printed.push(String(chunk));
      return true;
    },
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(app, { recursive: true, force: true });
});

test("a fixture app with one carrier prints its version and images as JSON", async () => {
  const code = await main(["app-images", app]);
  expect(code).toBe(0);
  expect(JSON.parse(printed.join(""))).toEqual({
    version: "1.2.3",
    migrations: true,
    images: [
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      {
        name: "api",
        context: "api",
        dockerfile: "api/Dockerfile",
        carriesPlan: true,
      },
    ],
  });
});

test("an app with migrations/ and no carrier is refused, so nothing is built", async () => {
  await writeFile(
    join(app, "images.json"),
    JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      {
        name: "api",
        context: "api",
        dockerfile: "api/Dockerfile",
        carriesPlan: false,
      },
    ]),
  );
  await expect(main(["app-images", app])).rejects.toThrow(
    "migrations/ exists, so exactly one image must carry the plan (carriesPlan: true); found 0",
  );
  expect(printed).toEqual([]);
});

test("an app whose VERSION is not a semver is refused, naming the value", async () => {
  await writeFile(join(app, "VERSION"), "v1.2\n");
  await expect(main(["app-images", app])).rejects.toThrow(
    'VERSION must hold one semver such as 1.2.3; got "v1.2"',
  );
});

test("a Jib image with a gradlew and build.gradle.kts in its context is planned with builder", async () => {
  await writeFile(
    join(app, "images.json"),
    JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
    ]),
  );
  await mkdir(join(app, "bff"));
  await writeFile(join(app, "bff", "gradlew"), "#!/bin/sh\n");
  await writeFile(join(app, "bff", "build.gradle.kts"), "plugins {}\n");
  const code = await main(["app-images", app]);
  expect(code).toBe(0);
  expect(JSON.parse(printed.join(""))).toEqual({
    version: "1.2.3",
    migrations: true,
    images: [
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
    ],
  });
});

test("a Jib image whose context has no gradlew is refused, naming the entry and the file it needs", async () => {
  await writeFile(
    join(app, "images.json"),
    JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: false,
      },
      { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
    ]),
  );
  await mkdir(join(app, "bff"));
  await writeFile(join(app, "bff", "build.gradle.kts"), "plugins {}\n");
  await expect(main(["app-images", app])).rejects.toThrow(
    "images.json[1] context bff has no gradlew; a Jib image needs gradlew and build.gradle.kts in its context",
  );
  expect(printed).toEqual([]);
});
