{{- define "substrate.pin" -}}
{{- $values := .values }}
{{- $workload := .workload }}
{{- range $container := concat (default list .pod.initContainers) .pod.containers }}
{{- $key := base $container.image }}
{{- if eq $container.image "${ENVOY_DATAPLANE_IMAGE}" }}{{- $key = "envoy-dataplane" }}{{- end }}
{{- $image := index $values.images $key }}
{{- $_ := set $container "image" (printf "%s:%s@%s" $image.repository $image.tag $image.digest) }}
{{- $name := $container.name }}
{{- if ne $name $workload }}{{- $name = printf "%s-%s" $workload $name }}{{- end }}
{{- $memory := index $values.memory $name }}
{{- $_ := set $container "resources" (dict "requests" (dict "memory" $memory) "limits" (dict "memory" $memory)) }}
{{- end }}
{{- end }}
