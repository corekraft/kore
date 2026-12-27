ARG DEBIAN_SNAPSHOT=20261223T000000Z

FROM scratch AS roots
ARG DEBIAN_SNAPSHOT
ADD --checksum=sha256:c10585ac22c7f617a73d394eea29ba71d0356f350ae973b19043d1b017f80f54 \
    https://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT}/pool/main/c/ca-certificates/ca-certificates_20250419+deb13u1_all.deb /roots.deb

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
ARG DEBIAN_SNAPSHOT
ARG HC_VERSION=0.1.23
ARG HC_SHA256=c2779a183d8dae5183e08a3492b7fcb24e95d5da26386428365a884a9c02066d
ENV DEBIAN_FRONTEND=noninteractive
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN --mount=type=bind,from=roots,source=/roots.deb,target=/tmp/roots.deb set -eux; \
    dpkg-deb --extract /tmp/roots.deb /tmp/roots; \
    cat /tmp/roots/usr/share/ca-certificates/mozilla/*.crt > /tmp/roots.pem; \
    signed="deb [signed-by=/usr/share/keyrings/debian-archive-keyring.pgp check-valid-until=no] https://snapshot.debian.org/archive"; \
    printf '%s\n' \
      "$signed/debian/$DEBIAN_SNAPSHOT trixie main" \
      "$signed/debian/$DEBIAN_SNAPSHOT trixie-updates main" \
      "$signed/debian-security/$DEBIAN_SNAPSHOT trixie-security main" > /tmp/snapshot.list; \
    snapshot=(-o Dir::Etc::SourceList=/tmp/snapshot.list -o Dir::Etc::SourceParts=- -o Acquire::https::CAInfo=/tmp/roots.pem -o Acquire::Retries=3); \
    apt-get "${snapshot[@]}" update --error-on=any; \
    apt-get "${snapshot[@]}" install --no-install-recommends --yes \
      git \
      ca-certificates \
      curl \
      jq \
      util-linux \
      procps \
      python3; \
    rm /usr/lib/python3.13/__pycache__/zipimport.cpython-313.pyc; \
    python3 -B -c 'import zipimport'; \
    rm -rf /var/lib/apt/lists/* /tmp/roots /tmp/roots.pem /tmp/snapshot.list; \
    curl -fsSLo /tmp/hc.tar.gz "https://releases.herdr.dev/core/${HC_VERSION}/herdr-core-linux-x86_64.tar.gz"; \
    echo "${HC_SHA256}  /tmp/hc.tar.gz" | sha256sum --check -; \
    tar -xzf /tmp/hc.tar.gz -C /usr/local/bin herdr-core; \
    chmod 0755 /usr/local/bin/herdr-core; \
    ln -s herdr-core /usr/local/bin/hc; \
    rm /tmp/hc.tar.gz; \
    useradd --uid 1000 --create-home --shell /bin/bash agent; \
    install -d -o root -g root -m 0755 /etc/claude-code;
COPY relay.py claude_input.py ws.py work.py install_claude.py claude-release.json refuse_claude_code.py /usr/local/lib/kore/
COPY --chown=0:0 --chmod=0644 managed-settings.json /etc/claude-code/managed-settings.json
ENV HOME=/home/agent \
    PATH=/home/agent/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    DISABLE_AUTOUPDATER=1 \
    DISABLE_UPDATES=1
USER 1000:1000
WORKDIR /home/agent
RUN hc --version
USER 0
RUN python3 -B /usr/local/lib/kore/refuse_claude_code.py /
USER 1000:1000
CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]
