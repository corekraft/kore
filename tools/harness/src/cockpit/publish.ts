import type { FileSystem } from "../runtime/index.js";
import {
  PlanBlockError,
  ticketFactsOf,
  type PlanBlockInput,
} from "./plan-block.js";
import type { UptimeCheck } from "./uptime-tiles.js";
import { readPlanCatalog, serviceNamesOf } from "./plan-catalog.js";
import {
  ingestUrlOf,
  postSnapshotOf,
  requestOidcTokenOf,
  type Fetch,
} from "./ingest.js";
import { sizeLinesOf } from "./post-size.js";
import {
  commitLineOf,
  platformServicesOf,
  type PlatformSource,
} from "./platform-services.js";
import {
  brokenRuleLinesOf,
  buildSnapshot,
  SnapshotRefusal,
  type CockpitSnapshot,
  type SnapshotInput,
} from "./snapshot-builder.js";

export type PlanInput = PlanBlockInput;

export type Outcome =
  | { ok: true; stdout: string; stderr?: string[] }
  | { ok: false; stderr: string[]; maybeDispatched?: true };

const PRINTED_NOTICE =
  "No snapshot is printed; reword that text in the plan, then run the command again.";
const POSTED_NOTICE =
  "Nothing is posted; reword that text in the plan, then run the command again.";

type SnapshotRead =
  | {
      ok: true;
      snapshot: CockpitSnapshot;
      leftOut: string[];
      serviceCount: number;
    }
  | { ok: false; stderr: string[] };

type PlanRead =
  { ok: true; plans: PlanInput[] } | { ok: false; stderr: string[] };

