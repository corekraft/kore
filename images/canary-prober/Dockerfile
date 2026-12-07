FROM node:26.13.0-trixie@sha256:438603bbb5cda404b9416f0b5c8026f61501ab911760d861ec28c36b5d675725 AS program
WORKDIR /src
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
COPY integration ./integration
RUN npm ci --ignore-scripts \
    && npm run build
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN set -eux; \
    mkdir -p /stage/usr/bin /stage/usr/lib/x86_64-linux-gnu; \
    install -m 0755 /usr/bin/cat /stage/usr/bin/cat; \
    install -m 0755 /usr/bin/ls /stage/usr/bin/ls; \
    ldd /usr/bin/cat /usr/bin/ls \
      | awk '$3 ~ /^\// { print $3 }' \
      | grep -v '/\(libc\|libm\|libpthread\|libdl\|libresolv\|libgcc_s\|libstdc++\)\.so' \
      | sort -u \
      | xargs -I{} cp -L {} /stage/usr/lib/x86_64-linux-gnu/

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1d736cf8b5716c07a245301f92717143215d248fd55771ee1936ef4b3302e531
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /stage/ /
COPY --from=program /src/package.json /app/package.json
COPY --from=program /src/dist/src /app/dist/src
ENV PATH=/usr/bin:/bin
WORKDIR /app
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/dist/src/cluster/canary-prober-main.js"]
