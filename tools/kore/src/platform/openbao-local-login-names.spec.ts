import { describe, expect, test } from "vitest";
import {
  auditDevice,
  auditLog,
  sealDirectory,
  sealFile,
  sealNode,
  sealOwner,
  sealPath,
  serverEnv,
} from "./openbao-local-login-names.js";

describe("the names of the local proof", () => {
  test("keeps the seal key file in the seal directory of the node", () => {
    expect(sealPath).toBe(`${sealDirectory}/${sealFile}`);
    expect(sealPath).toBe("/run/kore/openbao/static-seal.key");
  });

  test("names the node that holds the seal key and the owner the pod reads it as", () => {
    expect(sealNode).toBe("k3d-kore-local-server-0");
    expect(sealOwner).toBe("100:1000");
  });

  test("names the audit device file and its log in the pod", () => {
    expect(auditDevice).toBe("file");
    expect(auditLog).toBe("/openbao/audit/audit.log");
  });

  test("points the server commands at the local address of OpenBao", () => {
    expect(serverEnv()).toBe("BAO_ADDR=http://127.0.0.1:8200");
  });
});
