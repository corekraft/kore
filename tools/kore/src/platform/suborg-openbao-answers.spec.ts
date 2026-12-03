import { describe, expect, it } from "vitest";
import { openbaoAnswer, roleAnswer } from "./suborg-openbao-proof.live.js";

const roleCommand = "bao read -format=json auth/kubernetes/role/kore-suborgs";

const refused = {
  code: 2,
  stdout: "",
  stderr: "Code: 403. Errors:\n\n* permission denied",
};

describe("openbaoAnswer", () => {
  it("returns the stdout of a command that succeeded", () => {
    expect(
      openbaoAnswer(
        { code: 0, stdout: '{"kubernetes/":{}}', stderr: "" },
        "bao auth list -format=json",
      ),
    ).toBe('{"kubernetes/":{}}');
  });

  it("fails with the command, its cause and a remedy when a listing is refused, rather than reading it as absent", () => {
    const failing = () =>
      openbaoAnswer(refused, "bao secrets list -format=json");
    expect(failing).toThrow(/bao secrets list -format=json failed/);
    expect(failing).toThrow(/permission denied/);
    expect(failing).toThrow(/run the proof again/);
  });
});

describe("roleAnswer", () => {
  it("returns the role's answer when the role exists", () => {
    expect(
      roleAnswer({ code: 0, stdout: '{"data":{}}', stderr: "" }, roleCommand),
    ).toBe('{"data":{}}');
  });

  it("reads 'No value found' as the role being absent, not as a failure", () => {
    expect(
      roleAnswer(
        {
          code: 2,
          stdout: "",
          stderr: "No value found at auth/kubernetes/role/kore-suborgs",
        },
        roleCommand,
      ),
    ).toBeUndefined();
  });

  it("fails with the cause and a remedy when the role cannot be read for another reason", () => {
    const failing = () => roleAnswer(refused, roleCommand);
    expect(failing).toThrow(/auth\/kubernetes\/role\/kore-suborgs failed/);
    expect(failing).toThrow(/permission denied/);
    expect(failing).toThrow(/run the proof again/);
  });
});
