{{- define "signin-check.pod" -}}
{{- if ne (len .Values.lanes) 6 }}
{{- fail "lanes must name the six lanes the check reads, for example agent-runtime, identity, lanes, prod-path, secrets and undercurrent, in the values file of the environment" }}
{{- end -}}
serviceAccountName: signin-test-job
automountServiceAccountToken: false
restartPolicy: Never
securityContext:
  runAsNonRoot: true
  runAsUser: 65532
  seccompProfile:
    type: RuntimeDefault
initContainers:
  - name: sign-in
    image: {{ .Values.image | quote }}
    command: ["/bin/sh", "/manifest/check.sh"]
    volumeMounts:
      - name: manifest
        mountPath: /manifest
        readOnly: true
      - name: tmp
        mountPath: /tmp
      - name: local-ca
        mountPath: /local-ca
        readOnly: true
      - name: kube-api
        mountPath: /var/run/secrets/kubernetes.io/serviceaccount
        readOnly: true
      - name: work
        mountPath: /work
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
containers:
  - name: check-lanes
    image: {{ .Values.nodeImage | quote }}
    command: ["/nodejs/bin/node", "/manifest/lane-check.mjs"]
    env:
      - name: SIGNIN_LANES
        value: {{ join "," .Values.lanes | quote }}
    volumeMounts:
      - name: manifest
        mountPath: /manifest
        readOnly: true
      - name: work
        mountPath: /work
        readOnly: true
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
volumes:
  - name: manifest
    configMap:
      name: signin-check-user
  - name: tmp
    emptyDir:
      medium: Memory
  - name: work
    emptyDir:
      medium: Memory
  - name: kube-api
    projected:
      sources:
        - serviceAccountToken:
            path: token
            expirationSeconds: 1200
        - configMap:
            name: kube-root-ca.crt
            items:
              - key: ca.crt
                path: ca.crt
  - name: local-ca
    configMap:
      name: {{ required "localCa.configMap must be set to the ConfigMap that holds the local CA bundle, kore-local-ca in a local environment" .Values.localCa.configMap | quote }}
{{- end -}}
