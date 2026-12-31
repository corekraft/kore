const context = "--context k3d-kore-local";
const bootstrapAccount = "openbao/openbao-bootstrap";
const credentialAccount = "kore-credential-provider/credential-provider";
const madeUpAccount = "kore-made-up/made-up-payments";

const getAccount = `${context} --namespace openbao get serviceaccount openbao-bootstrap --ignore-not-found --output name`;
const createAccount = `${context} --namespace openbao create serviceaccount openbao-bootstrap`;
const deleteAccount = `${context} --namespace openbao delete serviceaccount openbao-bootstrap --ignore-not-found`;
const loginToken = `${context} create token openbao-bootstrap --namespace openbao --audience openbao-bootstrap --duration 900s`;
const removalToken = `${context} --namespace openbao create token openbao-bootstrap --audience openbao-bootstrap --duration 900s`;
const ordinaryToken = `${context} --namespace kore-credential-provider create token credential-provider --audience openbao --duration 600s`;
const madeUpToken = `${context} create token made-up-payments --namespace kore-made-up --audience openbao`;
const wrongAccountToken = `${context} create token made-up-payments --namespace kore-made-up --audience openbao-bootstrap`;
const configMap = String.raw`${context} get configmap kube-root-ca.crt --namespace default --output jsonpath={.data.ca\.crt}`;
const portForward = `${context} port-forward --namespace openbao service/openbao 18200:8200`;
const makeNamespace = `${context} create namespace kore-made-up`;
const makeAccount = `${context} create serviceaccount made-up-payments --namespace kore-made-up`;
const credentialNamespace = `${context} create namespace kore-credential-provider`;
const credentialAccountCreate = `${context} create serviceaccount credential-provider --namespace kore-credential-provider`;

const execLogin = `${context} exec --stdin --namespace openbao openbao-0 -- sh -c <login>`;
const execPolicyBootstrap = `${context} exec --stdin --namespace openbao openbao-0 -- sh -c <bao policy read bootstrap>`;
const execPolicyCredential = `${context} exec --stdin --namespace openbao openbao-0 -- sh -c <bao policy read kore-credential-provider>`;
const execRevoke = `${context} exec --stdin --namespace openbao openbao-0 -- sh -c <bao token revoke -self>`;
const execRemoval = `${context} --namespace openbao exec -i openbao-0 -- sh -c <removal>`;
const execOrdinary = `${context} --namespace openbao exec -i openbao-0 -- sh -c <ordinary>`;

const applyStackCalls = [loginToken, execLogin, configMap, portForward];

const stepLists: Record<string, string[]> = {
  "install-and-login-then-open": [getAccount, createAccount],
  "apply-with-wrong-cluster-name": [
    loginToken,
    execLogin,
    configMap,
    portForward,
  ],
  "pause-then-open": [deleteAccount, getAccount, getAccount, createAccount],
  "prepare-then-close": [
    getAccount,
    createAccount,
    ...applyStackCalls,
    credentialNamespace,
    credentialAccountCreate,
    ...applyStackCalls,
    loginToken,
    execLogin,
    execPolicyCredential,
    ordinaryToken,
    execOrdinary,
    getAccount,
    removalToken,
    execRemoval,
    deleteAccount,
    getAccount,
    deleteAccount,
    getAccount,
  ],
  "open-then-apply": [
    getAccount,
    createAccount,
    ...applyStackCalls,
    ...applyStackCalls,
    ...applyStackCalls,
  ],
  "read-back-first-start": [
    loginToken,
    execLogin,
    execPolicyBootstrap,
    wrongAccountToken,
    execLogin,
    execRevoke,
  ],
  "write-made-up-values": [makeNamespace, makeAccount, madeUpToken],
  "restart-openbao": [],
  "close-with-names-made": [
    ordinaryToken,
    execOrdinary,
    getAccount,
    removalToken,
    execRemoval,
    deleteAccount,
    getAccount,
    deleteAccount,
    getAccount,
  ],
  "close-again": [ordinaryToken, deleteAccount, getAccount],
};

const stepSeeds: Record<string, string[]> = {
  "install-and-login-then-open": [],
  "apply-with-wrong-cluster-name": [bootstrapAccount],
  "pause-then-open": [],
  "prepare-then-close": [],
  "open-then-apply": [],
  "read-back-first-start": [bootstrapAccount, madeUpAccount],
  "write-made-up-values": [],
  "restart-openbao": [],
  "close-with-names-made": [bootstrapAccount, credentialAccount],
  "close-again": [],
};

export const noCalls: string[] = [];
export const madeUpWriteCalls = stepCalls("write-made-up-values");

export function stepCalls(stepName: string): string[] {
  const calls = stepLists[stepName];
  if (calls === undefined) {
    throw new Error(
      `No expected kubectl list is written for the step ${stepName}. Add its list to openbao-chain-store-calls-calls.ts, with its seed, before the test runs.`,
    );
  }
  return calls;
}

export function stepSeed(stepName: string): string[] {
  const seed = stepSeeds[stepName];
  if (seed === undefined) {
    throw new Error(
      `No seed is written for the step ${stepName}. Add its seed to openbao-chain-store-calls-calls.ts, with its list, before the test runs.`,
    );
  }
  return seed;
}
