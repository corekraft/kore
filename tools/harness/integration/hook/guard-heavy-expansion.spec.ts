import { describe, expect, it } from "vitest";
import { openExpansionRefusal } from "../../src/heavy/index.js";
import { splitOpenSegments } from "../../src/hook/index.js";

function refusalOf(command: string): string | undefined {
  const [segment] = splitOpenSegments(command);
  return openExpansionRefusal(segment?.words ?? [], segment?.open ?? []);
}

describe("the expansion check reads the words the splitter opens", () => {
  it.each([
    ["a tilde that starts a word", "rm ~/x", "~/x"],
    ["a tilde after an assignment", "cp x of=~/out", "of=~/out"],
    [
      "a tilde after the colon of an assignment",
      "run PATH=a:~/bin",
      "PATH=a:~/bin",
    ],
    ["an unquoted glob", "rm *.ts", "*.ts"],
    ["an unquoted dollar", "rm $TARGET", "$TARGET"],
    ["a double-quoted dollar", 'rm "$TARGET"', "$TARGET"],
  ])("refuses %s", (_, command, word) => {
    expect(refusalOf(command)).toContain(`\`${word}\` has a shell expansion`);
  });

  it.each([
    ["a single-quoted glob", "grep '*.ts' f"],
    ["a single-quoted tilde", "echo '~/x'"],
    ["a plain word", "rm -f x"],
    ["a word with a tilde after a word that is not an assignment", "echo x:~"],
  ])("allows %s, which the shell does not expand", (_, command) => {
    expect(refusalOf(command)).toBeUndefined();
  });
});
