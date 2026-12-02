const EVIDENCE_CAP = 20;

export interface Location {
  session: string;
  line: number;
  excerpt: string;
  glob?: string;
}

export class RuleLocations {
  private readonly byRule: Record<string, Location[]> = {};

  add(rule: string, location: Location): void {
    const locations = (this.byRule[rule] ??= []);
    if (locations.length < EVIDENCE_CAP) {
      locations.push(location);
    }
  }

  sorted(): Record<string, Location[]> {
    return Object.fromEntries(
      Object.entries(this.byRule).sort(([a], [b]) => a.localeCompare(b)),
    );
  }
}
