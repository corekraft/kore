FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
ARG HC_VERSION=0.1.23
ARG HC_SHA256=c2779a183d8dae5183e08a3492b7fcb24e95d5da26386428365a884a9c02066d
ENV DEBIAN_FRONTEND=noninteractive
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN set -eux; \
    apt-get update; \
    apt-get install --no-install-recommends --yes \
      git=1:2.47.3-0+deb13u1 \
      ca-certificates=20250419+deb13u1 \
      curl=8.14.1-2+deb13u7 \
      jq=1.7.1-6+deb13u4 \
      util-linux=2.41.5-0+deb13u1 \
      procps=2:4.0.4-9 \
      python3=3.13.5-1; \
    rm -rf /var/lib/apt/lists/*; \
    curl -fsSLo /tmp/hc.tar.gz "https://releases.herdr.dev/core/${HC_VERSION}/herdr-core-linux-x86_64.tar.gz"; \
    echo "${HC_SHA256}  /tmp/hc.tar.gz" | sha256sum --check -; \
    tar -xzf /tmp/hc.tar.gz -C /usr/local/bin herdr-core; \
    chmod 0755 /usr/local/bin/herdr-core; \
    ln -s herdr-core /usr/local/bin/hc; \
    rm /tmp/hc.tar.gz; \
    useradd --uid 1000 --create-home --shell /bin/bash agent; \
    install -d -o root -g root -m 0755 /etc/claude-code;
COPY relay.py ws.py install_claude.py claude-release.json /usr/local/lib/kore/
COPY --chown=0:0 --chmod=0644 managed-settings.json /etc/claude-code/managed-settings.json
ENV HOME=/home/agent \
    PATH=/home/agent/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    DISABLE_AUTOUPDATER=1 \
    DISABLE_UPDATES=1
USER 1000:1000
WORKDIR /home/agent
RUN hc --version
CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]
