import type { Runner } from "../runtime/index.js";
import { pollUntil } from "./readiness-poll.js";

const RESOURCE = "statefulset/openbao";
const POD = "openbao-0";
const CONTAINER = "openbao";
const AUDIT_FILE = "/openbao/audit/audit.log";
const NOT_RUNNING =
  /not found|container not found|is not running|ContainerCreating|PodInitializing|cannot exec in a stopped container|unable to upgrade connection/i;

export interface OpenbaoContext {
  runner: Runner;
  base: string[];
}

export interface OpenbaoCheck {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

export function openbaoCheck(
  context: OpenbaoContext,
  resource: string,
): OpenbaoCheck | undefined {
  if (resource !== RESOURCE) {
    return undefined;
  }
  return {
    condition: "initialised, unsealed and writing its audit log",
    run: (timeout) => pollUntil(timeout, () => notReadyReason(context)),
  };
}

async function inPod(
  { runner, base }: OpenbaoContext,
  command: string,
): Promise<string> {
  const result = await runner.run(
    "kubectl",
    [
      ...base,
      "exec",
      POD,
      "--container",
      CONTAINER,
      "--",
      "/bin/sh",
      "-c",
      command,
    ],
    { capture: true },
  );
  return result.stdout.trim();
}

function parseStatus(
  output: string,
): { initialized: boolean; sealed: boolean } | undefined {
  try {
    const parsed: unknown = JSON.parse(output);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("initialized" in parsed) ||
      !("sealed" in parsed)
    ) {
      return undefined;
    }
    const { initialized, sealed } = parsed;
    return typeof initialized === "boolean" && typeof sealed === "boolean"
      ? { initialized, sealed }
      : undefined;
  } catch {
    return undefined;
  }
}

async function notReadyReason(
  context: OpenbaoContext,
): Promise<string | undefined> {
  let output: string;
  try {
    output = await inPod(context, "bao status -format=json || true");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (NOT_RUNNING.test(message)) {
      return `${POD} is not running yet: ${message}`;
    }
    throw error;
  }
  const status = parseStatus(output);
  if (status === undefined) {
    return `OpenBao did not answer with its status (bao status printed ${output === "" ? "nothing" : "something that is not its JSON status"}); the server is not listening yet, or its configuration did not load: read \`kubectl logs ${POD}\``;
  }
  if (!status.initialized) {
    return `OpenBao is uninitialised: the server configuration holds no initialize block, so no start step initialises it. The operator runs \`bao operator init\` one time, in their own terminal; its output never goes in git, a log or a message. Read \`kubectl logs ${POD}\` for its error. Nothing here initialises it by hand`;
  }
  if (status.sealed) {
    return `OpenBao is sealed: the static seal did not unseal it. Check that /etc/kore/openbao/static-seal.key is on the node and is the key this storage was sealed with (ADR 0168), and that the place-seal-key init container copied it; read \`kubectl logs ${POD}\``;
  }
  const audit = await inPod(
    context,
    `if [ -s ${AUDIT_FILE} ]; then echo audit; else echo none; fi`,
  );
  if (audit !== "audit") {
    return `OpenBao has no audit device: ${AUDIT_FILE} is missing or empty, so requests are not audited. The file audit device comes from the audit block of the server configuration: check that the rendered configuration holds that block, restart the pod after a change, and read \`kubectl logs ${POD}\`; an OpenBao without it is not to be used`;
  }
  return undefined;
}
