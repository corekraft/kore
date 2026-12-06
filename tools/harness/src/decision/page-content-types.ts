export const RESULTS = ["pass", "work-needed", "fail", "unproven"] as const;

export interface Box {
  readonly id: string;
  readonly title: string;
  readonly detail?: string;
}
export interface Group {
  readonly label: string;
  readonly boxes: readonly Box[];
}
export interface PanelLink {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}
export interface Panel {
  readonly title: string;
  readonly groups: readonly Group[];
  readonly links: readonly PanelLink[];
  readonly caption?: string;
}
export interface Diagram {
  readonly today: Panel;
  readonly after: Panel;
}
export interface Reference {
  readonly label: string;
  readonly url: string;
}
export interface Finding {
  readonly check: string;
  readonly result: (typeof RESULTS)[number];
  readonly finding: string;
  readonly source: Reference;
  readonly date: string;
}
export interface Option {
  readonly name: string;
  readonly summary: string;
  readonly gains: readonly string[];
  readonly costs: readonly string[];
  readonly undo: string;
  readonly reply: string;
  readonly recommended: boolean;
}
export interface Loss {
  readonly option: string;
  readonly reason: string;
}
export interface PageContent {
  readonly title: string;
  readonly question: string;
  readonly recommendation: string;
  readonly cost: string;
  readonly intent: readonly string[];
  readonly diagrams: readonly Diagram[];
  readonly research: readonly Finding[];
  readonly options: readonly Option[];
  readonly why: {
    readonly reasons: readonly string[];
    readonly losses: readonly Loss[];
  };
  readonly ownerSteps: readonly string[];
  readonly notAsked?: readonly string[];
  readonly evidence: readonly Reference[];
}
