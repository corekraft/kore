{{- define "platform-substrate.setupListed" -}}
{{- if has (printf "system:serviceaccount:%s:%s" .Values.setup.namespace .Values.setup.app) .Values.apiServer.bootstrapOwners -}}
listed
{{- end -}}
{{- end -}}
