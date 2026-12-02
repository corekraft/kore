export interface DomainGuide {
  purpose: string;
  flow: string;
  seeAlso?: string[];
}

export interface RootFlow {
  name: string;
  steps: string[];
}

export interface RootGuide {
  what: string;
  flows: RootFlow[];
  deeper: string;
}
