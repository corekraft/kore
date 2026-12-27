import { buildChecks, type BuildFacts } from "./delivery-pass-build-checks.js";
import type {
  DeliveryPassInput,
  DeliveryPassPorts,
} from "./delivery-pass-decision.js";
import {
  stateChecks,
  stateFlagPorts,
  type StateFacts,
} from "./delivery-pass-state-checks.js";
import type { ApplicationStatus } from "./revert-watch-decision.js";

export interface DeliveryPassFacts {
  input: DeliveryPassInput;
  ports: DeliveryPassPorts;
}

type Facts = BuildFacts & StateFacts & { applicationStatus: ApplicationStatus };

type Document = Omit<DeliveryPassInput, "queueItems" | "revert"> & {
  queueItems: (Omit<DeliveryPassInput["queueItems"][number], "arrivedAt"> & {
    arrivedAt: string;
  })[];
  revert?: {
    app: NonNullable<DeliveryPassInput["revert"]>["app"];
    bumpedAt: string;
    now: string;
  };
  facts: Facts;
};

const documentKeys = [
  "app",
  "queueItems",
  "queueState",
  "pullRequest",
  "facts",
];

const factKeys: Record<keyof Facts, true> = {
  changedValues: true,
  reference: true,
  signer: true,
  trustList: true,
  signature: true,
  attestedRepository: true,
  recordRepository: true,
  safetyPattern: true,
  candidate: true,
  version: true,
  deployed: true,
  rejectedDigests: true,
  registryHolds: true,
  flagsManifest: true,
  releaseFile: true,
  verifiedManifests: true,
  applicationStatus: true,
};

function objectOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function requireKeys(
  object: Record<string, unknown>,
  keys: string[],
  under: string,
): void {
  const missing = keys.filter((key) => !(key in object));
  if (missing.length > 0) {
    const named = missing.map((key) => `"${key}"`).join(", ");
    const which = missing.length === 1 ? "that key" : "those keys";
    throw new Error(
      `the facts file is missing ${named}${under}. To fix: add ${which} to the facts file with its value.`,
    );
  }
}

function parseDocument(text: string): Document {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `the facts file is not JSON (${error instanceof Error ? error.message : String(error)}). To fix: write the facts file as one JSON object`,
    );
  }
  const top = objectOf(parsed);
  if (top === undefined) {
    throw new Error(
      "the facts file is not one JSON object. To fix: write the facts file as one JSON object",
    );
  }
  requireKeys(top, documentKeys, "");
  if (!Array.isArray(top.queueItems)) {
    throw new Error(
      'the facts file key "queueItems" is not a list. To fix: give "queueItems" a JSON list of queue items, or an empty list when the queue is empty',
    );
  }
  if (top.revert !== undefined) {
    const revert = objectOf(top.revert);
    if (revert === undefined) {
      throw new Error(
        'the facts file key "revert" is not an object. To fix: give "revert" the keys app, bumpedAt and now, or leave "revert" out',
      );
    }
    requireKeys(revert, ["app", "bumpedAt", "now"], ' under "revert"');
  }
  const facts = objectOf(top.facts);
  if (facts === undefined) {
    throw new Error(
      'the facts file key "facts" is not an object. To fix: give "facts" one JSON object of the facts the ports read',
    );
  }
  requireKeys(facts, Object.keys(factKeys), ' under "facts"');
  return top as unknown as Document;
}

function dateOf(value: unknown, field: string): Date {
  const date = typeof value === "string" ? new Date(value) : undefined;
  if (date === undefined || Number.isNaN(date.getTime())) {
    throw new Error(
      `"${field}" is not a date: ${JSON.stringify(value)}. To fix: write "${field}" as an ISO 8601 time such as "2026-12-18T10:00:00.000Z"`,
    );
  }
  return date;
}

export function readDeliveryPassFacts(text: string): DeliveryPassFacts {
  const document = parseDocument(text);
  const input: DeliveryPassInput = {
    app: document.app,
    queueItems: document.queueItems.map((item, index) => ({
      ...item,
      arrivedAt: dateOf(item.arrivedAt, `queueItems[${index}].arrivedAt`),
    })),
    queueState: document.queueState,
    pullRequest: document.pullRequest,
    ...(document.flagState === undefined
      ? {}
      : { flagState: document.flagState }),
    ...(document.revert === undefined
      ? {}
      : {
          revert: {
            app: document.revert.app,
            bumpedAt: dateOf(document.revert.bumpedAt, "revert.bumpedAt"),
            now: dateOf(document.revert.now, "revert.now"),
          },
        }),
  };
  const { facts } = document;
  return {
    input,
    ports: {
      checklist: { ...buildChecks(facts), ...stateChecks(facts) },
      flagState: stateFlagPorts(facts),
      revert: {
        applicationStatus: { status: async () => facts.applicationStatus },
      },
    },
  };
}
