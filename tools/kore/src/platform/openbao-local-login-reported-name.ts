import { expectedClusterName } from "./openbao-local-login-names.js";

export type ReportedNameReader = (
  address: string,
  token: string,
) => Promise<string>;

export interface ClusterCheck {
  token: string;
  expectedName?: string;
  print(line: string): void;
  reportedName?: ReportedNameReader;
}

const path = "sys/config/state/sanitized";

export async function readReportedName(
  address: string,
  token: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${address}/v1/${path}`, {
      headers: { "X-Vault-Token": token },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The read of ${path} from vault_address ${address} failed: ${reason}. The run wrote nothing. Check that the port forward to the OpenBao service is open, then run the chain again.`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `The OpenBao at vault_address ${address} answered ${response.status} to the read of ${path}. The run wrote nothing. The login token must be allowed to read ${path}, because the stack reads that path too.`,
    );
  }
  const body = (await response.json()) as {
    data?: { cluster_name?: unknown };
  };
  const name = body.data?.cluster_name;
  return typeof name === "string" ? name : "";
}

export async function refuseOtherCluster(
  check: ClusterCheck,
  address: string,
): Promise<void> {
  const expected = check.expectedName ?? expectedClusterName;
  const reported = await (check.reportedName ?? readReportedName)(
    address,
    check.token,
  );
  check.print(`vault_address=${address} expected_cluster_name=${expected}`);
  check.print(
    `reported_cluster_name=${reported === "" ? "(none)" : reported} from vault_address=${address}`,
  );
  if (reported === expected) {
    return;
  }
  const named =
    reported === "" ? "no cluster name" : `the cluster name "${reported}"`;
  throw new Error(
    `The run wrote nothing. The OpenBao at vault_address ${address} reports ${named}, and expected_cluster_name is "${expected}". Set vault_address to the OpenBao of the cluster "${expected}", clear the VAULT_ connection variables, then run the chain again.`,
  );
}
