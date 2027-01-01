{{- define "substrate.accessLog" -}}
{{- dict "name" "envoy.access_loggers.file" "typed_config" (dict "@type" "type.googleapis.com/envoy.extensions.access_loggers.file.v3.FileAccessLog" "path" "/dev/stdout" "log_format" (dict "json_format" .)) | toJson }}
{{- end }}

{{- define "substrate.action" -}}
{{- dict "action" (dict "name" . "typed_config" (dict "@type" "type.googleapis.com/google.protobuf.StringValue" "value" .)) | toJson }}
{{- end }}

{{- define "substrate.ipv4Number" -}}
{{- $number := 0 -}}
{{- range $octet := splitList "." . -}}
{{- $number = add (mul $number 256) (atoi $octet) -}}
{{- end -}}
{{- $number -}}
{{- end }}

{{- define "substrate.verdicts" -}}
matcher_tree:
  input:
    name: filter_state
    typed_config:
      "@type": type.googleapis.com/envoy.extensions.matching.common_inputs.network.v3.FilterStateInput
      key: dev.ate.egress.filter_chain
  exact_match_map:
    map:
      {{- if . }}
      passthrough:
        matcher:
          matcher_tree:
            input:
              name: server_name
              typed_config:
                "@type": type.googleapis.com/envoy.extensions.matching.common_inputs.network.v3.ServerNameInput
            exact_match_map:
              map:
                {{- range . }}
                {{ quote . }}: {{ include "substrate.action" "egress_passthrough" }}
                {{- end }}
          on_no_match: {{ include "substrate.action" "refused_host_not_listed" }}
      {{- else }}
      passthrough: {{ include "substrate.action" "refused_host_not_listed" }}
      {{- end }}
      mitm: {{ include "substrate.action" "refused_https_rule" }}
      cleartext: {{ include "substrate.action" "refused_not_tls" }}
      denied: {{ include "substrate.action" "refused_by_actor_policy" }}
on_no_match: {{ include "substrate.action" "refused_no_client_hello" }}
{{- end }}
