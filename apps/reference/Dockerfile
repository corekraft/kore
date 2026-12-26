FROM node:26.13.0-alpine3.24@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
WORKDIR /app
COPY package.json ./
COPY src ./src
USER 0
RUN apk add --no-cache zlib=1.4-r0
USER 1000:1000
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "src/server.ts"]

