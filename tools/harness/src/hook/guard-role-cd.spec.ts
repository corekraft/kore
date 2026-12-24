import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDelivery } from "./guard-role-delivery.js";
import { checkProtected } from "./guard-role-protected.js";
import { checkRole } from "./guard-role.js";

vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  checkDelivery: vi.fn(),
}));
vi.mock("./guard-role-protected.js");

const ROOT = "/repo";

const ALLOWED: string[] = [
  "harness harness heavy-run -- ls",
  "cd tools/harness && harness harness heavy-run -- rm -f ../x",
  "cd tools/harness && harness harness heavy-run -- cp ../x.txt y.txt",
  "cd tools/harness && harness harness heavy-run -- ls ; harness harness heavy-run -- ls",
  "git add . && harness harness heavy-run -- ls",
  "harness harness heavy-run -- ls ; grep -r x .",
];

const REFUSED: string[] = [
  "cd tools/harness; harness harness heavy-run -- ls",
  "harness harness heavy-run -- ls && cd tools/harness",
  "cd tools/harness && cd . && harness harness heavy-run -- ls",
  "cd - && harness harness heavy-run -- ls",
  "cd $HOME && harness harness heavy-run -- ls",
  "cd -P tools && harness harness heavy-run -- ls",
  "pushd tools && harness harness heavy-run -- ls",
  "bash -c 'cd tools'; harness harness heavy-run -- ls",
  "eval 'cd tools' && harness harness heavy-run -- ls",
  "echo $(cd tools); harness harness heavy-run -- ls",
  "(cd tools) && harness harness heavy-run -- ls",
  'echo "a)" && (cd tools); harness harness heavy-run -- ls',
  "echo $(true)(cd tools); harness harness heavy-run -- ls",
  "{ cd tools; } && harness harness heavy-run -- ls",
  "if cd tools; then harness harness heavy-run -- ls; fi",
  "while cd tools; do harness harness heavy-run -- ls; done",
  "! cd tools && harness harness heavy-run -- ls",
  "builtin cd tools && harness harness heavy-run -- ls",
  ">/dev/null cd tools && harness harness heavy-run -- ls",
  "env -C tools harness harness heavy-run -- ls",
  "source ./x.sh && harness harness heavy-run -- ls",
  "X=1 . tools && harness harness heavy-run -- ls",
  "if . tools; then harness harness heavy-run -- ls; fi",
  "while . tools; do harness harness heavy-run -- ls; done",
  "{ . tools; } && harness harness heavy-run -- ls",
  "! . tools && harness harness heavy-run -- ls",
  "builtin . tools && harness harness heavy-run -- ls",
  "command . tools && harness harness heavy-run -- ls",
  ">/dev/null . tools && harness harness heavy-run -- ls",
  "> /dev/null . tools && harness harness heavy-run -- ls",
  "bash -c '. tools' && harness harness heavy-run -- ls",
  "eval '. tools' && harness harness heavy-run -- ls",
];

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
});

const verdictOf = (command: string) =>
  checkRole("writer", "Bash", { command }, ROOT, { cwd: ROOT });

describe("a heavy run takes one form of cd", () => {
  it.each(ALLOWED)("allows %s, a cd form the guard reads", (command) => {
    expect(verdictOf(command)).toBeNull();
  });

  it.each(REFUSED)("refuses %s with heavy-run-form", (command) => {
    expect(verdictOf(command)).toEqual(
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    );
  });
});
