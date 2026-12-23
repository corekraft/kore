FROM quay.io/keycloak/keycloak:26.8.2@sha256:c68e286cacd87b942ac1939a0a1481461109d6acd3a57dc496969a319a76bbf0
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY session-mapper.jar /opt/keycloak/providers/
RUN /opt/keycloak/bin/kc.sh build
