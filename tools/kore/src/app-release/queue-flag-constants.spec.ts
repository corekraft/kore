import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const appRelease = new URL("./", import.meta.url);
const catalog = new URL(
  "../../../../infra/catalog/flags.yaml",
  import.meta.url,
);

interface Source {
  file: string;
  text: string;
}

interface FlagConstant {
  file: string;
  name: string;
  value: string;
}

const queueFlagConstant = /const\s+(\w*[Qq]ueue\w*)\s*=\s*"(app-[^"]*)"/g;

function findQueueFlagConstants(sources: Source[]): FlagConstant[] {
  return sources.flatMap(({ file, text }) =>
    [...text.matchAll(queueFlagConstant)].map(([, name = "", value = ""]) => ({
      file,
      name,
      value,
    })),
  );
}

function constantsUndeclared(
  found: FlagConstant[],
  declared: string[],
): string[] {
  return found
    .filter((constant) => !declared.includes(constant.value))
    .map(
      (constant) => `${constant.file} ${constant.name} = "${constant.value}"`,
    );
}

function appReleaseSources(): Source[] {
  return readdirSync(appRelease)
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
    .map((file) => ({
      file,
      text: readFileSync(new URL(file, appRelease), "utf8"),
    }));
}

function declaredQueueFlags(): string[] {
  const { flags } = JSON.parse(readFileSync(catalog, "utf8")) as {
    flags: { name: string }[];
  };
  return flags
    .map((flag) => flag.name)
    .filter((name) => name.startsWith("app-delivery-queue"));
}

test("the flag catalog declares app-delivery-queue", () => {
  expect(declaredQueueFlags()).toEqual(["app-delivery-queue"]);
});

test("every queue flag constant in the app-release source holds a name the flag catalog declares", () => {
  expect(
    constantsUndeclared(
      findQueueFlagConstants(appReleaseSources()),
      declaredQueueFlags(),
    ),
  ).toEqual([]);
});

test("the search finds the queue flag constant, so an empty search cannot pass", () => {
  const found = findQueueFlagConstants(appReleaseSources());
  expect(found.map((constant) => constant.name)).toEqual(
    expect.arrayContaining(["queueFlag"]),
  );
  expect(found.length).toBeGreaterThanOrEqual(1);
});

test("a queue flag constant that names a declared flag passes the check", () => {
  const fixture = [
    {
      file: "fixture.ts",
      text: 'const queueFlag = "app-delivery-queue";',
    },
  ];
  expect(
    constantsUndeclared(findQueueFlagConstants(fixture), [
      "app-delivery-queue",
    ]),
  ).toEqual([]);
});

test("a misspelled queue flag constant fails the check and names the file and the constant", () => {
  const fixture = [
    {
      file: "fixture.ts",
      text: 'const queueFlag = "app-delivery-quue";',
    },
  ];
  expect(
    constantsUndeclared(findQueueFlagConstants(fixture), [
      "app-delivery-queue",
    ]),
  ).toEqual(['fixture.ts queueFlag = "app-delivery-quue"']);
});
