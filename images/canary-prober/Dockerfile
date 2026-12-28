FROM node:26.15.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS program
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

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /stage/ /
COPY --from=program /src/package.json /app/package.json
COPY --from=program /src/dist/src /app/dist/src
ENV PATH=/usr/bin:/bin
WORKDIR /app
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/dist/src/cluster/canary-prober-main.js"]
