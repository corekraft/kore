export interface BackupTargetDeclaration {
  endpoint: string;
  bucket: string;
  region: string;
  pathStyle: boolean;
  caBundle?: string;
  credentials: { secret: string };
  kind: "interim" | "off-host";
}

export interface BackupFacts {
  targetKind: BackupTargetDeclaration["kind"];
  services: Record<
    string,
    { hasData: boolean; backedUpDatabases?: readonly string[] | undefined }
  >;
}

export interface BackupDatabaseTarget {
  database: string;
  bucket: string;
  credentials: { secret: string };
  servicePath: {
    organization: string;
    suborganization: string;
    service: string;
  };
}

export interface BackupDeclaration {
  target: BackupTargetDeclaration;
  databaseTargets?: BackupDatabaseTarget[];
  retention: { daily: number };
  schedule: string;
}
