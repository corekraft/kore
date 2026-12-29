FROM node:26.15.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS program
WORKDIR /src
COPY package.json package-lock.json build.mjs ./
COPY src ./src
RUN mkdir -p /stage \
    && npm ci --ignore-scripts \
    && node build.mjs /stage/harness.mjs

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY --from=program /stage/harness.mjs /app/harness.mjs
WORKDIR /app
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node", "/app/harness.mjs", "cockpit", "uptime"]
