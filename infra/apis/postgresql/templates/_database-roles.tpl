{{- define "postgresql.databaseRoles.managed" -}}
{{- if .Values.databaseRoleSplit -}}
{{ .Files.Get "compositions/database-roles/managed.yaml"
  | replace "      __DDL_PASSWORD__\n" (ternary "      disablePassword: true\n" "      passwordSecret: {name: {{ .observed.composite.resource.metadata.name }}-ddl}\n" .Values.dynamicDdlCredential)
  | trimSuffix "\n" }}
{{- else -}}
managed:
  roles:
{{- end -}}
{{- if .Values.databaseBackups }}
{{ .Files.Get "compositions/database-backups/managed.yaml" | trimSuffix "\n" }}
{{- end -}}
{{- end -}}
{{- define "postgresql.databaseRoles.generated" -}}
{{- $roles := list -}}
{{- if .Values.databaseRoleSplit -}}
{{- if not .Values.dynamicDdlCredential -}}{{- $roles = append $roles "ddl" -}}{{- end -}}
{{- $roles = append $roles "dml" -}}
{{- end -}}
{{- if .Values.databaseBackups -}}{{- $roles = append $roles "backup" -}}{{- end -}}
{{- range $i, $role := $roles }}{{ if $i }} {{ end }}{{ printf "%q" $role }}{{ end -}}
{{- end -}}
{{- define "postgresql.databaseRoles.step" -}}
{{ .Files.Get "compositions/database-roles/step.yaml"
  | replace "__ROTATION_PERIOD__" .Values.databaseRoles.rotationPeriod
  | replace "__ROLES__" (include "postgresql.databaseRoles.generated" .)
  | trimSuffix "\n" }}
{{- end -}}
