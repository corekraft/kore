import { describe, expect, it, vi } from "vitest";
import * as error from "./error.js";
import * as flag from "./flag.js";
import * as github from "./github.js";
import * as run from "./run.js";
import * as session from "./session.js";
import * as triage from "./index.js";

vi.mock("./error.js");
vi.mock("./flag.js");
vi.mock("./github.js");
vi.mock("./run.js");
vi.mock("./session.js");

describe("the triage domain's public surface", () => {
  it("re-exports what the command needs and nothing else", () => {
    expect(Object.keys(triage).sort()).toEqual([
      "TRIAGE_FLAG",
      "TriageError",
      "githubTriagePorts",
      "loopTriageOn",
      "repositoryOf",
      "runTriage",
      "sessionPorts",
    ]);
    expect(triage.TriageError).toBe(error.TriageError);
    expect(triage.loopTriageOn).toBe(flag.loopTriageOn);
    expect(triage.githubTriagePorts).toBe(github.githubTriagePorts);
    expect(triage.runTriage).toBe(run.runTriage);
    expect(triage.sessionPorts).toBe(session.sessionPorts);
    expect(triage.repositoryOf).toBe(github.repositoryOf);
  });
});
