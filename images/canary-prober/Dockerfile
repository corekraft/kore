FROM node:26.13.0-trixie@sha256:438603bbb5cda404b9416f0b5c8026f61501ab911760d861ec28c36b5d675725 AS program
WORKDIR /src
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
COPY integration ./integration
RUN npm ci --ignore-scripts \
    && npm run build

FROM gcr.io/distroless/nodejs26-debian13:debug-nonroot@sha256:5cb95b0342806c5026f69d3893f43650fd11443e656cdba135480e620d1f1222
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /src/package.json /app/package.json
COPY --from=program /src/dist/src /app/dist/src
WORKDIR /app
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/dist/src/cluster/canary-prober-main.js"]