async function readPlans(fs: FileSystem, root: string): Promise<PlanRead> {
  const services = await serviceNamesOf(fs, root);
  const catalog = await readPlanCatalog(fs, root);
  const plans: PlanInput[] = [];
  for (const service of services) {
    const planFile = catalog.get(service);
    if (planFile === undefined) {
      continue;
    }
    try {
      plans.push({
        service,
        planFile,
        text: await fs.readFile(`${root}/infra/plans/${planFile}`),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return {
          ok: false,
          stderr: [
            `infra/plans/${planFile} is named for the service ${service} in tools/kore/src/config/service-plans.txt, but no such file exists. Add the plan file, or remove its line from the catalog.\n`,
          ],
        };
      }
      throw error;
    }
  }
  return { ok: true, plans };
}

interface PlanTicketRead {
  facts: NonNullable<SnapshotInput["tickets"]>;
  notices: string[];
}

interface SnapshotOptions {
  fs: FileSystem;
  root: string;
  observedAt: string;
  notice: string;
  uptime: UptimeCheck | undefined;
  mandates: SnapshotInput["mandates"];
  platform: PlatformSource | undefined;
  planTickets?: ((plans: PlanInput[]) => Promise<PlanTicketRead>) | undefined;
}

async function snapshotOf(options: SnapshotOptions): Promise<SnapshotRead> {
  const { fs, root, observedAt, notice, uptime, mandates, platform } = options;
  const read = await readPlans(fs, root);
  if (!read.ok) {
    return read;
  }
  const leftOut: string[] = [];
  const planTickets =
    options.planTickets === undefined
      ? undefined
      : await options.planTickets(read.plans);
  if (planTickets !== undefined) {
    leftOut.push(...planTickets.notices);
  }
  const platformRead = await platformServicesOf(platform, root);
  if (!platformRead.ok && platformRead.notice !== undefined) {
    leftOut.push(`${platformRead.notice}\n`);
  }
  try {
    const platformLine = platformRead.ok
      ? commitLineOf(platformRead.commit, observedAt)
      : undefined;
    const snapshot = buildSnapshot({
      observedAt,
      plans: read.plans,
      ...(planTickets === undefined ? {} : { tickets: planTickets.facts }),
      uptime:
        uptime === undefined
          ? undefined
          : { environment: uptime.environment, field: uptime.field },
      mandates,
      platformServices: platformRead.ok ? platformRead.services : undefined,
      platformLine,
      onLeftOut: (line) => leftOut.push(line),
    });
    const commitLineCount = platformLine === undefined ? 0 : 1;
    return {
      ok: true,
      leftOut,
      snapshot,
      serviceCount: snapshot.services.length - commitLineCount,
    };
  } catch (error) {
    if (error instanceof PlanBlockError) {
      return { ok: false, stderr: [`${error.message}\n`] };
    }
    if (error instanceof SnapshotRefusal) {
      return { ok: false, stderr: refusalLines(error, notice) };
    }
    throw error;
  }
}

function refusalLines(refusal: SnapshotRefusal, notice: string): string[] {
  if (refusal.secretPaths.length === 0) {
    return refusal.schemaProblems.map((problem) => `${problem}\n`);
  }
  return brokenRuleLinesOf(refusal.brokenRules, notice);
}

export interface SnapshotExtras {
  mandates?: SnapshotInput["mandates"];
  platform?: PlatformSource | undefined;
}

export async function dryRunOf(
  fs: FileSystem,
  root: string,
  observedAt: string,
  uptime?: UptimeCheck,
  extras: SnapshotExtras = {},
): Promise<Outcome> {
  const read = await snapshotOf({
    fs,
    root,
    observedAt,
    notice: PRINTED_NOTICE,
    uptime,
    mandates: extras.mandates,
    platform: extras.platform,
  });
  if (!read.ok) {
    return read;
  }
  const notice = [...read.leftOut, ...problemLinesOf(uptime)];
  const stdout = `${JSON.stringify(read.snapshot, null, 2)}\n`;
  return notice.length > 0
    ? { ok: true, stdout, stderr: notice }
    : { ok: true, stdout };
}

function problemLinesOf(uptime: UptimeCheck | undefined): string[] {
  return uptime?.problem ? [`${uptime.problem}\n`] : [];
}

export interface PublishInput {
  fs: FileSystem;
  root: string;
  observedAt: string;
  env: Readonly<Record<string, string | undefined>>;
  fetch: Fetch;
  uptime?: UptimeCheck | undefined;
  mandates?: SnapshotInput["mandates"];
  platform?: PlatformSource | undefined;
}

export async function publishOf(
  fs: FileSystem,
  root: string,
  observedAt: string,
  env: Readonly<Record<string, string | undefined>>,
  fetch: Fetch,
): Promise<Outcome> {
  return publishInputOf({ fs, root, observedAt, env, fetch });
}

export async function publishInputOf(input: PublishInput): Promise<Outcome> {
  const { fs, root, observedAt, env, fetch, uptime, mandates, platform } =
    input;
  const read = await snapshotOf({
    fs,
    root,
    observedAt,
    notice: POSTED_NOTICE,
    uptime,
    mandates,
    platform,
    planTickets: planTicketReaderOf(env, fetch),
  });
  if (!read.ok) {
    return read;
  }
  const { snapshot, leftOut, serviceCount } = read;
  if (snapshot.plans.length === 0) {
    return {
      ok: false,
      stderr: [
        "No service has a plan in tools/kore/src/config/service-plans.txt, so there is nothing to post. Add a service and its plan file to that catalog, then run the command again. Nothing is posted.\n",
      ],
    };
  }
  const empty = snapshot.plans.filter((plan) => plan.steps.length === 0);
  if (empty.length > 0) {
    return {
      ok: false,
      stderr: empty.map(
        (plan) =>
          `${plan.source.file} has no steps. Add a step under a "### Step" heading, or remove the plan from the catalog. Nothing is posted.\n`,
      ),
    };
  }
  const address = ingestUrlOf(env);
  if (!address.ok) {
    return { ok: false, stderr: [`${address.problem}\n`] };
  }
  const url = address.url;
  const token = await requestOidcTokenOf(env, fetch);
  if (!token.ok) {
    return { ok: false, stderr: [`${token.problem}\n`] };
  }
  const body = JSON.stringify(snapshot);
  const posted = await postSnapshotOf({
    url,
    token: token.token,
    body,
    fetch,
  });
  if (!posted.ok) {
    return { ok: false, stderr: [`${posted.problem}\n`] };
  }
  return {
    ok: true,
    stdout: `Posted the snapshot of ${serviceCount} service${serviceCount === 1 ? "" : "s"} to Undercurrent (status ${posted.status}).\n`,
    stderr: [...leftOut, ...sizeLinesOf(body), ...problemLinesOf(uptime)],
  };
}

function planTicketReaderOf(
  env: Readonly<Record<string, string | undefined>>,
  fetch: Fetch,
): (plans: PlanInput[]) => Promise<PlanTicketRead> {
  return async (plans) => {
    const notices: string[] = [];
    const facts = await ticketFactsOf(
      plans.map((plan) => plan.text),
      { token: env.GITHUB_TOKEN, fetch, warn: (line) => notices.push(line) },
    );
    return { facts, notices };
  };
}
