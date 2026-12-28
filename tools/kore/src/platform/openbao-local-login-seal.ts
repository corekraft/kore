import { failure, type ProofCalls } from "./openbao-local-login-calls.js";
import {
  sealDirectory,
  sealNode,
  sealOwner,
  sealPath,
} from "./openbao-local-login-names.js";

const existsExit = 3;

export class SealKey {
  private made = false;

  constructor(private readonly calls: ProofCalls) {}

  get owned(): boolean {
    return this.made;
  }

  async make(): Promise<void> {
    const result = await this.calls.raw("docker", [
      "exec",
      sealNode,
      "sh",
      "-c",
      makeScript(),
    ]);
    if (result.code === existsExit) {
      throw new Error(
        `The seal key file ${sealPath} already exists on ${sealNode}, so this run would replace the key that a running OpenBao unseals with. Remove the file with docker exec ${sealNode} rm -f ${sealPath} only after you check that no OpenBao uses it, then run the proof again.`,
      );
    }
    this.made = true;
    if (result.code !== 0) {
      throw new Error(
        `the seal key could not be made on ${sealNode}: ${failure("docker exec", result).message}. Check that the node runs with docker ps, then run the proof again.`,
      );
    }
  }

  async remove(): Promise<void> {
    if (!this.made) {
      return;
    }
    const result = await this.calls.raw("docker", [
      "exec",
      sealNode,
      "sh",
      "-c",
      `rm -f ${sealPath}`,
    ]);
    if (result.code !== 0) {
      throw new Error(
        `the seal key could not be removed from ${sealNode}: ${failure("docker exec", result).message}. Remove the file by hand with docker exec ${sealNode} rm -f ${sealPath}.`,
      );
    }
    this.made = false;
  }
}

function makeScript(): string {
  return [
    "set -eu",
    `if [ -e ${sealPath} ]; then exit ${existsExit}; fi`,
    `mkdir -p ${sealDirectory}`,
    `chmod 0755 ${sealDirectory}`,
    `(umask 077; head -c 32 /dev/urandom | base64 | tr -d '\\n' > ${sealPath})`,
    `chown ${sealOwner} ${sealPath}`,
    `chmod 0400 ${sealPath}`,
  ].join("; ");
}
