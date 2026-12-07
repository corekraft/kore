{{- define "postgresql.databaseBackups.dumpStep" -}}
{{ .Files.Get "compositions/database-backups/dump-step.yaml"
  | replace "__SERVICE_CLASS_INSTANCES__" (printf "%t" (default false .Values.serviceClassInstances))
  | trimSuffix "\n" }}
{{- end -}}
