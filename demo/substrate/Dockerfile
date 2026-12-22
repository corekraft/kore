FROM ghcr.io/corekraft/agent-writer@sha256:56863d1d4c50353add0a682b161837be8d37a0cfd3948fd99deaad3b8798be6c
ARG HC_VERSION
ARG HC_SHA256
USER 0
RUN set -eux; \
    curl -fsSLo /tmp/hc.tar.gz "https://releases.herdr.dev/core/${HC_VERSION}/herdr-core-linux-x86_64.tar.gz"; \
    echo "${HC_SHA256}  /tmp/hc.tar.gz" | sha256sum --check -; \
    tar -xzf /tmp/hc.tar.gz -C /usr/local/bin herdr-core; \
    chmod 0755 /usr/local/bin/herdr-core; \
    ln -s herdr-core /usr/local/bin/hc; \
    rm /tmp/hc.tar.gz
COPY terminal/relay.py terminal/ws.py /usr/local/lib/kore/
USER 1000:1000
RUN hc --version
