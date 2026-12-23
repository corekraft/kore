FROM ghcr.io/corekraft/agent-writer@sha256:56863d1d4c50353add0a682b161837be8d37a0cfd3948fd99deaad3b8798be6c
ARG HC_VERSION=0.1.23
ARG HC_SHA256=c2779a183d8dae5183e08a3492b7fcb24e95d5da26386428365a884a9c02066d
USER 0
RUN set -eux; \
    curl -fsSLo /tmp/hc.tar.gz "https://releases.herdr.dev/core/${HC_VERSION}/herdr-core-linux-x86_64.tar.gz"; \
    echo "${HC_SHA256}  /tmp/hc.tar.gz" | sha256sum --check -; \
    tar -xzf /tmp/hc.tar.gz -C /usr/local/bin herdr-core; \
    chmod 0755 /usr/local/bin/herdr-core; \
    ln -s herdr-core /usr/local/bin/hc; \
    rm /tmp/hc.tar.gz
COPY relay.py ws.py /usr/local/lib/kore/
USER 1000:1000
RUN git config --global --unset user.name && git config --global --unset user.email && hc --version
CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]
