export const proofContext = "k3d-kore-local";
export const proofNamespace = "openbao";
export const proofService = "openbao";
export const proofPod = "openbao-0";
export const proofRelease = "openbao";
export const sealNode = "k3d-kore-local-server-0";
export const sealDirectory = "/run/kore/openbao";
export const sealFile = "static-seal.key";
export const sealPath = `${sealDirectory}/${sealFile}`;
export const sealOwner = "100:1000";
export const auditDevice = "file";
export const auditLog = "/openbao/audit/audit.log";
export const loginMount = "bootstrap";
export const loginRole = "bootstrap";
export const loginAccount = "openbao-bootstrap";
export const loginAudience = "openbao-bootstrap";
export const loginSeconds = 900;
export const recoveryShares = 5;
export const recoveryThreshold = 3;
export const vaultPort = 18200;
export const stackDirectory = "infra/tofu/stacks/openbao-vault";
export const chart = {
  repository: "https://openbao.github.io/openbao-helm",
  name: "openbao",
  version: "0.30.8",
};
export const expectedClusterName = "kore-local";
export const installValues = [
  "infra/environments/common/values/openbao.yaml",
  "infra/environments/common/values/openbao-auth-delegator.yaml",
  "infra/environments/common/values/openbao-memory-seal.yaml",
  "infra/environments/local/values/openbao-server-config.yaml",
  "infra/environments/local/values/openbao-operator-login.yaml",
];
export const serverAddress = "http://127.0.0.1:8200";
export const restartChecks = 30;
export const restartGapMs = 10_000;
export const stateDirectoryName = ".kore/openbao-local-login";
export const chainStateDirectoryName = ".kore/openbao-local-chain";
export const recordName = "record.json";
export const planName = "plan.tfplan";
export const stateName = "terraform.tfstate";

export function serverEnv(): string {
  return `BAO_ADDR=${serverAddress}`;
}
