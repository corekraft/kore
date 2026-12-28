import assert from "node:assert/strict";
import { test } from "vitest";
import { auditLines, type Exec } from "./openbao-audit-lines-support.js";

const auditPath = "/openbao/audit/audit.log";

function execFailingWith(stderr: string): {
  exec: Exec;
  calls: { file: string; args: readonly string[] }[];
} {
  const calls: { file: string; args: readonly string[] }[] = [];
  const exec: Exec = async (file, args) => {
    calls.push({ file, args });
    throw Object.assign(
      new Error(`Command failed: docker exec kore-openbao cat ${auditPath}\n${stderr}`),
      { stderr },
    );
  };
  return { exec, calls };
}

test("reads the audit lines of the container's audit file, one per non-empty line", async () => {
  const calls: { file: string; args: readonly string[] }[] = [];
  const exec: Exec = async (file, args) => {
    calls.push({ file, args });
    return { stdout: '{"type":"request"}\n\n{"type":"response"}\n' };
  };
  assert.deepEqual(await auditLines(exec, "kore-openbao", auditPath), [
    '{"type":"request"}',
    '{"type":"response"}',
  ]);
  assert.deepEqual(calls, [
    { file: "docker", args: ["exec", "kore-openbao", "cat", auditPath] },
  ]);
});

test("gives an empty list when the container has no audit file yet", async () => {
  const { exec } = execFailingWith(
    `cat: ${auditPath}: No such file or directory`,
  );
  assert.deepEqual(await auditLines(exec, "kore-openbao", auditPath), []);
});

test("passes on a missing container instead of giving an empty list", async () => {
  const { exec } = execFailingWith(
    "Error response from daemon: No such container: kore-openbao",
  );
  await assert.rejects(
    auditLines(exec, "kore-openbao", auditPath),
    /No such container: kore-openbao/,
  );
});

test("passes on a permission error from the container instead of giving an empty list", async () => {
  const { exec } = execFailingWith(
    `cat: ${auditPath}: Permission denied`,
  );
  await assert.rejects(
    auditLines(exec, "kore-openbao", auditPath),
    /Permission denied/,
  );
});

test("passes on a missing file that is another path, not the audit file", async () => {
  const { exec } = execFailingWith(
    "cat: /openbao/other.log: No such file or directory",
  );
  await assert.rejects(
    auditLines(exec, "kore-openbao", auditPath),
    /other\.log/,
  );
});
