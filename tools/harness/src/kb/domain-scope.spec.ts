import { expect, test } from "vitest";
import { CommandError } from "../runtime/index.js";
import {
  checkedDomain,
  domainOption,
  findingsInDomain,
} from "./domain-scope.js";
import type { Finding } from "./markdown.js";

const FIX = "point the link at an existing file or remove it";
const FILES = [
  "docs/domains/cli/README.md",
  "docs/domains/identity/CHARTER.md",
  "docs/domains/secrets/GLOSSARY.md",
  "docs/domains/secrets/decisions/0001-a.md",
  "docs/domains/context-map.md",
  "docs/index.md",
];

const brokenLink = (file: string, line: number): Finding => ({
  file,
  line,
  message: "link target gone.md does not exist",
  fix: FIX,
});

test("a wrong link in the domain gives one finding", () => {
  const inside = brokenLink("docs/domains/cli/README.md", 4);
  const outside = brokenLink("docs/domains/identity/README.md", 9);

  expect(findingsInDomain("cli", [inside, outside])).toEqual([inside]);
});

test("a file that is not in a domain folder gives no finding for any domain", () => {
  const index = brokenLink("docs/index.md", 2);
  const map = brokenLink("docs/domains/context-map.md", 3);

  expect(findingsInDomain("cli", [index, map])).toEqual([]);
});

test("a domain with a folder is accepted", () => {
  expect(checkedDomain("secrets", FILES)).toBe("secrets");
});

test("an unknown domain is refused, and the refusal names the folders that exist", () => {
  expect(() => checkedDomain("clii", FILES)).toThrow(CommandError);
  expect(() => checkedDomain("clii", FILES)).toThrow(
    "No domain named `clii`. Name a folder under docs/domains, such as `cli`, `identity`, `secrets`.",
  );
});

test("a refusal names the way to list the files when no domain folder exists", () => {
  expect(() => checkedDomain("cli", ["docs/index.md"])).toThrow(
    "no folder exists under docs/domains. Run `git ls-files docs/domains`",
  );
});

test("the option reads the domain name that follows --domain", () => {
  expect(domainOption(["--strict", "--domain", "cli"])).toBe("cli");
  expect(domainOption(["--strict"])).toBeUndefined();
});

test("the option refuses --domain with no name and says what to write", () => {
  expect(() => domainOption(["--domain"])).toThrow(
    "--domain needs a domain name. Write `--domain cli`",
  );
  expect(() => domainOption(["--domain", "--strict"])).toThrow(
    "--domain needs a domain name.",
  );
});
