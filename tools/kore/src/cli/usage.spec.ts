import { describe, expect, test, vi } from "vitest";

vi.mock("./commands-infra.js", () => ({
  clusterCommand: vi.fn(),
  platformCommand: vi.fn(),
  appCommand: vi.fn(),
  dataCommand: vi.fn(),
  backupCommand: vi.fn(),
  statusCommand: vi.fn(),
}));
vi.mock("./commands-dns.js", () => ({ dnsCommand: vi.fn() }));
vi.mock("./commands-delivery.js", () => ({
  deliveryPassCommand: vi.fn(),
  evalCommand: vi.fn(),
  appCheckCommand: vi.fn(),
  n1Command: vi.fn(),
  appImagesCommand: vi.fn(),
  imagesCommand: vi.fn(),
  ticketResultCommand: vi.fn(),
}));
vi.mock("./commands-ops.js", () => ({ opsCommand: vi.fn() }));
vi.mock("./commands-policy.js", () => ({ policyCommand: vi.fn() }));
vi.mock("./commands-local.js", () => ({
  localCommand: vi.fn(),
  appSecretCommand: vi.fn(),
  registryCommand: vi.fn(),
  signerCommand: vi.fn(),
  secretsCommand: vi.fn(),
  trustCommand: vi.fn(),
}));
vi.mock("./commands-read.js", () => ({
  doctorCommand: vi.fn(),
  journalCommand: vi.fn(),
  validateCommand: vi.fn(),
}));

import { COMMANDS } from "./commands.js";
import { usage } from "./usage.js";

test("usage opens with the product name and the usage heading", () => {
  expect(usage.split("\n").slice(0, 3)).toEqual([
    "Kore local platform orchestration",
    "",
    "Usage:",
  ]);
});

test("usage lists the stage-ledger copy under backup, with its environment flag", () => {
  expect(usage).toContain("kore backup ledger-copy --environment <name>");
});

test("usage says the stage-ledger copy skips while ledger-offsite-copy is off, not database-backups", () => {
  const line = usage
    .split("\n")
    .find((candidate) =>
      candidate.includes("kore backup ledger-copy --environment"),
    );
  expect(line).toBeDefined();
  expect(line).toContain(
    "while ledger-offsite-copy is off, or while no credential document exists, it prints a skipped result with a message and reads no stdin",
  );
  expect(line).not.toContain("database-backups");
});

test("usage names the example option of lanes-proof up", () => {
  expect(usage).toContain("kore lanes-proof up --example   (up with --example also writes");
});

test("usage says --service narrows only the wait, and the backup job still dumps every database", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore data backup --environment"));
  expect(line).toBeDefined();
  expect(line).toContain(
    "--service narrows only the wait; the job still dumps every database it is handed",
  );
});

test("usage describes the validate warnings and the environment exemptionCheck mode", () => {
  expect(usage).toContain(
    "environment exemptionCheck: audit|enforce, unset reads as audit",
  );
});

test("usage describes images copy-app: its two flags, the copy of the locked images, and that a second run copies nothing", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore images copy-app"));
  expect(line).toBeDefined();
  expect(line).toContain("registry-tailnet-forward");
  expect(line).toContain("app-image-trust");
  expect(line).toContain("copies the locked images");
  expect(line).toContain("a second run copies nothing");
  expect(line).toContain("--json");
});

test("usage shows --frontend as optional on images lock, and says when the Service record requires it or refuses it", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore images lock"));
  expect(line).toBeDefined();
  expect(line).toContain("[--frontend sha256:<hex>]");
  expect(line).not.toContain(" --frontend sha256:<hex> --bff");
  expect(line).toContain("the Service record requires it");
  expect(line).toContain("refuses it");
});

test("usage says images lock reads the app images at the digests given, bff and frontend when given", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore images lock"));
  expect(line).toBeDefined();
  expect(line).toContain(
    "the app images at the digests given (bff, and frontend when given)",
  );
  expect(line).not.toContain("the two app images at those digests");
});

