FROM quay.io/keycloak/keycloak:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY session-mapper.jar /opt/keycloak/providers/
RUN /opt/keycloak/bin/kc.sh build
