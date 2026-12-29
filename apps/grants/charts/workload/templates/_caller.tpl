{{- define "grants.callerEnv" -}}
{{- if and .Values.callerTokens.issuer (not .Values.callerTokens.jwkSetUri) }}
{{- fail "callerTokens.issuer is set without callerTokens.jwkSetUri. Set both, the issuer and the key set address of its tokens, or neither." }}
{{- end }}
{{- if and .Values.callerTokens.jwkSetUri (not .Values.callerTokens.issuer) }}
{{- fail "callerTokens.jwkSetUri is set without callerTokens.issuer. Set both, the issuer and the key set address of its tokens, or neither." }}
{{- end }}
- name: GRANTS_CALLERCHECK_ENABLED
  value: {{ .Values.callerCheck.enabled | quote }}
{{- with .Values.callerTokens.issuer }}
- name: GRANTS_CALLERTOKENS_ISSUER
  value: {{ . | quote }}
{{- end }}
{{- with .Values.callerTokens.jwkSetUri }}
- name: GRANTS_CALLERTOKENS_JWKSETURI
  value: {{ . | quote }}
{{- end }}
{{- with .Values.callerTokens.personClients }}
- name: GRANTS_CALLERTOKENS_PERSONCLIENTS
  value: {{ join "," . | quote }}
{{- end }}
{{- if .Values.providers }}
- name: SPRING_APPLICATION_JSON
  value: {{ dict "grants" (dict "providers" .Values.providers) | toJson | quote }}
{{- end }}
{{- if .Values.approverPersonsConfigMap }}
- name: SPRING_CONFIG_ADDITIONAL_LOCATION
  value: "optional:file:/etc/grants/approvers/"
{{- end }}
{{- end }}
