FROM node:26.15.1-alpine3.24@sha256:dd6f241b9c59c6b93629e3b597f4581a834bce342b9834a68cd6cb264abe113f AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY app-config.yaml ./
COPY src ./src

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
WORKDIR /app
COPY --from=build /app /app
USER 65532:65532
EXPOSE 7007
CMD ["src/index.js"]
