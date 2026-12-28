FROM node:26.13.0-trixie@sha256:438603bbb5cda404b9416f0b5c8026f61501ab911760d861ec28c36b5d675725 AS program
WORKDIR /src
COPY tools/kore/package.json tools/kore/package-lock.json ./tools/kore/
RUN npm --prefix tools/kore ci --ignore-scripts
COPY apps/secrets-api/package.json apps/secrets-api/tsconfig.json ./apps/secrets-api/
COPY tools/kore/src/security ./tools/kore/src/security
RUN tools/kore/node_modules/.bin/tsc -p apps/secrets-api/tsconfig.json \
    && cp tools/kore/src/security/secrets-api.openapi.json apps/secrets-api/dist/

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1d736cf8b5716c07a245301f92717143215d248fd55771ee1936ef4b3302e531
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /src/apps/secrets-api/dist /app/dist
COPY --from=program /src/apps/secrets-api/package.json /app/package.json
WORKDIR /app
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/nodejs/bin/node", "/app/dist/secrets-server-main.js"]
