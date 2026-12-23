FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
ARG HC_VERSION=0.1.23
ARG HC_SHA256=c2779a183d8dae5183e08a3492b7fcb24e95d5da26386428365a884a9c02066d
ARG KORE_COMMIT=0f3ab783782e6f4eb854c0f23463847854c0414b
ARG MISE_VERSION=v2026.11.16
ARG MISE_SHA256=5fa0e268d06ba99b523b2fbfe4234069e4f7b82a41c229e5786d5b233d0e1402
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
      python3=3.13.5-1 \
      xz-utils=5.8.1-1+deb13u2 \
      unzip=6.0-29+deb13u1 \
      bzip2=1.0.8-6 \
      libatomic1=14.2.0-19; \
    rm -rf /var/lib/apt/lists/*; \
    curl -fsSLo /tmp/hc.tar.gz "https://releases.herdr.dev/core/${HC_VERSION}/herdr-core-linux-x86_64.tar.gz"; \
    echo "${HC_SHA256}  /tmp/hc.tar.gz" | sha256sum --check -; \
    tar -xzf /tmp/hc.tar.gz -C /usr/local/bin herdr-core; \
    chmod 0755 /usr/local/bin/herdr-core; \
    ln -s herdr-core /usr/local/bin/hc; \
    rm /tmp/hc.tar.gz; \
    curl -fsSLo /tmp/mise.tar.xz "https://github.com/jdx/mise/releases/download/${MISE_VERSION}/mise-${MISE_VERSION}-linux-x64.tar.xz"; \
    echo "${MISE_SHA256}  /tmp/mise.tar.xz" | sha256sum --check -; \
    tar -xJf /tmp/mise.tar.xz -C /opt; \
    ln -s /opt/mise/bin/mise /usr/local/bin/mise; \
    rm /tmp/mise.tar.xz; \
    useradd --uid 1000 --create-home --shell /bin/bash agent
COPY relay.py ws.py install_claude.py claude-release.json refuse_claude_code.py /usr/local/lib/kore/
COPY --chown=1000:1000 tools/ /home/agent/tools/
ENV HOME=/home/agent \
    MISE_TRUSTED_CONFIG_PATHS=/home/agent/tools \
    MISE_YES=1 \
    PATH=/home/agent/.local/bin:/home/agent/.local/share/mise/shims:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    DISABLE_AUTOUPDATER=1 \
    DISABLE_UPDATES=1 \
    CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=false
USER 1000:1000
WORKDIR /tmp/kore-commit
RUN set -eux; \
    printf '%s' "$KORE_COMMIT" | grep --quiet --extended-regexp '^[0-9a-f]{40}$' || { echo "KORE_COMMIT is \"${KORE_COMMIT}\", not a 40-character commit of corekraft/kore. Pass --build-arg KORE_COMMIT=<full commit sha>, then build again." >&2; exit 1; }; \
    mkdir -p /tmp/deps/harness /tmp/deps/kore; \
    git init --quiet; \
    git fetch --quiet --depth 1 https://github.com/corekraft/kore.git "$KORE_COMMIT"; \
    test "$(git rev-parse FETCH_HEAD)" = "$KORE_COMMIT"; \
    for app in harness kore; do \
      git show "FETCH_HEAD:tools/$app/package.json" > "/tmp/deps/$app/package.json"; \
      git show "FETCH_HEAD:tools/$app/package-lock.json" > "/tmp/deps/$app/package-lock.json"; \
    done; \
    rm -rf /tmp/kore-commit
WORKDIR /home/agent/tools
RUN mise install --locked \
    && mkdir -p "$HOME/.config/mise" \
    && cp mise.toml "$HOME/.config/mise/config.toml" \
    && ln -s "$(mise where npm:squawk-cli)" "$HOME/.local/share/mise/installs/npm-squawk-cli/2.75.0" \
    && for app in harness kore; do npm ci --ignore-scripts --no-audit --no-fund --prefix "/tmp/deps/$app"; done \
    && rm -rf /tmp/deps "$HOME/.cache"
WORKDIR /home/agent
ENV MISE_OFFLINE=1 \
    MISE_AUTO_INSTALL=false \
    MISE_EXEC_AUTO_INSTALL=false \
    MISE_TASK_RUN_AUTO_INSTALL=false \
    NPM_CONFIG_PREFER_OFFLINE=true
RUN hc --version
USER 0
RUN python3 /usr/local/lib/kore/refuse_claude_code.py /
USER 1000:1000
CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]
