{{- define "postgresql.databaseRoles.managed" -}}
{{ .Files.Get "compositions/database-roles/managed.yaml" | trimSuffix "\n" }}
{{- end -}}
{{- define "postgresql.databaseRoles.step" -}}
{{ .Files.Get "compositions/database-roles/step.yaml" | replace "__ROTATION_PERIOD__" .Values.databaseRoles.rotationPeriod | trimSuffix "\n" }}
{{- end -}}
