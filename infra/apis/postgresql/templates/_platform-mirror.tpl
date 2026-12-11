{{- define "postgresql.platformMirror" -}}
{{- $text := .text -}}
{{- $repository := .repository -}}
{{- if $repository -}}
{{- range $version := list "16" "17" "18" -}}
{{- $text = $text | replace (printf "ghcr.io/cloudnative-pg/postgresql:%s." $version) (printf "%s/cnpg-postgresql-%s:%s." $repository $version $version) -}}
{{- end -}}
{{- end -}}
{{- $text -}}
{{- end -}}
