import { createHash } from "node:crypto";
import { classifyAudit } from "../guardrail/index.js";
import { BareTally } from "./retro-bare.js";
import { windowStart } from "./retro-marker.js";
import { MainSessionTally } from "./retro-main-tally.js";
import { RuleLocations } from "./retro-locations.js";
import {
  SessionAnalysis,
  type GuardCounts,
  type Outcome,
} from "./retro-session.js";
import type { Transcript } from "./retro-transcript.js";

export {
  extendSpan,
  parseTranscript,
  summarizeError,
} from "./retro-transcript.js";

export interface SessionText {
  id: string;
  text: string;
}

export interface SessionSource {
  id: string;
  first: string | null;
  last: string | null;
  read(): Promise<Transcript>;
}

export interface ScanOptions {
  since?: string | undefined;
  knownSkills?: readonly string[];
  auditRules?: readonly string[];
  ledgerAudits?: readonly AuditFigures[];
  evidence?: boolean;
  roles?: Readonly<Record<string, string>>;
  launchPromptExclusion?: boolean;
}

interface AuditFigures {
  rule: string;
  warnings: number;
  heeded: number;
  overridden: number;
  unresolved: number;
  falsePositives?: number;
  sample?: string;
}

interface Evidence {
  session: string;
  line: number;
}

type RuleStats = Record<Outcome, number> & {
  warnings: number;
  sessions: number;
};

export {
  MarkerError,
  PLANS_DIR,
  lastRetrospective,
  markerInstant,
  windowStart,
} from "./retro-marker.js";
export { recordScanFigures } from "./retro-main-record.js";
export { launchPromptExclusionOn } from "./retro-launch-prompt.js";

const emptyStats = (): RuleStats => ({
  warnings: 0,
  sessions: 0,
  heeded: 0,
  overridden: 0,
  repeated: 0,
  unresolved: 0,
});

class Tally {
  readonly guards: Record<string, GuardCounts> = {};
  readonly guardEvidence = new RuleLocations();
  readonly overriddenEvidence = new RuleLocations();
  readonly failureCounts = new Map<string, number>();
  readonly perSession: Record<string, string[]> = {};
  readonly loaded = new Set<string>();
  readonly subagents = new Map<string, number>();
  readonly phraseSessions = new Map<string, Evidence[]>();
  readonly ruleStats: Map<string, RuleStats>;
  readonly samples = new Map<
    string,
    { falsePositives: number; sample: string }
  >();
  readonly bare: BareTally;
  readonly main = new MainSessionTally();

  constructor(
    audit: readonly string[],
    private readonly knownSkills: readonly string[],
    roles: Readonly<Record<string, string>>,
  ) {
    this.ruleStats = new Map(audit.map((rule) => [rule, emptyStats()]));
    this.bare = new BareTally(roles);
  }

  addFigures(figures: readonly AuditFigures[]): void {
    for (const figure of figures) {
      const stats = this.ruleStats.get(figure.rule) ?? emptyStats();
      stats.warnings += figure.warnings;
      stats.sessions += figure.warnings;
      stats.heeded += figure.heeded;
      stats.overridden += figure.overridden;
      stats.unresolved += figure.unresolved;
      this.ruleStats.set(figure.rule, stats);
      if (figure.sample !== undefined) {
        this.samples.set(figure.rule, {
          falsePositives: figure.falsePositives ?? 0,
          sample: figure.sample,
        });
      }
    }
  }

  add(id: string, found: SessionAnalysis): void {
    this.bare.add(id, found);
    this.main.add(found);
    this.addGuards(found);
    for (const { rule, line, excerpt } of found.guardBlocks) {
      this.guardEvidence.add(rule, { session: id, line, excerpt });
    }
    this.addWarnings(id, found);
    for (const { tool, error } of found.failures) {
      const key = `${tool}\u0000${error}`;
      this.failureCounts.set(key, (this.failureCounts.get(key) ?? 0) + 1);
    }
    this.addSkills(id, found);
    for (const name of found.subagents) {
      this.subagents.set(name, (this.subagents.get(name) ?? 0) + 1);
    }
    this.addPhrases(id, found);
  }

  private addGuards(found: SessionAnalysis): void {
    for (const [rule, counts] of Object.entries(found.guards)) {
      const total = (this.guards[rule] ??= { blocks: 0, warnings: 0 });
      total.blocks += counts.blocks;
      total.warnings += counts.warnings;
    }
  }

  private addSkills(id: string, found: SessionAnalysis): void {
    const used = new Set([
      ...found.skills,
      ...found.slashCommands.filter((name) => this.knownSkills.includes(name)),
    ]);
    for (const name of used) {
      this.loaded.add(name);
    }
    if (used.size > 0) {
      this.perSession[id] = [...used].sort();
    }
  }

