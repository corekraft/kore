{{- define "platform-keycloak.laneScopes" -}}
{{- toJson (list "read" "set-weight" "write-request-state" "admit" "make-claim" "order-queue" "write-lane-record" "read-lane-record" "open-lane" "accept-work" "recommend") -}}
{{- end -}}
