FROM node:26.13.0-trixie@sha256:438603bbb5cda404b9416f0b5c8026f61501ab911760d861ec28c36b5d675725 AS program
WORKDIR /src
COPY package.json package-lock.json build.mjs ./
COPY src ./src
RUN mkdir -p /stage \
    && npm ci --ignore-scripts \
    && node build.mjs /stage/harness.mjs

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1d736cf8b5716c07a245301f92717143215d248fd55771ee1936ef4b3302e531
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /stage/harness.mjs /app/harness.mjs
WORKDIR /app
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/harness.mjs", "cockpit", "uptime"]
