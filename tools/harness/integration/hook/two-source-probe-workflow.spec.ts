import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { jobIds, jobText } from "./app-images-workflow-support.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = "tools/kore/scripts/two-source-probe.sh";

const workflow = (): string =>
  readFileSync(join(repo, ".github/workflows/two-source-probe.yml"), "utf8");

describe("the two-source probe is a dispatched workflow with a send job and a record job", () => {
  it("runs on workflow_dispatch only, with the start time, the send run id and the runner lines as inputs", () => {
    const body = workflow();
    expect(body).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(body).not.toMatch(/pull_request|push:|schedule:|workflow_call/);
    for (const input of ["start_at", "send_run_id", "runner_lines"]) {
      expect(body).toMatch(new RegExp(`^ {6}${input}:$`, "m"));
    }
    expect(jobIds(body)).toEqual(["send", "record"]);
  });

  it("runs each job only in its own mode, and sends from one hosted runner type", () => {
    const body = workflow();
    expect(jobText(body, "send")).toMatch(/^ {4}if: inputs\.mode == 'send'$/m);
    expect(jobText(body, "record")).toMatch(
      /^ {4}if: inputs\.mode == 'record'$/m,
    );
    expect(jobText(body, "send")).toMatch(/^ {4}runs-on: ubuntu-latest$/m);
    expect(body).not.toMatch(/ubuntu-26\.04/);
  });

  it("runs the same script in both jobs, in the send and record modes", () => {
    const body = workflow();
    expect(jobText(body, "send")).toContain(`${SCRIPT} send "$START_AT" flood`);
    expect(jobText(body, "record")).toContain(`${SCRIPT} record`);
  });

  it("gives each job only the token permissions it needs", () => {
    const body = workflow();
    expect(body).toMatch(/^permissions: \{\}$/m);
    expect(jobText(body, "send")).toMatch(
      /^ {4}permissions:\n {6}contents: read$/m,
    );
    expect(jobText(body, "record")).toMatch(
      /^ {4}permissions:\n {6}actions: read\n {6}contents: read$/m,
    );
  });

  it("reads no secret, uses no resolve option and reads nothing in the cluster, and names no address", () => {
    const body = workflow();
    expect(body).not.toMatch(/secrets\.|KORE_NONPROD|--resolve|kubectl|helm/);
    expect(body).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });
});
