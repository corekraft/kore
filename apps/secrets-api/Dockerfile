FROM node:26.15.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS program
WORKDIR /src
COPY tools/kore/package.json tools/kore/package-lock.json ./tools/kore/
RUN npm --prefix tools/kore ci --ignore-scripts
COPY apps/secrets-api/package.json apps/secrets-api/tsconfig.json ./apps/secrets-api/
COPY tools/kore/src/security ./tools/kore/src/security
RUN tools/kore/node_modules/.bin/tsc -p apps/secrets-api/tsconfig.json \
    && cp tools/kore/src/security/secrets-api.openapi.json apps/secrets-api/dist/

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /src/apps/secrets-api/dist /app/dist
COPY --from=program /src/apps/secrets-api/package.json /app/package.json
WORKDIR /app
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/nodejs/bin/node", "/app/dist/secrets-server-main.js"]
