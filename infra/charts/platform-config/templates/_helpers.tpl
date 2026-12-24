{{- define "platform-config.agentgatewayEnrolled" -}}
{{- if and (eq .Values.gateway.className "agentgateway") (index (.Values.features | default dict) "agentgateway-mesh-enrollment") -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.agentgatewayMetrics" -}}
{{- if and (eq .Values.gateway.className "agentgateway") (index (.Values.features | default dict) "agentgateway-data-plane-metrics") -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.agentgatewayScrapeBypass" -}}
{{- if and (include "platform-config.agentgatewayMetrics" .) (index (.Values.features | default dict) "agentgateway-data-plane-scrape-bypass") -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.sharedGateway" -}}
{{- if index (.Values.features | default dict) "platform-shared-gateway" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.proxyDefaults" -}}
{{- if index (.Values.features | default dict) "gateway-proxy-defaults" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.dataPathQos" -}}
{{- if index (.Values.features | default dict) "data-path-guaranteed-qos" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.dataPathPriority" -}}
{{- if index (.Values.features | default dict) "data-path-priority-class" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.guaranteedResources" -}}
{{- $cpu := required "gateway.proxy.guaranteed.cpu must be set in the environment's values, for example 2000m, while data-path-guaranteed-qos is on" .Values.gateway.proxy.guaranteed.cpu -}}
{{- $memory := required "gateway.proxy.guaranteed.memory must be set in the environment's values, for example 1024Mi, while data-path-guaranteed-qos is on" .Values.gateway.proxy.guaranteed.memory -}}
{requests: {cpu: {{ $cpu }}, memory: {{ $memory }}}, limits: {cpu: {{ $cpu }}, memory: {{ $memory }}}}
{{- end -}}

{{- define "platform-config.externalGateway" -}}
{{- if index (.Values.features | default dict) "external-gateway" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.externalGatewayStaticListener" -}}
{{- if and (include "platform-config.externalGateway" .) (index (.Values.features | default dict) "external-gateway-static-listener") -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.externalGatewayLimits" -}}
{{- if and (include "platform-config.externalGateway" .) (index (.Values.features | default dict) "external-gateway-limits") -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.limitNumber" -}}
{{- $field := printf "externalGateway.limits.%s" .path -}}
{{- $value := required (printf "%s must be set in the environment's values, a positive whole number such as %s, while external-gateway-limits is on" $field .example) .value -}}
{{- if le (int64 $value) 0 -}}
{{- fail (printf "%s must be a positive whole number such as %s, got %v" $field .example $value) -}}
{{- end -}}
{{- int64 $value -}}
{{- end -}}

{{- define "platform-config.limitText" -}}
{{- $field := printf "externalGateway.limits.%s" .path -}}
{{- required (printf "%s must be set in the environment's values, for example %s, while external-gateway-limits is on" $field .example) .value -}}
{{- end -}}

{{- define "platform-config.serviceListenerSets" -}}
{{- if index (.Values.features | default dict) "service-listener-sets" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.routeNamespaces" -}}
{{- if include "platform-config.sharedGateway" . -}}
{from: Selector, selector: {matchLabels: {platform.kore.dev/shared-gateway: "true"}}}
{{- else -}}
{from: All}
{{- end -}}
{{- end -}}

{{- define "platform-config.servicePort" -}}
{{- if include "platform-config.sharedGateway" . -}}{{ .Values.gateway.sharedServicePort }}{{- else -}}{{ .Values.gateway.port }}{{- end -}}
{{- end -}}

{{- define "platform-config.servicePortName" -}}
https-standard
{{- end -}}

{{- define "platform-config.registryByName" -}}
{{- if index (.Values.features | default dict) "registry-by-name" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.keycloakHostname" -}}
{{- printf "keycloak.%s" (trimPrefix "*." (required "set gateway.platformHostname, or render through kore, which derives it from the environment's platform field" .Values.gateway.platformHostname)) -}}
{{- end -}}

{{- define "platform-config.flagServiceHostname" -}}
{{- printf "flags.%s" (trimPrefix "*." (required "set gateway.platformHostname, or render through kore, which derives it from the environment's platform field" .Values.gateway.platformHostname)) -}}
{{- end -}}

{{- define "platform-config.registryHostname" -}}
{{- printf "registry.%s" (trimPrefix "*." (required "set gateway.platformHostname, or render through kore, which derives it from the environment's platform field" .Values.gateway.platformHostname)) -}}
{{- end -}}

{{- define "platform-config.registryListenerName" -}}
tls-registry
{{- end -}}

{{- define "platform-config.databaseRoutes" -}}
{{- if index (.Values.features | default dict) "database-routes" -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.servicePorts" -}}
{{- if include "platform-config.gatewayNodePort" . }}
- port: {{ include "platform-config.servicePort" . }}
  {{- if include "platform-config.sharedGateway" . }}
  name: {{ include "platform-config.servicePortName" . }}
  targetPort: {{ .Values.gateway.port }}
  {{- end }}
  nodePort: {{ include "platform-config.gatewayNodePort" . }}
{{- end }}
{{- if and (include "platform-config.databaseRoutes" .) .Values.gateway.database.nodePort }}
- port: {{ .Values.gateway.database.port }}
  name: {{ include "platform-config.databasePortName" . }}
  nodePort: {{ .Values.gateway.database.nodePort }}
{{- end }}
{{- end -}}

{{- define "platform-config.databasePortName" -}}
postgres
{{- end -}}

{{- define "platform-config.hostPublishedPorts" -}}
{{- if and (index (.Values.features | default dict) "host-published-ports") .Values.gateway.hostPublished.nodePort -}}true{{- end -}}
{{- end -}}

{{- define "platform-config.gatewayNodePort" -}}
{{- if .Values.gateway.service.nodePort -}}{{ .Values.gateway.service.nodePort }}{{- else if include "platform-config.hostPublishedPorts" . -}}{{ .Values.gateway.hostPublished.nodePort }}{{- end -}}
{{- end -}}

{{- define "platform-config.gatewayServiceType" -}}
{{- if .Values.gateway.service.type -}}{{ .Values.gateway.service.type }}{{- else if include "platform-config.hostPublishedPorts" . -}}NodePort{{- end -}}
{{- end -}}
