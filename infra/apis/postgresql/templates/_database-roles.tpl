{{- define "postgresql.databaseRoles.managed" -}}
{{ .Files.Get "compositions/database-roles/managed.yaml"
  | replace "      __DDL_PASSWORD__\n" (ternary "      disablePassword: true\n" "      passwordSecret: {name: {{ .observed.composite.resource.metadata.name }}-ddl}\n" .Values.dynamicDdlCredential)
  | trimSuffix "\n" }}
{{- end -}}
{{- define "postgresql.databaseRoles.step" -}}
{{ .Files.Get "compositions/database-roles/step.yaml"
  | replace "__ROTATION_PERIOD__" .Values.databaseRoles.rotationPeriod
  | replace "__ROLES__" (ternary "\"dml\"" "\"ddl\" \"dml\"" .Values.dynamicDdlCredential)
  | trimSuffix "\n" }}
{{- end -}}
