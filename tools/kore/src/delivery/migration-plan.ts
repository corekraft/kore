import { MIGRATIONS_PATH } from "./migration-paths.js";
import type {
  ContractSummary,
  MigrationEntry,
  MigrationReview,
  PlanRelease,
} from "./migration-rules.js";

export interface MigrationPlan {
  release: PlanRelease;
  migrationsPath: string | null;
  migrations: MigrationEntry[];
  contract: ContractSummary | null;
  n1: "passed" | "not-applicable";
}

export function buildPlan(review: MigrationReview | undefined): MigrationPlan {
  if (review === undefined || review.release === "none") {
    return {
      release: "none",
      migrationsPath: null,
      migrations: [],
      contract: null,
      n1: "not-applicable",
    };
  }
  return {
    release: review.release,
    migrationsPath: MIGRATIONS_PATH,
    migrations: review.migrations,
    contract: review.contract,
    n1: review.needsN1 ? "passed" : "not-applicable",
  };
}
