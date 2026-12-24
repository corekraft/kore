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

const FORMS: { command: string; allowed: boolean }[] = [
  { command: "harness harness heavy-run -- ls", allowed: true },
  {
    command: "cd tools/harness && harness harness heavy-run -- rm -f ../x",
    allowed: true,
  },
  {
    command:
      "cd tools/harness && harness harness heavy-run -- cp ../x.txt y.txt",
    allowed: true,
  },
  {
    command:
      "cd tools/harness && harness harness heavy-run -- ls ; harness harness heavy-run -- ls",
    allowed: true,
  },
  {
    command: "cd tools/harness; harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "harness harness heavy-run -- ls && cd tools/harness",
    allowed: false,
  },
  {
    command: "cd tools/harness && cd . && harness harness heavy-run -- ls",
    allowed: false,
  },
  { command: "cd - && harness harness heavy-run -- ls", allowed: false },
  { command: "cd $HOME && harness harness heavy-run -- ls", allowed: false },
  { command: "cd -P tools && harness harness heavy-run -- ls", allowed: false },
  { command: "pushd tools && harness harness heavy-run -- ls", allowed: false },
  {
    command: "bash -c 'cd tools'; harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "eval 'cd tools' && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "echo $(cd tools); harness harness heavy-run -- ls",
    allowed: false,
  },
  { command: "(cd tools) && harness harness heavy-run -- ls", allowed: false },
  {
    command: 'echo "a)" && (cd tools); harness harness heavy-run -- ls',
    allowed: false,
  },
  {
    command: "echo $(true)(cd tools); harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "{ cd tools; } && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "if cd tools; then harness harness heavy-run -- ls; fi",
    allowed: false,
  },
  {
    command: "while cd tools; do harness harness heavy-run -- ls; done",
    allowed: false,
  },
  { command: "! cd tools && harness harness heavy-run -- ls", allowed: false },
  {
    command: "builtin cd tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: ">/dev/null cd tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "env -C tools harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "source ./x.sh && harness harness heavy-run -- ls",
    allowed: false,
  },
  { command: "git add . && harness harness heavy-run -- ls", allowed: true },
  { command: "harness harness heavy-run -- ls ; grep -r x .", allowed: true },
  { command: "X=1 . tools && harness harness heavy-run -- ls", allowed: false },
  {
    command: "if . tools; then harness harness heavy-run -- ls; fi",
    allowed: false,
  },
  {
    command: "while . tools; do harness harness heavy-run -- ls; done",
    allowed: false,
  },
  {
    command: "{ . tools; } && harness harness heavy-run -- ls",
    allowed: false,
  },
  { command: "! . tools && harness harness heavy-run -- ls", allowed: false },
  {
    command: "builtin . tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "command . tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: ">/dev/null . tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "> /dev/null . tools && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "bash -c '. tools' && harness harness heavy-run -- ls",
    allowed: false,
  },
  {
    command: "eval '. tools' && harness harness heavy-run -- ls",
    allowed: false,
  },
];

beforeEach(() => {
  vi.mocked(checkProtected).mockReturnValue(null);
  vi.mocked(checkDelivery).mockReturnValue(null);
});

describe("a heavy run takes one form of cd", () => {
  it.each(FORMS)("$command", ({ command, allowed }) => {
    const verdict = checkRole("writer", "Bash", { command }, ROOT, {
      cwd: ROOT,
    });

    if (allowed) {
      expect(verdict).toBeNull();
    } else {
      expect(verdict).toEqual(
        expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
      );
    }
  });
});