test("usage describes images verify-release: the file, the trust subjects, the three causes, the exit status and --json", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore images verify-release"));
  expect(line).toBeDefined();
  expect(line).toContain("<file>");
  expect(line).toContain("trust.subjects");
  expect(line).toContain("bad signature");
  expect(line).toContain("rejected digest");
  expect(line).toContain("missing attestation");
  expect(line).toContain("exits 1");
  expect(line).toContain("--json");
});

test("usage says --on-host checks the cluster context, not an applied commit of the host layer", () => {
  expect(usage).toContain("which checks the cluster context on 127.0.0.1;");
  expect(usage).not.toContain("SSH host check");
  expect(usage).not.toContain("the applied commit of the host layer");
});

test("usage says a vps run without --on-host is refused with no network check, and names no vps-check diff", () => {
  expect(usage).toContain(
    "without --on-host, the preflight refuses every vps run with no network check",
  );
  expect(usage).not.toContain("vps-check diff");
});

test("usage says a constraint change reaches the cluster with the released chart lock where Argo CD owns it, and names the policy-changes section", () => {
  const paragraph = usage
    .split("\n\n")
    .find((part) => part.startsWith('"policy"'));
  expect(paragraph).toBe(
    `"policy" edits Gatekeeper constraints in the repository and never touches a
cluster. Where Argo CD owns the constraint, the change reaches the cluster with
the platform chart lock of that environment; see "Where Argo CD owns the
constraint" in Policy Change Review, Promotion, Rollback, and Exemptions
(docs/operations/policy-changes.md). "record" stores the timestamp and
violation count from "kubectl get <kind>.constraints.gatekeeper.sh <name>
--output json" (a file, or - for stdin) as the environment's promotion evidence
in infra/policies/gatekeeper/promotions/<constraint>.json. "promote" moves one
dryrun constraint to deny only when that evidence shows zero violations and is
under 14 days old. "rollback" sets one constraint back to dryrun and keeps its
evidence. Review the resulting diff in a pull request.`,
  );
});

test("usage shows both app-images entry forms: a Dockerfile image and a Jib image", () => {
  expect(usage).toContain("{name, context, dockerfile, carriesPlan}");
  expect(usage).toContain('{name, context, builder: "jib", carriesPlan}');
});

test('usage names the optional visibility "public" on an app-images entry, and that any other value is refused', () => {
  expect(usage).toContain('an entry may declare visibility "public"');
});

test("usage does not mention the removed tunnel command", () => {
  expect(usage).not.toMatch(/tunnel/i);
});

test('usage says that "up" in kore-local with the three start flags on fetches both locks itself, and that a flag the caller gives wins', () => {
  expect(usage).toContain(
    'in kore-local with agent-substrate, agent-runtime-service and local-substrate-opening on, "up" fetches both locks itself into .kore/start-locks, and a flag that the caller gives wins',
  );
});

test("usage lists a mutating command with the --environment it requires", () => {
  expect(usage).toContain(
    "  kore local up|down --environment local [--prune [--purge-data]] [--force]",
  );
  expect(usage).toContain(
    "  kore cluster up|stop|destroy --environment <name> [--yes] [--purge-data]",
  );
});

test("usage says what platform destroy does with database-backups on, and that it refuses while the cluster exists", () => {
  expect(usage).toContain('"destroy" requires --yes first');
  expect(usage).toContain(
    "skips the backup guard only when the k3d cluster is proven absent",
  );
  expect(usage).toContain("refuses whenever the cluster exists");
});

test("usage states that every mutation requires --environment and that reads default to local", () => {
  expect(usage).toContain("Every mutation requires --environment");
  expect(usage).toContain("are read-only and default to local.");
});

const documented = new Set(
  usage
    .split("\n")
    .filter((line) => line.startsWith("  kore "))
    .map((line) => line.trim().split(/\s+/)[1]),
);