  private addPhrases(id: string, found: SessionAnalysis): void {
    const seen = new Set<string>();
    for (const { phrase, line } of found.phrases) {
      if (seen.has(phrase)) {
        continue;
      }
      seen.add(phrase);
      const entry = this.phraseSessions.get(phrase) ?? [];
      entry.push({ session: id, line });
      this.phraseSessions.set(phrase, entry);
    }
  }

  private addWarnings(id: string, found: SessionAnalysis): void {
    const touched = new Set<RuleStats>();
    for (const warning of found.warnings) {
      const stats = this.ruleStats.get(warning.rule);
      if (stats) {
        stats.warnings++;
        const outcome = found.outcome(warning);
        stats[outcome]++;
        if (outcome === "overridden") {
          this.overriddenEvidence.add(warning.rule, {
            session: id,
            line: warning.line,
            excerpt: warning.excerpt,
            glob: warning.glob,
          });
        }
        touched.add(stats);
      }
    }
    for (const stats of touched) {
      stats.sessions++;
    }
  }

  failures(): { tool: string; error: string; count: number }[] {
    return [...this.failureCounts]
      .map(([key, count]) => {
        const [tool = "", error = ""] = key.split("\u0000");
        return { tool, error, count };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  corrections(): { id: string; sessions: number; evidence: Evidence[] }[] {
    const byEvidence = new Map<
      string,
      { phrases: string[]; evidence: Evidence[] }
    >();
    for (const [phrase, evidence] of this.phraseSessions) {
      if (evidence.length < 2) {
        continue;
      }
      const key = JSON.stringify(evidence);
      const group = byEvidence.get(key) ?? { phrases: [], evidence };
      group.phrases.push(phrase);
      byEvidence.set(key, group);
    }
    return [...byEvidence.values()]
      .map(({ phrases, evidence }) => ({
        id: createHash("sha1")
          .update(phrases.sort().join("\n"))
          .digest("hex")
          .slice(0, 8),
        sessions: evidence.length,
        evidence,
      }))
      .sort((a, b) => b.sessions - a.sessions);
  }

  rules() {
    const audit = [...this.ruleStats]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([rule, stats]) => {
        const status = classifyAudit(stats.warnings, stats.heeded);
        return { rule, status, ...stats, ...this.samples.get(rule) };
      });
    return {
      promotable: audit
        .filter((r) => r.status === "promotable")
        .map((r) => r.rule),
      audit,
    };
  }

  sortedGuards(): Record<string, GuardCounts> {
    return Object.fromEntries(
      Object.entries(this.guards).sort(([a], [b]) => a.localeCompare(b)),
    );
  }

  sortedSubagents(): Record<string, number> {
    return Object.fromEntries(
      [...this.subagents].sort(([a], [b]) => a.localeCompare(b)),
    );
  }

  unused(): string[] {
    return this.knownSkills.filter((name) => !this.loaded.has(name)).sort();
  }
}

export async function scan(
  sources: readonly SessionSource[],
  {
    since,
    knownSkills = [],
    auditRules: audit = [],
    ledgerAudits = [],
    evidence = false,
    roles = {},
    launchPromptExclusion = false,
  }: ScanOptions = {},
) {
  const included = sources
    .filter(
      ({ last }) => last !== null && Date.parse(last) >= windowStart(since),
    )
    .sort((a, b) => (a.first ?? "").localeCompare(b.first ?? ""));
  const tally = new Tally(audit, knownSkills, roles);
  tally.addFigures(ledgerAudits);
  let skippedLines = 0;
  for (const source of included) {
    const session = await source.read();
    skippedLines += session.skipped;
    tally.add(
      source.id,
      new SessionAnalysis(session, { launchPromptExclusion }),
    );
  }
  const firsts = included.flatMap((item) => item.first ?? []).sort();
  const lasts = included.flatMap((item) => item.last ?? []).sort();
  return {
    sessions: {
      count: included.length,
      first: firsts[0] ?? null,
      last: lasts.at(-1) ?? null,
      list: included.map(({ id, first, last }) => ({ id, first, last })),
    },
    skippedLines,
    guards: tally.sortedGuards(),
    ...(evidence
      ? {
          guardEvidence: tally.guardEvidence.sorted(),
          overriddenEvidence: tally.overriddenEvidence.sorted(),
        }
      : {}),
    failures: tally.failures(),
    skills: { perSession: tally.perSession, unused: tally.unused() },
    subagents: tally.sortedSubagents(),
    bareCommands: tally.bare.report(),
    mainSession: tally.main.report(),
    corrections: tally.corrections(),
    rules: tally.rules(),
  };
}
