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

const revertFlagConstant = /const\s+(\w*[Rr]evert\w*)\s*=\s*"(app-[^"]*)"/g;

function findRevertFlagConstants(sources: Source[]): FlagConstant[] {
  return sources.flatMap(({ file, text }) =>
    [...text.matchAll(revertFlagConstant)].map(([, name = "", value = ""]) => ({
      file,
      name,
      value,
    })),
  );
}

function constantsOff(found: FlagConstant[], declared: string): string[] {
  return found
    .filter((constant) => constant.value !== declared)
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

function declaredRevertFlags(): string[] {
  const { flags } = JSON.parse(readFileSync(catalog, "utf8")) as {
    flags: { name: string }[];
  };
  return flags
    .map((flag) => flag.name)
    .filter((name) => name.startsWith("app-delivery-revert"));
}

test("the flag catalog declares exactly one revert flag, named app-delivery-revert", () => {
  expect(declaredRevertFlags()).toEqual(["app-delivery-revert"]);
});

test("every revert flag constant in the app-release source holds the name the flag catalog declares", () => {
  const declared = declaredRevertFlags()[0] ?? "";
  expect(
    constantsOff(findRevertFlagConstants(appReleaseSources()), declared),
  ).toEqual([]);
});

test("the search finds the revert target, revert watch and revert window constants, so an empty search cannot pass", () => {
  const found = findRevertFlagConstants(appReleaseSources());
  expect(found.map((constant) => constant.name)).toEqual(
    expect.arrayContaining([
      "revertTargetFlag",
      "revertWatchFlag",
      "revertWindowFlag",
    ]),
  );
  expect(found.length).toBeGreaterThanOrEqual(3);
});

test("a correctly spelled revert flag constant passes the check", () => {
  const fixture = [
    {
      file: "fixture.ts",
      text: 'const revertTargetFlag = "app-delivery-revert";',
    },
  ];
  expect(
    constantsOff(findRevertFlagConstants(fixture), "app-delivery-revert"),
  ).toEqual([]);
});

test("a misspelled revert flag constant fails the check and names the file and the constant", () => {
  const fixture = [
    {
      file: "fixture.ts",
      text: 'const revertTargetFlag = "app-delivery-revrt";',
    },
  ];
  expect(
    constantsOff(findRevertFlagConstants(fixture), "app-delivery-revert"),
  ).toEqual(['fixture.ts revertTargetFlag = "app-delivery-revrt"']);
});