describe("kore usage text names every command in the command table", () => {
  test.each([...COMMANDS.keys()])(
    "the usage text names the kore %s command",
    (name) => {
      expect(
        [...documented],
        `kore ${name} is missing from the usage text`,
      ).toContain(name);
    },
  );
});

test("usage lists kore status read-only, and the validate --platform-claims check with its flag gate", () => {
  expect(usage).toContain("kore status [--environment local] [--json]");
  expect(usage).toContain("exits 1 while one is not ready");
  expect(usage).toContain("[--platform-claims <file>]");
  expect(usage).toContain(
    "skipped with a warning while the platform-organization-service-apis flag is off",
  );
});

test("usage describes platform digest-pr as read-only and shadow: it prints the body, opens no pull request, and needs its flag on", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.includes("kore platform digest-pr"));
  expect(line).toContain("--tag <vX.Y.Z>");
  expect(line).toContain("opens no pull request");
  expect(line).toContain("golden-path-digest-pr");
});

test("usage names platform render's --offline mode and says it contacts no cluster", () => {
  expect(usage).toContain(
    "kore platform status|render [--environment <name>] [--output <directory>] [--json] [--offline]",
  );
  expect(usage).toContain(
    "--offline renders without a cluster: no kubectl call, and manifest components are skipped",
  );
});

test("usage names the locks platform render may be given, and says that neither keeps the render unchanged", () => {
  expect(usage).toContain(
    "kore platform render --offline [--platform-chart-lock <platform-charts.lock.json>] [--platform-template-lock <template-images.lock.json>]",
  );
  expect(usage).toContain(
    "with neither lock the render is unchanged; a given lock is composed the way platform up composes it",
  );
});

test("usage names platform render's throwaway admin password flag, which reads stdin and needs --offline", () => {
  expect(usage).toContain(
    "kore platform render --offline [--platform-chart-lock <platform-charts.lock.json>] [--platform-template-lock <template-images.lock.json>] [--throwaway-admin-password-stdin]",
  );
  expect(usage).toContain(
    "--throwaway-admin-password-stdin reads a throwaway Grafana admin password from stdin, drops one trailing newline and needs --offline; the password is never written to argv, disk or the output, and with none the render is unchanged",
  );
});

test("usage names the read-only fetch-lock action with its output and commit flags", () => {
  expect(usage).toContain(
    "kore local fetch-lock --output <platform-charts.lock.json> [--commit <sha> | --newest-on-main] [--json]",
  );
});

test("usage names app-secret and says it refuses to write, because application secrets never enter git", () => {
  expect(usage).toContain(
    "kore app-secret --environment <name> --service <name> --entry <org>/<service>/<key> --name <file name>",
  );
  expect(usage).toContain("refuses to write");
  expect(usage).toContain("application secrets never enter git");
  expect(usage).not.toContain("encrypts the value that stdin carries");
});

test("usage names the OpenBao restore read with its identity and json flags, and says what it refuses after", () => {
  const line = usage
    .split("\n")
    .find((candidate) => candidate.startsWith("  kore data openbao-restore "));
  expect(line).toBe(
    "  kore data openbao-restore --environment <name> [--identity <age-key-file>] [--json]   (with openbao-restore-login off it refuses and names openbao-snapshots; with it on it reads the backup target, the newest OpenBao snapshot and the drill record, takes --identity as the age key file, prints those facts with --json, then refuses because decryption and restore are not built)",
  );
});

test("usage lists kore platform compose-config-delivery with its environment, commit and output", () => {
  const line = usage
    .split("\n")
    .find((candidate) =>
      candidate.includes("kore platform compose-config-delivery"),
    );
  expect(line).toBeDefined();
  expect(line).toContain(
    "kore platform compose-config-delivery --environment <name> --commit <sha> --output <directory>",
  );
  expect(line).toContain("config-delivery-composer");
});
