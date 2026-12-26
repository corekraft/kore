FROM node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
WORKDIR /app
COPY package.json ./
COPY src ./src
USER 1000:1000
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "src/server.ts"]

